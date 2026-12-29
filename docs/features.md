# Features and screenshots

[Back to README](../README.md#guides)

## Live timing

- Timing tower for race, qualifying and practice: gaps and intervals, last and best laps, sectors and mini-sectors coloured purple/green/yellow, tyres and tyre age, pit stops, positions gained, knockout zone in qualifying.
- Tower views for laps, sectors with speed traps, tyres (stint, age, best lap of the stint, last stop), the car (speed, revs, gear, throttle, brake for every car at once), the starting grid and qualifying.
- Race control feed with filters (flags, SC/VSC, stewards, track limits, DRS/overtake, blue flags), search, an optional chime, and the messages in German if you like.
- Race control messages pop up as dismissible notifications as they arrive, live and in replays; loading or seeking does not announce historical messages. Toggle the pop-ups and the optional chime in Settings → Timing.
- Track status, extrapolated session clock, when the session ends, lap counter, and weather with the forecast for the session.
- **Weather radar:** the Weather panel says where the nearest rain is, its intensity and whether it is approaching (with a rough arrival time), and opens animated RainViewer radar for the last two hours full screen. Add the Weather radar panel from the layout controls to keep it on the dashboard. The map follows the light or dark theme and shows the circuit, distance rings and a line to the nearest rain; step through frames with the buttons or the arrow keys, and play them with Space. Distances and arrival times are estimates from the radar images. Radar shows current conditions, including during replays; it does not follow replay time or broadcast delay. Tiles load directly from RainViewer and Esri's grey base maps; no API key is needed. Coverage depends on the radar provider.
- Track map with the start/finish line, the chosen driver's mini-sectors, yellow-flagged marshal sectors, SC/VSC/red colouring and live car positions (car positions need an F1 TV token).
- Where the cars may open their wings, on the track map: to 2025 the DRS zones and their detection points, read from where the cars actually opened them in that session (so they appear once a lap or two has been driven); from 2026 the Straight Mode zones and the Overtake Mode's detection and activation points as published for each circuit (F1's circuit guides and race-week reports), placed by the corners and marked approximate. Circuits without reliable reports (so far Canada, Austria, Bahrain, Mexico, Brazil, Las Vegas, Qatar and Abu Dhabi) show none. A switch on the map hides them.
- **Team radio as text:** every clip written down and translated into German on your own server ([setup guide](team-radio.md)), with playback.
- Pit stops with average lane and stationary times, overall and per team; a driver panel, the starting grid with places gained, tyre strategy chart, lap time / position / gap charts, car telemetry, championship prediction.
- Every session the server sees is recorded, so it can be replayed straight afterwards.
- **3D track map** on Mapbox, with the cars in their team colours and a camera that follows a driver ([setup](configuration.md#3d-track-map)).

## Replays

- Every session from 2018 on with an F1 TV token (from F1's own archive), every session from 2023 on without one (via OpenF1), your own recordings, and races back to 1996 replayed lap by lap (via Jolpica).
- The replays page puts the latest weekend up front, its race (or latest session) one click away with its summary, then every weekend of the season as a card, the latest first, to search by name or country and narrow down to races, sprints, qualifying, practice or the sessions already on this server.
- Play, pause, speeds from 0.5× to 16×, ±10 s and lap stepping, and a scrubber marked with laps, SC/VSC/red periods and notable messages.
- **Key moments** in a strip under the player: in a race every pass for a place, pit stop (with its time and the places before and after) and retirement, each new fastest lap, the safety cars, red flags and penalties; in qualifying each new fastest lap. One click jumps there (a pass from the start of its lap, a stop as the car comes in), `<` and `>` step through them, and a menu shows one kind only.
- **What did I miss?** on Live and Replay: a five- or ten-minute briefing of known passes, stops, penalties, retirements and flags, with current battles. Click an event to watch it; in Live, return to your saved broadcast delay. The briefing follows the playback cursor, including its delay.
- **Spoiler-free mode**, on Home, Replays, the replay player and in General settings: hides home results, calendar podiums, result/analysis/championship pages, driver and team pages and future replay markers. A session summary becomes available after its replay reaches the end. Race push alerts are muted for this device while the mode is on; reminders remain active.
- **Continue watching:** this browser remembers the last position of up to 100 sessions; Home and Replays offer unfinished sessions. Explicit timestamp/lap links override saved progress, and the replay player can restart a session.
- **Before and while watching:** a preview rates each stored session's excitement; the player's timeline shows how much happened on each lap, jumps to chapters (start, safety cars, pit window, final laps), follows one driver and can play only the highlights or the quiet stretches faster. Sessions can go on a watch-later list, and the search covers every season.
- Shareable links that open at a lap or a moment, with your drivers and layout.
- Download any stored session as a file.

## Analysis, practice and qualifying

- **Session summary:** a session in one page once it is over (Summary on a replay, or on Live after the flag): the result, a race's with the time penalties not served added; the fastest lap; who moved most from the grid; the penalties and whether they were served; every car's tyres; and the last team radio with its words. Copy as text puts the gist into a chat.
- **Analysis page:** the session up top with its Grand Prix, the weekend's other sessions a click away and its replay and summary. **Lap times:** the fastest lap, the best and steadiest pace at a glance, every lap over the race, consistency as box plots and the fastest laps, without pit laps and outliers (105/107/110 %).
- **CSV export:** **All laps as CSV** in the Analysis page's header (a row for every lap of every driver: the lap and sector times in seconds, position, gaps, tyre, pit laps and track status), and a download icon at each lap in Telemetry for that lap's samples (time, distance, speed, throttle, brake, gear, revs, DRS, track coordinates in tenths of a metre). Comma separated, UTF-8 with a dot as the decimal mark, so spreadsheets open them. Not offered in spoiler-free mode, which hides the Analysis page.
- **Telemetry:** up to six laps, each with its time, gap and top speed, over the distance in one panel: the running gap, speed, throttle, brake, gear, revs, longitudinal and lateral g and the elevation.
- **Title fight** (on Standings): who can still win the championship with the points left, whether it is decided, and where the leader and each rival must finish for it to be decided at the next race; and whether the constructors' title is still open.
- **Season:** its figures at a glance (the leader, the most wins and poles, how many winners, how far along), every Grand Prix's winner and team, pole, sprint and podium, every driver's results round by round, and how often each finished where; the standings with positions after every round, share of the points and sortable statistics.
- **Drivers and teams:** every driver and team of a season as a card in their team's colour, in championship order, with each season's driver photos and team logos from formula1.com (2024 on, so a rookie has a picture as soon as formula1.com does) and OpenF1's headshots for 2023 or where formula1.com has none; all are loaded from those sites rather than shipped with Gapline. A driver's page shows where they stand and the gap to the one ahead, their share of the team's points and how they compare with their teammate, wins, podiums, points and poles with a mark per weekend, points over the season against the year before, how often they finished where, grid to finish for every Grand Prix, the teammate duel and every weekend's result. A team's page shows its standing, wins, podiums, one-twos, poles and retirements, its points against the year before, its drivers' share of the points, their duel and every weekend's results. Names in the standings, the season and the results lead to these pages.
- **Head to head and consistency:** from the Drivers page, any two drivers of a season side by side: their figures row by row with the better one highlighted (points, wins, podiums, poles, Q3 appearances, best and average qualifying and finish, points finishes, fastest laps, sprints and retirements), who was ahead in the Grand Prix, in qualifying and on the grid, and the points gap and both points totals round by round; the teammate duel on a driver's page leads there too. The consistency table shows for every driver how often they finished each Grand Prix or sprint, or qualified, in each place, shaded in the team colour, with their average and spread (standard deviation), sortable by either, and lines at the podium and points places or the usual Q3 and Q2 cut-offs.
- **Season pit stops:** from the Teams page, a season's pit stops from 2012 (Jolpica's pit lane times, entry to exit), in the look of the standings: the three quickest stops as cards in their team's colour, the quickest and the steadiest team, the ten quickest stops, each team's median stop against the race median with its spread and number of stops, and every race's median and quickest stop. Pit lanes differ in length, so every stop is judged against its own race's median; stops over two minutes (cars held under a red flag) are left out before the median is taken, and stops more than 15 s over it (repairs, penalties) after. From 2018 the time standing in the box comes from DHL's Fastest Pit Stop Award, in hundredths and for every stop, with DHL's video of each race's fastest stop; where DHL does not have a race yet, OpenF1's standing times stand in (2025 on, one more request per race). Where standing times are known, the quickest stop and the ten quickest stops go by them, with the pit lane time beside and a play button for the video; each team's average standing time leaves stops over 5 s out. The videos play from DHL's media server and are not stored. The first visit to a season fetches its requests per race; after that they come from the disk cache.
- **Team cars and facts:** each season's car from formula1.com (2024 on) on the team cards and a team's page, and for the current season the team's base, team and technical chief, chassis, power unit, first entry and world titles as formula1.com lists them (kept by hand in `apps/web/src/lib/data/teamfacts.ts`). The driver drawer shows the car and facts of the driver's team during live sessions and replays.
- **Lap comparison:** any two laps over the distance, with the running gap, speed, throttle, brake and gear, and a map coloured by who was faster where.
- **Long runs** in practice: race-pace stints with pace and degradation per compound.
- **Qualifying cut-off:** the projected order once the laps in progress are done, who is in danger, and what each car needs to get through. Theoretical best laps in the panel and as an optional tower column.

## F1 25 game mode

- Point the game's UDP telemetry at the server and the dashboard shows the session you drive: timing, gaps, sectors, tyres and pit stops, race control in F1's words (penalties, flags, safety car, incidents), car telemetry and the track map: the real circuit with its corner numbers, fitted onto the game's coordinates.
- A **car status** panel for your car (or any other): fuel, battery and deploy mode, wear and temperatures of each tyre, brake temperatures, damage and power unit wear.
- Your car is selected and marked **You** in the timing, the stream overlay and the map.
- Every game session is recorded and can be replayed, like a real race. F1's live timing stays one switch away.
- **Progress:** the **F1 25** page (it appears once a game session is recorded) follows your laps track by track: personal best, best and ideal lap (best sectors put together) and median lap with its spread for each session, a chart over the sessions and a table with replay links. Only clean laps count towards the ideal and median lap: no pit laps, no laps under yellow flags or safety car, none slower than 107 % of the session's best. Below it the car setups of the latest sessions sit side by side, with changed values marked. The summaries are cached in `DATA_DIR/game/progress.json`; a long history is read in a few sessions per request, so the page fills in within seconds.
- [Setting it up](game-telemetry.md)

## Quality of life

- Drag-and-drop panel layout with Race, Quali, Strategy, Minimal, Practice and F1 25 presets, your own named layouts, and full screen.
- Pop any panel out into its own window or an always-on-top picture-in-picture window next to your stream.
- **Stream overlay for OBS:** a leaderboard, a session bar with laps and flags, race control messages with team radio subtitles, the track map, lap cards that run up to three cars' timed laps against the session's fastest with their sector times, the battle for a place with the gap and whether it is closing, every car's tyres and stops, each pit stop as it happens, the championship if the race ended now, the title fight (who would be champion if the race ended now), one car's telemetry, the starting grid and the first lap's movers, and the classification once the session is over (with time penalties applied), as see-through browser sources that follow what your dashboard plays. They come as TV graphics (the timing tower, the safety car in yellow across the top, race control banners in the flag's colour), as F1 TV's 2025 graphics (the tower with P1's number on red, the tyre as a coloured letter, a tab for a car in the pits) or like the app. ([Setting it up](overlays.md))
- Command palette (`Ctrl/⌘ K`) and [keyboard shortcuts](features.md#keyboard-shortcuts) (`?`).
- **Install as an app and get push notifications** for red flags, safety cars, rain, penalties, pit stops, undercut chances and the top three at the chequered flag, filtered to your favourite drivers and delayed by your broadcast delay so they don't spoil the TV picture (needs HTTPS, [setup guide](notifications.md)).
- **Webhooks:** the same alerts and reminders in a Discord, Slack or Telegram chat, an ntfy topic or as JSON for Home Assistant and the like, each with its own alerts, drivers, language and delay, and the top ten at the chequered flag ([setting it up](notifications.md#webhooks-discord-slack-telegram-ntfy-and-json)).
- **Server admin page** (`/admin`, from Settings → About, with `ADMIN_TOKEN`): the live source and its connection, the F1 TV token's time left as a countdown (yellow under a day, red once expired) with a field to replace it whether the F1 archive is reachable and the game is sending, the version, and the server's settings from its environment (read-only, secrets only as set or not set); the room `DATA_DIR` takes as a bar and the stored sessions with date, type and size, each with a delete button; every webhook with its last delivery, to test or delete; and clearing the caches or reconnecting the live timing recorder.
- Broadcast sync (Sync with TV): **Scan** finds the delay by itself. Point the camera at the TV, or share the tab or window the race plays in: the dashboard reads the broadcast's timing tower (driver codes, gaps and the lap count) and compares it with how live timing's tower changed over the last five minutes, so delays of up to five minutes can be found. A box over the picture marks what it read. It shows its best guess and the range that still fits, applies the delay by itself once it is sure (usually within 10 to 30 seconds of the gaps changing) and keeps watching in case the stream jumps. Pictures are read in the browser and never leave it; the text reader (Tesseract, about 4 MB) is served by your Gapline server and loads only the first time you scan. Camera and screen sharing need HTTPS or localhost. It needs a race or sprint with gaps on the tower. **By hand**: press when the lap counter goes up or the lights go out (races and sprints), when the session clock shows a time you typed (practice and qualifying), or when a car crosses the line. **Saved** keeps a delay per stream.
- **The F1 design**, after formula1.com: its colours (F1 carbon, its warm white and F1 red) and type, Titillium Web for text and Saira for headlines (a Formula1 typeface installed on your device is not used); headings in capitals, tabs underlined in red, grey filter chips, capsule buttons and menus, and its tables. Its layout too: the pages use the whole width under a site header with the pages in it (in a tab bar at the bottom on phones and tablets, like the F1 app's: every page with its name on a tablet; on a phone Home, Live, Replays and Schedule, and More, which opens the rest as a sheet from the bottom; Live wears a red dot while a session is on); the session is a strip across the page under it, with its numbers, the layout tools and the replay player; and a page has its title as a big heading with its controls. Dark, light or system, or a colour theme (Midnight, Carbon, Night race, Paddock, Racing green, High Contrast OLED Mode); accent colour; compact or comfortable density; text size; corners; panel spacing.
- **The Broadcast design** (Settings → Appearance → Design), after TV graphics, on the same colour themes and options: headings in Saira at its widest, the Gapline name next to the mark, rounder panels and flat bars. The session becomes a compact strip: its name and numbers on one line, the lap as the broadcast's counter, and a second line of tools with the layouts as tabs and **What did I miss?** as a button that opens as a menu, so the panels start higher. The panels are flat cards with wide uppercase titles; the timing tower is the TV's, with its views as tabs beside the title (as are the charts', team radio's and pit stops'), the team's colour and the driver's photo before each code, compact rows, the top three's positions in white boxes and lap and sector times as coloured text, the fastest sectors filled; the track map has its controls in its header, the track as a band with the DRS zones dashed along it, and the cars' codes on tags in the team colour that keep clear of each other; the 3D map has a dark road with light edges on Mapbox's monochrome map (dark with the Dusk or Night light) and the same tags. Every page, settings and session summaries included, has its heading over a line. On phones and tablets the pages sit in a capsule floating over the page, like the F1 app's. The F1 design stays the default.
- **The Studio design** (Settings → Appearance → Design), calm and light: warm paper with white cards in the light theme (warm charcoal in the dark one), Geologica throughout in sentence case, ink black for what is chosen and red kept for what is live. On wider screens the pages are in a sidebar, grouped by watching, the season and analysis, with search at its top and a switch between light and dark at its foot; phones keep the tab bar. The session is a header with its name, the track's state and the temperatures, the lap and the time left as a line of progress, and the layouts as tabs; the panels have their switches beside their titles as capsules, and the timing tower marks each team with a dot and shows the times as coloured text. Its 3D map lays a white road with dark edges on Mapbox's faded map, with light labels, buttons and tiles. It shares the Broadcast design's layout of the start page and the strategy panels.
- **Custom designs** (Settings → Appearance → Custom designs): unofficial stylesheets laid over the F1, Broadcast or Studio design, from the server's designs folder or uploaded in the browser, marked as unofficial and turned off with `?design=f1`. See [custom designs](custom-designs.md).
- English, German, Spanish, French, Italian and (Brazilian) Portuguese, picked from your browser's languages or in Settings; your local time zone or track time; km/h or mph, °C or °F. Race control and team radio translations, and push notification texts, are in German or English only.
- **Start page** in tiles, after formula1dashboard.com: the session on now or next in racing red with a countdown, its weather, a reminder and the rest of its weekend; the calendar with the weekend's flag and circuit and how much of the season is done; the last race's winner in the team's colour with the podium, results and replay; the championship leaders and their lead; and the season's quickest pit stop. Below, the drivers' and constructors' top ten side by side with team logos, the gap to the leader and the places moved since the round before, and your latest sessions. The app opens there, or on Live while a session is on or F1 25 is sending (Settings → Open the app on).
- Schedule as on formula1.com: the next session with its countdown and forecast, the weekends to come as cards with their sessions (sprint weekends marked), and the weekends done with their podium in the team colours, the latest first. Reminders before sessions start, standings, and results per round.

## Strategy

See the [strategy guide](strategy.md) for the Wheel of Doom, pit windows and scenario planning.

## Keyboard shortcuts

| Keys       | Action           | Keys (in replays) | Action                  |
| ---------- | ---------------- | ----------------- | ----------------------- |
| `Ctrl/⌘ K` | Command palette  | `Space`           | Play / pause            |
| `?`        | Help             | `←` / `→`         | ±10 s (`Shift`: ±1 min) |
| `1`–`6`    | Layout presets   | `,` / `.`         | Previous / next lap     |
| `7`–`9`    | Your own layouts | `[` / `]`         | Speed                   |
| `f`        | Full screen      | `<` / `>`         | Previous / next moment  |
| `Esc`      | Close            |                   |                         |

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/strategy.webp" alt="Strategy layout with the Wheel of Doom and the undercut calculator"><br>
      <b>Strategy:</b> the Wheel of Doom shows where a driver would rejoin after a stop now; undercut, overcut and cheap-stop calculators next to it.
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/game.webp" alt="F1 25 game mode with the real Zandvoort map and the car status panel"><br>
      <b>F1 25 game mode:</b> your own race from the game's telemetry, on the real circuit map, with fuel, battery, tyres and damage of your car.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/overlay.webp" alt="Stream overlay in the style of F1 TV's 2025 graphics: the timing tower and three lap cards with their sector times"><br>
      <b>Stream overlay for OBS:</b> see-through widgets in the style of the F1 TV graphics, lap cards with sector times for up to three cars included, that follow what your dashboard plays, live or replay.
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/analysis.webp" alt="Lap time analysis with lap evolution, box plots and fastest laps"><br>
      <b>Analysis:</b> lap times, consistency and fastest laps; telemetry of up to six laps; the season at a glance.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/telemetry.webp" alt="The telemetry gauge with speed, throttle, brake, RPM and gear next to the charts, weather and team radio"><br>
      <b>Telemetry, weather and radio:</b> the selected driver's speed, throttle, brake, RPM and gear on a gauge; weather with the rain radar a click away; team radio as text.
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/qualifying.webp" alt="Qualifying progression with Q1 to Q3, cut-off margins, best sectors and ideal laps"><br>
      <b>Qualifying:</b> progression through Q1, Q2 and Q3 with each cut-off, who went out first and by how much, best sectors and ideal laps.
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <img src="screenshots/share-card.webp" alt="A 16:9 share card of the race result with the winner, the classification, tyre stints and the fastest lap"><br>
      <b>Share cards:</b> session summaries, championship standings and driver comparisons saved as 16:9 PNG graphics, ready to post.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/light.webp" alt="The start page with the light theme"><br>
      <b>Your look:</b> the F1 design in dark or light (here the start page) or a colour theme, accent colour, density, text size and more.
    </td>
    <td width="50%" valign="top" align="center">
      <img src="screenshots/phone.webp" alt="The dashboard on a phone" width="230"><br>
      <b>On your phone:</b> install it as an app, with push notifications for red flags, safety cars and more.
    </td>
  </tr>
</table>

<sub>The screenshots show the made-up demo race that ships with Gapline (fictional drivers and teams); the start page shows the current season.</sub>
