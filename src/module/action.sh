#!/system/bin/sh

MODDIR=${0%/*}
. "$MODDIR/lib/common.sh"

is_on hide && value=0 || value=1
status=$(sh "$MODDIR/cli.sh" set hide "$value") || exit 1

if [ "$value" = 1 ]; then
  echo "Morphe modules hidden: $(echo "$status" | grep -c '^hidden\..*=1$')"
else
  echo "Morphe modules back in the list: $(echo "$status" | grep -c '^app=')"
fi

echo "Refresh the module list to see the change."
