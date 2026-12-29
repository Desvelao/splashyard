# Run from the sources

You need Docker with Compose v2.24 or newer. Nothing else is installed on your machine.

## To try and change it

```bash
docker compose up
```

Open http://localhost:5173. The first start takes longer because it builds the image. Stop with Ctrl+C. Everything about this version is on the page [Development](development.md).

To try playing together alone, open the address in two browser windows. Use a private window for the second one, so that it has its own account and settings.

## For others to play

This is the production version, for whoever runs a server from the sources. The settings are in two YAML files, both ignored by git: `config/server.yaml` for the [game server](server.md#serveryaml), and `compose.override.yaml` next to `compose.yaml` for [addresses and ports](#addresses-and-ports). Only secrets, the passwords of the database, go into `.env`. Make the first file before the first start:

```bash
cp config/server.example.yaml config/server.yaml && chmod 600 config/server.yaml
docker compose --profile prod up -d --build prod
```

Open http://localhost:8080. For others in your home network, without HTTPS, put the address of this computer into `compose.override.yaml` and run the last command again:

```yaml
services:
  prod:
    ports: !override
      - "192.168.1.20:8080:80"
```

To stop it and keep the accounts: `docker compose --profile prod rm -sf prod prod-server`.

**Behind a web server of your own,** use the [same examples](server.md#behind-a-web-server-of-your-own). From the sources, nginx is in front of the game server, and it cannot read `server.yaml`: name the address from which your web server reaches the game in `compose.override.yaml`, so that the limits go by the address of each player. Without it all players share one limit.

```yaml
services:
  prod:
    environment:
      GATEWAYS: 172.18.0.1
```

For a web server on the same computer this is the gateway of the Docker network: `docker network inspect <folder>_default -f '{{(index .IPAM.Config 0).Gateway}}'`, with the name of this folder. Never name a whole home network: anybody in it could then get around the limits. With the included HTTPS (profile `https`) nothing has to be set. It uses the network `10.213.77.0/24`; if that is taken, give other numbers in all three places:

```yaml
services:
  prod:
    environment:
      GATEWAYS: 10.99.0.10
  https:
    networks:
      front:
        ipv4_address: 10.99.0.10
networks:
  front:
    ipam:
      config: !override
        - subnet: 10.99.0.0/24
```

### HTTPS

Put this into `compose.override.yaml`:

```yaml
services:
  https:
    environment:
      SITE_ADDRESS: toys.example.com
```

Then start this instead:

```bash
docker compose --profile https up -d --build https
```

This opens ports 80 and 443 for everybody who can reach the computer. A public name gets a certificate by itself. For a name or an address that only exists in your network, also set `SITE_TLS: tls internal` beside it; for a certificate of your own in the folder `tls`, `SITE_TLS: tls /tls/cert.pem /tls/key.pem`. It is the same as [in the Docker installation](https.md#docker), but the profile is chosen on the command line.

### Administration

As described [here](administration.md). Restart with `docker compose --profile prod restart prod-server`. The panel is at http://localhost:8081/manage/.

### Accounts and backups

The accounts are in an encrypted file. The server makes its password at the first start and keeps it in `config/database.password`. **Keep a copy of it in another place.** How to choose your own, and how to bring a backup back, is described [here](database.md). Backups are in the folder `backups/`.

**`docker compose down -v` deletes all accounts.** Without `-v` they are kept.

### Updates

```bash
docker compose --profile prod exec prod-server node dist-server/main.js backup
git pull
docker compose --profile prod up -d --build prod      # or: --profile https ... https
```

### Is it working?

- `docker compose --profile prod ps` shows `healthy` for the website and the game server, which also asks the database. Containers start again by themselves after a crash or a restart of the computer.
- `docker compose --profile prod logs prod-server` shows problems. Players, addresses and codes are never logged.
- For a monitoring program: `/multiplayer/api/health` answers 200, or 503 if the accounts cannot be reached.

## PostgreSQL instead of a file

With this line in `.env`, all commands on this page use PostgreSQL in containers of its own, for development and production:

```bash
COMPOSE_FILE=compose.yaml:compose.postgres.yaml
```

With this line Compose no longer reads `compose.override.yaml` by itself. If you have one, add it at the end: `...:compose.postgres.yaml:compose.override.yaml`.

Choose a password for PostgreSQL before the first start, too. The database cannot be reached from outside, but there is a default that everybody knows:

```bash
echo "DATABASE_PASSWORD=$(openssl rand -hex 24)" >> .env
```

It is only used when the database is made. To change it later, also run `ALTER USER splashyard PASSWORD '...'` in the database.

Accounts are **not** copied between the file and PostgreSQL. Whoever used the game before it could keep accounts in a file has them in PostgreSQL and needs this line to see them.

The backups are made by a container of their own:

```bash
# Save right now
docker compose --profile prod exec backup /backup.sh once

# Bring a backup back. This replaces everything that is there now.
docker compose --profile prod stop prod-server
docker compose --profile prod exec -T prod-db pg_restore --clean --if-exists --no-owner -U splashyard -d splashyard < backups/daily-2026-12-23.dump
docker compose --profile prod start prod-server
```

## Addresses and ports

They are in `compose.yaml`. Do not change that file: put your changes into `compose.override.yaml` beside it, which Docker Compose (2.24.4 or later) reads by itself. A list such as `ports` needs `!override`, or yours are added to the ones there.

| Service | Default | Meaning |
|---|---|---|
| `prod` | `127.0.0.1:8080` | The website |
| `prod-server` | `127.0.0.1:8081` | The panel |
| `https` | `0.0.0.0:80` and `0.0.0.0:443`, `SITE_ADDRESS: localhost` | The included HTTPS |
| `app`, `server` | `127.0.0.1:5173`, `127.0.0.1:5174` | The development version and its panel |
| `docs` | `127.0.0.1:8000` | The documentation |

The time zone, which decides when a new day begins, is `server.time_zone` in [`config/server.yaml`](server.md#serveryaml). Without it, it is UTC. PostgreSQL's backup container names its files with `TZ` in `compose.postgres.yaml`.

`.env` holds `DATABASE_PASSWORD` and `DATABASE_PASSWORD_BEFORE` ([the password](database.md#the-password) of the accounts, or that of PostgreSQL), and `COMPOSE_FILE` for [PostgreSQL](#postgresql-instead-of-a-file). `.env.example` has them. If your user or group is not 1000 (see `id`), set it in your shell before building: `export APP_UID=$(id -u) APP_GID=$(id -g)`.
