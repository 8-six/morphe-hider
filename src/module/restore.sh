#!/system/bin/sh
# service.sh copies this file to /data/adb/service.d. KernelSU does not run the scripts of a
# disabled module, so the copy puts the Morphe modules back in the list if Morphe Hider is off.

MODULES=/data/adb/modules
SELF=$MODULES/morphe_hider

[ -f "$SELF/module.prop" ] && [ ! -e "$SELF/disable" ] && exit 0

for dir in "$MODULES"/*-morphe; do
  [ -f "$dir/module.prop.hidden" ] || continue

  if [ -s "$dir/module.prop" ]; then
    rm -f "${dir:?}/module.prop.hidden"
  else
    mv -f "$dir/module.prop.hidden" "$dir/module.prop"
  fi
done

if [ -f "$SELF/module.prop" ]; then
  KSU_MODULE=morphe_hider /data/adb/ksud module config set override.description \
    "Off: the Morphe modules are in the list." > /dev/null 2>&1
fi

rm -f /data/adb/service.d/morphe_hider.sh
