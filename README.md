<p align="center">
  <img src="apps/web/public/favicon.svg" alt="Gapline logo" width="96" height="96">
</p>

<h1 align="center">Gapline</h1>

<p align="center">
  A self-hosted Formula 1 dashboard: live timing, replays of past races, strategy tools,<br>
  stream overlays, and your own races in the <b>F1 25</b> game.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-E10600?style=for-the-badge&labelColor=27272A" alt="License: MIT"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-%3E%3D22.12-18181B?style=for-the-badge&labelColor=27272A&logo=nodedotjs&logoColor=5FA04E" alt="Node.js 22.12 or newer"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/pnpm-10.28.0-18181B?style=for-the-badge&labelColor=27272A&logo=pnpm&logoColor=F69220" alt="pnpm 10.28.0"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#guides">Guides</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#development">Development</a>
</p>

![The live dashboard: timing tower, track map and race control](docs/screenshots/dashboard.webp)

## Quick start

<a id="docker-recommended"></a>

The Docker image `ghcr.io/sandwichfox/gapline` runs on amd64 and arm64. The package is private,
so first log in with a GitHub token (classic) that has the `read:packages` scope:
`docker login ghcr.io -u SandwichFox`. Then, next to `docker-compose.yml` from this repository:

```sh
cp .env.example .env    # optional: add F1TV_TOKEN, ADMIN_TOKEN …
docker compose pull
docker compose up -d
```

Open <http://localhost:3000>. To try it without live data, run `pnpm demo` and then
`LIVE_SOURCE=simulate:demo-race pnpm dev` from a source checkout.

The [installation guide](docs/installation.md) covers updates, pinning a release,
[running behind Traefik](docs/installation.md#behind-traefik), running from source and the demo session.

## Features

- **Live timing:** timing tower, race control, track map (optionally in 3D), weather with rain radar, tyres and pit stops, with automatic recording and Sync with TV.
- **Replays:** F1 archive sessions from 2018, OpenF1 from 2023 and races back to 1996 lap by lap, with key moments, chapters and spoiler-free mode.
- **Schedule:** the season on a map, every weekend's sessions at your time or the track's, forecasts and podiums.
- **Strategy:** Wheel of Doom, undercut/overcut, pit windows, a stop-plan sandbox and a live race prediction.
- **Analysis:** lap and telemetry comparisons, long runs, qualifying progression, standings, driver and team pages, CSV and PNG export.
- **F1 25:** your own game's timing, position, fuel, tyres and damage from UDP telemetry.
- **Overlays and personalisation:** OBS widgets, custom layouts, three designs with themes, pop-outs, phone install and push notifications.
- **Webhooks:** alerts in Discord, Slack, Telegram, ntfy or as JSON.

See the [full feature guide and screenshots](docs/features.md).

## Requirements and limitations

- Basic live timing works without an F1 TV token. Car positions, telemetry, pit stop times and the championship prediction need one (Access is enough); see the [F1 TV guide](docs/f1-tv.md).
- Phone installation and push notifications need HTTPS (or localhost).
- Strategy results are estimates, and team radio transcription can make mistakes.
- The interface comes in six languages; race control and radio translations and push texts are German or English only.

## Guides

<a id="highlights"></a><a id="f1-tv-token"></a><a id="stream-overlay-obs"></a><a id="f1-25-game-mode"></a><a id="server-somewhere-else-the-relay"></a><a id="notifications-and-the-app-on-your-phone"></a><a id="team-radio-as-text"></a><a id="how-the-wheel-of-doom-works"></a><a id="custom-designs"></a><a id="keyboard-shortcuts"></a><a id="data-sources"></a><a id="behind-traefik"></a>

| Setup                                                | Features                                                  |
| ---------------------------------------------------- | --------------------------------------------------------- |
| [Installation](docs/installation.md)                 | [Features and screenshots](docs/features.md)              |
| [Configuration](docs/configuration.md)               | [Strategy and the Wheel of Doom](docs/strategy.md)        |
| [F1 TV token and browser extension](docs/f1-tv.md)   | [Team radio as text](docs/team-radio.md)                  |
| [Phone app and notifications](docs/notifications.md) | [OBS stream overlays](docs/overlays.md)                   |
| [F1 25 telemetry and relay](docs/game-telemetry.md)  | [Custom designs](docs/custom-designs.md)                  |
| [Troubleshooting](docs/troubleshooting.md)           | [Keyboard shortcuts](docs/features.md#keyboard-shortcuts) |
| [Data sources](docs/data-sources.md)                 |                                                           |

## Configuration

<a id="3d-track-map"></a><a id="behind-a-proxy"></a>

All settings are optional and documented in [.env.example](.env.example). The most useful ones:

| Variable       | What it does                                                                  |
| -------------- | ----------------------------------------------------------------------------- |
| `F1TV_TOKEN`   | Unlocks car positions, telemetry and the F1 archive                           |
| `ADMIN_TOKEN`  | Enables token management, session deletion and the admin page (`/admin`)      |
| `MAPBOX_TOKEN` | Public Mapbox token (`pk.…`) for the 3D track map and the schedule globe      |
| `DATA_DIR`     | Where recordings, replays, caches and credentials are kept (default `./data`) |

The [configuration guide](docs/configuration.md) explains these in detail, along with caching,
custom designs and outbound proxies.

## Development

Gapline is a TypeScript pnpm workspace: shared state and strategy in `packages/core`, a
Fastify/WebSocket server in `apps/server`, a React/Vite/Tailwind dashboard in `apps/web`, and the
token browser extension in `apps/extension`.

- [Contributing](CONTRIBUTING.md): local setup, tests and validation.
- [Architecture](docs/architecture.md): event timelines, playback and code navigation.
- [Development guide](AGENTS.md): repository workflow and conventions.

## License

Gapline's code is released under the [MIT License](LICENSE).

The licence covers this project's own code only. The data it shows (timing, telemetry, radio, circuit outlines, forecasts) comes from the sources listed in [Data sources](docs/data-sources.md) and stays under their terms.

## Disclaimer

Gapline is an unofficial project and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V. The F1 25 game is a trademark of Electronic Arts. Data belongs to its respective owners and is meant for personal, non-commercial use.
