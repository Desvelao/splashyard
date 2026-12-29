# HTTPS

Over plain HTTP everything travels unencrypted, passwords too. HTTPS needs a **certificate** for the name or the address under which the game is opened. Choose how to get one:

| Your server | Certificate | deb, rpm, tar | Docker |
|---|---|---|---|
| Has a public name, such as `toys.example.com`, and can be reached from the internet | A public one, which every browser trusts | [Caddy or certbot](#a-public-certificate-for-deb-rpm-and-tar) | [By itself](#docker) |
| Is only in your network | [One you create](#create-a-certificate). Browsers warn until you [trust it](#trust-a-certificate-of-your-own) | [`server.yaml`](#deb-rpm-and-tar) | [`SITE_TLS: tls internal`](#docker) |
| Has a certificate from your company or a provider | That one | [`server.yaml`](#deb-rpm-and-tar) | [Your own files](#docker) |

## deb, rpm and tar

The server does HTTPS itself. Start it once before, so that it makes `server.yaml`.

**1. Put the certificate and its key in place**, as two PEM files. [Create them](#create-a-certificate), or copy those you have:

=== "deb, rpm"

    ```bash
    sudo cp cert.pem key.pem /etc/@APP_ID@/tls/
    sudo chmod 640 /etc/@APP_ID@/tls/cert.pem /etc/@APP_ID@/tls/key.pem
    ```

    The service has no fixed user. It may read what is in this folder and has the group `@APP_ID@-tls`, which files get there by themselves.

=== "tar"

    ```bash
    mkdir -p config/tls
    cp cert.pem key.pem config/tls/
    chmod 600 config/tls/key.pem
    ```

If there are certificates in between, `cert.pem` has to have them too, below your own. The key must not have a password.

**2. Name them in `server.yaml`.** Take away the `#` in front of the section `https` at the end of the file, or add it:

=== "deb, rpm"

    `/etc/@APP_ID@/config/server.yaml`:

    ```yaml
    https:
      enabled: true
      certificate: /etc/@APP_ID@/tls/cert.pem
      key: /etc/@APP_ID@/tls/key.pem
      redirect_port: 80 # leads http:// to https://. May be left out
    ```

=== "tar"

    `config/server.yaml`. Paths that do not begin with `/` begin at its folder:

    ```yaml
    https:
      enabled: true
      certificate: tls/cert.pem
      key: tls/key.pem
    ```

**3. Say who can connect and where**, in the same `server.yaml`:

=== "deb, rpm"

    ```yaml
    server:
      host: 0.0.0.0
      port: 443
    ```

=== "tar"

    Ports below 1024 usually need root, so keep 8080:

    ```yaml
    server:
      host: 0.0.0.0
      port: 8080
    ```

**4. Restart**, and open `https://toys.example.com`, or `https://toys.example.com:8080` with the port:

=== "deb, rpm"

    ```bash
    sudo systemctl restart @APP_ID@
    ```

=== "tar"

    Press Ctrl+C, then:

    ```bash
    bin/@APP_ID@
    ```

If a firewall runs, open the ports, for example `sudo ufw allow 80,443/tcp` or `sudo firewall-cmd --permanent --add-service=http --add-service=https && sudo firewall-cmd --reload`.

If something is wrong with the certificate, or `server.yaml` has a mistake while HTTPS may be on, the server **does not start** and says why, rather than going on unencrypted. The section cannot be changed in the [panel](administration.md), because a mistake there would lock out everybody. The panel gets HTTPS with the same certificate.

**Renew a certificate** by replacing the two files. The server takes them within a minute, without a restart and without ending matches.

## Create a certificate

Needs `openssl`. Put every name and address under which the game is opened into `subjectAltName`; browsers look only there:

=== "deb, rpm"

    ```bash
    sudo openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
      -keyout /etc/@APP_ID@/tls/key.pem -out /etc/@APP_ID@/tls/cert.pem \
      -subj "/CN=toys.home.arpa" \
      -addext "subjectAltName=DNS:toys.home.arpa,IP:192.168.1.20"
    sudo chmod 640 /etc/@APP_ID@/tls/key.pem /etc/@APP_ID@/tls/cert.pem
    ```

=== "tar"

    ```bash
    mkdir -p config/tls
    openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
      -keyout config/tls/key.pem -out config/tls/cert.pem \
      -subj "/CN=toys.home.arpa" \
      -addext "subjectAltName=DNS:toys.home.arpa,IP:192.168.1.20"
    ```

=== "Docker"

    In the folder with `compose.yaml`. Only needed if you do not want `SITE_TLS: tls internal`:

    ```bash
    mkdir -p tls
    openssl req -x509 -newkey rsa:2048 -nodes -days 825 \
      -keyout tls/key.pem -out tls/cert.pem \
      -subj "/CN=toys.home.arpa" \
      -addext "subjectAltName=DNS:toys.home.arpa,IP:192.168.1.20"
    ```

`hostname -I` tells the addresses of the computer. A name such as `toys.home.arpa` has to lead to it on every computer that plays, through your router, a name server or the file `hosts`. The certificate is valid for 825 days; then create a new one the same way.

### Trust a certificate of your own

Browsers show a warning for a certificate that no public authority has signed. Everybody can go on past it, but then nobody would notice a stranger's certificate either. Better, give `cert.pem` to the players, **never `key.pem`**, to import it:

| System | How |
|---|---|
| Windows | Open the file, **Install Certificate**, **Local Machine**, **Trusted Root Certification Authorities** |
| macOS | Open it in Keychain Access, then set **Trust** to **Always Trust** |
| Debian, Ubuntu | `sudo cp cert.pem /usr/local/share/ca-certificates/@APP_ID@.crt && sudo update-ca-certificates` |
| Fedora, RHEL | `sudo cp cert.pem /etc/pki/ca-trust/source/anchors/@APP_ID@.pem && sudo update-ca-trust` |
| Firefox, and Chrome on Linux | They have a list of their own: search for **certificates** in the settings of the browser and import it as an authority |

Whoever has the key could pretend to be other websites to those who trust the certificate, so keep it on the server.

## A public certificate for deb, rpm and tar

Both ways need a name that leads to your server, and port 80 reachable from the internet.

**Caddy** in front of the game gets the certificate and renews it by itself. [Install it](https://caddyserver.com/docs/install), and make this the whole `/etc/caddy/Caddyfile`:

```
toys.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

Then `sudo systemctl reload caddy`. Leave the section `https` out of `server.yaml`, keep `server.host: 127.0.0.1` and `server.port: 8080`, and set `server.gateways: [127.0.0.1]`, so that the server knows about the encryption and the limits go by the address of each player. For other web servers see [the examples](server.md#behind-a-web-server-of-your-own).

**certbot**, if you want no web server in front (deb and rpm). Leave out `redirect_port`, because certbot needs port 80 for itself. Make the file `/etc/letsencrypt/renewal-hooks/deploy/@APP_ID@`, which hands over every new certificate:

```bash
#!/bin/sh
set -e
install -m 640 -g @APP_ID@-tls "$RENEWED_LINEAGE/privkey.pem" /etc/@APP_ID@/tls/key.pem
install -m 640 -g @APP_ID@-tls "$RENEWED_LINEAGE/fullchain.pem" /etc/@APP_ID@/tls/cert.pem
```

Then get the first one, and go on with [step 2](#deb-rpm-and-tar):

```bash
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/@APP_ID@
sudo certbot certonly --standalone -d toys.example.com
# Only if /etc/@APP_ID@/tls is still empty, because older versions of certbot run the hook only for renewals:
sudo env RENEWED_LINEAGE=/etc/letsencrypt/live/toys.example.com /etc/letsencrypt/renewal-hooks/deploy/@APP_ID@
```

## Docker

`compose.yaml` has Caddy with it, which is off at first. It needs Docker Compose 2.24.4 or later (`docker compose version`). Put this into `compose.override.yaml` beside `compose.yaml`:

=== "Public name"

    ```yaml
    services:
      https:
        profiles: !reset []
        environment:
          SITE_ADDRESS: toys.example.com
    ```

    The certificate comes from a public authority and is renewed by itself. The name has to lead to this computer, and ports 80 and 443 have to be reachable from the internet.

=== "Only in your network"

    ```yaml
    services:
      https:
        profiles: !reset []
        environment:
          SITE_ADDRESS: toys.home.arpa
          SITE_TLS: tls internal
    ```

    `SITE_ADDRESS` may also be an address such as `192.168.1.20`. Caddy makes the certificate and renews it. This gets the file to [trust](#trust-a-certificate-of-your-own), which is valid for ten years:

    ```bash
    docker compose cp https:/data/caddy/pki/authorities/local/root.crt ./cert.pem
    ```

=== "Your own files"

    Put `cert.pem` and `key.pem` into the folder `tls` beside `compose.yaml`:

    ```yaml
    services:
      https:
        profiles: !reset []
        environment:
          SITE_ADDRESS: toys.example.com
          SITE_TLS: tls /tls/cert.pem /tls/key.pem
    ```

    After replacing the files, run `docker compose restart https`. Matches go on after a short interruption.

Then `docker compose up -d`, and open `https://` and the name. Plain HTTP leads there.

- Everybody who can reach the computer can connect to ports 80 and 443 then. Ports of your own, such as `"127.0.0.1:443:443"`, in the same file with `ports: !override`, prevent that. Leave the ports of `game` as they are: port 8080 has no encryption.
- A public certificate needs the usual ports, and plain HTTP leads to the usual one.
- Leave the section `https` in `server.yaml` off: here Caddy does it.

The setup [from the sources](from-sources.md#https) uses the same `SITE_ADDRESS` and `SITE_TLS`.

## Check it

```bash
curl -I https://toys.example.com                     # a public certificate
curl -I --cacert cert.pem https://toys.home.arpa         # one of your own
openssl s_client -connect toys.home.arpa:443 -servername toys.home.arpa </dev/null | openssl x509 -noout -subject -dates -ext subjectAltName
```

| Problem | What to do |
|---|---|
| "may not be read by the server" | `sudo chmod 640` both files. `ls -l` in the folder has to show the group `@APP_ID@-tls`, else `sudo chgrp @APP_ID@-tls` them |
| "does not belong to the certificate" | The two files are not a pair. Create or copy both again |
| "has an unknown setting", "https needs a certificate and a key" | Correct what it names in `server.yaml` |
| "EACCES" or "permission denied" for port 443 or 80 | tar: use a port from 1024 on |
| "EADDRINUSE" | Another program, often a web server, has the port |
| The browser warns about the certificate | It is one of your own: [trust it](#trust-a-certificate-of-your-own). Or the name in the address bar is not in `subjectAltName` |
| `http://` does not answer | Set `redirect_port`. On the port of HTTPS itself only `https://` works |
| Docker: no public certificate | `docker compose logs https` tells why, mostly that the name does not lead here or port 80 is closed |
