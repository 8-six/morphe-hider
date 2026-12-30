# The caller must set MODDIR, and also SOURCE to use the log.

MODID=morphe_hider

MODULES=/data/adb/modules
DATA_DIR=/data/adb/morphe_hider
CONFIG_DIR=$DATA_DIR/config
SHOW_DIR=$DATA_DIR/show
STATE_DIR=$DATA_DIR/state
LOG_DIR=$DATA_DIR/logs
LOG_FILE=$LOG_DIR/hider.log

# Scripts in this folder also run when KernelSU disables the module.
RESTORE_SCRIPT=/data/adb/service.d/morphe_hider.sh

# setsid and nsenter start the sh of Android if they do not get this path.
BUSYBOX=/data/adb/ksu/bin/busybox
[ -x "$BUSYBOX" ] && BUSYBOX_SH="$BUSYBOX sh" || BUSYBOX_SH="sh"

OPTIONS="hide watch optimize"
MAX_LOG_LINES=200

mkdir -p "$CONFIG_DIR" "$SHOW_DIR" "$STATE_DIR" "$LOG_DIR"

log() {
  level=$1
  shift
  echo "$(date '+%m-%d %H:%M:%S') $level/$SOURCE: $*" >> "$LOG_FILE"
}

log_i() { log I "$@"; }
log_e() { log E "$@"; }

default_of() {
  [ "$1" = optimize ] && echo 0 || echo 1
}

# One file per key
is_on() {
  [ "$(cat "$CONFIG_DIR/$1" 2> /dev/null || default_of "$1")" = 1 ]
}

config_set() {
  echo "$2" > "$CONFIG_DIR/$1"
}

# The text that KernelSU shows in the module list.
set_description() {
  KSU_MODULE=$MODID /data/adb/ksud module config set override.description "$1" > /dev/null 2>&1
}
