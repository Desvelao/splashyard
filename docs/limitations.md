# Known limitations

What the game does not do, or does differently from what you might expect.

## For parents and safety

- Without HTTPS, passwords can be read on the way. Protection against overload is simple.
- Offline, the server cannot check the playing time or `guests: none`.
- A child who signs out can play without any limits, also with others, unless guests are switched off.
- Children of a family can choose each other's profile. There is no PIN for a single child.
- Matches alone run in the browser, so the server cannot check their results, only limit them.
- Removed guests have no account to recognize, so the room is locked instead. Somebody could also come back with another account.
- Hiding a player in a room changes the match from the next one on.
- A changed browser could show players behind walls or aim by itself, because everybody's position is sent to all.

## For whoever runs the server

- The lists of the administration panel (`/admin/`) show buttons for creating and editing, which are refused. The forms in `/manage/` work.
- The type of an account cannot be changed later.
- `npm audit` reports some low or moderate problems in packages that the panel needs. The moderate one is in code for signing in with other websites, which is not used.
- Whoever loses both the password and the recovery code cannot get back in.
- Restarting the game server ends all rooms.
- Accounts cannot be copied between the file and PostgreSQL.
- The packages are not signed.
- Without the password of the database nobody can bring the accounts back.

## Playing

- Points of a match alone are lost if it is left before the end. The playing time still counts.
- With a slow connection, a shot that looks like a hit can miss, because others are shown slightly in the past. The server does not turn back time for hits.
- The favourite weapon is not used in matches with others; everyone starts with the water gun, or the paint blaster in Territory Control.
- Costumes are chosen before joining a room and cannot be changed inside it.
- Bots stay on the ground: they do not climb, jump, swim, use the trampoline or take cover. The treehouse and the tower are safe places.
- Bots use slower and weaker versions of the allowed weapons. All levels choose between them in the same way; better bots only use them faster and more accurately.
- Players and bots walk through each other and through ducks. This is deliberate, so that nobody gets trapped.
- Alone, the player is always on the Blue Team.
- Water that Peaceful bots spray at each other can still hit the player.
- The swings move by themselves and cannot be used. The slide is a slope to walk on.
- The tanks of other players' and bots' weapons always look full, because their ammunition is not sent.
- Slow and wide shots, such as bubbles, hit with their centre, not their edge.
- The look of the game cannot be changed during a match, only in the main menu.
- Only totals are saved. There is no best score and no list of past matches.
- Some browsers refuse to resume for about a second after Esc. The menu asks the player to click again.
- Phones and tablets have to be held sideways.
- With a controller, typing still needs a keyboard. Two players cannot share one screen.
- Controllers that the browser does not know may have their buttons in another order, which can be changed in the settings, and their right stick may not work.
- Keys and buttons are stored in the browser, not in the account.
