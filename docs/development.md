# Development

Everything runs in Docker. Do not run `npm` on the host. How to run the game from the sources is described [here](from-sources.md).

## Commands

| Task | Command |
|---|---|
| Start website and game server | `docker compose up` (add `-d` for the background) |
| Start only the website, to play alone | `docker compose up app` |
| Stop it | `docker compose down` |
| Install dependencies after `package.json` changes | `docker compose run --rm app npm install` |
| Add a dependency | `docker compose run --rm app npm install <package>` |
| Check types | `docker compose run --rm app npm run typecheck` |
| Run all unit tests, with a database | `docker compose run --rm test` |
| Run unit tests without a database | `docker compose run --rm app npm test` |
| Run browser tests | `docker compose run --rm e2e` |
| Build for production into `dist/` and `dist-server/` | `docker compose run --rm app npm run build` |

The game is at http://localhost:5173 and reloads when a source file changes. The game server restarts then, too, which ends all rooms. After installing or adding a dependency, run `docker compose restart app server`.

The image already contains the dependencies, so a fresh clone needs no install step.

The development version reads `config/server.yaml`, too; restart it with `docker compose restart server` after changing the file by hand. Its panel is at http://localhost:5174/manage/ once the file has an `admin` part. Its accounts are in the volume `data`, with the password in `config/database-dev.password`; **`docker compose down -v` deletes them**.

Changes to the tables are listed in `server/accounts/migrations.ts`, once for each database, and run when the server starts. Never edit one that has been released; add another one, to both lists.

## Tests

- **Unit tests** (`tests/`, Vitest) run the game rules and the real physics engine in Node, without a browser: movement, jumping, collisions, camera limits, projectiles, firing modes, ammunition, reloading, weapon switching, area splashes, targets, bots, scoring, results, settings, animation, and whole matches of every game on every map. They also check each map: spawn points, bot paths, areas, and that nothing overlaps.
- **Network tests** (`tests/net/`) connect the browser part and the server part of the game: first through a pretended connection with delays, then through a real server. They also send nonsense, floods and cheating attempts.
- **Account tests** (`tests/accounts/`, `tests/net/accounts.test.ts`) check signing in, the parents' settings, progress and room permissions. The rules run three times: in memory, in a file (SQLite) and in PostgreSQL. So do those of the panel, but not in memory. `docker compose run --rm test` brings a database for this that keeps nothing.
- **Tests without nginx** (`tests/net/front.test.ts`, `tests/net/tls.test.ts`) check what an installed game does itself: the website, limits, and HTTPS.
- **The name** (`tests/separation.test.ts`) may only be in `app.json`.
- **Browser tests** (`e2e/`, Playwright) play the game in headless browsers, mostly Chromium. The gameplay tests fail on any console error or warning. They start the development server if it is not running. They create accounts there and delete them again; user names begin with `e2e_`. They expect the default settings of the server, so check `config/server.yaml` if they fail. The first run downloads a large image.
- A full run of the browser tests takes several minutes. For part of it, use for example `docker compose run --rm e2e npx playwright test modes`. Two parts can run at the same time, but not more: without a graphics card the game becomes too slow, and tests fail. Use another folder for each, such as `--output=test-results/b`. Do not edit source files during a run: the page reloads and tests fail.
- Browser tests overwrite the pictures in `docs/screenshots/` and `docs/style-preview/`. Look at them after visual changes: a passing test does not mean that it looks right. Git ignores them, except `bots.png` and `readme-*.png`, which the README and the documentation show: commit a new one only on purpose. No test takes the `readme-*.png` again, so replace them by hand after visual changes.
- The player's settings are stored in the browser under `@APP_ID@-settings`. Browser tests start without them.
- In development, `window.__game` gives access to the running game, which the browser tests use. It does not exist in production builds.

- `e2e/browsers.spec.ts` also runs in WebKit, the engine of Safari, where it plays by touch. Firefox cannot draw in 3D in the test container, so it is skipped and has to be checked by hand.
- `e2e/pwa.spec.ts` builds the game and serves it itself, because the development server has no service worker.
- `e2e/controller.spec.ts` pretends to be a controller by replacing `navigator.getGamepads`.
- `e2e/accessibility.spec.ts` goes through the menus with the keyboard only and checks every screen with [axe](https://github.com/dequelabs/axe-core). It also tries the options of "Easier to play". It cannot replace trying a screen reader.
- `e2e/touch.spec.ts` pretends to be a phone and a tablet with several fingers.

Headless tests cannot judge the feel of mouse and controller, sound quality or real frame rate. Check those by playing, also on real phones and tablets.

## Texts and languages

- **A new text:** write it in English inside `t('...')`, with values as `{name}`, and add it to `src/i18n/es.ts`. The type check fails if it is missing there. For names and descriptions in data, use `tText` where they are shown; a unit test finds those without a translation, and messages of the server, too.
- **One English word with two meanings** gets a remark that nobody sees, such as `Back|worn`.
- **A new language:** copy `es.ts`, use `Translation` as its type, and add it to `LANGUAGES` and `LOADERS` in `language.ts`. Add it to the test for the largest text in `e2e/accessibility.spec.ts`, because long words are the usual problem.
- The administration panel and this documentation are only in English.

## URL options

| URL | Result |
|---|---|
| `/?style=cel`, `/?style=toy` | Play in the given style, whatever the settings say |
| `/?map=playground`, `backyard`, `candy-world`, `water-park`, `toy-store`, `pirate-island`, `toy-castle` or `space-station` | Map selected at the start |
| `/?mode=splash-battle`, `team-splash`, `territory-control`, `golden-duck`, `capture-the-flag`, `balloon-hunt`, `last-one-dry` or `practice` | Game selected at the start |
| `/?bots=0` to `/?bots=7` | Number of bots at the start, whatever the settings say |
| `/?weapons=Only%20water` | Preset of weapons at the start, by its name |
| `/?level=peaceful`, `easy`, `normal`, `hard` or `expert` | Level of the bots at the start, whatever the settings say |
| `/?zones=1`, `/?zones=0` | Whether it counts where a hit lands, whatever the settings say |
| `/?minutes=2` | Length of a match, from 0.1 to 60 |
| `/?lag=100` | Pretends a slow connection: milliseconds each way, only in development |
| `/?preview&style=cel` | Small static scene for comparing styles |

Options can be combined: `/?map=backyard&mode=team-splash&bots=3&minutes=2`.

## Documentation

| Task | Command |
|---|---|
| Serve it at http://localhost:8000, reloading on changes | `docker compose up docs` |
| Build it, with an error for every broken link | `docker compose run --rm --no-deps docs mkdocs build --strict` |

- The pages are the files in `docs/`. `mkdocs.yml` has the menu: add new pages there. It also lists which pictures of the browser tests are part of the site.
- Write `\@APP_NAME@`, `\@APP_ID@`, `\@REPOSITORY@` and `\@DOCS@` in place of the name of the game and its addresses. `infrastructure/docs/hooks.py` fills them in from `app.json`.
- **README.md is generated.** Change `infrastructure/packages/readme.template.md` instead, then `docker compose run --rm --no-deps app npm run readme`.

## Releases

Move what is under "Unreleased" in `CHANGELOG.md` below the new version. The game shows the version of the tag, or that of `package.json` otherwise. The build fails if the files for browsers grow beyond `infrastructure/budget.mjs`.

| Task | Command |
|---|---|
| Make tar, deb and rpm in `release/` | `docker build --target packages --build-arg VERSION=0.1.0 --output release .` |
| Try them in clean systems | `infrastructure/packages/test-install.sh` |
| Make the image | `docker build --target release --build-arg VERSION=0.1.0 -t game .` |
| Browser test against that image | `docker compose --profile release up -d --build --wait release`, then `BASE_URL=http://releaseserver:8080 docker compose run --rm --no-deps e2e npx playwright test browsers`, then `docker compose --profile release rm -sf release` |

Only `browsers` works there: the other browser tests need `window.__game`.

**To release**, push a tag such as `v0.1.0`. `.github/workflows/release.yml` runs all checks, tries the packages, publishes the image to the `registry` in `app.json`, which has to be `ghcr.io/` and the owner of the repository on GitHub in small letters, and makes the release with all files: tar, deb, rpm, `compose.yaml` and `SHA256SUMS`. Then it publishes the documentation. A tag such as `v0.1.0-rc.1` makes a pre-release and leaves `latest` alone, both the image and the documentation. After the first one, make the image public in its settings on GitHub.

**The documentation of a release** goes into a folder of its own in the branch `gh-pages`, such as `v0.1.0/`. `latest/` is that of the last full release, and the address without a folder leads there. After the first release, choose **Settings** > **Pages** > **Deploy from a branch**, `gh-pages` and `/ (root)` on GitHub, and tick **Enforce HTTPS**.

**To rename the game**, change `id`, `name`, `repository`, `registry` and `docs` in `app.json`, then `docker compose run --rm --no-deps app npm run readme`. A new `id` also signs everybody out and forgets the settings in their browsers, and packages of the former name are not replaced by the new ones.

`infrastructure/packages/node.env` has the version of Node.js that the packages bring along, with its checksums.

## Things to know

- **Service worker.** Only production builds have one. If an old version seems to stick at http://localhost:8080, close all its tabs, or remove it in the browser's developer tools under Application.
- **Icons.** `public/icon.svg` is the original. The PNG files are pictures of it: rounded at 192 and 512 pixels, square at 180 for Apple, and square with a wider border as `maskable`.
- **`node_modules`** lives in a Docker volume. Docker also creates an empty `node_modules` folder in the project, which may belong to root. It is ignored by git and can stay. Editors on the host cannot resolve library types; use the type check command instead.
- **User ID.** The containers run as user 1000, the usual first user on Linux. If yours is another one (see `id`), run `export APP_UID=$(id -u) APP_GID=$(id -g)` and build again. Otherwise commands that write files fail with a permission error.
- **Playwright version.** The image tag in `compose.yaml` must match `@playwright/test` in `package.json`.
- **Broken or outdated dependencies.** Start over with `docker compose down`, `docker volume rm <folder>_node_modules`, with the name of this folder, and `docker compose up --build`. Do not use `down -v`: it also deletes all accounts.
- **Port in use.** Give other `ports` for `app` or `server` in `compose.override.yaml`, with `!override`.
