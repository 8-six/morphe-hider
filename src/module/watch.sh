#!/system/bin/sh
# Hides a module again when Morphe writes its module.prop, which it does for each patch.
# inotifyd sleeps until a file changes, so this uses no CPU while it waits.

MODDIR=${0%/*}
SOURCE=watch
. "$MODDIR/lib/common.sh"
. "$MODDIR/lib/modules.sh"
. "$MODDIR/lib/watcher.sh"

MAX_FAILURES=5

echo $$ > "$WATCHER_PID"

# Ends with 0 after a new module or a new module.prop.
wait_change() {
  set -- "$MODULES:ny"
  # Also the folders without module.prop, because Morphe writes that file last.
  for dir in "$MODULES"/*-morphe; do
    [ -d "$dir" ] && set -- "$@" "$dir:y"
  done

  # Morphe can finish a module before inotifyd starts.
  (sleep "${SETTLE_DELAY:-3}" && apply_modules) &

  inotifyd - "$@" 2>> "$LOG_FILE" | {
    seen=1
    while read -r _ _ name; do
      case "$name" in
        module.prop | *-morphe)
          seen=0
          pkill -P $$ inotifyd
          ;;
      esac
    done
    exit $seen
  }
}

log_i "started"
failures=0

while [ "$failures" -lt "$MAX_FAILURES" ]; do
  if wait_change; then
    failures=0
  else
    failures=$((failures + 1))
  fi

  # Morphe still uses the file for a moment after it writes it.
  sleep "${SETTLE_DELAY:-1}"
  apply_modules
done

log_e "stopped: inotifyd failed $MAX_FAILURES times"
