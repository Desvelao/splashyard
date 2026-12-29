#!/bin/sh
# Starts the game server. "backup" and "restore" save the accounts and put them back, "version" tells the version.
set -eu
root=$(dirname "$(dirname "$(readlink -f "$0")")")
# Where the file is, seen from where this was called.
file=${2:-}
case $file in '' | /*) ;; *) file=$PWD/$file ;; esac
cd "$root"
command=${1:-start}
case $command in
  start | backup | restore) ;;
  version) exec cat VERSION ;;
  *) echo "Usage: @APP_ID@ [start | version | backup | restore <file>]" >&2; exit 2 ;;
esac
# The later file wins, and what is set already wins over both.
set -- --env-file=defaults.env
settings=${SETTINGS_FILE:-$(sed -n 's/^SETTINGS_FILE=//p' defaults.env)}
if [ -r "$settings" ]; then set -- "$@" --env-file="$settings"
elif [ -e "$settings" ] && [ "$command" != start ]; then echo "Only root may read $settings. Use sudo" >&2; exit 1; fi
exec node/bin/node "$@" dist-server/main.js "$command" ${file:+"$file"}
