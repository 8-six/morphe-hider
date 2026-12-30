#!/system/bin/sh

MODDIR=${0%/*}
SOURCE=boot
. "$MODDIR/lib/common.sh"
. "$MODDIR/lib/modules.sh"
. "$MODDIR/lib/watcher.sh"

[ -s "$LOG_FILE" ] && mv -f "$LOG_FILE" "$LOG_FILE.old"

mkdir -p "${RESTORE_SCRIPT%/*}"
cp -f "$MODDIR/restore.sh" "$RESTORE_SCRIPT" && chmod 755 "$RESTORE_SCRIPT"

apply_modules
log_i "$hidden of $total modules hidden"
apply_watcher

(
  exec > /dev/null 2>&1 < /dev/null
  ASH_STANDALONE=1 setsid $BUSYBOX_SH "$MODDIR/compile.sh"
) &
