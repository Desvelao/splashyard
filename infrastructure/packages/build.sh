#!/bin/bash
# Makes the tar, deb and rpm files. Runs in the stage "packager" of the Dockerfile.
#   build.sh <folder with the program> <compiled packages for each processor> <rendered templates> <target>
set -euo pipefail
program=$1 native=$2 rendered=$3 target=$4
here=$(dirname "$0")
# shellcheck source=/dev/null
. "$here/node.env"
# shellcheck source=/dev/null
. "$rendered/app.env"
mkdir -p "$target"

one() {
  local arch=$1 packages=$2 work=/tmp/$1 sum=NODE_SHA256_$1
  local node=node-v$NODE_VERSION-linux-$arch
  mkdir -p "$work/files/bin" "$work/files/node/bin"
  curl -fsSL --retry 3 -o "$work/node.tar.xz" "https://nodejs.org/dist/v$NODE_VERSION/$node.tar.xz"
  echo "${!sum}  $work/node.tar.xz" | sha256sum -c - >/dev/null
  tar -xJf "$work/node.tar.xz" -C "$work" "$node/bin/node" "$node/LICENSE"

  local files=$work/files
  cp -r "$program/." "$native/$packages/." "$files/"
  [ "$(find "$files" -name '*.node' | wc -l)" = 1 ]
  install -m 755 "$work/$node/bin/node" "$files/node/bin/node"
  install -m 644 "$work/$node/LICENSE" "$files/node/LICENSE"
  install -m 755 "$rendered/launcher.sh" "$files/bin/$APP_ID"
  install -m 644 "$rendered/THIRD-PARTY-LICENSES.txt" "$rendered/LICENSE" "$files/"
  echo "$VERSION" > "$files/VERSION"
  chmod -R u=rwX,go=rX "$files"

  install -m 644 "$rendered/defaults-system.env" "$files/defaults.env"
  # nfpm itself fills in variables only in some places.
  sed -e "s|\${ARCH}|$packages|; s|\${FILES}|$files|; s|\${RENDERED}|$rendered|" "$rendered/nfpm.yaml" > "$work/nfpm.yaml"
  for format in deb rpm; do
    nfpm package --config "$work/nfpm.yaml" --packager "$format" --target "$target/"
  done

  install -m 644 "$rendered/defaults-tar.env" "$files/defaults.env"
  install -m 644 "$rendered/server.env" "$files/server.env.example"
  install -m 644 "$rendered/install.md" "$files/"
  local name=$APP_ID-$VERSION-linux-$arch
  mv "$files" "$work/$name"
  tar -C "$work" --owner=0 --group=0 --sort=name -czf "$target/$name.tar.gz" "$name"
}
one x64 amd64 &
first=$!
one arm64 arm64
wait "$first"
cp "$rendered/compose.yaml" "$target/compose.yaml"
cd "$target"
sha256sum -- * > SHA256SUMS
