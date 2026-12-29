# Troubleshooting

What the server says is the first place to look: `journalctl -u @APP_ID@` for deb and rpm, `docker compose logs game` for Docker, and the terminal for tar. Players, addresses and codes are never logged.

| Problem | What to do |
|---|---|
| The page cannot be opened | `systemctl status @APP_ID@` or `docker compose ps` tells whether the server runs. After starting, wait a few seconds |
| "EADDRINUSE" or "port is already allocated" | Another program has the port. Set another `server.port` or `admin.port` in `server.yaml`; with Docker, other `ports` in `compose.override.yaml` |
| Others cannot connect | See [Let others play](server.md#let-others-play) |
| A warning about the certificate, or the server does not start with HTTPS | See [HTTPS](https.md#check-it) |
| "has an unknown setting", "must be one of" | `server.yaml` has a mistake, and the message names it |
| The server does not start because of a password | See [the accounts and their password](database.md#problems) |
| "The database belongs to a newer version of the game" | An older version was installed over a newer one. Install the newer one again |
| "Accounts do not work at the moment" in the game | With PostgreSQL: the database cannot be reached. With the file: the disk may be full, or the file belongs to another user |
| The panel does not answer | `server.yaml` needs the part `admin`, and only the computer with the server can open it: see [Administration](administration.md) |
| Everybody is signed out after a change to HTTPS | Expected: the address has changed. Sign in again |
| "The game server cannot be reached" in rooms, but playing alone works | A web server in front does not pass on WebSocket connections: see [the examples](server.md#behind-a-web-server-of-your-own) |

For a monitoring program: `/multiplayer/api/health` answers 200, or 503 if the accounts cannot be reached. There are also [metrics for Prometheus](server.md#metrics-for-prometheus).

## In the browser

- **The game is slow:** choose **Settings**, then **Graphics: Low**.
- **No picture:** the browser needs WebGL 2 and a graphics card that is switched on for it.
