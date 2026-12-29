<!-- Made from infrastructure/packages/readme.template.md and app.json: change those, then `npm run readme`. -->

# Splashyard

A colourful, child-friendly first-person game for the browser. Splash friendly bots with toy weapons in a playground, a backyard, a world of candy, a water park, a toy store, or on three big maps with pirates, castles and a space station, alone or in a team, or paint the map in your team's colour. Play by yourself or with up to seven friends.

![Bots in their costumes](docs/screenshots/bots.png)

One computer runs the server, and everybody else only opens its address. Rooms can only be found with a code, there is no chat, and parents can set limits.

**[Documentation](https://desvelao.github.io/splashyard/latest/)** · [Releases](https://github.com/Desvelao/splashyard/releases)

## Screenshots

| | |
|---|---|
| ![The main menu](docs/screenshots/readme-menu.png) | ![Choosing a costume, a colour and things to wear](docs/screenshots/readme-character.png) |
| The main menu | Your own character |
| ![Team Splash in the playground](docs/screenshots/readme-team-splash.png) | ![A river of chocolate in the world of candy](docs/screenshots/readme-candy-world.png) |
| Team Splash | Candy World |
| ![The beach of Pirate Island](docs/screenshots/readme-pirate-island.png) | |
| Pirate Island | |

## Quick start

```bash
mkdir splashyard
cd splashyard
curl -fLO https://github.com/Desvelao/splashyard/releases/latest/download/compose.yaml
docker compose up -d
```

Open http://localhost:8080. At first only this computer can connect. The accounts are in an encrypted file: [keep a copy of its password](https://desvelao.github.io/splashyard/latest/database/#the-password).

There are also packages for Debian, Ubuntu, Fedora and RHEL, and a tar for any Linux: see [Install](https://desvelao.github.io/splashyard/latest/install/).

**Children outside your own family:** the game keeps accounts of children, and the legal review for that (GDPR, COPPA) has not been done.

## Documentation

| | |
|---|---|
| Server | [Install](https://desvelao.github.io/splashyard/latest/install/), [settings](https://desvelao.github.io/splashyard/latest/server/), [HTTPS and certificates](https://desvelao.github.io/splashyard/latest/https/), [administration](https://desvelao.github.io/splashyard/latest/administration/), [accounts and backup](https://desvelao.github.io/splashyard/latest/database/), [update](https://desvelao.github.io/splashyard/latest/maintenance/), [troubleshooting](https://desvelao.github.io/splashyard/latest/troubleshooting/), [what is stored](https://desvelao.github.io/splashyard/latest/privacy/) |
| Play | [Controls, games, maps and weapons](https://desvelao.github.io/splashyard/latest/playing/), [play together](https://desvelao.github.io/splashyard/latest/together/), [accounts and progress](https://desvelao.github.io/splashyard/latest/accounts/), [known limitations](https://desvelao.github.io/splashyard/latest/limitations/) |

The sources of these pages are in [docs](docs/index.md). `docker compose up docs` serves them at http://localhost:8000.

## Development

`docker compose up` runs the game from the sources at http://localhost:5173.

- [Run from the sources](docs/from-sources.md), also for others to play
- [Development](docs/development.md): commands, tests and releases
- [Architecture](docs/architecture.md): how the code is organized, and how to add weapons, maps and styles

## License

[MIT](LICENSE). The licences of what the game is built with come with every release, in `THIRD-PARTY-LICENSES.txt`.
