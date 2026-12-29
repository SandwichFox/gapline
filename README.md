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

Gapline started from a simple wish: watch a race with every gap, tyre and pit stop in view,
on your own server, without a pile of browser tabs. It grew a bit since then. 🏎️

![The live dashboard: timing tower, track map and race control](docs/screenshots/dashboard.webp)

<a id="quick-start"></a>

## 🚦 Lights out: quick start

<a id="docker-recommended"></a>

Gapline ships as a Docker image for amd64 and arm64, so a Raspberry Pi in the cupboard works
just as well as a big server. The image is private for now, so log in once with a GitHub token
(classic) that has the `read:packages` scope: `docker login ghcr.io -u SandwichFox`.

Then, next to `docker-compose.yml` from this repository:

```sh
cp .env.example .env    # optional: add F1TV_TOKEN, ADMIN_TOKEN …
docker compose pull
docker compose up -d
```

Open <http://localhost:3000> and you're on the grid.

No race on right now? From a source checkout, `pnpm demo` followed by
`LIVE_SOURCE=simulate:demo-race pnpm dev` plays a made-up Demo Grand Prix as if it were live.

Updates, pinned releases, [Traefik](docs/installation.md#behind-traefik) and running from source
are all in the [installation guide](docs/installation.md).

<a id="features"></a>

## 🏁 What's in the garage

- **Live timing:** the timing tower, race control, a track map (in 3D if you like), rain radar, tyres and pit stops. Every session is recorded, and Sync with TV lines the data up with your stream.
- **Replays:** missed the race? Watch it back from F1's archive (2018 on), OpenF1 (2023 on) or lap by lap all the way to 1996, with key moments, chapters and a spoiler-free mode.
- **Schedule:** the whole season on a map, every session in your time zone, with forecasts and podiums.
- **Strategy:** the Wheel of Doom shows where a driver would rejoin after a stop right now. Undercuts, pit windows, a sandbox for stop plans and a live guess at who wins.
- **Analysis:** lap and telemetry comparisons, long runs, qualifying cut-offs, standings, head-to-heads, and CSV or PNG exports for the group chat.
- **F1 25:** plug in your own races from the game: timing, position, fuel, tyres and damage.
- **Make it yours:** OBS overlays, custom layouts, three designs with themes, pop-outs, and an app on your phone with push alerts.
- **Webhooks:** red flag? Your Discord, Slack, Telegram or ntfy hears about it too.

The [full tour with screenshots](docs/features.md) has every detail.

## 🔧 Good to know

- Basic live timing works without an F1 TV token. Car positions, telemetry, pit stop times and the championship prediction need one, and Access is enough; the [F1 TV guide](docs/f1-tv.md) shows how to get it.
- The phone app and push alerts need HTTPS (or localhost).
- Strategy numbers are educated guesses, and the team radio transcripts mishear now and then. Just like the real pit wall.
- The dashboard speaks six languages. Race control and radio translations and push texts come in German or English.

<a id="guides"></a>

## 📚 Guides

<a id="highlights"></a><a id="f1-tv-token"></a><a id="stream-overlay-obs"></a><a id="f1-25-game-mode"></a><a id="server-somewhere-else-the-relay"></a><a id="notifications-and-the-app-on-your-phone"></a><a id="team-radio-as-text"></a><a id="how-the-wheel-of-doom-works"></a><a id="custom-designs"></a><a id="keyboard-shortcuts"></a><a id="data-sources"></a><a id="behind-traefik"></a>

| Getting set up                                       | Having fun with it                                        |
| ---------------------------------------------------- | --------------------------------------------------------- |
| [Installation](docs/installation.md)                 | [Features and screenshots](docs/features.md)              |
| [Configuration](docs/configuration.md)               | [Strategy and the Wheel of Doom](docs/strategy.md)        |
| [F1 TV token and browser extension](docs/f1-tv.md)   | [Team radio as text](docs/team-radio.md)                  |
| [Phone app and notifications](docs/notifications.md) | [OBS stream overlays](docs/overlays.md)                   |
| [F1 25 telemetry and relay](docs/game-telemetry.md)  | [Custom designs](docs/custom-designs.md)                  |
| [Troubleshooting](docs/troubleshooting.md)           | [Keyboard shortcuts](docs/features.md#keyboard-shortcuts) |
| [Data sources](docs/data-sources.md)                 |                                                           |

<a id="configuration"></a>

## ⚙️ Setup tweaks

<a id="3d-track-map"></a><a id="behind-a-proxy"></a>

Everything is optional; Gapline runs fine out of the box. [.env.example](.env.example) lists every
knob, and these are the ones worth turning first:

| Variable       | What it does                                                                  |
| -------------- | ----------------------------------------------------------------------------- |
| `F1TV_TOKEN`   | Unlocks car positions, telemetry and the F1 archive                           |
| `ADMIN_TOKEN`  | Enables token management, session deletion and the admin page (`/admin`)      |
| `MAPBOX_TOKEN` | Public Mapbox token (`pk.…`) for the 3D track map and the schedule globe      |
| `DATA_DIR`     | Where recordings, replays, caches and credentials are kept (default `./data`) |

The [configuration guide](docs/configuration.md) goes deeper: caching, custom designs and
outbound proxies.

<a id="development"></a>

## 🛠️ Under the hood

Gapline is a TypeScript pnpm workspace: shared state and strategy in `packages/core`, a
Fastify/WebSocket server in `apps/server`, a React/Vite/Tailwind dashboard in `apps/web`, and a
small browser extension for the F1 TV token in `apps/extension`. Want to tinker? Start here:

- [Contributing](CONTRIBUTING.md): local setup, tests and validation.
- [Architecture](docs/architecture.md): event timelines, playback and where things live.
- [Development guide](AGENTS.md): repository workflow and conventions.

<a id="license"></a>

## 📜 License

Gapline's code is released under the [MIT License](LICENSE).

That covers the code only. The data it shows (timing, telemetry, radio, circuit outlines,
forecasts) comes from the [data sources](docs/data-sources.md) and stays under their terms.

## Disclaimer

Gapline is an unofficial project and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V. The F1 25 game is a trademark of Electronic Arts. Data belongs to its respective owners and is meant for personal, non-commercial use.
