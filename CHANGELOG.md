# Changelog

Notable changes to Gapline. Versions follow [semantic versioning](https://semver.org/); each one
is a git tag, a [GitHub release](https://github.com/SandwichFox/gapline/releases) and a Docker
image tag (`ghcr.io/sandwichfox/gapline:<version>`, and `:<major>.<minor>` for its latest patch).

## Unreleased

- **Scan the TV to find its delay, and a new Sync with TV:** the dialog has three tabs. **Scan**
  films the broadcast's timing tower with the camera, or reads it from the shared tab or window the
  race plays in, and compares the drivers' order, their gaps and the lap count with how live
  timing's tower changed over the last five minutes. A box over the picture marks each row and the
  lap count it read. Until it is sure it shows its best guess and the range that still fits; once
  it is sure it applies the delay by itself and keeps watching, so a jump in the stream is followed.
  Pictures are read in the browser and never leave it; the text reader (Tesseract, about 4 MB)
  comes from your own server the first time you scan. The camera and screen sharing need HTTPS or
  localhost. **By hand** offers the lap counter going up and the start in races and sprints, the
  session clock in practice and qualifying, and a car crossing the line; **Saved** keeps a delay per
  stream. On a phone the dialog opens as a sheet from the bottom.
- **The extension in the Studio look (Gapline token 0.3.0):** the popup and the settings page look like the dashboard's
  Studio design: warm paper with white cards (warm charcoal in a dark system theme), Geologica in
  sentence case and black capsule buttons. Each token is a card with its time left in large type
  and a bar running down, the state is a chip beside the heading (up to date, renew soon, needs a
  look), and the settings are cards of their own.
- **The extension signs in to F1 TV by itself (Gapline token 0.3.0):** save your F1 TV email and password in the browser
  extension, and it signs in on formula1.com in a background tab a day before the dashboard's token
  runs out, so the token stays fresh without signing in by hand. It follows formula1.com's Sign In
  link to F1's sign-in pages (id.formula1.com), fills in the email and the password, also on separate
  pages, and sends the password only once. It works in Orion too. The popup shows where a sign-in
  stopped.
- **Replays of recorded sessions start where the session does:** a recording that opened the day
  before (F1 moves its live timing to the race as soon as qualifying ends) no longer puts a day of
  waiting on the replay's timeline, with the race squeezed in at its end. A replay now starts at
  most an hour before the session goes live. Letting go of the timeline at its end while playing
  no longer starts the replay over.
- **3D map in each design:** the 3D track map follows the design. Broadcast lays a dark road with
  light edges and a red finish line on Mapbox's monochrome map (dark with the Dusk or Night light),
  with the cars' codes on tags in the team colour; Studio lays a white road with dark edges on the
  faded map, with light labels, and its camera buttons, mini map and the enlarged view's tiles on
  white. The F1 design's 3D map is unchanged.
- **Studio design:** a third choice under Settings → Appearance → Design, calm and light: warm paper
  with white cards (warm charcoal in the dark theme), Geologica in sentence case, and ink black for
  what is chosen with red kept for what is live. On wider screens the pages are in a sidebar,
  grouped by watching, the season and analysis, with search and a light/dark switch; phones keep the
  tab bar. The session is a header with the track's state and the temperatures, the lap and the time
  left as a line of progress, and the layouts as tabs. Panels keep their switches beside their
  titles, and the timing tower marks each team with a dot and shows times as coloured text. It
  shares Broadcast's layout of the start page and the strategy panels.
- **Custom designs:** Settings → Appearance now lists custom designs, stylesheets laid over the F1,
  Broadcast or Studio design: from the server's designs folder (`DATA_DIR/designs`, or
  `DESIGNS_DIR`) for every browser, or uploaded in one browser. They change how Gapline looks and
  nothing else: a design that loads anything from elsewhere (`@import`, a `url()` other than
  `data:`) is refused. They are unofficial, not made or checked by Gapline: choosing one asks once
  to confirm that it is used at your own risk, the one in use is marked, and `?design=f1` at the end
  of the address turns it off when it hides the way back. See [custom
  designs](docs/custom-designs.md).
- **Broadcast design:** Settings → Appearance has a new **Design** choice. Next to the F1 design
  (still the default) there is now **Broadcast**, after TV graphics: a near-black page with flat,
  rounder panels and wide uppercase titles, and a compact session strip with the session's numbers
  on one line and the tools on a second, where the layouts show as underlined tabs and **What did I
  miss?** opens as a menu, so the panels start higher. The timing tower follows the TV's: its views
  as tabs beside the panel's title, compact rows, the top three's positions in white boxes, the
  team's colour and the driver's photo before each code, lap times as coloured text and each sector
  over its mini-sectors with the fastest ones filled. Charts, team radio and pit stops switch their
  views with tabs beside their titles too, and team radio, battles and pit stops show the team's
  colour before each driver. The tyre strategy draws each driver's lane over the race distance with
  the laps to come hatched, the lap now marked and the stops at the end; battles are rows with the
  gap large at their end; the undercut's pickers are capsules with its threat first; race control
  keeps its search beside the filters. The track map has its controls in its header, the track as a
  band with a dark line down it and the DRS zones dashed along it, a red finish line, and the cars'
  codes on tags in the team colour that keep clear of each other; the replay player puts the
  timeline across the whole strip under its buttons; the Wheel of Doom shows the time lost in the
  pits as a red wedge with the rejoin position large in its middle and the summary above it; the
  start page ranks the standings with the team's colour and puts what is live in an on-air strip;
  the other pages, settings, the stream overlay, F1 25 progress and session summaries included, put
  their heading over a line, with solid tags and podiums as slabs in the team's colour. On phones
  the pages sit in a floating capsule like the F1 app's and the dashboard shows one panel at a time
  behind five panel tabs, with the rest under **More**. Dark, light, the colour themes and the other
  appearance options work with both designs. **Reset appearance** now leaves the design and theme
  alone.
- **Lapping circuit on the start page:** the calendar tile now shows the next weekend's circuit
  tilted over a grid with a car lapping it, as on the schedule without the globe. With reduced
  motion turned on in the system, the car waits on the start line.
- **Circling camera:** over the circuit picked, the schedule's map now circles it slowly on its
  own, pausing while you hold the map or ride along, and staying still with reduced motion turned
  on.
- **Fixed:** after **Drive a lap** the car's trail on the globe stopped following the car and
  stayed stuck on the circuit.
- **Fixed:** leaving the schedule after loading its globe (for example with the browser's back
  button) crashed the next page.
- **Laps on the schedule:** on the globe a car now laps the picked circuit with a fading trail,
  and **Drive a lap** puts the camera right behind it for a lap before flying back out (dragging
  or zooming the map ends the ride). Without the globe the circuit lies tilted over a grid as if
  on the ground, with a car lapping it there too. With reduced motion turned on in the system, the
  car waits on the start line.
- **Lighter schedule on phones:** on narrow screens the schedule shows the picked circuit's shape
  with a **Load the globe** button instead of opening the Mapbox globe right away, which kept slow
  phones busy for seconds. Desktops open the globe as before.
- **Accessibility:** the race time in the schedule's session list is readable against its red
  row, the globe's circuit dots are announced as buttons, the standings' driver links keep their
  visible text as their name, and the chart legends' entries are large enough to tap.

## 0.5.0 – 2026-11-14

- **Animated navigation:** the red line under the page shown in the site header (and over it in
  the tab bar on phones and tablets) now slides to the page chosen, the other pages draw a faint
  line on hover, and the chosen tab's icon gives a short hop. With reduced motion turned on in the
  system, everything changes without movement.
- **Start page loads sooner:** the browser asks for the start page's code with the page itself and
  for its season data while that code is still loading, and opening the app no longer fetches the
  live dashboard unless a session is on. Season data (calendar, standings, results, pit stops) is
  kept in the browser for up to three days, so on the next visit the pages show it at once and
  refresh it in the background. The other pages are fetched in the background a few seconds later,
  leaving the bandwidth to the page's data and pictures first.
- **Faster page loads:** team logos, driver photos, cars and flags now come through the server,
  which keeps a copy of each on disk, so they load from your server after the first visit and
  browsers keep them for a year. The season's pit stops (Jolpica and DHL) and the headshots are
  kept ready in memory and refreshed in the background instead of while the page waits, and the
  server fetches the start page's season data shortly after it starts and every 15 minutes
  (`CACHE_WARM=off` turns that off).
- **3D map crash fixed:** the 3D track map could take the whole page down with "Style is not done
  loading" when it was made anew for another circuit. A failing 3D map now stays in its panel with
  a notice, and a page that fails shows an error inside the app, with reload and home buttons,
  instead of the bare error screen.
- **F1 25 on the admin page:** a new card switches game telemetry, the UDP port and relays on and
  off and changes the UDP port while the server runs, shows whether the port is open and has
  heard the game, and goes back to the environment's settings with one button. With the UDP port
  off (or `GAME_UDP=off`) the server doesn't listen at all and only relays send, for a server the
  game can't reach such as a VPS; the setup page then only shows the relay script.
- **Headline font:** headings always use Saira; the Formula1 typeface is no longer picked up when
  it is installed on the device.
- **Traefik support:** `docker-compose.traefik.yml` runs the dashboard behind Traefik with HTTPS
  and WebSockets through Docker labels, and the new `TRUST_PROXY` setting limits which proxies may
  set the visitor's address and protocol.
- **F1 25 setup, redesigned:** the waiting page for the game has the red header of the other pages
  with the game's, the UDP port's and the relay's state, and shows the two ways in side by side:
  the game's telemetry settings straight to the server, and the relay script. When the UDP port
  looks out of reach (the server could not open it, the page came over the internet or a proxy, or
  nothing arrived for 45 seconds), a notice says why and the relay script comes first, recommended.
- **Relay script fixes:** it now also hears the game when it sends to the PC's network address or
  as a broadcast, shows how many packets come from the game besides those sent to Gapline, and
  lists what to check in the game when nothing arrives, the wrong UDP format, or packets from
  another device without `-Lan`.
- **Replays, reworked:** the timeline shows how much happened on each lap as a heat strip, marks
  the key moments as dots and the session's chapters (start, safety cars, pit window, final laps,
  the flag, or qualifying's parts) as stops to jump to. Scrubbing seeks while dragging, pauses
  until release, snaps to moments and chapters (hold Alt not to), and gets finer when the pointer
  moves above or below the bar; the tip names the lap, chapter and moment. Home, End, Page Up and
  Page Down work on the focused timeline. Follow a driver to see only their moments, and pick a
  pace: everything, only the highlights, or quiet stretches four times faster. In spoiler-free
  mode the strip, dots and chapters only show what is already known.
- **Replay library:** clicking a session opens a preview with its excitement rating, a curve of
  the session, counts of passes, stops, safety cars and retirements, the weather, the grid and the
  top three (hidden in spoiler-free mode), and can load a session not yet on the server. Sessions
  show how far they were watched, continue-watching entries show their progress, a watch-later
  list keeps sessions for later, and the search can look through every season since 1996.
- **Live dashboard in the new driver look:** a redesigned timing tower with taller rows, the
  position in a box (the leader's in red), each driver's photo with a border in their team colour,
  their code, number and team, status tags under the name, and the three sectors as one slanted bar of mini-sector
  segments with the sector times written across it,
  the last lap as a slanted tile in its colour, the best lap with the lap it came on, and the tyre's
  age with whether the set was new. The team radio (with the team's
  logo), battles, race prediction, pit stops, starting grid and head-to-head panels show driver
  photos too, and the driver drawer and panel open with the same team-coloured card as the driver
  pages (photo over the team logo, flag, name and number).
- **Race prediction:** a new panel (in the Race, Strategy and F1 25 layouts) and stream overlay
  widget give each car its chance of winning, a podium and points and its expected finish,
  worked out from the race so far: the rest of the race is played out a thousand times with each
  car's pace and tyre wear, the stops it still has to make, open time penalties, safety cars and
  retirements. A chart follows the front-runners' chances lap by lap. In replays it only uses
  the laps up to the playback position.
- **Smoother track map:** the cars on the 2D and 3D track maps (and the mini map) now move
  steadily. They no longer jump each time the server's clock arrives or stop while waiting for
  the next positions; their own clock keeps a steady pace and eases towards the feed instead.
- **3D cars drawn with three.js:** close up, the 3D map's cars are now a detailed 2026 car
  ("2026 Redbull RB22" by Dave Love, CC BY 4.0), painted in each team's colour, with bands in the
  colour of their tyre compound and a soft shadow. They move in the same frame as the map rather
  than lagging behind it.
- **Name pills and overlay on the map:** the 3D map's cars carry name pills as on the broadcast
  (the team's colour, place and code), and the enlarged map's driver card, live car tile, mini map
  and camera buttons have a new dark glass look, with the driver's photo and shift lights.
- **Onboard on the T-cam:** the 3D map's onboard view now sits on the car's T-cam above the
  driver, with a wide lens as on the broadcast, and the followed car steers: its front wheels
  turn with the curve it drives.
- The Race, Quali and F1 25 layouts give the telemetry gauge a compact panel sized to it, so the
  charts, team radio and weather get the room it used to leave empty.

## 0.4.0 – 2026-11-11

- **Redesigned PNG share cards:** summary, standings and head-to-head cards now look like broadcast graphics, with a team-coloured hero panel and driver photo (or the leading team's car), a timing-tower classification with each car's tyre stints or Q1–Q3 times, the 20-driver table with points bars, and mirrored head-to-head bars. Tyre colours on the cards are fixed and the fonts load before drawing.
- **Weather radar rework:** the radar now says where the nearest rain is (distance, direction and
  intensity) and whether it is approaching, with a rough arrival time; the Weather panel shows the
  same line and opens the radar full screen. The map follows the dashboard's light or dark theme,
  draws the circuit with distance rings and a line to the nearest rain, and plays frames smoothly
  from preloaded layers. A new timeline adds frame stepping, relative times and data age, the legend
  matches the radar's colours, and Circuit and Region views zoom the map. Works without a Mapbox
  token or WebGL.
- Qualifying and sprint qualifying summaries and lap analysis now show progression through each part, cut-off margins and best sectors. Session summaries, championship standings and driver comparisons can be saved as 16:9 PNG cards.
- **Live telemetry gauge:** the dashboard shows the selected driver's speed, throttle, brake,
  RPM and gear on a compact circular gauge, with a driver chip that can be cleared and picked again.
- Add dismissible race-control notifications during live and replay playback, with a settings toggle, flag colours and optional chime. Loading history and seeking stay quiet.
- Add an expandable weather radar panel with animated precipitation frames, circuit location and playback controls, powered by RainViewer.
- **3D track map:** the circuit stays visible as a road when zoomed in, with a closer helicopter
  camera, adjusted chase view and a more detailed open-wheel car silhouette.

## 0.3.0 – 2026-11-11

- **Summary, stream overlays, driver comparison and consistency in the new design:** the session
  summary and OBS overlay manager now open on a racing-red header, with the summary's classification
  in the new table style with driver photos, team logos and white action pills (including a link to
  the session's lap analysis). Driver comparison cards show each driver's nationality flag and car
  number, the consistency matrix uses the new tabs and shows driver photos and team logos, and the
  command palette (`Ctrl`/`⌘` `K`) includes the Season, Analysis, F1 25 and Admin pages.
- **Analysis, F1 25, admin and settings in the new design:** these pages now open on the
  racing-red header of the start page. Analysis shows the session there with its flag, its other
  sessions and white action pills, and its fastest laps with driver photos. F1 25 progress puts the
  track and the personal best on the header with sessions, laps and improvement as tiles. The admin
  page shows the live source, F1 TV token, archive and F1 25 at a glance on its header, and the
  settings mark the open section with its icon. Their tables use the new table style.
- **Season, results and replays in the new design:** the last pages in the old look now match the
  start page, standings and driver pages. The season page shows the leader as a card in the team's
  colour next to the most wins, poles and winners with their photos, and its Grands Prix with each
  country's flag, the winner's photo, flag and team logo, and small photos for pole, sprint and
  podium (also in the results and distribution tables). A weekend's results open on a racing-red
  header with the flag and circuit, the top three as team-colour cards and the classification with
  photos, flags and team logos. On the replays page the latest weekend is a red header like the
  start page's, and every weekend card has its flag and circuit outline.
- **New start page:** the start page is now a grid of tiles, after formula1dashboard.com: the
  session on now or next in racing red with its countdown, weather and weekend; the calendar with
  the weekend's flag, circuit and how much of the season is done; the last race's winner on the
  team's colour with the podium, results and replay; the championship leaders; and the season's
  quickest pit stop. Below, the drivers' and constructors' top ten sit side by side with team
  logos, the gap to the leader and the places moved, next to your latest sessions.
- **New standings:** the standings page switches between drivers and constructors and shows the top
  three as cards in the team's colour, like the driver and team pages: the driver's photo over the
  team's logo, or the team's logo, drivers and car. The table below has photos, flags and team
  logos, the places gained or lost since the round before and the gap to the leader; the season's
  charts follow the switch. Every name still leads to its driver or team page.
- **Schedule globe in 3D:** the schedule's map is now a globe on Mapbox Standard, like the 3D track
  map: it opens on the globe, flies down to the weekend picked and tilts over its terrain and 3D
  buildings, with the circuit drawn in red and the light set as for the 3D track map (the sun at the
  circuit by default). A globe button zooms back out.
- **Faster pages:** pages other than Live no longer load the live dashboard's code with the app
  (the command palette brought it in), the main fonts are fetched with the page, and driver photos
  on the cards are smaller and load at once.
- **Steadier pages while loading:** the start page, the Live bar, the standings and the replays
  keep room for what is still loading instead of pushing the page down as it arrives.
- **Faster answers during live sessions:** when a data source fails or is locked (OpenF1 during
  a live session), the server answers from its stored copy for five minutes before asking again,
  instead of waiting for the failure on every request.
- **New schedule:** the calendar shows the season on a map with a dot for each circuit (with a
  `MAPBOX_TOKEN`; otherwise the picked circuit's shape), a strip of every weekend with its round,
  status, flag, dates and circuit shape, and a panel on the weekend picked: where it is, its format,
  the track's time zone, the sessions at your time or the track's, the forecast and, once done, the
  podium with links to results and replays. The next session's countdown stays below.
- **Fix:** the 3D track map's car models show again when zoomed in and in the helicopter, chase
  and onboard views; Mapbox drew no models from the map's car data.
- **Nationality flags:** the driver and team pages show the flag of each driver's and team's
  nationality from formula1.com, and the driver cards a small one beside the position.
- **DHL pit stop times and videos:** the season pit stop page now ranks the quickest stops by the
  time standing in the box as DHL measures it for its Fastest Pit Stop Award (every stop from 2018,
  in hundredths), with the pit lane time beside it. Each race's fastest stop has a play button for
  DHL's video, in the quickest stops and in the race-by-race table. Where DHL does not have a race,
  OpenF1's standing times are used as before.
- **Pit stop page in the new design:** the season pit stop page now looks like the standings and
  driver pages: the three quickest stops as cards in their team's colour with the driver's photo,
  and tables with photos, flags, team logos and the flag of each Grand Prix.
- **Season pit stops with red flags:** cars held in the pit lane under a red flag no longer count
  as stops. Where most of the field was held (the 2026 Italian Grand Prix), they had made the
  race's median stop half an hour long and put that race's stops at the top of the quickest.
- **Team cars and facts:** the team pages and cards show each season's car from formula1.com
  (2024 on), and the current season's team pages list each team's base, team and technical chief,
  chassis, power unit, first entry and world titles as formula1.com gives them. Both also appear in
  the driver drawer during a live session or replay.
- **Stationary pit stop times:** the season pit stop page adds each team's average time standing in
  the box and the quickest standing times, from OpenF1 (2025 on). The live pit stop panel marks
  the quickest standing time of the session.

## 0.2.0 – 2026-11-08

- **Driver and team pages:** two new pages, Drivers and Teams, show every driver and team of a
  season as a card in their team's colour, in championship order, with the season's driver photos and
  team logos from formula1.com (from 2024; OpenF1 headshots for 2023 and as a fallback).
  Each driver and team has a page of its own with their standing, figures with a mark per weekend,
  points over the season against the year before, finishing positions, grid to finish, the
  teammate duel and every weekend's results. Names in the standings, the season and the results
  lead there.
- **Head to head and consistency:** the Drivers page leads to a head-to-head of any two drivers of
  a season (points, wins, podiums, poles, Q3 appearances, best and average qualifying and finish,
  sprints and retirements, who was ahead in the race, in qualifying and on the grid, and the points
  gap round by round) and to a consistency table of how often each driver finished each Grand Prix
  and sprint and qualified in each place, with the podium, points and Q3/Q2 cut-offs marked. The
  season data now includes qualifying positions.
- **Season pit stops:** the Teams page leads to a season's pit stop statistics (from 2012): the
  quickest stops, each team's median stop and its spread, and every race's median and quickest
  stop. Pit lanes differ in length, so stops are judged against their race's median; very long
  stops (red flags, repairs) are left out. The data comes from Jolpica, one cached request per race.
- **3D track map cameras and light:** the 3D map's camera buttons switch between the whole
  circuit, a view from straight above, and three views that ride along with the selected driver:
  helicopter, chase cam and onboard, with a mini map of the whole circuit in the corner. The map's
  light follows the sun at the circuit at the session's time (night races are dark), or can be set
  to day, dawn, dusk or night. The 3D map shows corner numbers, and a new options menu on the track
  map hides corner numbers and driver codes in 2D and 3D. The **Follow** button became the
  helicopter view.
- **Enlarged track map:** a button on the dashboard's track map (2D or 3D) enlarges it to fill the
  browser window, with the selected driver's data in see-through tiles in the map's corners: live speed, gear, revs, throttle,
  brake and DRS, place, lap, gap and interval, last and best lap, tyres and their age, and pit
  stops. Escape or the button goes back.
- **Smoother cars on the track maps:** cars now move along smooth curves between position samples
  at a steady pace instead of speeding up and slowing down with each burst of data, and the 3D
  cars turn smoothly into their direction of travel.
- **3D track map:** with a public Mapbox token in `MAPBOX_TOKEN`, the dashboard's track map gets a
  2D/3D switch. The 3D view shows the circuit where it really is, on Mapbox's map with terrain and
  buildings (the view can't be scrolled or zoomed far away from the circuit), with the cars moving on it live and in replays (seeking
  included) as dots that turn into 3D cars in their teams' colours close up, where the track line fades out, the track coloured for safety cars and red flags, yellow sectors, and a camera that
  can follow the selected driver. It works for F1 25 sessions once the real circuit is fitted.
  The stream overlay stays 2D.
- **Fix:** team radio plays again at events whose name has accented letters, such as the São Paulo
  Grand Prix; the server had rejected those clips as invalid.
- **Fix:** with F1 25 as the live source, the live page no longer offers **Sync with TV** or
  **What did I miss?**, which only fit F1's broadcast; a TV delay set for F1 no longer holds back
  the game's data.
- **Server admin page:** `/admin`, linked from Settings → About and opened with the admin token
  (asked once, kept in the browser), brings the server's state together in four cards: status
  (live source, the F1 TV token's time left as a countdown with a field to replace it, archive,
  F1 25 telemetry, version and the server's settings, read-only), storage (the room `DATA_DIR`
  takes and the stored sessions with date, type and size, each with a delete button), every
  webhook with its last delivery to test or delete, and maintenance (clear caches, reconnect the
  live timing recorder). Needs `ADMIN_TOKEN`.
- **Delete stored sessions:** with the admin token set in Settings, the Analysis page has a
  **Delete from server** button that removes a stored session (recording or download) so it can be
  downloaded again. A session being recorded or downloaded is refused.
- **Fix:** the Telemetry tab of the Analysis page no longer shows “Loading…” forever for a stored
  session without timed laps; it says that there are no laps instead.
- **F1 25 progress:** a page of its own (shown once the game has recorded a session) follows your
  progress track by track: personal best, best lap, ideal lap and consistency of each recorded game
  session, a chart over the sessions and a table with links to the replays. The car setup of
  each session (wings, differential, suspension, brakes, tyre pressures, fuel) is read from the
  game and compared side by side.
- **CSV export:** all laps of a session (times, sectors, positions, gaps, tyres) from the Analysis
  page, and the telemetry of a single lap from the Telemetry tab, as CSV files for spreadsheets
  and scripts.
- **Webhooks:** live session alerts and reminders posted to Discord, Slack, Telegram, ntfy or any URL
  taking JSON, with the same choice of alerts, drivers and broadcast delay as push notifications,
  and the top ten at the chequered flag. Anyone can add one in Settings → Notifications; the admin
  token manages all of them and may post to local addresses.
- **About page:** Settings → About shows the version, git branch and commit the server was
  built from. Docker images get them from the CI build; a local build reads them from git.

## 0.1.0 – 2026-11-03

The first release.

### Features

- **Live timing:** timing tower, race control, track map, weather, tyres and pit stops, with
  every session recorded automatically. When no session is running, Live shows the last one and
  says so.
- **Replays:** F1 archive sessions from 2018 (with an F1 TV token), OpenF1 sessions from 2023, and
  races back to 1996 lap by lap, with key moments, spoiler-free mode and saved progress.
- **Strategy:** Wheel of Doom, undercut and overcut estimates, pit windows and a stop-plan sandbox.
- **Analysis:** lap time and telemetry comparisons, long runs, qualifying projections, session
  summaries and championship standings.
- **F1 25:** the game's timing, track position, fuel, battery, tyres and damage over UDP, or over
  the web connection with the relay script.
- **Overlays and more:** OBS widgets that follow playback, custom layouts, light and dark themes,
  pop-outs, installation on phones and push notifications, in six languages.
- **Browser extension (Gapline token 0.2.1):** sends the F1 TV token to the dashboard whenever
  you sign in on formula1.com. Firefox installs the signed build from the dashboard's settings.

### Renamed from F1 Dash

- The project is now **Gapline**, with a new logo. The repository is `SandwichFox/gapline` and
  the image `ghcr.io/sandwichfox/gapline`: installs that use `ghcr.io/sandwichfox/f1-dash` need
  the new image name in their `docker-compose.yml`.
- Settings, layouts, replay progress and a remembered admin token stored by F1 Dash move to
  Gapline's keys on first load.
- The extension is now called Gapline token. Firefox keeps it as the same add-on.
