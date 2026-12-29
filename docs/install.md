# Install

!!! warning "Children outside your own family"
    The game keeps accounts of children. A legal review is needed first (GDPR, COPPA). **It has not been done.** Do not offer the game to children outside your own family without one.

You need Linux on x86-64 or ARM64 with glibc 2.28 or later, such as Debian 10, Ubuntu 20.04, RHEL 8 or anything newer, or Docker on any system. Everything else is included, also the database. Choose one of the four ways. The commands take the right file for your processor; put the version you want in the first line. All versions are under [Releases](@REPOSITORY@/releases).

## Debian and Ubuntu

```bash
VERSION=0.1.0
FILE=@APP_ID@_${VERSION}_$(dpkg --print-architecture).deb
curl -fLO @REPOSITORY@/releases/download/v$VERSION/$FILE
sudo apt install ./$FILE
sudo systemctl enable --now @APP_ID@
```

## Fedora, RHEL, Rocky Linux and the like

```bash
VERSION=0.1.0
FILE=@APP_ID@-$VERSION-1.$(uname -m).rpm
curl -fLO @REPOSITORY@/releases/download/v$VERSION/$FILE
sudo dnf install ./$FILE
sudo systemctl enable --now @APP_ID@
```

The packages are not signed. `dnf` accepts them; `rpm` alone may refuse.

## Any Linux, without installing (tar)

```bash
VERSION=0.1.0
NAME=@APP_ID@-$VERSION-linux-$(uname -m | sed 's/x86_64/x64/; s/aarch64/arm64/')
curl -fLO @REPOSITORY@/releases/download/v$VERSION/$NAME.tar.gz
tar -xzf $NAME.tar.gz
cd $NAME
cp server.env.example server.env   # only for passwords of the database
bin/@APP_ID@
```

It runs until you press Ctrl+C.

## Docker

```bash
mkdir @APP_ID@
cd @APP_ID@
curl -fLO @REPOSITORY@/releases/latest/download/compose.yaml
docker compose up -d
```

## Check the download

Optional, in the folder with the file:

```bash
curl -fLO @REPOSITORY@/releases/download/v$VERSION/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS
```

## Open it

Open http://localhost:8080. At first only this computer can connect: see [Let others play](server.md#let-others-play).
