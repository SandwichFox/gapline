# Installation

[Back to README](../README.md#quick-start)

## Docker (recommended)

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
- To stay on one release instead of `latest`, use its tag, e.g. `ghcr.io/sandwichfox/gapline:0.1`; see the [changelog](../CHANGELOG.md) for what changed.
- To update, run `docker compose pull && docker compose up -d` again. To build the image from source instead, use `docker compose up -d --build`.
- Installs from before the rename to Gapline use `ghcr.io/sandwichfox/f1-dash`, which no longer gets updates: change `image:` in your `docker-compose.yml` to `ghcr.io/sandwichfox/gapline:latest`.

## Behind Traefik

[docker-compose.traefik.yml](../docker-compose.traefik.yml) runs the dashboard behind an existing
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
  [.env.example](../.env.example).
- Using file-based Traefik configuration instead of labels, point a router for your domain at
  `http://gapline:3000` on the shared network.

## From source

Requires Node.js 22.12+ and pnpm 10 (`corepack enable`).

```sh
pnpm install --frozen-lockfile
pnpm dev          # server on :3000, web app on :5173 (proxying /api and /ws)
```

Production build: `pnpm build && pnpm start`.

## Try it without live data

```sh
pnpm demo                                  # writes a synthetic "Demo Grand Prix" to ./data
LIVE_SOURCE=simulate:demo-race pnpm dev    # plays it as if it were live
```

The demo session is entirely made up: fictional drivers and teams. It's the same data the end-to-end tests use, and the one in the screenshots.

`pnpm --filter @gapline/server import-capture <file>` converts a raw SignalR capture into a stored recording.
