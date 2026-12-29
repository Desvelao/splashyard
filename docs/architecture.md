# Architecture

@APP_NAME@ is a static browser app: TypeScript (strict), [PlayCanvas](https://playcanvas.com) for rendering, [Rapier](https://rapier.rs) for physics, and Vite for building. For matches with several people and for accounts there is a game server on Node.js with [Colyseus](https://colyseus.io), which keeps the accounts in an encrypted file (SQLite) or in PostgreSQL; playing alone does not need it. All models are simple shapes and all sounds are synthesized, so there are no asset files.

## Folders

| Folder in `src/` | Contents |
|---|---|
| `main.ts`, `start.ts` | The first is tiny and shows progress and problems; the second starts the engine and the game |
| `net/` | Playing together: messages, connection, and the match as the browser sees it |
| `account/` | The account in use, as the browser sees it, and reports about matches of a single player |
| `progress/` | Points, levels, stickers, and what they unlock. Used by the browser and the server |
| `game/` | `GameWorld` holds all rules and state of a match; `Session` shows one; `Game` switches between sessions and connects them to the browser; `Feedback` turns events into sound and effects; also competitors, match clock, results, settings |
| `game-modes/` | One class per game mode, and their settings in `modes.ts` |
| `territory/` | Painted tiles and zones, and their view |
| `items/` | Flags and the golden duck: where they are, who has them, where to go, and their view |
| `ring/` | The dry circle of Last One Dry, and its view |
| `i18n/` | The languages: looking up texts, translated names, and one file per language |
| `settings/` | The player's choices, stored in the browser, and the graphics levels |
| `characters/` | What a character can wear, and its animation as pure calculations |
| `input/` | Keyboard and mouse with pointer lock, controllers, touch controls, and which key does what |
| `physics/` | The only code that uses Rapier |
| `player/` | Movement, camera and the controller that joins them |
| `combat/` | What a landed shot does to the things it reaches |
| `weapons/` | Weapon rules, switching, aiming and projectiles; one config per weapon in `weapons/weapons/` |
| `bots/` | Bot behaviour and settings, paths between waypoints, and their view |
| `targets/` | Target rules and settings, and their view |
| `maps/` | Map format, loader and spawn points; one data file per map in `maps/maps/` |
| `effects/` | Particles, confetti, paint spots, fallen darts, and drawing of all blobs |
| `sky/` | Sky, sun and clouds |
| `pwa/` | Installing the game, and `sw.js`, which keeps it in the browser for playing offline |
| `style/` | Everything that decides how the game looks |
| `models/` | Toys and weapons built from style shapes; characters in `models/figures/` |
| `audio/` | Synthesized effects (`sounds.ts`) and nature sounds (`ambience.ts`), and their volumes |
| `ui/` | Menu and HUD, as HTML over the canvas |
| `preview/` | Style comparison scene |
| `utils/` | Maths and object pool |

The game server is in `server/`: `ArenaRoom` manages people and messages, `OnlineMatch` runs a match, `InputQueue` limits input, and `validation.ts` checks everything that arrives. `config.ts` reads and saves the settings of the server, `config/server.yaml`. In `server/accounts/`, `Accounts` holds all rules, `api.ts` translates between them and HTTP, and `SqliteStore`, `PgStore` or `MemoryStore` keep the data; `backups.ts` saves the file of SQLite every day. `server/admin/` is the administration panel; `manage.ts` has its forms. `front.ts` serves the website and `tls.ts` does HTTPS where no web server is in front. `deploy/` has the settings of the web servers and the backup script for PostgreSQL. `infrastructure/` makes the packages and the documentation.

`net/`, `account/`, `progress/`, `pwa/`, `physics/`, `combat/`, `targets/`, `bots/`, `territory/` and `style/` were added to the structure first planned.

## Main decisions

**Rules are separate from rendering.** `GameWorld` and everything in it run without PlayCanvas, sound or a browser, so tests play whole matches in Node. It reports what happens through `GameEvents`, which `Feedback` shows. Views such as `BotView`, `TargetView` and `BlobRenderer` draw the state but never change it.

**English is the key for all other languages.** The code and the data contain English texts. `t('Play again')` looks up a text of the code, and `tText(name)` one from data or from the server; both happen where it is shown. So the server, the protocol, the accounts and the administration panel know nothing about languages. `main.ts` loads the language before the rest, because many texts are looked up only once; changing the language loads the page again.

**Game modes are independent.** The player and the bots are `Competitor`s. A `GameMode` hears only that one competitor soaked another, that a target went down, or that paint landed, and decides about points, ranking and what bots should aim for. It knows nothing about the player, weapons, bots or physics. The world reads settings such as `teams` or `territory` from the mode's config and never asks which mode is running.

**The server decides.** `OnlineMatch` runs the same `GameWorld` as a match alone. Browsers send only pressed keys and the view direction, 60 frames of input per second. Positions, hits, ammunition and points are calculated on the server and sent back 20 times per second. `net/protocol.ts` describes every message.

**No waiting for the server.** `NetWorld` calculates your own movement and shots at once, with the same `PlayerSim` that the server uses. Each input frame has a number, which also seeds the spread of shots, so both sides get the same result. If the server's result for a frame differs, the browser goes back to it, repeats all newer input and hides the jump by moving the view gradually. Others are shown 0.1 seconds in the past, between two known positions.

**Snapshots instead of Colyseus state.** Colyseus provides rooms, connections and reconnecting. Its automatic state synchronization is not used: a snapshot contains everything about one moment, including which input the server has used, and correcting the prediction needs exactly that.

**The game does not wait for accounts.** `Account` loads in the background, and `SoloReport` sends news about a match in order without holding it up. If the server or the database is gone, playing alone goes on and simply does not count.

**Unlocks are calculated, not stored.** Only totals are stored. Levels, stickers and unlocked things follow from them in `progress/`, so the browser and the server always agree, and new rewards also work for old profiles. The server replaces everything that has not been earned.

**Tickets connect accounts and rooms.** The parents' settings are checked in one place, when the browser asks for a ticket. A ticket works once, for 30 seconds. Rooms take name and look from the profile behind it, and never see user names or cookies.

**The menu does not wait for the engines.** The browser first gets `main.ts` (2 kB), then the game with the 3D engine (650 kB compressed), and the physics engine (1.6 MB compressed) while the menu is already there. `PhysicsWorld` loads it on demand; nothing else may import it.

**The game is stored for playing offline.** The build puts `pwa/sw.js` at `/sw.js` and fills in the list of files; see `vite.config.ts`. The page comes from the network if possible, so everybody has the newest version, and from the store after four seconds or an error. Page and files are stored together and only when a version is installed, so they always fit. A new version waits until the game is closed everywhere, because open tabs may still need old files. `/multiplayer/` never goes through it. Browsers without it, or without HTTPS, show a normal website.

**Playing means that the input is active.** `InputManager.begin()` and `release()` are the only way in and out. With a mouse that is the browser's pointer lock, with touch or a controller just a flag, because browsers only give the mouse away after a click. A stick gives the same eight directions as the keys, so the messages to the server and the prediction are the same for everybody.

**Keys are looked up, never written down.** `input/bindings.ts` lists the actions with their default keys and buttons, and has the rules for changing them. The player's choices are part of the settings. Everything that explains the controls asks `ControlLabels`, which knows the device in use and the names of the keys.

**A controller moves the browser's focus.** Browsers have no events for controllers, so `InputManager.poll()` asks for every picture. `MenuNavigator` then moves the normal focus to the nearest button and clicks it. New screens need nothing for this, as long as they use `button` and `input`. `aimHelp.ts` only changes how fast the stick turns the view, so the server needs to know nothing about it.

**Every new screen says where it is.** `Menu.open()` moves the focus to the title of the screen, and on the way back to the button that led away from it. It does nothing if the screen is already shown, because room updates open it again and again. Screens that change their own contents, such as `AccountScreens`, call `focusHeading` themselves. Texts that change on their own have `role="status"` and are set with `setText`, so that screen readers do not repeat them. Locked cards are `aria-disabled` instead of `disabled`: they can be reached, but choosing them only shows the reason.

**Help is part of the normal game.** The options of `EasierScreen` are ordinary settings. `Game` puts those about the look on `<html>`, as the variable `--text-size` and the classes `calm`, `bigger-text` and `long-messages`, and `ui.css` does the rest. `in-match` limits the text size where the HUD has less room. `followCalm` asks the system as long as the player has not chosen. `TriggerLatch` and "Always run" change the input before it reaches the rules, so they work with every device, and the server sees nothing but pressed keys.

**The panel is a guest.** `@colyseus/admin` and `@colyseus/monitor` run in the same process, because they need the rooms, but on a port of their own. They use the same database as the accounts, which `panelDatabase.ts` opens for them, and only know the tables and columns in `server/admin/tables.ts`; secrets are missing there on purpose. The administrator is created from the settings before the port opens, because the package would otherwise appoint the first visitor.

**Our own forms stand next to it.** The package can only show tables and buttons, and its editing would bypass `Accounts`. `/manage/` is therefore plain HTML made by the server, behind the package's sign-in (`admin.guard`). It has no scripts, so it needs no build. `html.ts` escapes every value. Forms are refused without a matching `Origin`.

**One file has the settings.** The page saves into `config/server.yaml` first, keeping its comments, and then gives the new settings to `Accounts`, where every request looks them up. If saving fails, nothing changes. Only the section `https` cannot be changed on the page, because a mistake there would lock out everybody. What is needed before the server starts, such as addresses and ports, is in the environment.

**Accounts have a type of their own.** The settings only decide which types can be created. All rules ask the account, never the server, so changing the settings cannot take anything away from anybody.

**Views do not care where a match runs.** `Session` and the HUD show a `WorldView`. That is either a `GameWorld` on this computer or a `NetWorld`. Bots and other players are both `CharacterState`s.

**Sessions can be thrown away.** A `Session` owns everything of one map with one mode: physics, rules, entities and buffers. Choosing another map or mode builds a new session and disposes of the old one. Maps are separate files that are downloaded when chosen. Meshes and materials belong to the style and are shared by all sessions.

**Fixed 60 Hz simulation.** `GameLoop` turns frame times into equal steps, so jumps and water arcs are the same at any frame rate. Rendering blends between the last two steps. After a stall the game slows down instead of jumping ahead.

Each step runs in this order (`GameWorld.step`): player, weapon, targets, bots, projectiles, wetness, mode, physics, clock.

**The look is replaceable.** Game code asks a `VisualStyle` for shapes and semantic colours such as `box(size, 'toyRed')`, never for materials. Colliders do not depend on the style.

**Cosmetics cannot change the game.** `GameWorld` knows a competitor's colour, for the scoreboard, but not the costume. Hit shapes, size and speed come from the bot and player settings, which are the same for all characters.

**Characters.** Every costume adds parts to the same `Figure`, which has joints for limbs, head and tail. `poseCharacter` calculates all angles from time and distance walked, so tests can check that nothing jumps. The body always has the main colour, which keeps teams recognizable.

**Items are state, modes are rules.** `CarriedItems` only knows where the flags or the duck are and who has them. `GoldenDuck` and `CaptureTheFlag` decide who may take them. They ask the world who is on the map (`present`), and dropped items land on the nearest waypoint of the bots, so everybody can reach them. `objectiveOf` tells the arrow of the player and the bots the same place. Carriers cannot run; the server and the prediction in the browser both follow `PlayerSim.mayRun`.

**Out is a state of the competitor.** In a mode with `knockout`, `LastOneDry` sets `isOut` for whoever is soaked, and `isDecided` ends the match early. The world then does not bring them back: bots stay away, and people can walk but not shoot, which `PlayerSim` ensures on the server and in the browser alike. Everyone still dry gets a point when somebody goes out, so the ordinary ranking by points is the order of the finish. `SafeRing` gets its size from the clock of the match, and every snapshot has it. The rain itself is in `GameWorld`. With `truceTime`, bots go for each other one at a time and with pauses; otherwise good bots would finish a match in seconds.

**Balloons and ducks move by the clock.** Their way depends only on the time, so the server sends a target only when it is hit, goes down or comes back, and `NetWorld` moves them in between with the clock of the server. For bots, `findHunted` looks once at the start for places with a clear view of each target.

**Data instead of code.** Weapons, maps and targets are plain objects. The same map data builds both visuals and colliders.

**Hits.** Balloons, ducks, bots and the player are all `Hittable` and registered by their physics body. `resolveImpact` finds who a shot reaches, including area splashes, which walls block. If the match has `hitZones`, the power of a direct hit on a person or bot also depends on the zone. `zoneOf` in `combat/hitZones.ts` works it out from the height of the hit and how far the shot passes beside the middle of the body, so there is still one hit shape for each character. A shot with `burstsInAir` and an `area` does the same where its flight ends. Every shot has a side, and never affects its own side: a team, or a single competitor when everyone plays alone.

**Bots.** A bot walks between the map's waypoints, spawn points and zones. Links between them are found at start by checking that the way is free and has a floor; the shortest ways are worked out once. A mode can give bots a task, such as painting a tile. Bots use the same movement code as the player. They stop and show a warning before spraying, `maxAttackers` limits how many go for the player, and `groupRestTime` keeps a pause between attacks on the player. Bots splash each other without these limits. Without a task they go from point to point at random. On big maps, which have `meetingPoints`, they walk to a place farther away instead, half of the time to a meeting point, so that a few bots still find each other.

**Levels of bots are only values.** `BOT_CONFIGS` has a `BotConfig` for each level, all based on the easy one. Better bots aim ahead (`lead`), step aside and come closer while spraying (`strafes`), and go after a player (`pursueTime`), unless they carry something. `NavGraph.canStep` keeps them out of walls and holes when they leave the paths, and `nearestInReach` brings them back. `armBots` changes only fire rate, speed and spread of their weapons: browsers look up the rest by its id, so the server's bots look right without sending more.

**Bots choose their weapons.** `BOT_WEAPONS` has a gentle version of every weapon, in the same slots as the player's, and `BotArms` holds the allowed ones of one bot. `chooseWeapon` rates them by what their configs say (area, slowing, spread, reach, fire rate), not by name, so a new weapon only needs a version for bots. A little luck makes bots differ. They choose just before a warning, and when they begin to paint or to shoot at a target.

**Allowed weapons.** `weapons/weaponRules.ts` turns the presets of the server, the choice and the game's own weapon into a list of ids, in the browser and on the server alike. Players still have a slot for every weapon, so numbers in messages, models and keys never change; `WeaponManager` just refuses the others. `RoomInfo` has the rules in force, and `MatchInfo` the result. A choice that does not exist any more becomes the first preset, because the administrator can change them at any time. The browser remembers the last rules for playing offline.

**Physics.** The player is a capsule moved by Rapier's character controller. Each projectile casts a ray over the path of its step, so it cannot skip thin objects. Collision groups let water pass through invisible barriers, and let players walk through targets. While the player is on the ground no gravity is applied, because pushing into the floor makes Rapier drop whole movement steps; a test guards this.

**Performance.** Projectiles and particles come from fixed pools. Projectiles, particles and paint are drawn with instancing, and static map pieces are batched. The moving parts of all bots are merged into one dynamic batch; to hide such a part, shrink it with `setShown` instead of disabling it, which would rebuild the batch. The graphics levels in `settings/quality.ts` change resolution, shadows, particles and scenery while the game runs.

**Interface size.** `ui.css` uses rem. One rem grows with the window, so the layout is the same at every size. The text size chosen by the player multiplies it. A browser test checks seven window sizes for overlaps and hidden content.

**Two databases, one set of rules.** Whoever installs the game should need nothing else, so accounts are in one file by default. `Store` hides the difference, and the tests of accounts and of the panel run with both. A change of the tables needs an entry in both lists in `server/accounts/migrations.ts`.

**The file is encrypted.** `libsql` is SQLite with encryption (AES-256). `sqliteFile.ts` holds everything about the password: what cannot be opened is an error, never a reason for a new file. The library is compiled, so the packages bring one for each processor. It only lets go of a file once its statements are cleared from memory, which is why statements are kept and used again, and why the password is changed before the server opens the file for good. The panel gets drizzle's session for `better-sqlite3`, which has the same interface.

**With or without a web server in front.** From the sources, nginx serves the website and leads `/multiplayer/` to the game server. Installed packages have no nginx: there `front.ts` does the same, with the same headers and limits, which a test compares with `deploy/nginx.conf`. It believes `X-Forwarded-*` only from the addresses in `server.gateways` of the settings (or `GATEWAYS`); from anybody else these headers would get around the limits and the check for other websites.

**HTTPS never fails quietly.** If something is wrong with the certificate, the server does not start. A renewed one is taken without a restart, a broken one is ignored and the former stays.

**The name is in one place.** `app.json` has the name and the addresses. `src/app.ts` gives them to the code, `infrastructure/packages/render.mjs` to the packages, and `infrastructure/docs/hooks.py` to these pages. A test sees to that.

## Security of the game server

- **Input is checked** field by field in `validation.ts`. Unknown messages and nonsense are counted, and after ten the browser is sent away. Messages have a size limit and a rate limit.
- **Speed:** one step of the server's clock pays for one frame of input. More input does not help; after a hiccup, at most half a second can be caught up.
- **Accounts:** passwords and PINs are hashed with scrypt, session tokens and recovery codes with SHA-256. The session is in an `HttpOnly`, `SameSite=Strict` cookie. After four wrong tries every further one takes longer, up to 15 minutes. This is counted per account, because addresses are never stored.
- **The PIN** is needed to change it or the limits, to delete something and to add a profile. The password is not enough, because children may know it.
- **Results:** matches with others are counted by the server. Matches alone are reported by the browser and limited to what is possible in the time that has really passed.
- **Rooms** are private. Lists of rooms and joining without a code are switched off. Codes have 64 million possibilities, and tries are limited for everybody together.
- **Other websites** cannot use the server from a player's browser, because `origin.ts` compares the addresses.
- **Privacy:** other players see only a short number, the player name (ready-made unless `custom_names` is on), the costume and the team. The server and the web servers log neither addresses nor codes. Requests to remove someone are only counted for the host, who does not learn who asked, and are forgotten with the room.
- **Not covered:** positions of all players are sent to everybody, so a changed browser could show players behind walls or aim by itself. Encryption depends on how the game is run, see [HTTPS](https.md). Requests are limited per address, which does not stop a determined attack. Sign-up tells whether a user name is taken.

## Extending the game

- **Weapon:** add a `WeaponConfig` in `weapons/weapons/`, list it in `weapons/weapons/index.ts`, and add a model in `models/weapons.ts`. Firing mode, ammunition, flight, splash, area, bursting in the air, slowing, paint and lying around after the hit (`drop`) are settings and need no new code. Give it a `reloadSound`. It gets a plain refill movement; for one of its own, name the moving parts of the model with `part` and add a function to `weapons/reloadMotion.ts`. Build containers for liquid with `tank`: in the player's hand they show how much is left, and with several of them, the last one empties first. `tankColors` gives shots the colour of the tank they come from, if the player has the levels switched on; the setting travels with every frame of input, so the server picks the same colour. The slingshot's band and spare balls are in `weapons/SlingView.ts`, the balloons of the hand in `weapons/BalloonView.ts`.
- **Costume, hat, backpack or extra:** add an entry to `characters/CharacterLook.ts` and a builder in `models/figures/`. TypeScript reports a missing builder.
- **Reward:** add the thing as usual, then a line to `UNLOCKS` in `progress/unlocks.ts` with a level or a sticker. Without a line it is free for everybody. New stickers go into `progress/achievements.ts`. Never lock something that was free before.
- **Request about accounts:** add it to `ApiCalls` in `net/accounts.ts`. TypeScript then asks for a route in `server/accounts/api.ts`.
- **Bot:** add a character to `BotConfig.ts`. All behaviour values are there too.
- **Game mode:** extend `SplashBattle` or implement `GameMode`, and add a config to `game-modes/modes.ts`. It then appears on the start screen, and with `online` also in rooms.
- **Map:** add a `MapConfig` in `maps/maps/` and an entry in `maps/maps/index.ts`. It needs spawn points for both teams, five zones, a flag for each team, a place for the duck, waypoints for the bots and targets for Practice. The tests take every map in the list from `tests/maps/allMaps.ts` and check all of these. A map that is much bigger than 40 metres also needs `meetingPoints`. Its `lighting` has a mood (noon, evening, indoor, which has no sun and clouds, or space, which has stars instead), and `ambience` lists its sounds. Pools, trampolines, swings and butterflies are optional. `maps/pieces.ts` has helpers for ramps, posts, fences, trees and ground with pools; `halves` and `bothWays` add the other half of a map that is the same for both teams. Mark pieces that stand on a surface as `grounded`, so that cel outlines are visible at their base, slabs that join into one surface as `sharp`, and round things of which there are many as `small`, which gives them fewer corners.
- **Action with a key:** add it to `KEY_ACTIONS`, `PAD_ACTIONS` and the defaults in `input/bindings.ts`, and use it in `InputManager` and `GamepadControls`. It then appears in the settings. Give new actions no default key that players may already use: if an important action is left without a key, `readBindings` resets all of them. Only new weapons may stay without one, because the wheel reaches them, too.
- **Target:** place one in a map's `targets`. A new kind needs an entry in `TargetConfig.ts` and a look in `TargetView.ts`.
- **Style:** extend `BaseStyle`, add its id to `STYLE_IDS`, register it in `createStyle.ts`, and give it a name in `STYLE_NAMES` and a label in `PreviewScene.ts`.
- **Sound:** add a function to `SOUNDS` in `audio/sounds.ts` and play it by name. Nature sounds go into `audio/ambience.ts`. A browser test checks the volume of every sound.
