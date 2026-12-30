# People share this output: never print accounts or serial numbers.

package_version() {
  dumpsys package "$1" 2> /dev/null | sed -n 's/^ *versionName=//p' | head -n 1
}

nomount_status() {
  if [ ! -f "$MODULES/nomount/module.prop" ]; then
    echo "not installed"
  elif [ -e "$MODULES/nomount/disable" ]; then
    echo "disabled"
  elif driver=$("$NM" version 2> /dev/null); then
    echo "active, driver ${driver%% *}"
  else
    echo "not supported by the kernel"
  fi
}

device_info() {
  echo "morphe.version=$(package_version app.morphe.manager)"
  echo "morphe.nomount=$(nomount_status)"

  echo "device.model=$(getprop ro.product.vendor.model)"
  echo "device.android=$(getprop ro.build.version.release)"
  echo "device.root=$(/data/adb/ksud --version 2> /dev/null | sed 's/^ksud //')"
  echo "device.kernel=$(uname -r)"
}
