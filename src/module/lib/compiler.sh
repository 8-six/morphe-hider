# Tells if Android has compiled the code of each app, and compiles it.
#
# Compiled code is only valid for one APK. After a patch or its removal, Android opens a different
# APK, so the app can be slow until Android compiles it again.

COMPILER_DIR=$STATE_DIR/compiler
mkdir -p "$COMPILER_DIR"

# Sets $filter, $reason and $code_file from ART.
read_compiler() {
  dump=$(pm art dump "$1" 2> /dev/null | grep -A1 'primary-abi' | head -n 2)
  filter=$(echo "$dump" | sed -n 's/.*\[status=\([^]]*\)\].*/\1/p')
  reason=$(echo "$dump" | sed -n 's/.*\[reason=\([^]]*\)\].*/\1/p')
  code_file=$(echo "$dump" | sed -n 's/.*\[location is \(.*\)\].*/\1/p')
}

# Uses $filter. The other filters, for example verify, have no compiled code.
is_compiled() {
  case "$filter" in
    speed* | everything*) return 0 ;;
    *) return 1 ;;
  esac
}

code_size() {
  case "$code_file" in
    /*.odex) stat -c %s "${code_file%.odex}".* 2> /dev/null | awk '{ sum += $1 } END { print sum + 0 }' ;;
    *) echo 0 ;;
  esac
}

is_compiling() {
  pid=$(cat "$COMPILER_DIR/$1.pid" 2> /dev/null)
  [ -n "$pid" ] && grep -q "$MODID/compile.sh" "/proc/$pid/cmdline" 2> /dev/null
}

# Compiles the apps one after the other. Continues after the manager closes.
start_compiler() {
  packages=''
  for package in "$@"; do
    is_compiling "$package" || packages="$packages $package"
  done
  [ -n "$packages" ] || return 0

  (
    exec > /dev/null 2>&1 < /dev/null
    ASH_STANDALONE=1 setsid $BUSYBOX_SH "$MODDIR/compile.sh" $packages
  ) &

  for _ in 1 2 3 4 5 6 7 8 9 10; do
    is_compiling "${packages##* }" && break
    sleep 0.1
  done
}

compile_all() {
  slow=''
  for app in $(morphe_packages); do
    read_compiler "$app"
    [ -z "$filter" ] || is_compiled || slow="$slow $app"
  done
  start_compiler $slow
}

compile_after_boot() {
  touch "$COMPILER_DIR/$1.later"
}
