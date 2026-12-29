# Administration

The panel is off until [`server.yaml`](server.md) has an administrator. The e-mail is only a name for signing in and can be made up. The password needs at least 12 characters.

```yaml
admin:
  email: me@home.example
  password: "..."
```

Restart the server. Then open, on the computer with the server:

| Address | Shows |
|---|---|
| http://localhost:8081/manage/ | Settings, and forms for looking after accounts |
| http://localhost:8081/admin/ | Lists of accounts and players, rooms, log of the panel, last backup |
| http://localhost:8081/monitor/ | Rooms and load in more detail |

One sign-in is enough for all three. If the server does [HTTPS](https.md) itself, the addresses begin with `https://`.

- **Changing settings:** which types of accounts are allowed, who can create them, what people can do without one, parental controls, whether matches bring points, whether things to wear have to be earned, and whether players can type their own name. Under **Monitoring**, the [metrics for Prometheus](server.md#metrics-for-prometheus) and their token. **Save** writes them into `server.yaml` and puts them in force at once. Open rooms are not interrupted, and existing accounts stay as they are. What parents set for a child is checked again before every match, also in a room that the child is already in.
- **Creating an account,** also while sign-up is closed: type a user name and choose the type. You get a recovery code to pass on. The owner uses it with **Forgot the password?** in the game to choose a password and, for a family, a PIN. You never know them.
- **Somebody forgot the password and the recovery code:** choose the account, then **New recovery code**. It is shown for ten minutes. Make sure that it really is the owner who asks.
- **Delete a player or an account:** on the page of the account. This cannot be undone.
- In `/admin/`, **New** and the pencil are part of the package but refused: changing things directly would bypass the rules of the game.
- **Changing the password of the panel:** change it in the file and restart. Old sessions end.

## Weapons

Whoever starts a match, alone or as the host of a room, chooses its weapons from your presets. In `/manage/`, under **Weapons**, you can change, add and delete them, and choose which one is used until somebody chooses. Fill in the last, empty one to add a preset; after saving there is room for another. Without **Players may also choose single weapons**, only the presets are left. The same settings are in [`server.yaml`](server.md#serveryaml).

- They count for new matches. Somebody who has the game open sees new presets in rooms with the next change there, and otherwise after loading the page again.
- A preset is known by its name. If you rename or delete one, whoever used it gets the first one.
- In rooms, the server makes sure that nobody uses other weapons. Matches alone run on the player's own device, where it cannot check that.

## From another computer

Only the computer with the server can open these pages. From elsewhere, use a tunnel: `ssh -L 8081:localhost:8081 your-server`.

If you put them behind HTTPS of a web server instead, set `admin.https: true`; the web server must pass on the original `Host`. The game's own website never leads to them.

The log of the panel contains the network address and browser of whoever signs in to the panel. Nothing like that is stored about players.
