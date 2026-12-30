# Tells if Android opens the patched APK of each app, and changes it until the next boot.

NM=$MODULES/nomount/bin/nm

# Morphe adds its rules for all apps except system_server.
RULE_SCOPE="--uid-range all --uid-excluded 1000-1000"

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

# Prints the paths where Android opens the patched APK, one per line.
patched_paths() {
  apk=/$1-morphe/$1.apk
  echo "$rules" | grep -F "$apk" | sed 's/ -> .*//'
  echo "$mounts" | grep -F "$apk " | cut -d' ' -f5
}

# Morphe writes the reason in the log of its module on each boot.
patch_problem() {
  sed -n 's/^Not mounting: //p' "$(module_dir "$1")/log.txt" 2> /dev/null | tail -n 1
}

# Runs a script of Morphe in the mounts of init, as KernelSU does at boot.
run_morphe_script() {
  ASH_STANDALONE=1 nsenter -t 1 -m -- $BUSYBOX_SH "$@" > /dev/null 2>&1 < /dev/null
}

# Runs the boot script of Morphe again. With a mount, the script stays active, so wait for its log.
patch_app() {
  dir=$(module_dir "$1")
  : > "$dir/log.txt"
  # The manager waits until all processes close the output. Only exec closes it in the subshell too.
  (
    exec > /dev/null 2>&1 < /dev/null
    run_morphe_script "$dir/service.sh"
  ) &

  for _ in $(seq "${PATCH_TIMEOUT:-60}"); do
    grep -qE '^(Redirected with NoMount|Watching for framework restarts|Not mounting: )' "$dir/log.txt" && break
    sleep 0.5
  done

  am force-stop "$1"
  read_patches
  [ "$(patch_state "$1")" != none ]
}

# Lets Android open the original APK until the next boot.
unpatch_app() {
  script=$(module_dir "$1")/service.sh
  # An older script does not know "stop" and would mount the app again.
  grep -q watch_framework_restarts "$script" 2> /dev/null && run_morphe_script "$script" stop

  read_patches
  for path in $(patched_paths "$1" | sort -u); do
    "$NM" rule del $RULE_SCOPE "$path" > /dev/null 2>&1
    "$NM" rule del "$path" > /dev/null 2>&1

    for pid in 1 $(pidof zygote64) $(pidof zygote); do
      # An app can have more than one mount. The limit prevents an endless loop.
      for _ in 1 2 3 4 5; do
        grep -qF " $path " "/proc/$pid/mountinfo" || break
        nsenter -t "$pid" -m -- umount -l "$path" 2> /dev/null || break
      done
    done
  done

  am force-stop "$1"
  read_patches
  [ "$(patch_state "$1")" = none ]
}
