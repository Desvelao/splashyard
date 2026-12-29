#!/bin/sh
set -e
if [ -d /run/systemd/system ]; then systemctl daemon-reload || true; fi
# The private key of HTTPS must not stay behind unnoticed. "purge" is only said by deb.
if [ "$1" = purge ]; then
  rm -rf /etc/@APP_ID@/tls
  # Not the folder config, if there is something in it: without the password nobody can read the accounts.
  rmdir /etc/@APP_ID@/config /etc/@APP_ID@ 2>/dev/null || true
  if getent group @APP_ID@-tls >/dev/null; then groupdel @APP_ID@-tls || true; fi
fi
if { [ "$1" = remove ] || [ "$1" = 0 ]; } && [ -e /var/lib/@APP_ID@ ]; then
  echo "Accounts and backups stay in /var/lib/@APP_ID@, the settings and the password of the accounts in /etc/@APP_ID@/config"
fi
