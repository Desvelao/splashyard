#!/bin/sh
# Run by the image of nginx before it starts. Only the web servers named in GATEWAYS may say
# for whom they ask. Anybody else could invent an address for every request, and get around the limits.
set -eu
out=/etc/nginx/gateways.conf
: > "$out"
for one in $(echo "${GATEWAYS:-}" | tr ',' ' '); do
  case $one in
    *[!0-9A-Za-z.:/_-]*) echo "GATEWAYS: \"$one\" is not an address" >&2; exit 1 ;;
  esac
  echo "set_real_ip_from $one;" >> "$out"
done
