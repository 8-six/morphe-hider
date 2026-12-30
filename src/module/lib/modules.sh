# KernelSU does not list a module without module.prop, but still runs its scripts.

HIDDEN_PROP=module.prop.hidden

# Prints the packages that have a module from Morphe.
morphe_packages() {
  for dir in "$MODULES"/*-morphe; do
    package=${dir##*/}
    package=${package%-morphe}

    case "$package" in
      *[!A-Za-z0-9._]* | '') continue ;;
    esac

    grep -qx 'author=Morphe' "$(prop_file "$package")" 2> /dev/null && echo "$package"
  done
}

module_dir() {
  echo "$MODULES/$1-morphe"
}

# Morphe writes a new module.prop for each patch, so that one is the newest.
prop_file() {
  dir=$(module_dir "$1")
  [ -s "$dir/module.prop" ] && echo "$dir/module.prop" || echo "$dir/$HIDDEN_PROP"
}

prop_value() {
  sed -n "s/^$2=//p" "$(prop_file "$1")"
}

is_hidden() {
  [ ! -e "$(module_dir "$1")/module.prop" ]
}

# The user can only enable or keep a disabled module in the manager, so it must be in the list.
is_blocked() {
  dir=$(module_dir "$1")
  [ -e "$dir/disable" ] || [ -e "$dir/remove" ]
}

wants_hidden() {
  is_on hide && [ ! -e "$SHOW_DIR/$1" ] && ! is_blocked "$1"
}

hide_module() {
  dir=$(module_dir "$1")
  mv -f "$dir/module.prop" "$dir/$HIDDEN_PROP" && log_i "$1: hidden"
}

show_module() {
  dir=$(module_dir "$1")

  if [ -s "$dir/module.prop" ]; then
    rm -f "${dir:?}/${HIDDEN_PROP:?}"
  else
    mv -f "$dir/$HIDDEN_PROP" "$dir/module.prop" && log_i "$1: back in the list"
  fi
}

# Hides or shows each module, as the options say. Sets $total and $hidden.
apply_modules() {
  total=0
  hidden=0

  for package in $(morphe_packages); do
    total=$((total + 1))

    if wants_hidden "$package"; then
      is_hidden "$package" || hide_module "$package" || log_e "$package: could not hide"
      is_hidden "$package" && hidden=$((hidden + 1))
    elif [ -e "$(module_dir "$package")/$HIDDEN_PROP" ]; then
      show_module "$package" || log_e "$package: could not show"
    fi
  done

  if is_on hide; then
    set_description "$hidden of $total Morphe modules hidden. Action button: show them."
  else
    set_description "Off: $total Morphe modules in the list. Action button: hide them."
  fi
}
