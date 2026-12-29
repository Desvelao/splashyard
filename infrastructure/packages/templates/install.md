# @APP_NAME@ @VERSION@

@DESCRIPTION@. Everybody plays in the browser; only one computer needs this server.

1. `cp server.env.example server.env`. Only passwords of the database go there.
2. `bin/@APP_ID@`, then open http://localhost:8080. Stop it with Ctrl+C.

Nothing else has to be installed; it needs Linux with glibc 2.28 or later. The first start makes `config/server.yaml`, with all other settings, such as addresses, accounts, guests, the administration panel and HTTPS (at first only this computer can connect), and `data/`, with the accounts and daily backups. These are encrypted. **Keep a copy of the password** in `config/database.password`: without it nobody can read them.

**HTTPS:** put a certificate and its key into `config/tls/`, name them in the section `https` of `config/server.yaml`, and start again: @DOCS@/latest/https/

**Backup right now:** `bin/@APP_ID@ backup`. **Bring one back:** stop the game, then `bin/@APP_ID@ restore <file>`

**Update:** stop the game, unpack the new version beside this one, and copy `server.env`, `config/` and `data/` into it.

Everything else is described in @DOCS@/latest/
