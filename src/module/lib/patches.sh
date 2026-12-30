# Tells if Android opens the patched APK of each app.

NM=$MODULES/nomount/bin/nm

read_patches() {
  rules=$("$NM" rule list 2> /dev/null)
  mounts=$(cat /proc/1/mountinfo 2> /dev/null)
}

app_name() {
  name=$(prop_value "$1" name)
  echo "${name% Morphe}"
}

# nomount, mount or none. The caller must run read_patches before.
patch_state() {
  case "$rules" in
    *"/$1-morphe/$1.apk"*)
      echo nomount
      return
      ;;
  esac

  case "$mounts" in
    *"/$1-morphe/$1.apk "*) echo mount ;;
    *) echo none ;;
  esac
}

# Morphe writes the reason in the log of its module on each boot.
patch_problem() {
  sed -n 's/^Not mounting: //p' "$(module_dir "$1")/log.txt" 2> /dev/null | tail -n 1
}
