# What the server keeps

This page describes what the game does, written from its code. It is not legal advice, and the legal review for children's data (GDPR, COPPA) has **not** been done. Whoever runs a server is responsible for what it keeps.

## Without an account

Nothing about the player is stored on the server. The settings and the chosen look stay in the browser.

## With an account

| Kept | Why | Until |
|---|---|---|
| Made-up user name | Signing in | The account is deleted |
| Password, PIN and recovery code, only as hashes | Signing in, the parents' area | The account is deleted |
| Player name (from a ready-made list, or typed if the server allows it), look, points and stickers | Progress | The player or the account is deleted |
| Parents' settings and today's playing time | Limits for children | The player or the account is deleted |
| Sign-ins (only a hash of the key in the browser's cookie) | Staying signed in | 30 days at most |

No e-mail address, real name, age or address is asked for, and there is no history of matches. An account that nobody uses is kept until somebody deletes it.

## In a room

The others see the player name, the look and the team. There is no chat. If the server lets players type their own name, somebody could type their real name.

## Addresses and logs

The address of a visitor is kept in memory only, to limit how much one address can ask. It is not written down. The log notes that a wrong password or PIN was tried, without saying by whom. The log of the administration panel notes what the administrator has changed, with internal numbers and no user names.

## Others

The game loads nothing from other websites: no advertising, no statistics, no fonts.

## Deleting

Parents can delete progress, a player or the whole account under **Parents** (or **Manage**), and the administrator can do so in the [panel](administration.md).

[Backups](database.md#backup) still contain what was deleted: daily ones for 7 days, weekly ones for 4 weeks. Backups made by hand or before an update, and the copy that is kept when a backup is brought back, stay until whoever runs the server deletes them.

## Seeing your data

There is no download of one's own data yet. The progress and the parents' settings can be seen in the game. For anything else ask whoever runs the server.

If whoever runs the server switches the [metrics](server.md#metrics-for-prometheus) on, the numbers of rooms, players and accounts can be read, without names. Without a token, anyone who can reach the game can read them.
