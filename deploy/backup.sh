#!/bin/sh
# Saves the accounts once a day to /backups: the last 7 days and the last 4 weeks.
# Run with "once" for a single backup right now. Those are never deleted.
set -eu
umask 077
cd /backups

# Never replaces a good backup by an empty one: without its table, there is nothing to save.
has_accounts() {
  psql -qAtc 'SELECT 1 FROM accounts LIMIT 1' >/dev/null 2>&1
}

# It only becomes a backup once it is complete and can be read back.
write() {
  has_accounts || { echo "There are no accounts in the database. Nothing was saved." >&2; return 1; }
  pg_dump --format=custom --file=unfinished.tmp || return 1
  pg_restore --file=/dev/null unfinished.tmp || return 1
  mv unfinished.tmp "$1"
  echo "Saved $1"
}

save_daily() {
  day="daily-$(date +%F).dump"
  write "$day" || return 1
  week="weekly-$(date +%G-%V).dump"
  # Only there once it is complete: one that was cut off would never be replaced.
  # With "|| return", because this function is called where "set -e" does not count.
  [ -e "$week" ] || { cp "$day" unfinished-week.tmp && mv unfinished-week.tmp "$week"; } || return 1
  # Names sort by date.
  ls -1 daily-*.dump | sort -r | tail -n +8 | xargs -r rm --
  ls -1 weekly-*.dump | sort -r | tail -n +5 | xargs -r rm --
}

if [ "${1:-}" = once ]; then
  write "manual-$(date +%F-%H%M%S).dump"
  exit
fi

# On a new server, the game first has to make its tables.
until has_accounts; do
  sleep 10 &
  wait $!
done

while true; do
  # Also catches up after the computer was switched off.
  if [ ! -e "daily-$(date +%F).dump" ]; then
    save_daily || echo "The backup has failed. Next try in an hour." >&2
  fi
  sleep 3600 &
  wait $!
done
