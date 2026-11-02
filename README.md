<p align="center">
  <img src="apps/web/public/favicon.svg" alt="F1 Dash logo" width="96" height="96">
</p>

<h1 align="center">F1 Dash</h1>

<p align="center">
  A self-hosted Formula 1 dashboard: live timing, replays of past races, strategy tools,<br>
  stream overlays, and your own races in the <b>F1 25</b> game. In English, German, Spanish, French, Italian and Portuguese.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-E10600?style=for-the-badge&labelColor=27272A" alt="License: MIT"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-%3E%3D22.12-18181B?style=for-the-badge&labelColor=27272A&logo=nodedotjs&logoColor=5FA04E" alt="Node.js 22.12 or newer"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/pnpm-10.28.0-18181B?style=for-the-badge&labelColor=27272A&logo=pnpm&logoColor=F69220" alt="pnpm 10.28.0"></a>
</p>

<p align="center">
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-18181B?style=for-the-badge&logo=typescript&logoColor=60A5FA" alt="TypeScript"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-18181B?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React"></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-18181B?style=for-the-badge&logo=vite&logoColor=A78BFA" alt="Vite"></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-18181B?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS"></a>
  <a href="https://fastify.dev/"><img src="https://img.shields.io/badge/Fastify-18181B?style=for-the-badge&logo=fastify&logoColor=FFFFFF" alt="Fastify"></a>
  <a href="#docker-recommended"><img src="https://img.shields.io/badge/Docker-18181B?style=for-the-badge&logo=docker&logoColor=60A5FA" alt="Docker deployment"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#guides">Guides</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#development">Development</a>
</p>

![The live dashboard: timing tower, track map and race control](docs/screenshots/dashboard.webp)

<details>
<summary><b>Kurzfassung auf Deutsch</b></summary>

Selbst gehostetes F1-Dashboard mit Live-Timing, Rennleitung (auch auf Deutsch), Streckenkarte, Boxenfunk als Text und auf Deutsch, Telemetrie, Analyse-Seiten und Wiederholungen vergangener Rennen. Das **Wheel of Doom** zeigt, wo ein Fahrer nach einem Boxenstopp wieder einsetzen würde und ob ein Undercut oder Overcut eine Position bringt. Im **F1-25-Modus** zeigt das Dashboard deine eigenen Rennen im Spiel, aus dessen UDP-Telemetrie.

Start mit `docker compose pull && docker compose up -d` (einmalig vorher `docker login ghcr.io`, siehe [Docker](#docker-recommended)), dann `http://localhost:3000` öffnen. Die Oberfläche gibt es auf Deutsch, Englisch, Spanisch, Französisch, Italienisch und Portugiesisch.

Mit einem F1-TV-Token (Access reicht) kommen Live-Fahrzeugdaten und volle Wiederholungen ab 2018 dazu; das Token gilt etwa vier Tage. Ein neues Token gibt F1 nur bei einer neuen Anmeldung auf formula1.com aus. Die Browser-Erweiterung aus den Einstellungen schickt es dann von selbst ans Dashboard; ohne sie gibt es ein Lesezeichen, das man auf formula1.com anklickt.

</details>

## Quick start

### Docker (recommended)

The image is published as `ghcr.io/sandwichfox/f1-dash` for amd64 and arm64 (Raspberry Pi, ARM-based NAS, Apple Silicon). The package is private, so log in once on the machine that runs it:

1. Create a GitHub token (classic) with the `read:packages` scope: GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic).
2. Run `docker login ghcr.io -u SandwichFox` and enter the token as the password.

Then, next to `docker-compose.yml` from this repository:

```sh
cp .env.example .env    # optional: add F1TV_TOKEN, ADMIN_TOKEN …
docker compose pull
docker compose up -d
```

Open <http://localhost:3000>.

- Recordings, downloaded replays and caches are kept in `./data`; the container sets the folder's permissions itself.
- To use another port, change the left side of `ports` in `docker-compose.yml`.
- To update, run `docker compose pull && docker compose up -d` again. To build the image from source instead, use `docker compose up -d --build`.

### From source

Requires Node.js 22.12+ and pnpm 10 (`corepack enable`).

```sh
pnpm install --frozen-lockfile
pnpm dev          # server on :3000, web app on :5173 (proxying /api and /ws)
```

Production build: `pnpm build && pnpm start`.

### Try it without live data

```sh
pnpm demo                                  # writes a synthetic "Demo Grand Prix" to ./data
LIVE_SOURCE=simulate:demo-race pnpm dev    # plays it as if it were live
```

The demo session is entirely made up: fictional drivers and teams. It's the same data the end-to-end tests use, and the one in the screenshots.

## Features

- **Live timing:** timing tower, race control, track map, weather, tyres and pit stops, with automatic session recording.
- **Replays:** F1 archive sessions from 2018 with a token, OpenF1 sessions from 2023, and historical races back to 1996 lap by lap. Includes key moments, spoiler-free mode and saved playback progress.
- **Strategy:** Wheel of Doom, undercut/overcut estimates, pit windows and a sandbox for comparing stop plans.
- **Analysis:** lap and telemetry comparisons, practice long runs, qualifying projections, session summaries and championship standings.
- **F1 25:** your game's timing, track position, fuel, battery, tyres and damage from UDP telemetry.
- **Overlays and personalisation:** OBS widgets that follow playback, custom layouts, dark/light themes, pop-outs, mobile installation and push notifications.

See the [full feature guide and screenshots](docs/features.md) for details.

## Requirements and limitations

- Basic live timing works without an F1 TV token. Live car positions, telemetry, pit stop times and championship prediction require one; Access is enough. Tokens expire after about four days and need a fresh sign-in on formula1.com to renew.
- OpenF1 replay downloads are free outside live sessions; downloading during a live session requires an OpenF1 access token. Available detail varies by source and season.
- Mobile installation and push notifications require HTTPS (or localhost). On iOS, install the app on the home screen before enabling push.
- Strategy results are estimates with editable assumptions. Team radio transcription can make mistakes; its models download on first use and run locally.
- The interface supports six languages. Race control and team radio translations, and push notification texts, are available in German or English only.

## Guides

- <a id="highlights"></a> [Full features and screenshot gallery](docs/features.md)

- <a id="f1-tv-token"></a> [F1 TV token and browser extension](docs/f1-tv.md)

- <a id="stream-overlay-obs"></a> [OBS stream overlays](docs/overlays.md)

- <a id="f1-25-game-mode"></a><a id="server-somewhere-else-the-relay"></a> [F1 25 game telemetry and remote relay](docs/game-telemetry.md)

- <a id="notifications-and-the-app-on-your-phone"></a> [Mobile installation and notifications](docs/notifications.md)

- <a id="team-radio-as-text"></a> [Team radio transcription and translation](docs/team-radio.md)

- <a id="how-the-wheel-of-doom-works"></a> [Strategy tools and the Wheel of Doom model](docs/strategy.md)

- <a id="keyboard-shortcuts"></a> [Keyboard shortcuts](docs/features.md#keyboard-shortcuts)
- [Troubleshooting](docs/troubleshooting.md)

## Configuration

Copy [.env.example](.env.example) to `.env` for optional settings. It documents live sources,
authentication, game telemetry, notifications and team radio options. Set `ADMIN_TOKEN` to
manage the F1 TV token and game relays through the dashboard.

Recordings, downloaded replays, caches and stored credentials live in `DATA_DIR` (`./data`
by default). In Docker, Compose fixes the container's bind address, port and data path;
change host ports and storage mounts in [docker-compose.yml](docker-compose.yml).

<a id="behind-a-proxy"></a>

Outbound requests, including the live WebSocket and model downloads, follow `HTTPS_PROXY`
and `NO_PROXY`. For HTTPS access to the dashboard, see the
[mobile and notifications guide](docs/notifications.md).

## Data sources

| Source                                              | Used for                                                   | Notes                                                                       |
| --------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| F1 live timing (SignalR Core)                       | Live sessions                                              | Car data and positions need an F1 TV token                                  |
| Own recordings                                      | Replays                                                    | Every live session the server sees                                          |
| F1 25 UDP telemetry                                 | Game mode                                                  | Sent by the game on your network                                            |
| F1 session archive                                  | Replays 2018+                                              | Needs an F1 TV token (Access is enough); preferred whenever it is available |
| [OpenF1](https://openf1.org)                        | Replays 2023+                                              | Free outside live sessions; downloaded once and cached                      |
| [Jolpica](https://github.com/jolpica/jolpica-f1)    | Schedule, standings, results, lap-by-lap replays 1996–2022 |                                                                             |
| [MultiViewer](https://multiviewer.app) circuit data | Track maps, typical pit loss                               |                                                                             |
| [Open-Meteo](https://open-meteo.com)                | Weather forecasts for sessions                             | Free, no key; CC BY 4.0                                                     |
| [Hugging Face](https://huggingface.co)              | Speech recognition and translation models                  | Downloaded once, then everything runs on your server                        |

## Development

F1 Dash is a TypeScript pnpm workspace: shared state and strategy in `packages/core`, a
Fastify/WebSocket server in `apps/server`, a React/Vite dashboard in `apps/web`, and the
token browser extension in `apps/extension`.

- [Contributing](CONTRIBUTING.md): local setup, tests and validation.
- [Architecture](docs/architecture.md): event timelines, playback and code navigation.
- [Agent instructions](AGENTS.md): repository workflow for coding assistants.

`pnpm --filter @f1dash/server import-capture <file>` converts a raw SignalR capture into a stored recording.

## License

F1 Dash's code is released under the [MIT License](LICENSE).

The licence covers this project's own code only. The data it shows (timing, telemetry, radio, circuit outlines, forecasts) comes from the sources listed under [Data sources](#data-sources) and stays under their terms.

## Disclaimer

F1 Dash is an unofficial project and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V. The F1 25 game is a trademark of Electronic Arts. Data belongs to its respective owners and is meant for personal, non-commercial use.
