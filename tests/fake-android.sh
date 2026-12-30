fake_command() {
  unlink "$ROOT/bin/$1" 2> /dev/null
  printf '#!/bin/sh\n%s\n' "$2" > "$ROOT/bin/$1"
  chmod 755 "$ROOT/bin/$1"
}

set_prop() {
  echo "$2" > "$ROOT/props/$1"
}

fake_android_create() {
  ROOT=$(mktemp -d /tmp/hider-test.XXXXXX)
  MODULES=$ROOT/data/adb/modules
  MODULE=$MODULES/morphe_hider
  DATA=$ROOT/data/adb/morphe_hider
  CALLS=$ROOT/calls
  EVENT=$ROOT/event

  mkdir -p "$ROOT"/{bin,props,system/bin,proc/1,sdcard/Download} "$MODULES"
  touch "$CALLS" "$ROOT/proc/1/mountinfo" "$ROOT/rules"

  for applet in $(busybox --list); do
    ln -s "$(command -v busybox)" "$ROOT/bin/$applet"
  done

  fake_command getprop "cat \"$ROOT/props/\$1\" 2> /dev/null || echo"
  fake_command dumpsys "echo '    versionName=2.13.0'"
  fake_command am "echo \"am \$*\" >> $CALLS"
  # Like ART: one line per app in the file "code", with the package, filter and reason.
  touch "$ROOT/code"
  fake_command pm "echo \"pm \$*\" >> $CALLS
case \"\$1 \$2\" in
  'art dump')
    grep \"^\$3 \" $ROOT/code | while read -r _ filter reason; do
      echo \"      arm64: [status=\$filter] [reason=\$reason] [primary-abi]\"
      echo \"        [location is $ROOT/code.d/\$3/base.odex]\"
    done
    ;;
  'compile -m')
    until [ ! -e $ROOT/slow ]; do sleep 0.1; done
    sed -i \"s/^\$5 .*/\$5 speed cmdline/\" $ROOT/code
    echo Success
    ;;
esac"
  fake_command nsenter "while [ \"\$1\" != -- ]; do shift; done; shift; exec \"\$@\""
  fake_command umount "grep -vF \" \$2 \" $ROOT/proc/1/mountinfo > $ROOT/mounts.new; cat $ROOT/mounts.new > $ROOT/proc/1/mountinfo"
  fake_command cmd "echo app.morphe.manager/.Main"
  fake_command pkill ":"
  printf '#!/bin/sh\necho "svc $*" >> %s\n' "$CALLS" > "$ROOT/system/bin/svc"

  # Reports the event in the file $EVENT, one time, and then ends as if pkill stopped it.
  fake_command inotifyd "echo \"inotifyd \$*\" >> $CALLS
until [ -s $EVENT ]; do sleep 0.1; done
cat $EVENT
: > $EVENT"

  # Like ksud, which leaves the mark "update" until the next boot.
  printf '#!/bin/sh\necho "ksud $*" >> %s\ncase "$*" in\n  --version) echo "ksud 4.2.0" ;;\n  "module install"*) touch %s/update ;;\nesac\nexit 0\n' \
    "$CALLS" "$MODULE" > "$ROOT/data/adb/ksud"
  chmod 755 "$ROOT/data/adb/ksud" "$ROOT/system/bin/svc"
}

fake_android_remove() {
  [ -s "$DATA/state/watcher.pid" ] && kill -- "-$(cat "$DATA/state/watcher.pid")" 2> /dev/null

  case "$ROOT" in
    /tmp/hider-test.*) rm -rf "/tmp/hider-test.${ROOT#/tmp/hider-test.}" ;;
  esac
}

# Publishes a fake release that contains the module.prop in the text $3.
fake_release() {
  local folder
  folder=$(mktemp -d "$ROOT/release.XXXXXX")
  echo "$3" > "$folder/module.prop"
  (cd "$folder" && zip -q "$ROOT/release.zip" module.prop)

  printf '{\n  "version": "%s",\n  "versionCode": %s\n}\n' "$1" "$2" > "$ROOT/release.json"
  fake_command curl "while [ \$# -gt 1 ]; do
  [ \"\$1\" = -o ] && out=\$2
  shift
done
case \"\$1\" in
  https://github.com/8-six/morphe-hider/releases/latest/download/update.json) cat $ROOT/release.json ;;
  https://github.com/8-six/morphe-hider/releases/latest/download/morphe-hider-$1.zip) cp $ROOT/release.zip \$out ;;
  *) exit 22 ;;
esac"
}

# Like the nm of NoMount: a rule can only be deleted with the scope that it was added with.
fake_nomount() {
  mkdir -p "$MODULES/nomount/bin"
  echo id=nomount > "$MODULES/nomount/module.prop"
  cat > "$MODULES/nomount/bin/nm" << EOF
#!/bin/sh
PATH=$ROOT/bin
case "\$*" in
  version) echo 23 ;;
  "rule list") cat $ROOT/rules ;;
  "rule del --uid-range all --uid-excluded 1000-1000 "*)
    grep -vF "\$7 -> " $ROOT/rules > $ROOT/rules.new
    cat $ROOT/rules.new > $ROOT/rules
    ;;
esac
EOF
  chmod 755 "$MODULES/nomount/bin/nm"
}

# Adds a boot script like the one from Morphe. It fails without the patched APK.
fake_morphe_script() {
  local dir=$MODULES/$1-morphe
  cat > "$dir/service.sh" << EOF
# watch_framework_restarts
echo "morphe \$0 \$1" >> $CALLS
[ "\$1" = stop ] && exit
if [ -e $dir/$1.apk ]; then
  echo "/data/app/$1/base.apk -> /data/adb/modules/$1-morphe/$1.apk [UID: 0-4294967295 excl 1000]" >> $ROOT/rules
  echo "Redirected with NoMount" >> $dir/log.txt
else
  echo "Not mounting: the patched APK is missing" >> $dir/log.txt
fi
EOF
}

# Adds a module like the ones from Morphe: package, name, version and author.
add_app() {
  local dir=$MODULES/$1-morphe
  mkdir -p "$dir"
  printf 'id=%s-morphe\nname=%s Morphe\nversion=%s\nauthor=%s\n' "$1" "$2" "$3" "${4:-Morphe}" > "$dir/module.prop"
}

run_sh() {
  env -i PATH="$ROOT/bin" SETTLE_DELAY=0 busybox sh "$@"
}

# Same steps as ksud. busybox prefers its own nsenter, so the scripts get the path of the fake one.
install_module() {
  local update=$ROOT/data/adb/modules_update/morphe_hider

  mkdir -p "$update"
  unzip -q "$1" -d "$update"
  find "$update" -name '*.sh' -exec \
    sed -i -E -e "s#(^|[ \"'=<(:-])/(data/adb|system|sdcard|proc/1)/#\1$ROOT/\2/#g" \
    -e "s#/proc/[\$]pid/mountinfo#$ROOT/proc/1/mountinfo#" \
    -e "s#nsenter -t#$ROOT/bin/nsenter -t#" {} +

  run_sh -c "
    MODPATH=$update
    KSU=${KSU-true}
    ui_print() { echo \"  \$*\"; }
    abort() { echo \"\$*\"; exit 1; }
    set_perm_recursive() { :; }
    . $update/customize.sh
  " || return 1

  if [ -d "$MODULE" ]; then
    mkdir -p "$ROOT/removed"
    mv "$MODULE" "$ROOT/removed/$(date +%s%N)"
  fi
  mv "$update" "$MODULE"
}
