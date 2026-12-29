#!/bin/sh
# Installs one of the files in a clean system and tries it. Runs inside of a container: see test-install.sh.
set -eu
id=$1 kind=$2
base=http://127.0.0.1:8080
begin() {
  "$run" > /tmp/log 2>&1 &
  server=$!
}
end() { kill "$server"; wait "$server" || true; }
check() { "$node" /source/infrastructure/packages/check.mjs "$base" "$@" || { cat /tmp/log; exit 1; }; }
install() {
  case $kind in
    deb) dpkg -i /release/"$id"_*_amd64.deb ;;
    rpm) if rpm -q "$id" >/dev/null 2>&1; then dnf -y -q reinstall /release/"$id"-*.x86_64.rpm; else dnf -y -q install /release/"$id"-*.x86_64.rpm; fi ;;
    tar) mkdir -p /opt/game && tar -xzf /release/"$id"-*-linux-x64.tar.gz -C /opt/game --strip-components=1 ;;
  esac > /tmp/install 2>&1 || { cat /tmp/install; exit 1; }
}

install
if [ "$kind" = tar ]; then
  data=/opt/game/data config=/opt/game/config settings=/opt/game/server.env run=/opt/game/bin/$id node=/opt/game/node/bin/node
  cp /opt/game/server.env.example "$settings"
else
  data=/var/lib/$id config=/etc/$id/config settings=/etc/$id/server.env run=/usr/bin/$id node=/usr/lib/$id/node/bin/node
  [ "$(stat -c '%a %U' "$settings")" = '600 root' ]
  [ -f "/usr/lib/systemd/system/$id.service" ]
  # The service writes its own folder, and nothing beside it.
  [ "$(stat -c '%a %U %G' "$config")" = "750 $id $id" ]
  [ "$(stat -c '%a %U' "$data")" = "700 $id" ]
  # Some clean systems come without it.
  command -v runuser >/dev/null || dnf -y -q install util-linux >/dev/null
  runuser -u "$id" -- sh -c "[ ! -w /etc/$id ] && [ ! -r '$settings' ] && [ -w '$config' ]"
  # Started as that user, as systemd does, it makes the settings and the password itself.
  # From a folder that the user can enter.
  cd /
  runuser -u "$id" -- "$run" > /tmp/log 2>&1 &
  server=$!
  # Up to a minute: all systems are tried at once.
  for _ in $(seq 60); do grep -q ready /tmp/log && break; sleep 1; done
  grep -q ready /tmp/log || { cat /tmp/log; exit 1; }
  [ "$(stat -c '%a %U' "$config/server.yaml")" = "600 $id" ]
  [ "$(stat -c '%a %U' "$config/database.password")" = "600 $id" ]
  end
  echo "  its own user can write the settings and the password, and not server.env"
fi
"$run" version
[ -s "$(dirname "$node")/../../LICENSE" ]
begin
check
# While it runs.
"$run" backup
[ "$(stat -c %a "$data"/backups/manual-*.sqlite)" = 600 ]
[ "$(stat -c %a "$data/accounts.sqlite")" = 600 ]
# Also if root has made it for the service, which has another user.
sleep 1
rm -r "$data/backups"
chown -R 1234:1234 "$data"
"$run" backup
[ "$(stat -c %u "$data/backups" "$data"/backups/manual-*.sqlite | sort -u)" = 1234 ]
chown -R 0:0 "$data"
[ "$(stat -c %a "$config/server.yaml")" = 600 ]
[ "$(stat -c %a "$config/database.password")" = 600 ]
for file in "$data"/accounts.sqlite "$data"/backups/manual-*.sqlite; do
  if grep -q "CREATE TABLE" "$file"; then echo "$file is not encrypted"; exit 1; fi
done
if "$run" restore "$(ls "$data"/backups/manual-*.sqlite)" 2> /tmp/refused; then echo "It restores while the server runs"; exit 1; fi
grep -q "Stop it first" /tmp/refused
end
echo '# by hand' >> "$config/server.yaml"
echo '# by hand' >> "$settings"

install
grep -q 'by hand' "$settings"
begin
check known
end

# Brought back as docs/database.md says. Seen from the folder in which it was called.
mv "$data/accounts.sqlite" /tmp/lost
rm -f "$data"/accounts.sqlite-*
cp "$data"/backups/manual-*.sqlite /tmp/copy.sqlite
cd /tmp && "$run" restore copy.sqlite
# Another password, in place of the one that the server has made.
sed -i 's/^DATABASE_PASSWORD=.*/DATABASE_PASSWORD="a new one"/' "$settings"
begin
check known
[ ! -e "$config/database.password" ]
[ "$(stat -c %a "$config/database.password.before")" = 600 ]
end
sed -i 's/^DATABASE_PASSWORD=.*/DATABASE_PASSWORD=wrong/' "$settings"
if "$run" > /tmp/log 2>&1; then echo "It starts with a wrong password"; exit 1; fi
grep -q 'accounts.sqlite is wrong' /tmp/log
sed -i 's/^DATABASE_PASSWORD=.*/DATABASE_PASSWORD="a new one"/' "$settings"
echo "  the accounts can be restored, and get another password"

# HTTPS, as docs/https.md says.
if [ "$kind" = tar ]; then
  tls=$config/tls names=tls
  mkdir "$tls"
else
  tls=/etc/$id/tls names=$tls
  [ "$(stat -c '%a %G' "$tls")" = "2750 $id-tls" ]
fi
cp /tls/cert.pem /tls/key.pem "$tls/"
[ "$kind" = tar ] || [ "$(stat -c %G "$tls/key.pem")" = "$id-tls" ]
cat >> "$config/server.yaml" <<END
https:
  enabled: true
  certificate: $names/cert.pem
  key: $names/key.pem
  redirect_port: 8082
admin:
  email: check@example.com
  password: only for a check
END
export NODE_EXTRA_CA_CERTS=/tls/cert.pem
base=https://localhost:8080
begin
check known
"$node" -e 'fetch("http://localhost:8082/x", { redirect: "manual" }).then((r) => process.exit(r.headers.get("location") === "https://localhost:8080/x" ? 0 : 1))'
echo "  http leads to https"
"$node" -e '
const sign = () => fetch("https://localhost:8081/admin-api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "check@example.com", password: "only for a check" }) });
const until = Date.now() + 15000;
const go = () => sign().then((r) => { if (!r.ok || !/; Secure/i.test(r.headers.get("set-cookie"))) throw new Error(r.status); process.exit(0); }).catch((e) => Date.now() > until ? (console.log(e), process.exit(1)) : setTimeout(go, 250));
go();' || { cat /tmp/log; exit 1; }
echo "  the panel has https too"
end
rm "$tls/key.pem"
if "$run" > /tmp/log 2>&1; then echo "It starts without the key"; exit 1; fi
grep -q 'key.pem is not there' /tmp/log
echo "  it does not start without the key"
case $kind in
  deb) dpkg -r "$id" ;;
  rpm) rpm -e "$id" ;;
  tar) exit 0 ;;
esac > /tmp/remove 2>&1 || { cat /tmp/remove; exit 1; }
[ ! -e "$run" ] && [ ! -e "/usr/lib/$id" ]
grep -q 'by hand' "$config/server.yaml"
[ -s "$data/accounts.sqlite" ]
echo "  removing it keeps the accounts"
[ "$kind" = deb ] || exit 0
[ -f "$tls/cert.pem" ]
dpkg -P "$id" > /tmp/remove 2>&1 || { cat /tmp/remove; exit 1; }
[ ! -e "$tls" ] && ! getent group "$id-tls" > /dev/null
[ -s "$data/accounts.sqlite" ]
# Without them the accounts could not be read.
[ -s "$config/server.yaml" ] && [ -s "$config/database.password.before" ]
echo "  purging it takes the key and the group"
