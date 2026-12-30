#!/bin/bash

set -u

ZIP=$(realpath "${1:?usage: tests/module.sh <module.zip>}")
FAILED=0

. "$(dirname "$0")/fake-android.sh"

if [ "$(id -u)" = 0 ]; then
  echo "Do not run this as root"
  exit 1
fi

fake_android_create
trap fake_android_remove EXIT

RESTORE=$ROOT/data/adb/service.d/morphe_hider.sh
YOUTUBE=$MODULES/com.google.android.youtube-morphe
REDDIT=$MODULES/com.reddit.frontpage-morphe

check() {
  if eval "$2"; then
    echo "ok      $1"
  else
    echo "FAILED  $1"
    FAILED=1
  fi
}

cli() {
  run_sh "$MODULE/cli.sh" "$@"
}

# Prints the modules that the manager lists.
listed() {
  for prop in "$MODULES"/*/module.prop; do
    basename "$(dirname "$prop")"
  done | sort | xargs
}

wait_for() {
  for _ in $(seq 50); do
    eval "$1" && return 0
    sleep 0.1
  done
  return 1
}

KSU=false install_module "$ZIP" > "$ROOT/refused"
check "install: stops without KernelSU" 'grep -q "Only KernelSU" $ROOT/refused && [ ! -d $MODULE ]'
rm -rf "/tmp/hider-test.${ROOT#/tmp/hider-test.}/data/adb/modules_update"

add_app com.google.android.youtube YouTube 20.51.39
add_app com.reddit.frontpage Reddit 2026.50.0
add_app com.fake.app Fake 1.0 Someone
add_app 'com.bad name' Bad 1.0
add_app com.off.app Off 1.0
touch "$MODULES/com.off.app-morphe/disable"
mkdir -p "$MODULES/other"
echo id=other > "$MODULES/other/module.prop"
OTHERS="com.bad name-morphe com.fake.app-morphe com.off.app-morphe morphe_hider other"

check "install: counts the Morphe modules" 'install_module "$ZIP" | grep -q "found: 3"'

run_sh "$MODULE/service.sh"
check "boot: hides only active Morphe modules" '[ "$(listed)" = "$OTHERS" ]'
check "boot: shows the count in the manager" 'grep -q "override.description 2 of 3 Morphe modules hidden" $CALLS'
check "boot: copies the restore script" '[ -x $RESTORE ]'
check "boot: starts the watcher" 'cli status | grep -qx watcher=active'
check "boot: watches the folder of each module" 'grep -q "inotifyd - $MODULES:ny .*$YOUTUBE-*:y" $CALLS'

check "watcher: hides a module after a new patch" '
  add_app com.google.android.youtube YouTube 21.0.0 &&
  printf "y\t%s\tmodule.prop\n" "$YOUTUBE" > $EVENT && wait_for "[ ! -e $YOUTUBE/module.prop ]"'
check "watcher: keeps the newest version" 'cli status | grep -qx version.com.google.android.youtube=21.0.0'
check "watcher: hides a new app" '
  add_app com.new.app New 1.0 &&
  printf "n\t%s\tcom.new.app-morphe\n" "$MODULES" > $EVENT && wait_for "[ ! -e $MODULES/com.new.app-morphe/module.prop ]"'
check "watcher: watches the new app" 'wait_for "grep -q com.new.app-morphe:y $CALLS"'

cli set-app com.reddit.frontpage 0 > "$ROOT/status"
check "app: shows one module" '[ -e $REDDIT/module.prop ] && [ ! -e $YOUTUBE/module.prop ]'
check "app: status has both values" 'grep -qx hide.com.reddit.frontpage=0 $ROOT/status && grep -qx hidden.com.reddit.frontpage=0 $ROOT/status'
run_sh "$MODULE/service.sh"
check "app: keeps the choice after a boot" '[ -e $REDDIT/module.prop ]'
check "app: refuses an unknown package" '! cli set-app com.fake.app 0 2> /dev/null && ! cli set-app ../other 0 2> /dev/null'
check "option: refuses an unknown name" '! cli set other 1 2> /dev/null && ! cli set hide 2 2> /dev/null'

cli set watch 0 > /dev/null
check "option: stops the watcher" 'cli status | grep -qx watcher=off && [ ! -s $DATA/state/watcher.pid ]'
cli set watch 1 > /dev/null
check "option: starts the watcher" 'cli status | grep -qx watcher=active'
kill -- "-$(cat "$DATA/state/watcher.pid")"
check "status: tells if the watcher stopped" 'wait_for "cli status | grep -qx watcher=stopped"'

run_sh "$MODULE/action.sh" > "$ROOT/action"
check "action: shows all modules" 'grep -q "back in the list: 4" $ROOT/action && [ -e $YOUTUBE/module.prop ] && cli status | grep -qx config.hide=0'
run_sh "$MODULE/service.sh"
check "action: keeps the choice after a boot" '[ -e $YOUTUBE/module.prop ]'
run_sh "$MODULE/action.sh" > "$ROOT/action"
check "action: hides them again" 'grep -q "hidden: 2" $ROOT/action && [ ! -e $YOUTUBE/module.prop ] && [ -e $REDDIT/module.prop ]'

echo "/data/app/a/base.apk -> /data/adb/modules/com.google.android.youtube-morphe/com.google.android.youtube.apk" > "$ROOT/rules"
echo "9 1 254:8 /adb/modules/com.reddit.frontpage-morphe/com.reddit.frontpage.apk /data/app/b/base.apk rw" > "$ROOT/proc/1/mountinfo"
echo "Not mounting: the app was not found" > "$MODULES/com.new.app-morphe/log.txt"
fake_nomount
head -c 3000 /dev/zero > "$YOUTUBE/com.google.android.youtube.apk"
head -c 1000 /dev/zero > "$YOUTUBE/com.google.android.youtube-stock.apk"
cli status > "$ROOT/status"
check "status: finds a patch from NoMount" 'grep -qx patch.com.google.android.youtube=nomount $ROOT/status'
check "status: finds a patch from a mount" 'grep -qx patch.com.reddit.frontpage=mount $ROOT/status'
check "status: tells why an app is not patched" 'grep -qx "problem.com.new.app=the app was not found" $ROOT/status'
check "status: has the time and size of the patch" 'grep -qE "^apk.com.google.android.youtube=[0-9]{10} 3000$" $ROOT/status'
check "app: tells the size of the original" 'cli app com.google.android.youtube | grep -qx original=1000'
check "app: tells the installed version" 'cli app com.google.android.youtube | grep -qx installed=2.13.0'

fake_morphe_script com.google.android.youtube
fake_morphe_script com.reddit.frontpage
fake_morphe_script com.new.app
check "use: opens, stops and shows an app" '
  cli use open com.google.android.youtube && cli use stop com.google.android.youtube && cli use info com.google.android.youtube &&
  grep -q "am start --user current -n app" $CALLS && grep -q "am force-stop com.google.android.youtube" $CALLS &&
  grep -q "APPLICATION_DETAILS_SETTINGS -d package:com.google.android.youtube" $CALLS'
check "use: clears only the cache" 'cli use clear-cache com.reddit.frontpage && grep -qx "pm clear --cache-only com.reddit.frontpage" $CALLS'
check "use: refuses other packages and actions" '! cli use stop com.android.settings 2> /dev/null && ! cli use erase com.reddit.frontpage 2> /dev/null'
check "use: removes the rule of NoMount" 'cli use unpatch com.google.android.youtube | grep -qx patch.com.google.android.youtube=none && [ ! -s $ROOT/rules ]'
check "use: stops the script of Morphe first" 'grep -q "morphe .*youtube-morphe/service.sh stop" $CALLS'
check "use: patches again" 'cli use patch com.google.android.youtube | grep -qx patch.com.google.android.youtube=nomount'
check "use: removes a mount" 'cli use unpatch com.reddit.frontpage | grep -qx patch.com.reddit.frontpage=none && [ ! -s $ROOT/proc/1/mountinfo ]'
cat > "$REDDIT/service.sh" << EOF
echo "9 1 254:8 /adb/modules/com.reddit.frontpage-morphe/com.reddit.frontpage.apk /data/app/b/base.apk rw" > $ROOT/proc/1/mountinfo
echo "Watching for framework restarts" >> $REDDIT/log.txt
sleep 5
EOF
start=$SECONDS
check "use: patches again with a mount" 'cli use patch com.reddit.frontpage | cat > $ROOT/status; grep -qx patch.com.reddit.frontpage=mount $ROOT/status'
check "use: does not wait for the script of Morphe" '[ $((SECONDS - start)) -lt 4 ]'
check "use: tells why it cannot patch" 'cli use patch com.new.app 2>&1 | grep -q "not patched: the patched APK is missing"'
check "use: does not patch a disabled app" '! cli use patch com.off.app 2> /dev/null'

check "cli: changes to the busybox of KernelSU" '
  mkdir -p $ROOT/data/adb/ksu/bin && printf "#!/bin/sh\necho used \$1\n" > $ROOT/data/adb/ksu/bin/busybox &&
  chmod 755 $ROOT/data/adb/ksu/bin/busybox && cli status | grep -qx "used sh"; unlink $ROOT/data/adb/ksu/bin/busybox'

check "device: reads the NoMount driver" 'cli device | grep -qx "morphe.nomount=active, driver 23"'
check "report: has the log" 'cli report | grep -q "===== hider.log"'

check "update: tells if there is no release" 'fake_command curl "exit 22"; cli check-update 2>&1 | grep -q "no release"'
fake_release v9.1 999 "$(printf 'id=other\nversionCode=999')"
check "update: refuses another module" '! cli update 2> /dev/null && ! grep -q "module install" $CALLS'
fake_release v9.1 999 "$(printf 'id=morphe_hider\nversionCode=999')"
check "update: installs a new version" 'cli update | grep -qx updated=1 && grep -q "module install" $CALLS'

run_sh "$RESTORE"
check "restore: does nothing while the module is on" '[ -e $RESTORE ] && [ ! -e $YOUTUBE/module.prop ]'
touch "$MODULE/disable"
run_sh "$RESTORE"
check "restore: shows all modules if this one is disabled" '[ -e $YOUTUBE/module.prop ] && [ ! -e $YOUTUBE/module.prop.hidden ]'
check "restore: removes itself" '[ ! -e $RESTORE ]'
rm -f "$MODULE/disable"

run_sh "$MODULE/service.sh"
touch "$YOUTUBE/disable"
run_sh "$MODULE/service.sh"
check "boot: shows a module that is now disabled" '[ -e $YOUTUBE/module.prop ]'
rm -f "$YOUTUBE/disable"

cli restore-defaults
check "reset: hides all modules" '[ ! -e $REDDIT/module.prop ] && [ ! -e $YOUTUBE/module.prop ]'

pid=$(cat "$DATA/state/watcher.pid")
run_sh "$MODULE/uninstall.sh"
check "uninstall: shows all modules" '[ -e $YOUTUBE/module.prop ] && [ -e $REDDIT/module.prop ] && [ -e $MODULES/com.new.app-morphe/module.prop ]'
check "uninstall: stops the watcher" 'wait_for "! kill -0 $pid 2> /dev/null"'
check "uninstall: removes the data" '[ ! -e $DATA ] && [ ! -e $RESTORE ]'

exit $FAILED
