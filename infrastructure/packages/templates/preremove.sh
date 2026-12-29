#!/bin/sh
# Not for updates: deb says "upgrade" then, rpm 1.
set -e
if [ "$1" = remove ] || [ "$1" = 0 ]; then
  if [ -d /run/systemd/system ]; then systemctl disable --now @APP_ID@.service || true; fi
fi
