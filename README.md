<h1 align="center">F1 Dash</h1>

<p align="center">
  A self-hosted Formula 1 dashboard: live timing, replays of past races, strategy tools,<br>
  stream overlays, and your own races in the <b>F1 25</b> game. In English, German, Spanish, French, Italian and Portuguese.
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

## Highlights

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/strategy.webp" alt="Strategy layout with the Wheel of Doom and the undercut calculator"><br>
      <b>Strategy:</b> the Wheel of Doom shows where a driver would rejoin after a stop now; undercut, overcut and cheap-stop calculators next to it.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/game.webp" alt="F1 25 game mode with the real Zandvoort map and the car status panel"><br>
      <b>F1 25 game mode:</b> your own race from the game's telemetry, on the real circuit map, with fuel, battery, tyres and damage of your car.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/overlay.webp" alt="Stream overlay in the style of F1 TV's 2025 graphics: the timing tower and three lap cards with their sector times"><br>
      <b>Stream overlay for OBS:</b> see-through widgets in the style of the F1 TV graphics, lap cards with sector times for up to three cars included, that follow what your dashboard plays, live or replay.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/analysis.webp" alt="Lap time analysis with lap evolution, box plots and fastest laps"><br>
      <b>Analysis:</b> lap times, consistency and fastest laps; telemetry of up to six laps; the season at a glance.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/light.webp" alt="The start page with the light theme"><br>
      <b>Your look:</b> the F1 design in dark or light (here the start page) or a colour theme, accent colour, density, text size and more.
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/phone.webp" alt="The dashboard on a phone" width="230"><br>
      <b>On your phone:</b> install it as an app, with push notifications for red flags, safety cars and more.
    </td>
  </tr>
</table>

<sub>All screenshots show the made-up demo race that ships with F1 Dash (fictional drivers and teams).</sub>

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
pnpm install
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

<details open>
<summary><b>Live timing</b>: the tower, race control, the map and every session recorded</summary>

- Timing tower for race, qualifying and practice: gaps and intervals, last and best laps, sectors and mini-sectors coloured purple/green/yellow, tyres and tyre age, pit stops, positions gained, knockout zone in qualifying.
- Tower views for laps, sectors with speed traps, tyres (stint, age, best lap of the stint, last stop), the car (speed, revs, gear, throttle, brake for every car at once), the starting grid and qualifying.
- Race control feed with filters (flags, SC/VSC, stewards, track limits, DRS/overtake, blue flags), search, an optional chime, and the messages in German if you like.
- Track status, extrapolated session clock, when the session ends, lap counter, and weather with the forecast for the session.
- Track map with the start/finish line, the chosen driver's mini-sectors, yellow-flagged marshal sectors, SC/VSC/red colouring and live car positions (car positions need an F1 TV token).
- Where the cars may open their wings, on the track map: to 2025 the DRS zones and their detection points, read from where the cars actually opened them in that session (so they appear once a lap or two has been driven); from 2026 the Straight Mode zones and the Overtake Mode's detection and activation points as published for each circuit (F1's circuit guides and race-week reports), placed by the corners and marked approximate. Circuits without reliable reports (so far Canada, Austria, Bahrain, Mexico, Brazil, Las Vegas, Qatar and Abu Dhabi) show none. A switch on the map hides them.
- **Team radio as text:** every clip written down and translated into German on your own server ([see below](#team-radio-as-text)), with playback.
- Pit stops with average lane and stationary times, overall and per team; a driver panel, the starting grid with places gained, tyre strategy chart, lap time / position / gap charts, car telemetry, championship prediction.
- Every session the server sees is recorded, so it can be replayed straight afterwards.

</details>

<details>
<summary><b>Replays</b>: every session from 2018 (2023 without a token), races back to 1996</summary>

- Every session from 2018 on with an F1 TV token (from F1's own archive), every session from 2023 on without one (via OpenF1), your own recordings, and races back to 1996 replayed lap by lap (via Jolpica).
- The replays page puts the latest weekend up front, its race (or latest session) one click away with its summary, then every weekend of the season as a card, the latest first, to search by name or country and narrow down to races, sprints, qualifying, practice or the sessions already on this server.
- Play, pause, speeds from 0.5× to 16×, ±10 s and lap stepping, and a scrubber marked with laps, SC/VSC/red periods and notable messages.
- **Key moments** in a strip under the player: in a race every pass for a place, pit stop (with its time and the places before and after) and retirement, each new fastest lap, the safety cars, red flags and penalties; in qualifying each new fastest lap. One click jumps there (a pass from the start of its lap, a stop as the car comes in), `<` and `>` step through them, and a menu shows one kind only.
- **What did I miss?** on Live and Replay: a five- or ten-minute briefing of known passes, stops, penalties, retirements and flags, with current battles. Click an event to watch it; in Live, return to your saved broadcast delay. The briefing follows the playback cursor, including its delay.
- **Spoiler-free mode**, on Home, Replays, the replay player and in General settings: hides home results, calendar podiums, result/analysis/championship pages and future replay markers. A session summary becomes available after its replay reaches the end. Race push alerts are muted for this device while the mode is on; reminders remain active.
- **Continue watching:** this browser remembers the last position of up to 100 sessions; Home and Replays offer unfinished sessions. Explicit timestamp/lap links override saved progress, and the replay player can restart a session.
- Shareable links that open at a lap or a moment, with your drivers and layout.
- Download any stored session as a file.

</details>

<details>
<summary><b>Strategy</b>: Wheel of Doom, undercut/overcut, cheap stops, battles</summary>

- **Wheel of Doom:** the field laid out around one lap of time, with a ghost showing where the chosen driver would rejoin after a stop now. It flags traffic at the rejoin point, switches pit loss automatically between green, VSC and SC, and adds open time penalties from race control. ([How it works](#how-the-wheel-of-doom-works))
- **Undercut / overcut calculator** against any rival, with every model input visible and editable, plus an undercut threat indicator for the car behind and a **pit window** for the next stop. Until a stint has enough laps, tyre degradation comes from this weekend's practice long runs.
- **Cheap stop:** for every car, where it rejoins after a stop now versus under green flags, live under SC/VSC and as a what-if otherwise.
- **Strategy sensitivity:** undercut/overcut margins include ranges based on the input sources and independent stop variation. A range crossing zero marks the advantage uncertain. The spread is adjustable; these are sensitivity scenarios, not calibrated confidence intervals.
- **Strategy sandbox**, in the Strategy layout or the panel menu: freeze inputs at any race/replay lap and compare staying out, one stop and two stops through the finish, with a cumulative gap chart. Edit stop laps, compounds, each stop's pit loss, pace, degradation, warm-up and penalties. It checks observed/planned dry compound use (wet use and sprints are exempt); future stops start with green-flag loss. This is a free-air model without traffic, future weather, tyre inventory or a tyre-cliff model.
- Battle tracker: cars within DRS range, trains, closing rates and laps until DRS. Head-to-head driver comparison.

</details>

<details>
<summary><b>Analysis, practice and qualifying</b>: lap times, telemetry, long runs, the cut-off</summary>

- **Session summary:** a session in one page once it is over (Summary on a replay, or on Live after the flag): the result, a race's with the time penalties not served added; the fastest lap; who moved most from the grid; the penalties and whether they were served; every car's tyres; and the last team radio with its words. Copy as text puts the gist into a chat.
- **Analysis page:** the session up top with its Grand Prix, the weekend's other sessions a click away and its replay and summary. **Lap times:** the fastest lap, the best and steadiest pace at a glance, every lap over the race, consistency as box plots and the fastest laps, without pit laps and outliers (105/107/110 %).
- **Telemetry:** up to six laps, each with its time, gap and top speed, over the distance in one panel: the running gap, speed, throttle, brake, gear, revs, longitudinal and lateral g and the elevation.
- **Title fight** (on Standings): who can still win the championship with the points left, whether it is decided, and where the leader and each rival must finish for it to be decided at the next race; and whether the constructors' title is still open.
- **Season:** its figures at a glance (the leader, the most wins and poles, how many winners, how far along), every Grand Prix's winner and team, pole, sprint and podium, every driver's results round by round, and how often each finished where; the standings with positions after every round, share of the points and sortable statistics.
- **Lap comparison:** any two laps over the distance, with the running gap, speed, throttle, brake and gear, and a map coloured by who was faster where.
- **Long runs** in practice: race-pace stints with pace and degradation per compound.
- **Qualifying cut-off:** the projected order once the laps in progress are done, who is in danger, and what each car needs to get through. Theoretical best laps in the panel and as an optional tower column.

</details>

<details>
<summary><b>F1 25 game mode</b>: the dashboard for the races you drive</summary>

- Point the game's UDP telemetry at the server and the dashboard shows the session you drive: timing, gaps, sectors, tyres and pit stops, race control in F1's words (penalties, flags, safety car, incidents), car telemetry and the track map: the real circuit with its corner numbers, fitted onto the game's coordinates.
- A **car status** panel for your car (or any other): fuel, battery and deploy mode, wear and temperatures of each tyre, brake temperatures, damage and power unit wear.
- Your car is selected and marked **You** in the timing, the stream overlay and the map.
- Every game session is recorded and can be replayed, like a real race. F1's live timing stays one switch away.
- [Setting it up](#f1-25-game-mode)

</details>

<details>
<summary><b>Quality of life</b>: layouts, pop-outs, overlays, notifications, designs</summary>

- Drag-and-drop panel layout with Race, Quali, Strategy, Minimal, Practice and F1 25 presets, your own named layouts, and full screen.
- Pop any panel out into its own window or an always-on-top picture-in-picture window next to your stream.
- **Stream overlay for OBS:** a leaderboard, a session bar with laps and flags, race control messages with team radio subtitles, the track map, lap cards that run up to three cars' timed laps against the session's fastest with their sector times, the battle for a place with the gap and whether it is closing, every car's tyres and stops, each pit stop as it happens, the championship if the race ended now, the title fight (who would be champion if the race ended now), one car's telemetry, the starting grid and the first lap's movers, and the classification once the session is over (with time penalties applied), as see-through browser sources that follow what your dashboard plays. They come as TV graphics (the timing tower, the safety car in yellow across the top, race control banners in the flag's colour), as F1 TV's 2025 graphics (the tower with P1's number on red, the tyre as a coloured letter, a tab for a car in the pits) or like the app. ([Setting it up](#stream-overlay-obs))
- Command palette (`Ctrl/⌘ K`) and [keyboard shortcuts](#keyboard-shortcuts) (`?`).
- **Install as an app and get push notifications** for red flags, safety cars, rain, penalties, pit stops, undercut chances and the top three at the chequered flag, filtered to your favourite drivers and delayed by your broadcast delay so they don't spoil the TV picture (needs HTTPS, [see below](#notifications-and-the-app-on-your-phone)).
- Broadcast sync: align the live data with your TV using the session clock, the race start or a line crossing, and save presets per stream.
- **The F1 design**, after formula1.com: its colours (F1 carbon, its warm white and F1 red) and type, Titillium Web for text and Saira standing in for the Formula1 headline face (used instead where it is installed on your device; it is licensed, so the app doesn't ship it); headings in capitals, tabs underlined in red, grey filter chips, capsule buttons and menus, and its tables. Its layout too: the pages use the whole width under a site header with the pages in it (in a tab bar at the bottom on phones and tablets, like the F1 app's: every page with its name on a tablet; on a phone Home, Live, Replays and Schedule, and More, which opens the rest as a sheet from the bottom; Live wears a red dot while a session is on); the session is a strip across the page under it, with its numbers, the layout tools and the replay player; and a page has its title as a big heading with its controls. Dark, light or system, or a colour theme (Midnight, Carbon, Night race, Paddock, Racing green, High Contrast OLED Mode); accent colour; compact or comfortable density; text size; corners; panel spacing.
- English, German, Spanish, French, Italian and (Brazilian) Portuguese, picked from your browser's languages or in Settings; your local time zone or track time; km/h or mph, °C or °F. Race control and team radio translations, and push notification texts, are in German or English only.
- **Start page:** the next session with a countdown, its weather and a reminder, your latest sessions as a row of cards, the last race's top three in a results table with its replay, and the season as on formula1.com: the top three drivers or teams as cards in their team's colours and the first six in a table. The app opens there, or on Live while a session is on or F1 25 is sending (Settings → Open the app on).
- Schedule as on formula1.com: the next session with its countdown and forecast, the weekends to come as cards with their sessions (sprint weekends marked), and the weekends done with their podium in the team colours, the latest first. Reminders before sessions start, standings, and results per round.

</details>

## Guides

### F1 TV token

|                              | Without a token                                    | With an F1 TV token (Access is enough)         |
| ---------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| Live timing                  | Everything except the four below                   | Everything                                     |
| Live car positions           | –                                                  | ✓                                              |
| Live telemetry               | –                                                  | ✓                                              |
| Live pit stop times          | –                                                  | ✓                                              |
| Live championship prediction | –                                                  | ✓                                              |
| Replays                      | 2023 on, with positions and telemetry (via OpenF1) | 2018 on from F1's archive, team radio included |

An Access token has been confirmed to unlock live car data, positions, the championship prediction and the archive; Pro isn't required. Archive replays download in well under a minute per session.

1. Log in at formula1.com with your F1 TV account.
2. Open the browser's developer tools → Application/Storage → Cookies → `https://www.formula1.com`.
3. Copy the value of the `login-session` cookie.
4. Set it as `F1TV_TOKEN`, or paste it on the Settings page (requires `ADMIN_TOKEN`). You can paste the whole cookie value; the server extracts the token from it.

F1 only issues a new token when you sign in on formula1.com: browsing there keeps the one you have. To renew, sign out and sign in again, then hand the new token over in one of these ways (both need `ADMIN_TOKEN`).

**Automatically, with the browser extension** (Chrome, Edge, Brave and Firefox on a computer): it watches formula1.com's login cookie and sends each new token to your dashboard, and its icon gets a red “!” when the dashboard's token runs out within a day.

1. On the Settings page, under **F1 TV token**, pick your browser.
2. Chrome, Edge or Brave: **Add to Chrome** opens it on the [Chrome Web Store](https://chromewebstore.google.com/detail/f1-dash-token/lnedmafcoiemelkmjdplhbppfefhkdcn); click **Add to Chrome** there (Edge first asks to allow extensions from other stores). For Developer mode instead: unzip the download, open `chrome://extensions` (`edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose the unzipped folder.
3. Firefox (140 or newer): **Add to Firefox** installs Mozilla's signed build; confirm with **Continue to Installation** and **Add**. Firefox notes that it sends authentication information: that's the token, to your dashboard. If Firefox won't install from the page (it may want HTTPS), save the file and use **Install Add-on From File** in `about:addons`.
4. Its settings open: enter the dashboard's address and the admin token, then **Connect**.

It never sees your F1 password: you sign in on F1's own page, and it reads only the `login-session` cookie there and sends the token in it to the address you entered, nowhere else. The source is in `apps/extension`.

<details>
<summary>Signing a new version for Firefox</summary>

Firefox only keeps extensions signed by Mozilla. Signed builds are in `apps/extension/signed`, and the dashboard offers the one matching the extension's version. After a change, raise the version in `apps/extension/package.json` and run `pnpm build`; until a signed build of the new version is in that folder, the Settings page offers the unsigned zip. To sign it (free): on [addons.mozilla.org](https://addons.mozilla.org/developers/), **Submit a New Add-on**, choose **On your own** and upload `apps/extension/dist/f1-dash-extension-firefox.zip`; for the source code it asks for, upload `f1-dash-extension-source.zip` from the same folder (also served at `/downloads/f1-dash-extension-source.zip`). Put the signed file it gives you into `apps/extension/signed` as `f1-dash-extension-firefox-<version>.xpi`.

</details>

<details>
<summary>Publishing it on the Chrome Web Store</summary>

Chrome installs extensions with one click only from the Chrome Web Store. Published there as an unlisted item, the Settings page offers **Add to Chrome** instead of the zip. [`apps/extension/store`](apps/extension/store) has the steps, the listing's texts and images, and the privacy policy. Once it is published, its address goes into `apps/extension/package.json` as `chromeWebStore`.

</details>

**With one click, with a bookmark** (any browser, also on a phone): the Settings page offers an “F1 Dash: get token” bookmark.

- Drag it to your bookmarks bar, log in at www.formula1.com and click it there. It opens the dashboard's settings in a new tab and hands over the login cookie with `postMessage`, so the token never appears in a URL or the browser history. If an old login cookie lingers next to the new one, the newer token wins.
- If you tick “Remember the admin token”, the token is saved without further input. A token saved this way also replaces an older `F1TV_TOKEN` after a restart.

Tokens are valid for about four days. The Settings page shows when, and a notice appears two days before. Renew the token before a race weekend; with an expired token the server keeps running without car data and positions. The token is only ever sent to F1, never to browsers.

### Notifications and the app on your phone

The dashboard can be installed as an app and send push notifications during live sessions. Browsers only allow both over **HTTPS** (or on `localhost`), so put the dashboard behind a reverse proxy with a certificate (Caddy, Traefik, Nginx Proxy Manager) or a tunnel such as Tailscale or Cloudflare Tunnel.

1. Open the dashboard over HTTPS on the phone. On iPhone and iPad, add it to the home screen first (Share → Add to Home Screen) and open it from there; iOS only allows push for installed apps.
2. In Settings → Notifications, turn them on, pick what you want to hear about, and send a test.

Notifications wait for your broadcast delay (Broadcast sync), so they arrive with the TV picture, not before it. The server keeps its push keys and the subscriptions in `DATA_DIR/push`. Push services want a contact address: set `PUSH_SUBJECT` to a `mailto:` or `https:` URL of yours (it defaults to this project's page).

### Team radio as text

The server writes down what is said on team radio and translates it into German, on your own machine: [Whisper](https://github.com/openai/whisper) for speech recognition and [Opus-MT](https://github.com/Helsinki-NLP/Opus-MT) for the translation, run with [transformers.js](https://github.com/huggingface/transformers.js). Nothing is sent to an online service.

- The models are downloaded from Hugging Face the first time they are needed and kept in `DATA_DIR/models`: about 0.8 GB, or 240 MB on a smaller machine (see below).
- Speech recognition uses Whisper small.en on a machine with at least 4 CPU cores and 6 GB of memory (a container's limit counts), and the smaller base.en elsewhere. small.en gets names, numbers and penalties right far more often; `RADIO_ASR_MODEL` picks one yourself.
- The models run in a separate process that starts with the first clip and ends after 10 minutes without work. While it runs it needs about 1.6 GB of memory with small.en (0.8 GB with base.en), which is all given back when it ends.
- Measured on 4 CPU cores with small.en: about 9 seconds for 10 seconds of radio, or about 5 seconds with `RADIO_FAST=on` (about twice the memory); base.en takes about half that. A race has one or two clips a minute, so new clips usually have text within seconds.
- The recognition makes mistakes, especially with engine noise and accents. Drivers' and teams' names are corrected using the session's entry list, and common racing terms are corrected before and after translation. The translation goes sentence by sentence, with racing slang put in plain English first ("box this lap", "the mediums", "a 10 second penalty"), and talks to the driver as "du", as the team does. The panel says that the text is machine-made; in the German interface, the original is in the tooltip and the **DE** chip switches between the two.

The Docker image includes the speech packages for amd64 and arm64 (about 65 MB); build with `--build-arg WITH_RADIO=false` for an image without them. Running from source, install them with `npm --prefix apps/server/radio-ml ci`; without them, team radio stays audio only.

### Stream overlay (OBS)

Timing graphics for your stream: open **Settings → Live timing → Stream overlay** (or `/stream`) for the overlay manager. It shows the full-screen overlay on a stage as OBS will, with presets that lay it out at once (Race, Qualifying, Practice, Minimal, Data); below are all the widgets with where each one sits, and choosing one opens its settings beside the stage: its spot and size, its options, and its own URL. The previews show an example from the made-up demo race, held still where each widget has something to show (a pit stop, the results, the grid), or, switched to Live, what your dashboard plays; every server has the demo sessions for that, built in memory where `pnpm demo` hasn't stored them. The look they share (style, accent, language, size, favourites, distance from the edge) is under it.

1. In OBS, add a **Browser Source** to your scene.
2. Copy the full-screen URL, or a widget's own, from the manager into it, and set the width and height it shows. Each widget can be its own source, placed and scaled freely, or all of them can share one full-screen source: there each widget goes in one of nine spots (top, middle or bottom; left, centre or right) at its own size, as far from the screen edge as you like. Widgets on the same spot stack, take turns every so many seconds, or are chosen automatically: then the one that matters most right now shows (the results after the flag, the grid, a lap just done in qualifying, a close fight, a timed lap), it stays at least six seconds unless something much more pressing comes, and the rest take turns when nothing is going on. A widget with nothing to show (no fight, no timed lap) is passed over. The session bar, the messages and the pit stops go with any other: on a shared spot they keep their place beside whichever shows. The Race preset chooses automatically.
3. That's it: the page is see-through, no custom CSS is needed.

The widgets are a leaderboard (positions, gap to the car ahead or the leader, tyres, pit stops; overtakes slide into place; in qualifying the cars that would drop out now, in red under the cut), a session bar (the lap or the session clock, safety cars and flags), race control messages with team radio as subtitles (with the driver's photo, transcribed, and translated in German if you like), the track map, and lap cards (a car's lap as it is driven, to the tenth, with the sector times in their colours and, outside races, after each sector the gap to the fastest lap and the place the lap is heading for; over the line, for four seconds, its time and, in practice and qualifying, where it puts the car and how far off the fastest it is, as on TV). The lap cards follow up to three cars you pick. Left on automatic, they show up to three cars on a flying lap in practice and qualifying, yours and your favourites first, and in a race yours, your favourites or the leader. A car shows only while it drives a timed lap: not on an out-lap, an in-lap or a cool-down, nor in the pits. In practice and qualifying, a lap right after a timed one shows once its first sector makes it another push. In a race every lap counts, until it has run twice as long as the best one: then the car, or the session, has stopped. Three cards sit side by side at the top or bottom centre and stack elsewhere.

In races, the battle widget shows the fight for a place: the two cars with their tyres, the gap between them (green within a second) and how much it closes or grows a lap. Left on automatic it shows the highest-placed fight within a second, yours and your favourites' first; pick one driver to follow their closest fight (within three seconds), or two to follow that pair. The tyres widget lists the cars in order with their stints along the race in the compounds' colours, the set each is on and how old, and their stops. The pit stops widget shows each stop in a race from the pit entry until a moment after the exit: the car, how long it stood still, the tyres before and after and the places it lost or gained. The championship widget shows the drivers' or teams' standings if the race ended now, as F1 works them out live in races and sprints: the points, what this race adds and the places moved. The telemetry widget shows one car's speed, gear, throttle and brake and the revs, like the onboard graphic (live, that needs the F1 TV token). The grid widget shows the starting grid two by two before a race, and through the second lap who gained and lost the most places on the first. The tower marks a penalty not served yet ("+5s", "DT"). Once the session is over, the results widget shows the classification in two columns: in a race the winner, the gaps, the fastest lap and the stops; in qualifying each car's time from the last part it ran; in practice the fastest lap and the gaps. In a race, time penalties still open are added, which can move cars down. They come as TV graphics, as F1 TV's 2025 graphics or in your app design, in any of the app's six languages, at any size. Logos are F1's and the teams' own, so the overlays use the app's mark and the team colours in their place.

The overlays follow your dashboard: they show the live timing with your TV delay, or the replay you're watching, pausing, seeking and changing speed along with it. Keep the dashboard open in a tab while streaming.

- The overlay URLs carry a key that ties them to your browser; if one gets into the wrong hands, make a new key in the manager.
- For a fixed session, an overlay URL can name one instead (`?replay=<session>&lap=<n>`, or `?delay=<seconds>` for live timing).

### F1 25 game mode

The server listens for the telemetry of EA's **F1 25** (UDP, port 20777). On the Live page, switch from **F1** to **F1 25** in the top bar; until a session comes in, it shows how to set up the game and whether anything arrives.

1. In the game: **Settings → Telemetry Settings**.
2. **UDP Telemetry** On, **UDP Broadcast Mode** Off, **UDP Port** 20777, **UDP Send Rate** 20 Hz or more, **UDP Format** 2025.
3. **UDP IP Address:** `127.0.0.1` if the game runs on the same PC as the server; otherwise the server's address on your network (the setup card lists it). PlayStation and Xbox work the same way, with the server's network address.
4. Start practice, qualifying or a race. The dashboard opens by itself, with your car selected.

<p align="center"><img src="docs/screenshots/game-setup.webp" alt="The F1 25 setup card: the in-game settings and whether anything arrives" width="480"></p>

- **Docker:** the port is published as `20777:20777/udp` in `docker-compose.yml`. Inside the container the server only sees its own address, so use the one of the machine Docker runs on.
- **Firewall:** let UDP port 20777 in on the server (on Windows, allow Node.js on private networks when asked). Keep it to your home network and don't forward it from your router: anything that reaches the port can start a game session on the server. `GAME_TELEMETRY=off` turns the listener off.
- **Other telemetry apps:** only one program can receive on a port. If you also use SimHub or a wheel's dashboard, let that app forward the telemetry to the server, or give F1 Dash another port with `GAME_UDP_PORT`.
- **Track map:** the game doesn't send the track's layout, only where the cars are. So the server fits the real circuit (the outline used for F1's own sessions, with corner numbers) onto the game's coordinates once the cars have driven about a third of a lap, and keeps the fit for the next time at that track (`DATA_DIR/game/tracks`). Without the internet, and at tracks with no real counterpart (Hanoi, the short layouts), the map is learned from where the cars drive and appears once they have driven most of a lap.
- **Limits:** the server follows one game at a time: if another game sends too, it is ignored until the first one has stopped for a few seconds. Online, the car status of other players only shows if their telemetry is public. Push notifications and team radio are for F1's live timing only.
- **Something looks wrong?** Run the server with `GAME_CAPTURE=data/capture.bin`, drive the session, and send the file with an issue: `pnpm --filter @f1dash/server game:replay data/capture.bin` plays it back into a server.
- **Without the game:** `pnpm --filter @f1dash/server game:demo` sends a short made-up race to `127.0.0.1:20777` (options: `host:port`, `--laps`, `--lap-ms`, `--rate`).

The game's UDP format is documented by EA in the "F1 25 UDP Specification". The F1 25 game is a trademark of Electronic Arts; F1 Dash is not affiliated with it.

#### Server somewhere else: the relay

If the game can't reach the server with UDP (it runs on the internet, or in a container without the UDP port), a small script on the gaming PC takes the game's telemetry and sends it to F1 Dash over the web connection, the same HTTPS/WebSocket connection the dashboard uses. Browsers can't receive UDP themselves, so it takes this helper; Windows has everything it needs.

1. Set `ADMIN_TOKEN` on the server: the script carries a key that lets anyone send game data, so only the admin can download it.
2. On the Live page, switch to **F1 25**, open **Server somewhere else?** in the setup card, enter the admin token and download `f1dash-relay.ps1`.
3. On the gaming PC, right-click the file: **Run with PowerShell**, and leave the window open while you play. (From a terminal: `powershell -ExecutionPolicy Bypass -File .\f1dash-relay.ps1`.)
4. In the game, set UDP IP Address `127.0.0.1` and UDP Port `20777`.

The script only passes on the packets F1 Dash reads, about 2 Mbit/s of upload at a 20 Hz send rate. With `-Lan` it also takes telemetry from a console sending to the gaming PC. **New key** in the setup card (or `GAME_RELAY_KEY`) replaces the key; scripts downloaded before stop working.

### Behind a proxy

Outbound requests, including the live WebSocket and the model download, follow `HTTPS_PROXY` and `NO_PROXY`.

## Configuration

All settings are environment variables; `.env.example` lists them with comments.

**Server**

| Variable       | Default           |                                                            |
| -------------- | ----------------- | ---------------------------------------------------------- |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | Server address                                             |
| `DATA_DIR`     | `./data`          | Recordings, replays, caches, stored token                  |
| `ADMIN_TOKEN`  | –                 | Admin actions in the browser: the F1 TV token, game relays |
| `LOG_LEVEL`    | `info`            |                                                            |

**Live timing and replays**

| Variable         | Default    |                                                                                   |
| ---------------- | ---------- | --------------------------------------------------------------------------------- |
| `F1TV_TOKEN`     | –          | F1 TV token, unlocks live car positions and telemetry ([see above](#f1-tv-token)) |
| `OPENF1_API_KEY` | –          | OpenF1 access token, only needed to download replays _during_ a live session      |
| `LIVE_SOURCE`    | `f1`       | `f1`, `off`, or `simulate:<session id>`                                           |
| `LIVE_TRANSPORT` | `auto`     | `websocket`, `sse`, or `auto` (WebSocket with SSE fallback)                       |
| `SIMULATE_SPEED` | `1`        | Playback speed for `simulate:`                                                    |
| `OPEN_METEO_URL` | Open-Meteo | Forecast API for session weather (free, no key; another Open-Meteo instance)      |

**F1 25 game mode**

| Variable         | Default   |                                                                                           |
| ---------------- | --------- | ----------------------------------------------------------------------------------------- |
| `GAME_TELEMETRY` | on        | `off`: don't listen for the F1 25 game                                                    |
| `GAME_UDP_PORT`  | `20777`   | UDP port the game sends its telemetry to                                                  |
| `GAME_UDP_HOST`  | `0.0.0.0` | Address to listen on (`127.0.0.1`: only the game on the same machine)                     |
| `GAME_CAPTURE`   | –         | A file to write every game packet to, to look into a session later                        |
| `GAME_RELAY_KEY` | –         | Key for [relays](#server-somewhere-else-the-relay); made and kept in `DATA_DIR` otherwise |

**Notifications**

| Variable       | Default     |                                                       |
| -------------- | ----------- | ----------------------------------------------------- |
| `PUSH_SUBJECT` | project URL | Contact (`mailto:` or `https:`) sent to push services |
| `REMINDERS`    | on          | `off` turns off the reminders before sessions start   |

**Team radio**

| Variable           | Default                |                                                                                                                                                                                 |
| ------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RADIO_TRANSCRIBE` | `live`                 | `live` (every clip of the live session, plus the clips you look at), `demand` (only those), `off`                                                                               |
| `RADIO_ASR_MODEL`  | automatic              | Speech recognition model (an ONNX export of Whisper on Hugging Face); automatic: `onnx-community/whisper-small.en` with 4 cores and 6 GB, else `onnx-community/whisper-base.en` |
| `RADIO_TRANSLATE`  | on                     | `off` keeps team radio in English                                                                                                                                               |
| `RADIO_THREADS`    | `2`                    | CPU threads for speech recognition                                                                                                                                              |
| `RADIO_FAST`       | off                    | `on`: about twice as fast, with about twice the memory                                                                                                                          |
| `RADIO_ML_DIR`     | `apps/server/radio-ml` | Where the speech packages are installed                                                                                                                                         |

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

## How the Wheel of Doom works

- **Gaps:** taken from the times at which cars crossed the same timing point, which is exact even for lapped cars. The circle represents one lap at the chosen driver's recent clean-lap pace.
- **Pit loss:** measured from in-laps and out-laps during this session when possible, otherwise taken from circuit data. It switches to the SC or VSC value under those conditions, and can be overridden by hand.
- **Undercut/overcut:** each car runs its current pace plus tyre degradation (a linear fit over its current stint) until it stops. The stop costs the pit loss plus an out-lap warm-up, and fresh tyres then run faster by the fresh-tyre gain, measured from this session's stops when available. The margin is who is ahead once both cars have stopped. It is an estimate, and every input can be changed in the panel.

## Keyboard shortcuts

| Keys       | Action           | Keys (in replays) | Action                  |
| ---------- | ---------------- | ----------------- | ----------------------- |
| `Ctrl/⌘ K` | Command palette  | `Space`           | Play / pause            |
| `?`        | Help             | `←` / `→`         | ±10 s (`Shift`: ±1 min) |
| `1`–`6`    | Layout presets   | `,` / `.`         | Previous / next lap     |
| `7`–`9`    | Your own layouts | `[` / `]`         | Speed                   |
| `f`        | Full screen      | `<` / `>`         | Previous / next moment  |
| `Esc`      | Close            |                   |                         |

## Development

```
packages/core   shared: feed types, delta merging, reducer, selectors, strategy maths, protocol
apps/server     Fastify + WebSocket: SignalR client, recorder, timelines, replay sources, REST API
apps/web        React + Vite + Tailwind dashboard
apps/extension  browser extension that sends the F1 TV token from formula1.com to the dashboard
e2e             Playwright tests against the built app and the demo session
```

The core idea: every source (live feed, recording, F1 archive, OpenF1, Jolpica, the F1 25 game) becomes one timeline of F1-format topic events. A shared reducer turns events into state. Live mode is a playback cursor at "now minus delay"; replay mode is a cursor you can move. Both use the same WebSocket protocol, so the frontend doesn't distinguish them.

```sh
pnpm test          # unit tests (vitest)
pnpm lint          # eslint
pnpm typecheck
pnpm build && pnpm e2e   # Playwright end-to-end tests
```

`pnpm --filter @f1dash/server import-capture <file>` converts a raw capture of the SignalR feed into a stored recording.

## License

F1 Dash's code is released under the [MIT License](LICENSE).

The licence covers this project's own code only. The data it shows (timing, telemetry, radio, circuit outlines, forecasts) comes from the sources listed under [Data sources](#data-sources) and stays under their terms.

## Disclaimer

F1 Dash is an unofficial project and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V. The F1 25 game is a trademark of Electronic Arts. Data belongs to its respective owners and is meant for personal, non-commercial use.
