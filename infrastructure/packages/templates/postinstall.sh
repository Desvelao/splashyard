#!/bin/sh
# deb: "configure" and the former version, if any. rpm: how many versions there are.
set -e
# The user of the service. It stays after removing, because what is kept belongs to it.
if ! getent passwd @APP_ID@ >/dev/null; then
  useradd --system --user-group --no-create-home --home-dir /var/lib/@APP_ID@ --shell /usr/sbin/nologin @APP_ID@
fi
if [ ! -e /var/lib/@APP_ID@ ]; then
  mkdir -p -m 700 /var/lib/@APP_ID@
  chown @APP_ID@:@APP_ID@ /var/lib/@APP_ID@
fi
# The settings, which the panel changes, and the password of the accounts. The first start makes both.
mkdir -p /etc/@APP_ID@/config
chown @APP_ID@:@APP_ID@ /etc/@APP_ID@/config
chmod 750 /etc/@APP_ID@/config
# For the certificate of HTTPS: what root puts there can be read by the service, whose user exists only while it runs.
if ! getent group @APP_ID@-tls >/dev/null; then groupadd --system @APP_ID@-tls; fi
if [ ! -e /etc/@APP_ID@/tls ]; then
  mkdir -p /etc/@APP_ID@/tls
  chgrp @APP_ID@-tls /etc/@APP_ID@/tls
  chmod 2750 /etc/@APP_ID@/tls
fi
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload || true
  # Only if it runs, so after an update.
  systemctl try-restart @APP_ID@.service || true
fi
if [ "$1" = 1 ] || { [ "$1" = configure ] && [ -z "${2:-}" ]; }; then
  echo "@APP_NAME@ is installed. Settings are in /etc/@APP_ID@/config/server.yaml, made at the first start. Then:"
  echo "  systemctl enable --now @APP_ID@"
  echo "and open http://localhost:8080"
fi
