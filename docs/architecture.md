# Architecture

Gapline uses a shared event model so live timing, recorded sessions, downloaded replays
and F1 25 game telemetry can use the same dashboard and strategy calculations.

## From a source to the dashboard

1. The server receives or downloads source data and converts it into F1-format topic events.
2. A timeline holds session events and supports reconstructing state at a chosen time.
3. A per-client playback cursor selects the visible time. Live mode follows now minus a
   broadcast delay; replay mode advances at the selected speed and supports seeking.
4. The server sends snapshots, events, telemetry and clock messages over WebSocket.
5. The web client applies those messages to session state and renders panels using shared
   selectors and calculations.

See the [README's data sources](../README.md#data-sources) for source availability and
credential requirements.

## Where to look

- [Core state](../packages/core/src/state/state.ts) and
  [delta merging](../packages/core/src/state/merge.ts): turning topic updates into session state.
- [Selectors](../packages/core/src/state/selectors.ts) and
  [strategy](../packages/core/src/strategy): deriving timing and strategy information from that
  state.
- [Protocol](../packages/core/src/protocol/protocol.ts): shared WebSocket message definitions.
- [Server sources](../apps/server/src/sources): replay providers and external data adapters.
- [Timeline](../apps/server/src/timeline/timeline.ts) and
  [playback cursor](../apps/server/src/timeline/cursor.ts): reconstruction, seeking, delay and speed.
- [WebSocket handler](../apps/server/src/ws/handler.ts): client commands and session connections.
- [Client connection](../apps/web/src/lib/session/connection.ts) and
  [session store](../apps/web/src/lib/session/store.ts): connection lifecycle and streamed state.
- [Telemetry buffer](../apps/web/src/lib/session/telemetry-buffer.ts): client telemetry history.
- [Pages](../apps/web/src/pages) and [translations](../apps/web/src/i18n): dashboard presentation.

## Playback boundaries

A seek sends a snapshot for the selected time, including recent telemetry. The client
replaces its state and clears/repopulates its telemetry buffer. Changes that only handle
incremental updates can therefore work during normal playback but fail after a seek.
Test both paths when changing derived state or telemetry.

Use the playback clock for information about the session being watched. Wall-clock time
and the latest available source event are not necessarily the viewer's current time:
replays can pause and live viewers can apply a broadcast delay.

Scan the TV (Sync with TV) is the one place the browser asks for data past its delay: it
compares tower pictures with `GET /api/live/tower-log`, which reaches up to the live edge
(`apps/server/src/http/towerlog.ts`, matching in `packages/core/src/state/towersync.ts`).
That data is only compared, never shown, so it can't spoil the picture.

Sources provide different capabilities. Treat missing telemetry or positions as absent
data, and use the protocol's capabilities to decide which features are available. Avoid
assuming that every replay contains the same detail as a live F1 TV feed.

## Storage and builds

The server stores recordings, downloaded sessions and caches under `DATA_DIR` (`./data`
by default). The Compose deployment mounts this as `/data`. Browser preferences and
playback state are handled separately in the web client.

The root build runs extension, web and server builds in order. The production server
serves the built web app; development uses Vite with API/WebSocket proxying. Playwright
runs the production build with a dedicated synthetic data directory, as configured in
[playwright.config.ts](../playwright.config.ts) and [e2e/serve.mjs](../e2e/serve.mjs).

For commands and contribution checks, see [CONTRIBUTING.md](../CONTRIBUTING.md).
