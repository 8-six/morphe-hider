MODDIR=$MODPATH
SOURCE=install
. "$MODPATH/lib/common.sh"
. "$MODPATH/lib/modules.sh"

[ "$KSU" = true ] && [ "$APATCH" != true ] || abort "! Only KernelSU and its forks are supported"

set_perm_recursive "$MODPATH" 0 0 0755 0644

ui_print "- Morphe modules found: $(morphe_packages | wc -l)"
ui_print "- Reboot to start"
