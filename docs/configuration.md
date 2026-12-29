# Configuration

[Back to README](../README.md#configuration)

Copy [.env.example](../.env.example) to `.env` for optional settings. It documents every
option: live sources, authentication, game telemetry, notifications and team radio. In
Docker, Compose fixes the container's bind address, port and data path; change host ports
and storage mounts in [docker-compose.yml](../docker-compose.yml).

## Admin access

Set `ADMIN_TOKEN` to manage the F1 TV token and game relays through the dashboard, to delete
stored sessions from the Analysis page, and for the server admin page (`/admin`, linked from
Settings → About): status, storage, webhooks and maintenance in one place. The admin page
shows the server's settings but does not change them; edit `.env` and restart for that.

## 3D track map

Set `MAPBOX_TOKEN` to a public Mapbox token (`pk.…`) for the **3D track map**: the track map
panel then gets a 2D/3D switch that shows the circuit on Mapbox's map, with terrain and buildings,
the cars moving on it live and in replays (as 3D cars in their teams' colours, with their tyres'
compound on the sidewalls, when you zoom in close; drawn with three.js),
a camera that can follow the selected driver, and an enlarged view with that driver's live data. The
view stays near the circuit: it can't be scrolled or zoomed out far past it.

- Browsers receive the token, so restrict it to your dashboard's URL in your
  [Mapbox account](https://account.mapbox.com/access-tokens/); secret tokens (`sk.…`) are refused.
- Mapbox's free tier covers 50,000 map loads a month, and a load is counted each time the 3D map
  opens, not per frame.
- The circuits' locations come from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits)
  (MIT); circuits it lacks, and F1 25 tracks before the server has fitted the real circuit, stay 2D.

The same token puts the **schedule** on a 3D globe with a dot for every circuit (one more map load
each time the schedule opens). On phones the globe loads only after tapping **Load the globe**,
since it is heavy work for them; until then, and without a token, the schedule shows the picked
circuit tilted, with a car lapping it. On the globe a car laps the circuit too, and **Drive a lap**
rides along behind it.

## Data and caches

Recordings, downloaded replays, caches and stored credentials live in `DATA_DIR` (`./data`
by default). Team logos, driver photos, cars and flags pass through the server, which keeps a copy
of each in `DATA_DIR/cache/media`, so after the first visit they load from your server and browsers
keep them for a year. Shortly after it starts, and every 15 minutes, the server also fetches the
start page's season data (schedule, standings, headshots and the season's pit stops from Jolpica
and DHL) ahead of visitors; set `CACHE_WARM=off` to leave that to the first visitor.

## Custom designs

Custom designs that every browser can pick go into `DATA_DIR/designs` (or `DESIGNS_DIR`) as
`.css` files. They are unofficial: not made or checked by Gapline, and used at the user's own risk,
which Settings asks the user to confirm once. The server refuses any that would load from
elsewhere; see the [custom designs guide](custom-designs.md), also for `?design=f1`, the way
back from a design that hides the settings.

## Outbound proxy and HTTPS

Outbound requests, including the live WebSocket and model downloads, follow `HTTPS_PROXY`
and `NO_PROXY`. For HTTPS access to the dashboard, see [Behind Traefik](installation.md#behind-traefik)
and the [mobile and notifications guide](notifications.md).
