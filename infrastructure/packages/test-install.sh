#!/bin/bash
# Tries the packages in clean containers, all at once: infrastructure/packages/test-install.sh [folder]
set -euo pipefail
cd "$(dirname "$0")/../.."
release=$(realpath "${1:-release}")
id=$(sed -n 's/^ *"id": "\(.*\)",$/\1/p' app.json)
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
# As docs/https.md says. Made here, because the clean systems have no openssl.
mkdir "$logs/tls"
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -keyout "$logs/tls/key.pem" -out "$logs/tls/cert.pem" \
  -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2> /dev/null
systems=("debian:12 deb" "ubuntu:24.04 deb" "rockylinux:8 rpm" "fedora:latest rpm" "debian:12 tar")
pids=()
for index in "${!systems[@]}"; do
  read -r image kind <<< "${systems[$index]}"
  docker run --rm --init -v "$release:/release:ro" -v "$PWD/infrastructure/packages:/source/infrastructure/packages:ro" \
    -v "$PWD/app.json:/source/app.json:ro" -v "$PWD/src/net:/source/src/net:ro" -v "$logs/tls:/tls:ro" \
    "$image" sh /source/infrastructure/packages/test-in-container.sh "$id" "$kind" > "$logs/$index" 2>&1 &
  pids+=($!)
done
failed=0
for index in "${!systems[@]}"; do
  if wait "${pids[$index]}"; then echo "${systems[$index]}: fine"; else failed=1; echo "${systems[$index]}: FAILED"; fi
  cat "$logs/$index"
done
exit "$failed"
