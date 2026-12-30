WATCHER_PID=$STATE_DIR/watcher.pid

# Prints the process id if the watcher runs.
watcher_pid() {
  pid=$(cat "$WATCHER_PID" 2> /dev/null)
  [ -n "$pid" ] && grep -q "$MODID/watch.sh" "/proc/$pid/cmdline" 2> /dev/null && echo "$pid"
}

stop_watcher() {
  pid=$(watcher_pid)
  # The watcher leads its own process group.
  [ -z "$pid" ] || kill -- "-$pid" 2> /dev/null
  : > "$WATCHER_PID"
}

# Starts or stops the watcher, as the options say.
apply_watcher() {
  stop_watcher
  is_on hide && is_on watch || return 0

  ASH_STANDALONE=1 setsid $BUSYBOX_SH "$MODDIR/watch.sh" > /dev/null 2>&1 < /dev/null &

  for _ in 1 2 3 4 5 6 7 8 9 10; do
    [ -n "$(watcher_pid)" ] && break
    sleep 0.1
  done
}

watcher_status() {
  if ! is_on hide || ! is_on watch; then
    echo off
  elif [ -n "$(watcher_pid)" ]; then
    echo active
  else
    echo stopped
  fi
}
