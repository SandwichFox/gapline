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

## Quick start

### Docker (recommended)

The image is published as `ghcr.io/sandwichfox/gapline` for amd64 and arm64 (Raspberry Pi, ARM-based NAS, Apple Silicon). The package is private, so log in once on the machine that runs it:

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
- To stay on one release instead of `latest`, use its tag, e.g. `ghcr.io/sandwichfox/gapline:0.1`; see the [changelog](CHANGELOG.md) for what changed.
- To update, run `docker compose pull && docker compose up -d` again. To build the image from source instead, use `docker compose up -d --build`.
- Behind Traefik, see [Behind Traefik](#behind-traefik).
- Installs from before the rename to Gapline use `ghcr.io/sandwichfox/f1-dash`, which no longer gets updates: change `image:` in your `docker-compose.yml` to `ghcr.io/sandwichfox/gapline:latest`.

### Behind Traefik

[docker-compose.traefik.yml](docker-compose.traefik.yml) runs the dashboard behind an existing
Traefik (v2 or v3) with HTTPS instead of publishing port 3000. Traefik must already run with an
HTTPS entry point and a certificate resolver, and share an external Docker network with the
dashboard (`docker network create proxy` if there is none yet). Set at least the domain in `.env`:

```sh
GAPLINE_HOST=f1.example.com
# Optional, with their defaults:
# TRAEFIK_NETWORK=proxy
# TRAEFIK_ENTRYPOINT=websecure
# TRAEFIK_CERTRESOLVER=letsencrypt
```

Then start it with both files (Docker Compose 2.24.4 or later):

```sh
docker compose -f docker-compose.yml -f docker-compose.traefik.yml up -d
```

- WebSockets (the live feed on `/ws` and game relays) pass through Traefik without extra settings.
- Port 3000 is no longer published on the host; the F1 25 game's UDP port 20777 still is, because
  Traefik only forwards it with a separate UDP entry point.
- The server takes the visitor's address, `https` and the host name from Traefik's
  `X-Forwarded-*` headers, from private networks only (`TRUST_PROXY=loopback,uniquelocal`).
  Without the override file it trusts every proxy, as before; see `TRUST_PROXY` in
  [.env.example](.env.example).
- Using file-based Traefik configuration instead of labels, point a router for your domain at
  `http://gapline:3000` on the shared network.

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

- **Weather radar:** the Weather panel says where the nearest rain is, its intensity and whether it is approaching (with a rough arrival time), and opens animated RainViewer radar for the last two hours full screen. Add the Weather radar panel from the layout controls to keep it on the dashboard. The map follows the light or dark theme and shows the circuit, distance rings and a line to the nearest rain; step through frames with the buttons or the arrow keys, and play them with Space. Distances and arrival times are estimates from the radar images. Radar shows current conditions, including during replays; it does not follow replay time or broadcast delay. Tiles load directly from RainViewer and Esri's grey base maps; no API key is needed. Coverage depends on the radar provider.
- **Live timing:** timing tower, race control, track map (optionally in 3D on Mapbox), weather, tyres and pit stops, with automatic session recording. Sync with TV matches the data to your stream, and can find the delay by itself from the timing tower on your TV.
- **Replays:** F1 archive sessions from 2018 with a token, OpenF1 sessions from 2023, and historical races back to 1996 lap by lap. Includes key moments, spoiler-free mode and saved playback progress. A preview rates each stored session's excitement before watching; the player's timeline shows how much happened on each lap, jumps to chapters (start, safety cars, pit window, final laps), follows one driver and can play only the highlights or the quiet stretches faster. Sessions can be put on a watch-later list, and the search covers every season.
- **Schedule:** the season on a map with every circuit, a strip of all weekends with their circuit shapes, and each weekend's sessions at your time or the track's, its forecast and, once done, its podium.
- **Strategy:** Wheel of Doom, undercut/overcut estimates, pit windows, a sandbox for comparing stop plans and a live race prediction with each car's chance to win.
- **Analysis:** lap and telemetry comparisons, practice long runs, qualifying projections and Q1/Q2/Q3 progression with cut-off margins and best sectors, session summaries, championship standings, driver and team pages with a head-to-head of any two drivers, a consistency table and season pit stop statistics, CSV export of laps and telemetry, and PNG cards for summaries, standings and driver comparisons.
- **F1 25:** your game's timing, track position, fuel, battery, tyres and damage from UDP telemetry, and your progress track by track across recorded sessions.
- **Overlays and personalisation:** OBS widgets that follow playback, custom layouts, three designs (F1, Broadcast and Studio) with dark/light and colour themes, unofficial custom designs (CSS from the server's designs folder or uploaded in a browser), pop-outs, mobile installation and push notifications.
- **Webhooks:** the same alerts in a Discord, Slack or Telegram chat, an ntfy topic or as JSON for your own automations.

See the [full feature guide and screenshots](docs/features.md) for details.

## Requirements and limitations

- Basic live timing works without an F1 TV token. Live car positions, telemetry, pit stop times and championship prediction require one; Access is enough. Tokens expire after about four days and need a fresh sign-in on formula1.com to renew; the browser extension can [sign in automatically](docs/f1-tv.md#signing-in-automatically).
- OpenF1 replay downloads are free outside live sessions; downloading during a live session requires an OpenF1 access token. Available detail varies by source and season.
- Mobile installation and push notifications require HTTPS (or localhost). On iOS, install the app on the home screen before enabling push.
- Strategy results are estimates with editable assumptions. Team radio transcription can make mistakes; its models download on first use and run locally.
- Race control shows dismissible dashboard notifications as messages arrive in live timing and replay playback. Toggle pop-ups and the optional chime in Settings → Timing; loading or seeking does not announce historical messages.
- The interface supports six languages. Race control and team radio translations, and push notification texts, are available in German or English only.

## Guides

- <a id="highlights"></a> [Full features and screenshot gallery](docs/features.md)

- <a id="f1-tv-token"></a> [F1 TV token and browser extension](docs/f1-tv.md)

- <a id="stream-overlay-obs"></a> [OBS stream overlays](docs/overlays.md)

- <a id="f1-25-game-mode"></a><a id="server-somewhere-else-the-relay"></a> [F1 25 game telemetry and remote relay](docs/game-telemetry.md)

- <a id="notifications-and-the-app-on-your-phone"></a> [Mobile installation and notifications](docs/notifications.md)

- <a id="team-radio-as-text"></a> [Team radio transcription and translation](docs/team-radio.md)

- <a id="how-the-wheel-of-doom-works"></a> [Strategy tools and the Wheel of Doom model](docs/strategy.md)

- <a id="custom-designs"></a> [Custom designs: writing, installing and turning them off](docs/custom-designs.md)

- <a id="keyboard-shortcuts"></a> [Keyboard shortcuts](docs/features.md#keyboard-shortcuts)
- [Troubleshooting](docs/troubleshooting.md)

## Configuration

Copy [.env.example](.env.example) to `.env` for optional settings. It documents live sources,
authentication, game telemetry, notifications and team radio options. Set `ADMIN_TOKEN` to
manage the F1 TV token and game relays through the dashboard, to delete stored sessions
from the Analysis page, and for the server admin page (`/admin`, linked from Settings → About):
status, storage, webhooks and maintenance in one place. The admin page shows the server's
settings but does not change them; edit `.env` and restart for that.

<a id="3d-track-map"></a>

Set `MAPBOX_TOKEN` to a public Mapbox token (`pk.…`) for the **3D track map**: the track map
panel then gets a 2D/3D switch that shows the circuit on Mapbox's map, with terrain and buildings,
the cars moving on it live and in replays (as 3D cars in their teams' colours, with their tyres'
compound on the sidewalls, when you zoom in close; drawn with three.js),
a camera that can follow the selected driver, and an enlarged view with that driver's live data. The
view stays near the circuit: it can't be scrolled or zoomed out far past it. Browsers receive the token, so restrict it to your dashboard's URL in your
[Mapbox account](https://account.mapbox.com/access-tokens/); secret tokens (`sk.…`) are refused.
Mapbox's free tier covers 50,000 map loads a month, and a load is counted each time the 3D map
opens, not per frame. The circuits' locations come from
[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT); circuits it lacks, and F1 25
tracks before the server has fitted the real circuit, stay 2D. The same token puts the
**schedule** on a 3D globe with a dot for every circuit (one more map load each time the schedule
opens). On phones the globe loads only after tapping **Load the globe**, since it is heavy work for
them; until then, and without a token, the schedule shows the picked circuit tilted, with a car
lapping it. On the globe a car laps the circuit too, and **Drive a lap** rides along behind it.

Recordings, downloaded replays, caches and stored credentials live in `DATA_DIR` (`./data`
by default). Team logos, driver photos, cars and flags pass through the server, which keeps a copy
of each in `DATA_DIR/cache/media`, so after the first visit they load from your server and browsers
keep them for a year. Shortly after it starts, and every 15 minutes, the server also fetches the
start page's season data (schedule, standings, headshots and the season's pit stops from Jolpica
and DHL) ahead of visitors; set `CACHE_WARM=off` to leave that to the first visitor. In Docker, Compose fixes the container's bind address, port and data path;
change host ports and storage mounts in [docker-compose.yml](docker-compose.yml).

Custom designs that every browser can pick go into `DATA_DIR/designs` (or `DESIGNS_DIR`) as
`.css` files. They are unofficial: not made or checked by Gapline, and used at the user's own risk,
which Settings asks the user to confirm once. The server refuses any that would load from
elsewhere; see the [custom designs guide](docs/custom-designs.md), also for `?design=f1`, the way
back from a design that hides the settings.

<a id="behind-a-proxy"></a>

Outbound requests, including the live WebSocket and model downloads, follow `HTTPS_PROXY`
and `NO_PROXY`. For HTTPS access to the dashboard, see the
[mobile and notifications guide](docs/notifications.md).

## Data sources

| Source                                                                                                                                                     | Used for                                                                     | Notes                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| F1 live timing (SignalR Core)                                                                                                                              | Live sessions                                                                | Car data and positions need an F1 TV token                                  |
| Own recordings                                                                                                                                             | Replays                                                                      | Every live session the server sees                                          |
| F1 25 UDP telemetry                                                                                                                                        | Game mode                                                                    | Sent by the game on your network                                            |
| F1 session archive                                                                                                                                         | Replays 2018+                                                                | Needs an F1 TV token (Access is enough); preferred whenever it is available |
| [OpenF1](https://openf1.org)                                                                                                                               | Replays 2023+, driver headshots, stationary pit stop times 2025+             | Free outside live sessions; downloaded once and cached                      |
| [Jolpica](https://github.com/jolpica/jolpica-f1)                                                                                                           | Schedule, standings, results, season pit stops, lap-by-lap replays 1996–2022 |                                                                             |
| [DHL Fastest Pit Stop Award](https://inmotion.dhl/en/formula-1/fastest-pit-stop-award)                                                                     | Standing times of every pit stop 2018+, video of each race's fastest stop    | Read from DHL's award pages; videos play from DHL's server                  |
| [MultiViewer](https://multiviewer.app) circuit data                                                                                                        | Track maps, typical pit loss                                                 |                                                                             |
| formula1.com media                                                                                                                                         | Driver photos, team logos and cars (2024+), nationality flags                | Loaded by the browser; nothing is stored or bundled                         |
| [flagcdn](https://flagcdn.com)                                                                                                                             | Race country flags on the schedule                                           | Loaded by the browser                                                       |
| [Open-Meteo](https://open-meteo.com)                                                                                                                       | Weather forecasts for sessions                                               | Free, no key; CC BY 4.0                                                     |
| [Mapbox](https://www.mapbox.com)                                                                                                                           | 3D track map, schedule map                                                   | Optional; needs `MAPBOX_TOKEN`, free up to 50,000 map loads a month         |
| [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits)                                                                                            | Circuit locations for the 3D map, circuit shapes on the schedule             | MIT; bundled with the server                                                |
| ["2026 Redbull RB22"](https://sketchfab.com/3d-models/2026-redbull-rb22-0a3d24a58e0549d591a5a48c22eec383) by [Dave Love](https://sketchfab.com/Tyler_Dave) | The 3D map's car model, painted in each team's colour                        | CC BY 4.0; simplified and bundled (`apps/web/scripts/car-model.mjs`)        |
| [Hugging Face](https://huggingface.co)                                                                                                                     | Speech recognition and translation models                                    | Downloaded once, then everything runs on your server                        |

## Development

Gapline is a TypeScript pnpm workspace: shared state and strategy in `packages/core`, a
Fastify/WebSocket server in `apps/server`, a React/Vite dashboard in `apps/web`, and the
token browser extension in `apps/extension`.

- [Contributing](CONTRIBUTING.md): local setup, tests and validation.
- [Architecture](docs/architecture.md): event timelines, playback and code navigation.
- [Agent instructions](AGENTS.md): repository workflow for coding assistants.

`pnpm --filter @gapline/server import-capture <file>` converts a raw SignalR capture into a stored recording.

## License

Gapline's code is released under the [MIT License](LICENSE).

The licence covers this project's own code only. The data it shows (timing, telemetry, radio, circuit outlines, forecasts) comes from the sources listed under [Data sources](#data-sources) and stays under their terms.

## Disclaimer

Gapline is an unofficial project and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V. The F1 25 game is a trademark of Electronic Arts. Data belongs to its respective owners and is meant for personal, non-commercial use.
