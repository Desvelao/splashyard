# Settings of the server

There are two files. Both count after a restart.

| | Secrets (and with Docker, addresses and ports) | Everything else |
|---|---|---|
| deb, rpm | `/etc/@APP_ID@/server.env` | `/etc/@APP_ID@/config/server.yaml` |
| tar | `server.env` | `config/server.yaml` |
| Docker | `.env` and `compose.override.yaml` beside `compose.yaml`; make them yourself | `/data/config/server.yaml` in the container, see [below](#change-serveryaml-with-docker) |

The first start makes `server.yaml`. With deb and rpm it belongs to the user `@APP_ID@`, which the panel writes it as: a file copied there as root needs `sudo chown @APP_ID@: <file>`. Restart with `sudo systemctl restart @APP_ID@`, with Ctrl+C and `bin/@APP_ID@`, or with `docker compose up -d` after a change in `.env` or `compose.override.yaml` and `docker compose restart game` after one in `server.yaml`.

If you run the game [from the sources](from-sources.md), its page tells where the files are.

## Let others play

!!! warning
    Without [HTTPS](https.md), passwords can be read on the way. That is acceptable at most in your own home network.

=== "deb, rpm, tar"

    In `server.yaml`, with the address of this computer, or `0.0.0.0` for all of its addresses:

    ```yaml
    server:
      host: 192.168.1.20
    ```

=== "Docker"

    In `compose.override.yaml`, which needs Docker Compose 2.24.4 or later:

    ```yaml
    services:
      game:
        ports: !override
          - "192.168.1.20:8080:8080"
          - "127.0.0.1:8081:8081"
    ```

After a restart, others open `http://192.168.1.20:8080`. `hostname -I` tells the addresses of the computer. If a firewall runs, open the port, for example `sudo ufw allow 8080/tcp`.

On the internet, also set `signup: closed` as soon as everybody has an account, and think about whether `guests: all` is what you want.

## server.yaml

The first value is the default, also if the file or a line is missing. The server does not start with a misspelled setting. Changes by hand need a restart; changes in the [panel](administration.md) do not.

| Setting | Values | Meaning |
|---|---|---|
| `server.host`, `server.port` | `127.0.0.1`, `8080` | Where the game can be reached. Not with Docker |
| `server.time_zone` | such as `Europe/Madrid`; that of the computer, with Docker UTC | Decides when a new day begins, for the playing time and the backups |
| `server.gateways` | a list, none | Addresses or names of web servers in front, see [below](#behind-a-web-server-of-your-own) |
| `admin.host`, `admin.port` | `127.0.0.1`, `8081` | Where the panel can be reached. Not with Docker |
| `accounts.types` | `[family, regular]`, or only one of them | Which new accounts are allowed. **Family:** managed by parents, with a PIN, up to six players and limits. **Regular:** one player, without a PIN and without limits. Existing accounts of the other type go on working |
| `accounts.signup` | `open`, `closed` | Whether everybody can create an account, or only the administrator |
| `accounts.parental_controls` | `true`, `false` | The PIN, and the limits for playing together and playing time |
| `guests` | `all`, `alone`, `none` | What people can do without an account: play alone and together, only alone, or nothing |
| `progression.enabled` | `true`, `false` | Whether matches bring points, levels and stickers. Switched off, nothing is deleted, and playing time is still counted |
| `progression.lock_items` | `false`, `true` | Whether some hats, things for the back and extras have to be earned. Otherwise everybody can choose everything. Has no effect without progression |
| `custom_names` | `false`, `true` | Whether players can type their own name (2 to 16 letters, numbers, spaces, `-`, `'` and `_`). Others in a room see it, and there is no filter for words. Switched off again, typed names are kept but not shown |
| `metrics.enabled` | `false`, `true` | Totals for Prometheus, see [below](#metrics-for-prometheus) |
| `metrics.token` | none, or 16 to 200 characters | Sent as a bearer token to read the metrics |
| `weapons.own_choice` | `true`, `false` | Whether players may also choose single weapons for a match, besides the presets |
| `weapons.presets` | see the file | 1 to 12 presets of weapons, each with a `name` and `weapons`: `all`, or a list. The first one is used until somebody chooses |
| `admin.email`, `admin.password` | none | Switch the [panel](administration.md) on |
| `admin.https` | `false`, `true` | The panel is only reached through HTTPS. Not needed if the section `https` is on |
| `https` | off | The server encrypts connections itself: see [HTTPS](https.md) |

The panel replaces the file when it saves, so the server must be able to write into its folder.

### Change server.yaml with Docker

```bash
docker compose cp game:/data/config/server.yaml .
# Change it, then put it back. In this way it stays readable for the server only.
docker compose exec -T game sh -c 'cat > /data/config/server.yaml' < server.yaml
docker compose restart game
rm server.yaml # it contains the password of the panel
```

## server.env and .env

Only secrets: `server.env` for deb, rpm and tar, `.env` beside `compose.yaml` for Docker.

| Variable | Meaning |
|---|---|
| `DATABASE_PASSWORD`, `DATABASE_PASSWORD_BEFORE` | [The password](database.md#the-password) of the file with the accounts, and the one from before to change it. Without it the server makes one |
| `DATABASE_URL` | [PostgreSQL](database.md#postgresql) instead of the file |

An environment variable counts more than `server.yaml`, for those who start the server in their own way: `HOST`, `PORT`, `ADMIN_HOST`, `ADMIN_PORT`, `TZ` and `GATEWAYS`, which is added to `server.gateways`.

## Change the ports of Docker

The addresses and ports are in `compose.yaml`: `127.0.0.1:8080` for the game and `127.0.0.1:8081` for the panel. Do not change that file, which an update replaces, but put your `ports` into `compose.override.yaml` as above.

## Behind a web server of your own

The web server must pass on the original `Host`, `X-Forwarded-Proto`, `X-Forwarded-For` and WebSocket connections. Name the address from which it connects, such as `127.0.0.1`, in `server.gateways` of `server.yaml`. Only then the server believes these headers. Without it, sign-in cookies are not marked as only for HTTPS, and all players share one limit for requests.

One address may also open or enter rooms, and try passwords or PINs, only once a second after the first dozen. This needs `server.gateways`, or everybody behind your web server counts as one.

=== "Caddy"

    ```
    toys.example.com {
    	reverse_proxy 127.0.0.1:8080
    }
    ```

=== "nginx"

    ```nginx
    map $http_upgrade $connection_header { default upgrade; '' close; }
    server {
      listen 443 ssl;
      server_name toys.example.com;
      # ssl_certificate ...
      location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_header;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 1h;
      }
    }
    ```

=== "Traefik"

    Nothing special: a router for the name and a service with `http://...:8080`.

With Docker and a web server on the computer itself, the connection comes from the gateway of the Docker network. `docker network inspect @APP_ID@_default` tells its address.

## Installing the game, and playing offline

Browsers allow this only on addresses they trust. Nothing has to be switched on.

| Address | Result |
|---|---|
| A real domain with HTTPS | Can be installed, and playing alone works offline |
| `http://localhost` | The same, on this computer |
| A home name or address with the [certificate of your own](https.md#trust-a-certificate-of-your-own) | Only on devices that trust the certificate. Not tried on real devices yet |
| `http://192.168.1.20:8080` | A normal website; everything else works |

After an update, players get the new version the next time they open the game with a connection. A proxy in front must not store `/` or `/sw.js` for longer than their `Cache-Control` says.

## What the settings cannot do

- With `guests: all`, the default, a child can sign out to avoid all parental controls. With `alone`, a child can still play alone that way, without a time limit. Only `none` prevents both.
- With HTTPS, the game can also be played alone without a connection. The server cannot check anything then, so `guests: none` and the daily playing time do not apply. Such matches bring no points.
- Where regular accounts are allowed and sign-up is open, a child can also create one.
- Playing alone happens completely in the browser. Somebody with technical knowledge can get around `none` there, but not into rooms.

## Limits

One address can send 20 requests per second to the game server and keep 24 connections. More are refused. This stops simple floods, not a determined attack; on the internet, a service in front of your server would have to do that.

## Metrics for Prometheus

```yaml
metrics:
  enabled: true
  token: "a long secret of your own"
```

The server then answers at `/multiplayer/api/metrics` with the version, whether the accounts can be reached, the numbers of rooms, connected players, accounts and players of accounts, and its own memory and start time. There are no names and no addresses. The numbers from the accounts are counted at most every 10 seconds.

**Without a token, anyone who can reach the game can read them.** The [panel](administration.md) switches the metrics on and off and sets the token, too, at once. After a change by hand, restart the server.

In the settings of Prometheus, for a game at `http://192.168.1.20:8080`:

```yaml
scrape_configs:
  - job_name: game
    metrics_path: /multiplayer/api/metrics
    authorization:
      credentials: "a long secret of your own"
    static_configs:
      - targets: ["192.168.1.20:8080"]
```

With HTTPS, add `scheme: https`.
