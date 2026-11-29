# Troubleshooting

Use the [README](../README.md) for installation and feature setup. This guide covers
common development and deployment problems.

## Node.js or pnpm is not found

Check the same shell that runs the project:

```sh
node --version
pnpm --version
```

The project requires Node.js 22.12+ and the pnpm version pinned in `package.json`.
Install or activate Node.js through your normal package/version manager, then enable
Corepack if available (`corepack enable`). If Corepack is unavailable, install it or
install the pinned pnpm version using pnpm's installation instructions. Reopen the shell
if the installer changed `PATH`, then run `pnpm install --frozen-lockfile`.

## The development page cannot reach the server

Run `pnpm dev` from the repository root; it starts both processes. Open port 5173 for
the Vite app and check the server output for startup errors on port 3000. Check whether
another process already owns either port. Vite needs to proxy both `/api` and `/ws`.

For a production installation, build with `pnpm build` before `pnpm start` and open port 3000. In Docker, the host port is the left side of the mapping in
[docker-compose.yml](../docker-compose.yml); changing `PORT` in `.env` does not override
Compose's fixed container port.

## Live timing is empty or car positions are missing

There may be no active session. To test the dashboard independently of the live feed:

```sh
pnpm demo
LIVE_SOURCE=simulate:demo-race pnpm dev
```

Live car positions and telemetry require an F1 TV token. Follow the
[token setup guide](f1-tv.md) to refresh an expired token. A functioning
basic timing feed does not imply that authenticated telemetry is available.

## Playwright cannot start or reports missing files

Run `pnpm build` before `pnpm e2e`. Install the browser with:

```sh
pnpm exec playwright install chromium
```

On Linux, missing system libraries may require
`pnpm exec playwright install --with-deps chromium`. Keep port 3100 free: Playwright
starts its own server and does not reuse an existing one. Its `e2e/.data` directory is
recreated on startup. Inspect failure screenshots and traces in `test-results`.

## F1 25 telemetry does not arrive

Check the [game setup guide](game-telemetry.md), especially UDP format 2025,
the destination IP address and port 20777. The destination must be the server's address
as reachable from the gaming device. Check that the firewall permits UDP and that another
telemetry application has not taken the same port.

Docker must publish `20777:20777/udp`, and the **F1 25** card on the admin page must have
the UDP port switched on (with the port the game sends to). If the server cannot be reached by UDP, use the
[remote relay](game-telemetry.md#server-somewhere-else-the-relay). To isolate dashboard behavior from game configuration,
run `pnpm --filter @gapline/server game:demo` against a local running server.

## Scan the TV doesn't offer the camera or screen sharing

Browsers only allow the camera and screen sharing on HTTPS pages or on `localhost`. On a
dashboard opened as `http://192.168.…` the scan offers a photo only, which works everywhere:
on a phone it opens the camera app. For live scanning put the dashboard behind HTTPS (see
[notifications](notifications.md), which need the same), or scan on the computer running it.
A shared tab that comes out black is a video player blocking capture: share the whole screen
instead, or use the camera.

## Firefox offers a zip instead of an installable extension

The dashboard only offers a signed `.xpi` when it matches the current extension build
exactly. After changing the extension, create and sign a new version as described in the
[Firefox signing guide](../apps/extension/signed/README.md). An old signed file does not
validate a new build.

## Collecting a useful report

Include the commit or image tag, operating system, browser, installation method and exact
steps. For playback issues, include the session, live/replay/game mode, playback position
and delay or speed. Say whether the demo reproduces the issue, and include the relevant
error output with credentials removed. Do not attach `.env`, stored tokens or your entire
`data` directory.
