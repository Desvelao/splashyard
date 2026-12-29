# The accounts and their password

Accounts, players and their progress are in one **encrypted SQLite file**. It is there without any setup. [PostgreSQL](#postgresql) is a choice for those who have a server for it.

| Installed as | The file | The password that the server has made |
|---|---|---|
| deb, rpm | `/var/lib/@APP_ID@/accounts.sqlite` | `/etc/@APP_ID@/config/database.password` |
| tar | `data/accounts.sqlite` | `config/database.password` |
| Docker | `/data/accounts.sqlite` in the container | `/data/config/database.password` in the container |
| From the sources | In the volumes `prod-data`, and `data` for development | `config/database.password`, and `config/database-dev.password` |

Beside it there may be `accounts.sqlite-wal` and `accounts.sqlite-shm`. They belong to it: never delete them, and do not copy the file by itself while the game runs. Make a [backup](#backup) instead.

## The password

With deb and rpm the password is in `/etc`, apart from the accounts and backups in `/var/lib`: whoever saves or moves the installation needs both.

At the first start the server makes a long random password and keeps it in the file named above, which only its owner can read.

!!! warning "Keep a copy of the password in another place"
    Without it nobody can read the accounts or a backup of them, not even you. With Docker, this shows it: `docker compose exec game cat /data/config/database.password`

**To choose your own**, set `DATABASE_PASSWORD` in [`server.env` or `.env`](server.md#serverenv-and-env) and start the server again. It encrypts the file with it. The password it had made is no longer used, but stays beside its former place as `database.password.before`: backups made until then are encrypted with it, and bringing one back still works. Delete that file once you no longer need those backups. Take a long one, because somebody who has a copy of the file can try as many as they like. Put it in single quotes if it has `$`, `#` or spaces.

**To change it again**, set `DATABASE_PASSWORD` to the new one and `DATABASE_PASSWORD_BEFORE` to the one from before, and start again. After that you can remove `DATABASE_PASSWORD_BEFORE`. Backups made earlier keep their password, and only the one that the server had made is kept for you: to bring back a backup made with a password of your own, set `DATABASE_PASSWORD` to that one.

If the password is wrong, the server does not start. It never begins with an empty file in the place of one that it cannot open.

**What this protects:** a copy of the file or a backup that gets into the wrong hands. It does not protect against somebody who can read everything on the server, because the password is there too. Passwords and PINs of players are kept only as a hash in any case.

## Backup

The accounts are saved once a day: the last seven days and the last four weeks. Every file is read back before it counts. Backups are encrypted with the password of the accounts. **Copy them to another computer** from time to time, and keep the password somewhere else.

| Installed as | Backups are in | Save right now |
|---|---|---|
| deb, rpm | `/var/lib/@APP_ID@/backups` | `sudo @APP_ID@ backup` |
| tar | `data/backups` | `bin/@APP_ID@ backup` |
| Docker | `/data/backups` in the container | `docker compose exec game node dist-server/main.js backup` |
| From the sources | `backups/` | `docker compose --profile prod exec prod-server node dist-server/main.js backup` |

Those you make yourself are never deleted automatically. Before an update changes the tables, the server saves one more, `upgrade-from-…`, which stays as well. To go back to the older version, install it and bring that file back. With PostgreSQL, make a dump yourself before updating. This copies all backups out of Docker: `docker compose cp game:/data/backups ./backups`.

A backup on the same disk as the game does not help if the disk breaks. In the Docker image, the backups, the accounts and the password that the server has made are even in one volume.

The settings are not included. Copy `server.env` or `.env`, `server.yaml`, and `compose.override.yaml` if you have one, once after changing them.

## Bring a backup back

Stop the server first. The accounts that were there are kept beside the new ones, with `before-restore` and the time in the name of the file.

=== "deb, rpm"

    ```bash
    sudo systemctl stop @APP_ID@
    sudo @APP_ID@ restore /var/lib/@APP_ID@/backups/daily-2026-12-23.sqlite
    sudo systemctl start @APP_ID@
    ```

=== "tar"

    After Ctrl+C:

    ```bash
    bin/@APP_ID@ restore data/backups/daily-2026-12-23.sqlite
    ```

=== "Docker"

    ```bash
    docker compose stop game
    docker compose run --rm --no-deps game node dist-server/main.js restore /data/backups/daily-2026-12-23.sqlite
    docker compose start game
    ```

=== "From the sources"

    ```bash
    docker compose --profile prod stop prod-server
    docker compose --profile prod run --rm --no-deps prod-server node dist-server/main.js restore /backups/daily-2026-12-23.sqlite
    docker compose --profile prod start prod-server
    ```

On another computer, or if the password has changed since, set `DATABASE_PASSWORD` to that of the backup before.

## PostgreSQL

If you would rather use your own PostgreSQL, make an empty database and name it in `server.env` or `.env`:

```bash
DATABASE_URL=postgres://user:password@127.0.0.1:5432/name
```

`DATABASE_URL` counts more than the file, and `DATABASE_PASSWORD` is not used then. Special characters in the password have to be written as in web addresses, such as `%40` for `@`. The game makes its tables itself, but no backups: `pg_dump` does. PostgreSQL is not encrypted by the game. From the sources, there is [a PostgreSQL included](from-sources.md#postgresql-instead-of-a-file).

**Nothing is moved between the two.** Whoever changes from one to the other starts without accounts; the others stay as they are, and are there again after changing back.

## Problems

| The server says | What to do |
|---|---|
| "The password for the database ... is wrong" | Set `DATABASE_PASSWORD` back to the right one. If you have just changed it, set `DATABASE_PASSWORD_BEFORE` to the one from before |
| "needs its password" | `database.password` is gone. Put it back, or set `DATABASE_PASSWORD` |
| "cannot be changed while another server uses it" | Stop the other one, then start again |
| "Stop it first" | `restore` works only while the server is stopped |
| "The backup has another password" | Set `DATABASE_PASSWORD` to that of the backup, and try again |
| "is not encrypted" | The file is not from this game |
