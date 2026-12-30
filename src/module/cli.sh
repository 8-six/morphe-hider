#!/system/bin/sh
MODDIR=${0%/*}
SOURCE=hider
. "$MODDIR/lib/common.sh"

# The manager uses the shell of Android, which has different commands.
if [ -z "$ASH_STANDALONE" ] && [ -x "$BUSYBOX" ]; then
  ASH_STANDALONE=1 exec "$BUSYBOX" sh "$0" "$@"
fi

. "$MODDIR/lib/modules.sh"
. "$MODDIR/lib/watcher.sh"
. "$MODDIR/lib/patches.sh"
. "$MODDIR/lib/compiler.sh"
. "$MODDIR/lib/device.sh"
. "$MODDIR/lib/diagnostics.sh"

REPO=https://github.com/8-six/morphe-hider
LATEST=$REPO/releases/latest/download

die() {
  echo "$*" >&2
  exit 1
}

contains() {
  case " $1 " in
    *" $2 "*) return 0 ;;
    *) return 1 ;;
  esac
}

require_app() {
  contains "$(morphe_packages | tr '\n' ' ')" "$1" || die "no Morphe module for this app: $1"
}

flag() {
  "$@" && echo 1 || echo 0
}

print_status() {
  echo "version=$(sed -n 's/^version=//p' "$MODDIR/module.prop")"
  echo "config.hide=$(flag is_on hide)"
  echo "config.watch=$(flag is_on watch)"
  echo "config.optimize=$(flag is_on optimize)"
  echo "watcher=$(watcher_status)"
  [ -e "$MODDIR/update" ] && echo "updated=1"

  read_patches
  for app in $(morphe_packages); do
    echo "app=$app"
    echo "name.$app=$(app_name "$app")"
    echo "version.$app=$(prop_value "$app" version)"
    echo "hide.$app=$([ -e "$SHOW_DIR/$app" ] && echo 0 || echo 1)"
    echo "hidden.$app=$(flag is_hidden "$app")"
    echo "blocked.$app=$(flag is_blocked "$app")"
    # Time of the patch, and size of the patched APK
    echo "apk.$app=$(stat -c '%Y %s' "$(module_dir "$app")/$app.apk" 2> /dev/null)"

    patch=$(patch_state "$app")
    echo "patch.$app=$patch"
    [ "$patch" = none ] && echo "problem.$app=$(patch_problem "$app")"
  done
  return 0
}

# Separate from the status, because Android needs a moment for each app.
print_compiler() {
  for app in $(morphe_packages); do
    read_compiler "$app"
    echo "filter.$app=$filter"
    echo "compiled.$app=$(flag is_compiled)"
    echo "reason.$app=$reason"
    echo "code.$app=$(code_size)"
    echo "compiling.$app=$(flag is_compiling "$app")"
  done
}

set_option() {
  contains "$OPTIONS" "$1" || die "unknown setting: $1"
  contains "0 1" "$2" || die "the value must be 0 or 1"

  config_set "$1" "$2"
  apply_modules
  apply_watcher
  print_status
}

set_app() {
  require_app "$1"

  case "$2" in
    1) rm -f "${SHOW_DIR:?}/${1:?}" ;;
    0) touch "$SHOW_DIR/$1" ;;
    *) die "the value must be 0 or 1" ;;
  esac

  apply_modules
  print_status
}

original_size() {
  stat -c %s "$(module_dir "$1")/$1"-stock*.apk 2> /dev/null | awk '{ sum += $1 } END { print sum + 0 }'
}

print_storage() {
  echo "free=$(free_kb)"
  for app in $(morphe_packages); do
    echo "original.$app=$(original_size "$app")"
  done
}

print_app() {
  require_app "$1"
  dir=$(module_dir "$1")
  dump=$(dumpsys package "$1" 2> /dev/null)

  echo "installed=$(echo "$dump" | sed -n 's/^ *versionName=//p' | head -n 1)"
  echo "updated=$(echo "$dump" | sed -n 's/^ *lastUpdateTime=//p' | head -n 1)"
  echo "running=$(pidof "$1" > /dev/null && echo 1 || echo 0)"
  echo "original=$(original_size "$1")"
  echo "nomount_only=$([ "$(cat "$dir/nomount-only" 2> /dev/null)" = 1 ] && echo 1 || echo 0)"
}

start_app() {
  activity=$(cmd package resolve-activity --brief --user current -a android.intent.action.MAIN \
    -c android.intent.category.LAUNCHER "$1" 2> /dev/null | tail -n 1)

  case "$activity" in
    */*) am start --user current -n "$activity" > /dev/null ;;
    *) die "$2" ;;
  esac
}

use_app() {
  require_app "$2"

  case "$1" in
    open) start_app "$2" "this app has no screen to open" ;;
    stop) am force-stop "$2" ;;
    info) am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d "package:$2" > /dev/null ;;
    clear-cache) pm clear --cache-only "$2" > /dev/null || die "could not clear the cache" ;;
    optimize) start_compiler "$2" ;;
    patch)
      is_blocked "$2" && die "the module is off in the manager"
      patch_app "$2" || die "not patched: $(patch_problem "$2")"
      log_i "$2: patched again"
      start_compiler "$2"
      print_status
      ;;
    unpatch)
      unpatch_app "$2" || die "the app is still patched"
      log_i "$2: original app until the next boot"
      # The next boot patches the app again, and the new code is for the original.
      compile_after_boot "$2"
      start_compiler "$2"
      print_status
      ;;
    *) die "unknown action: $1" ;;
  esac
}

print_app_log() {
  require_app "$1"
  dir=$(module_dir "$1")

  for name in post-fs-data.log log.txt; do
    tail -n "$MAX_LOG_LINES" "$dir/$name" 2> /dev/null
  done
  return 0
}

print_log() {
  [ "$1" = old ] && file=$LOG_FILE.old || file=$LOG_FILE
  tail -n "$MAX_LOG_LINES" "$file" 2> /dev/null
  return 0
}

print_report() {
  echo "Morphe Hider"
  echo
  print_status
  echo
  print_compiler
  echo
  device_info
  echo
  diagnose

  for log_file in "$LOG_FILE" "$LOG_FILE.old"; do
    [ -s "$log_file" ] || continue
    echo
    echo "===== ${log_file##*/}"
    tail -n "$MAX_LOG_LINES" "$log_file"
  done
}

export_report() {
  file=/sdcard/Download/morphe-hider-$(date '+%Y%m%d-%H%M%S').txt
  print_report > "$file" || die "could not write to $file"
  echo "$file"
}

clear_logs() {
  : > "$LOG_FILE"
  rm -f /data/adb/morphe_hider/logs/hider.log.old
}

restore_defaults() {
  for option in $OPTIONS; do
    config_set "$option" "$(default_of "$option")"
  done
  for app in $(morphe_packages); do
    rm -f "${SHOW_DIR:?}/${app:?}"
  done

  apply_modules
  apply_watcher
}

fetch() {
  curl -fsSL --proto =https --proto-redir =https --connect-timeout 10 "$@"
}

# Sets $new_version and $new_code from the latest release, and $code from the installed module.
read_latest() {
  json=$(fetch --max-time 20 "$LATEST/update.json" 2> /dev/null)
  case $? in
    0) ;;
    22) die "there is no release on GitHub yet" ;;
    *) die "could not reach GitHub" ;;
  esac

  new_version=$(echo "$json" | sed -n 's/.*"version": "\(v[0-9.]*\)".*/\1/p')
  new_code=$(echo "$json" | sed -n 's/.*"versionCode": \([0-9]*\).*/\1/p')
  [ -n "$new_version" ] && [ -n "$new_code" ] || die "the answer from GitHub is not valid"

  code=$(sed -n 's/^versionCode=//p' "$MODDIR/module.prop")
}

check_update() {
  read_latest
  [ "$new_code" -gt "$code" ] && echo "update=$new_version"
  return 0
}

install_update() {
  read_latest
  [ "$new_code" -gt "$code" ] || die "already up to date"

  zip=$DATA_DIR/update.zip
  trap 'rm -f /data/adb/morphe_hider/update.zip' EXIT
  fetch --max-time 120 -o "$zip" "$LATEST/morphe-hider-$new_version.zip" 2> /dev/null || die "the download failed"

  prop=$(unzip -p "$zip" module.prop 2> /dev/null)
  contains "$(echo $prop)" "id=$MODID" && contains "$(echo $prop)" "versionCode=$new_code" ||
    die "the downloaded file is not valid"

  output=$(/data/adb/ksud module install "$zip" 2>&1) || die "the installation failed: $(echo "$output" | tail -n 1)"
  print_status
}

# Prints <role>.<light or dark>=#rrggbb for the Material You colors, with the names of Material 3.
print_colors() {
  for role in primary on_primary primary_container on_primary_container secondary_container \
    on_secondary_container error error_container on_error_container surface surface_container \
    surface_container_high surface_container_highest on_surface on_surface_variant outline \
    outline_variant inverse_surface inverse_on_surface; do
    for mode in light dark; do
      print_color "$role" "$mode" &
    done
  done

  wait
}

print_color() {
  value=$(cmd overlay lookup android "android:color/system_$1_$2" 2> /dev/null)
  value=${value##*#ff}
  [ ${#value} = 6 ] || return 0

  name=$(echo "$1" | awk -F_ '{ for (i = 2; i <= NF; i++) $i = toupper(substr($i, 1, 1)) substr($i, 2) } 1' OFS=)
  echo "$name.$2=#$value"
}

open_page() {
  case "$1" in
    source) url=$REPO ;;
    releases) url=$REPO/releases ;;
    *) die "unknown page: $1" ;;
  esac

  am start -a android.intent.action.VIEW -d "$url" > /dev/null
}

case "$1" in
  status) print_status ;;
  device) device_info ;;
  set) set_option "$2" "$3" ;;
  set-app) set_app "$2" "$3" ;;
  compiler) print_compiler ;;
  app) print_app "$2" ;;
  app-log) print_app_log "$2" ;;
  use) use_app "$2" "$3" ;;
  optimize-all) compile_all ;;
  storage) print_storage ;;
  diagnose) diagnose ;;
  remove-old-rules) remove_old_rules || die "could not remove the rules" ;;
  log) print_log "$2" ;;
  colors) print_colors ;;
  report) print_report ;;
  export) export_report ;;
  clear-logs) clear_logs ;;
  restore-defaults) restore_defaults ;;
  check-update) check_update ;;
  update) install_update ;;
  open) open_page "$2" ;;
  open-morphe) start_app app.morphe.manager "Morphe is not installed" ;;
  reboot) /system/bin/svc power reboot ;; # busybox has an unrelated svc
  *) die "unknown command: $1" ;;
esac
