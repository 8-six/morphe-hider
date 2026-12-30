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

add_app com.google.android.youtube YouTube 20.51.39
add_app com.reddit.frontpage Reddit 2026.50.0
add_app com.spotify.music Spotify 9.0.8

echo "Redirected with NoMount" > "$MODULES/com.google.android.youtube-morphe/log.txt"
echo "Not mounting: v9.1.2 is installed but the patch is for v9.0.8. Open Morphe to restore it" \
  > "$MODULES/com.spotify.music-morphe/log.txt"

for app in com.google.android.youtube com.reddit.frontpage; do
  echo "/data/app/$app/base.apk -> /data/adb/modules/$app-morphe/$app.apk"
done > "$ROOT/rules"

mkdir -p "$MODULES/nomount/bin"
echo id=nomount > "$MODULES/nomount/module.prop"
printf '#!/bin/sh\n[ "$1" = version ] && echo 23 || cat %s\n' "$ROOT/rules" > "$MODULES/nomount/bin/nm"
chmod 755 "$MODULES/nomount/bin/nm"

install_module "$1" > /dev/null
mkdir -p "$DATA/logs"
echo "12-28 08:02:10 I/boot: 2 of 2 modules hidden" > "$DATA/logs/hider.log"
run_sh "$MODULE/service.sh"

fake_release v9.1 999 "$(printf 'id=morphe_hider\nversionCode=999')"

echo "$ROOT"
cat > /dev/null
