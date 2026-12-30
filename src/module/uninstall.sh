#!/system/bin/sh

MODDIR=${0%/*}
SOURCE=uninstall
. "$MODDIR/lib/common.sh"
. "$MODDIR/lib/modules.sh"
. "$MODDIR/lib/watcher.sh"

stop_watcher

for package in $(morphe_packages); do
  is_hidden "$package" && show_module "$package"
done

rm -f /data/adb/service.d/morphe_hider.sh
rm -rf /data/adb/morphe_hider
