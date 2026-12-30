#!/system/bin/sh
# Compiles apps: compile.sh <package>... Without a package, compiles the apps that need it after a boot.

MODDIR=${0%/*}
SOURCE=compile
. "$MODDIR/lib/common.sh"
. "$MODDIR/lib/modules.sh"
. "$MODDIR/lib/patches.sh"
. "$MODDIR/lib/compiler.sh"

compile() {
  start=$(date +%s)

  # Android skips the work if the app already has this code. The data and the profile stay.
  result=$(pm compile -m speed --primary-dex "$1" 2>&1 | tail -n 1)
  if [ "$result" = Success ]; then
    log_i "$1: optimized in $(($(date +%s) - start)) s"
  else
    log_e "$1: could not optimize: $result"
  fi
}

# An app with this process in its file shows as busy, also while it waits for the apps before it.
compile_apps() {
  for package in "$@"; do
    echo $$ > "$COMPILER_DIR/$package.pid"
  done
  for package in "$@"; do
    compile "$package"
    : > "$COMPILER_DIR/$package.pid"
  done
}

if [ $# -gt 0 ]; then
  compile_apps "$@"
  exit
fi

until [ "$(getprop sys.boot_completed)" = 1 ]; do
  sleep 3
done
# Morphe patches the apps after the boot, and other apps start at the same time.
sleep "${COMPILE_DELAY:-120}"

read_patches
slow=''
for package in $(morphe_packages); do
  later=$COMPILER_DIR/$package.later
  is_on optimize || [ -e "$later" ] || continue
  [ "$(patch_state "$package")" != none ] || continue

  read_compiler "$package"
  is_compiled || slow="$slow $package"
  rm -f "${COMPILER_DIR:?}/${package:?}.later"
done

compile_apps $slow
