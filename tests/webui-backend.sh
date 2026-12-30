#!/bin/bash
# Installs the module in a fake Android for tests/webui.js, prints its folder and waits until stdin
# closes. The apps, logs and device facts below are examples.
#
# Usage: tests/webui-backend.sh <module.zip>

set -u

. "$(dirname "$0")/fake-android.sh"

fake_android_create
trap fake_android_remove EXIT

set_prop ro.product.vendor.model "motorola edge 70 fusion"
set_prop ro.build.version.release 17

# Material You colors: name, light and dark
cat > "$ROOT/colors" << 'EOF'
primary #ff006971 #ff81d3dd
on_primary #ffffffff #ff00363b
primary_container #ff9df0f9 #ff004f55
on_primary_container #ff004f55 #ff9df0f9
secondary_container #ffcce7eb #ff324b4e
on_secondary_container #ff324b4e #ffcce7eb
error #ffba1a1a #ffffb4ab
error_container #ffffdad6 #ff93000a
on_error_container #ff93000a #ffffdad6
surface #fff5fafb #ff0e1415
surface_container #ffe9efef #ff1a2121
surface_container_high #ffe3e9ea #ff252b2c
surface_container_highest #ffdee4e4 #ff303637
on_surface #ff161d1d #ffdee4e4
on_surface_variant #ff3f484a #ffbec8c9
outline #ff6f797a #ff899294
outline_variant #ffbec8c9 #ff3f484a
inverse_surface #ff2b3132 #ffdee4e4
inverse_on_surface #ffecf2f2 #ff2b3132
EOF

fake_command cmd "case \"\$*\" in
  'overlay lookup'*)
    role=\${4#*system_}
    [ \${role##*_} = light ] && column=2 || column=3
    awk -v role=\${role%_*} -v column=\$column '\$1 == role { print \$column }' $ROOT/colors
    ;;
  *) echo app.morphe.manager/.Main ;;
esac"

# Package, name, version, size in MB, age in days, compiler filter and reason
example_app() {
  local dir=$MODULES/$1-morphe
  add_app "$1" "$2" "$3"
  truncate -s "$4M" "$dir/$1.apk"
  truncate -s "$(($4 - 6))M" "$dir/$1-stock.apk"
  touch -d "$5 days ago" "$dir/$1.apk"
  fake_morphe_script "$1"
  echo "$1 $6 $7" >> "$ROOT/code"
  mkdir -p "$ROOT/code.d/$1"
  truncate -s "$(($4 * 2))M" "$ROOT/code.d/$1/base.odex"
  echo 1 > "$dir/nomount-only"
}

fake_nomount
example_app com.google.android.youtube YouTube 20.51.39 142 2 speed install-dm
example_app com.google.android.apps.youtube.music "YouTube Music" 8.50.51 71 9 speed bg-dexopt
example_app com.reddit.frontpage Reddit 2026.50.0 98 0 speed-profile install
example_app com.spotify.music Spotify 9.0.8 87 40 verify install
example_app com.twitter.android X 11.60.0 120 16 run-from-apk-fallback bg-dexopt

echo "Not mounting: v9.1.2 is installed but the patch is for v9.0.8. Open Morphe to restore it" \
  > "$MODULES/com.spotify.music-morphe/log.txt"

for app in com.google.android.youtube com.google.android.apps.youtube.music com.reddit.frontpage; do
  sh "$MODULES/$app-morphe/service.sh"
done
echo "9 1 254:8 /adb/modules/com.twitter.android-morphe/com.twitter.android.apk /data/app/x/base.apk rw" \
  > "$ROOT/proc/1/mountinfo"

# Problems for the Diagnostics screen
echo "/data/app/old/base.apk -> /data/adb/modules/com.old.app-morphe/com.old.app.apk [UID: 0-4294967295 excl 1000]" >> "$ROOT/rules"
sed -i "s#-> /data/adb#-> $ROOT/data/adb#" "$ROOT/rules"
mkdir -p "$MODULES/youtube-rv"
printf 'id=youtube-rv\nname=YouTube RV\n' > "$MODULES/youtube-rv/module.prop"
echo PKG_NAME=com.google.android.youtube > "$MODULES/youtube-rv/config"

fake_command dumpsys "case \"\$2\" in
  app.morphe.manager) version=2.13.0 ;;
  com.spotify.music) version=9.1.2 ;;
  *) version=\$(sed -n 's/^version=//p' $MODULES/\$2-morphe/module.prop*) ;;
esac
echo \"    versionName=\$version\"
echo '    lastUpdateTime=2026-12-28 22:39:11'"

install_module "$1" > /dev/null
mkdir -p "$DATA/logs"
echo "12-28 08:02:10 I/boot: 2 of 2 modules hidden" > "$DATA/logs/hider.log"
run_sh "$MODULE/service.sh"

fake_release v9.1 999 "$(printf 'id=morphe_hider\nversionCode=999')"

echo "$ROOT"
cat > /dev/null
