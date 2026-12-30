# Finds what can stop a patch. Only reads, except remove_old_rules.

MIN_FREE_KB=$((2 * 1024 * 1024))

free_kb() {
  df -kP "$MODULES" 2> /dev/null | awk 'END { print $(NF - 2) }'
}

installed_version() {
  dumpsys package "$1" 2> /dev/null | sed -n 's/^ *versionName=//p' | head -n 1
}

has_all_files() {
  dir=$(module_dir "$1")
  [ -s "$dir/$1.apk" ] && [ -s "$dir/$1-stock.apk" ] || return 1

  # Android opens the patched APK as the user of the app.
  case "$(stat -c %a "$dir/$1.apk")" in
    *[4567]) return 0 ;;
    *) return 1 ;;
  esac
}

# Prints the names of the other active modules that patch the app, separated by commas.
other_modules() {
  for dir in "$MODULES"/*; do
    [ "$dir" != "$(module_dir "$1")" ] && [ ! -e "$dir/disable" ] && [ ! -e "$dir/remove" ] || continue

    # ReVanced uses the package as the folder name. Other modules set it in one of these files.
    case "${dir##*/}" in
      "$1"-*) ;;
      *) grep -qsE "^ *(PKG_NAME|package_name|PACKAGE_NAME)=[\"']?$1[\"']? *$" "$dir/config" "$dir/service.sh" || continue ;;
    esac
    sed -n 's/^name=//p' "$dir/module.prop" 2> /dev/null | grep . || echo "${dir##*/}"
  done | awk '{ printf "%s%s", (NR > 1 ? ", " : ""), $0 }'
}

# KernelSU can remove the mounts from an app. Fails if the app runs without its mount.
app_sees_mount() {
  grep -qF "/$1-morphe/$1.apk " "/proc/$2/mountinfo" 2> /dev/null
}

# Prints "<path> <patched APK>" for each rule of a Morphe module whose APK does not exist.
old_rules() {
  echo "$rules" | sed -n 's/^\(.*\) -> \([^ ]*-morphe\/[^ ]*\.apk\).*/\1 \2/p' | while read -r path apk; do
    [ -e "$apk" ] || echo "$path $apk"
  done
}

remove_old_rules() {
  read_patches
  old_rules | while read -r path _; do
    "$NM" rule del $RULE_SCOPE "$path" > /dev/null 2>&1
    "$NM" rule del "$path" > /dev/null 2>&1
  done

  read_patches
  [ -z "$(old_rules)" ] || return 1
  log_i "removed the old rules of NoMount"
}

# Prints the state ok if there are no apps in $3.
print_check() {
  echo "check=$1"
  [ -n "$3" ] && echo "state.$1=$2" || echo "state.$1=ok"
  echo "apps.$1=$(echo $3)"
}

diagnose() {
  read_patches
  nomount=$(nomount_status)
  wrong_version='' missing='' no_files='' no_nomount='' conflicts='' other='' unmounted='' closed='' old_scripts='' slow=''

  for app in $(morphe_packages); do
    # A disabled module does not patch its app.
    is_blocked "$app" && continue

    version=$(installed_version "$app")
    if [ -z "$version" ]; then
      missing="$missing $app"
      continue
    fi
    [ "$version" = "$(prop_value "$app" version)" ] || wrong_version="$wrong_version $app"

    dir=$(module_dir "$app")
    has_all_files "$app" || no_files="$no_files $app"
    grep -q watch_framework_restarts "$dir/service.sh" 2> /dev/null || old_scripts="$old_scripts $app"

    if [ "$(cat "$dir/nomount-only" 2> /dev/null)" = 1 ]; then
      case "$nomount" in
        active*) ;;
        *) no_nomount="$no_nomount $app" ;;
      esac
    fi

    names=$(other_modules "$app")
    if [ -n "$names" ]; then
      conflicts="$conflicts $app"
      other="${other:+$other, }$names"
    fi

    if [ "$(patch_state "$app")" = mount ]; then
      app_pid=$(pidof "$app" | awk '{ print $1 }')
      if [ -z "$app_pid" ]; then
        closed="$closed $app"
      elif ! app_sees_mount "$app" "$app_pid"; then
        unmounted="$unmounted $app"
      fi
    fi

    read_compiler "$app"
    [ -z "$filter" ] || is_compiled || is_compiling "$app" || slow="$slow $app"
  done

  print_check versions error "$wrong_version"
  print_check files error "$no_files"
  print_check nomount error "$no_nomount"
  print_check conflicts error "$conflicts"
  echo "detail.conflicts=$other"
  if [ -z "$unmounted" ] && [ -n "$closed" ]; then
    print_check mounts skipped "$closed"
  else
    print_check mounts error "$unmounted"
  fi
  print_check rules warning "$(old_rules | sed 's/.*\/\([^/]*\)-morphe\/.*/\1/' | sort -u)"
  print_check installed warning "$missing"
  print_check scripts warning "$old_scripts"
  print_check code warning "$slow"

  # These two are not about an app.
  echo "check=watcher"
  [ "$(watcher_status)" = stopped ] && echo "state.watcher=warning" || echo "state.watcher=ok"
  echo "check=storage"
  free=$(free_kb)
  [ "${free:-$MIN_FREE_KB}" -lt "$MIN_FREE_KB" ] && echo "state.storage=warning" || echo "state.storage=ok"
}
