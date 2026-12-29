# Update, uninstall

If you run the game from the sources, see [there](from-sources.md#updates).

## Update

[Back up](database.md#backup) first. Running matches end. The tables are changed by themselves if necessary. Players with an old page are asked to load it again.

| Installed as | |
|---|---|
| deb, rpm | The same commands as for installing, with the new version. A running game restarts. Accounts and settings stay |
| tar | Stop the game, unpack the new version beside the old one, and copy `server.env`, `config` and `data` into it |
| Docker | Download `compose.yaml` again, or change the version in it, then `docker compose up -d`. Your `compose.override.yaml` and `.env` stay |

An older version does not start with the accounts of a newer one.

## Uninstall

| Installed as | | Delete the accounts too |
|---|---|---|
| deb | `sudo apt purge @APP_ID@`, which also deletes `/etc/@APP_ID@/tls` with the key of HTTPS but keeps the settings and the password of the accounts; `apt remove` keeps all | `sudo rm -r /var/lib/@APP_ID@ /etc/@APP_ID@ && sudo userdel @APP_ID@` |
| rpm | `sudo dnf remove @APP_ID@` | the same |
| tar | Delete the folder; the accounts are in it | |
| Docker | `docker compose down` | `docker compose down -v` |
