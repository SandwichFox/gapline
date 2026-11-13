# F1 25 game mode

[Back to README](../README.md#guides)

The server listens for the telemetry of EA's **F1 25** (UDP, port 20777). On the Live page, switch from **F1** to **F1 25** in the top bar; until a session comes in, it shows how to set up the game and whether anything arrives.

1. In the game: **Settings → Telemetry Settings**.
2. **UDP Telemetry** On, **UDP Broadcast Mode** Off, **UDP Port** 20777, **UDP Send Rate** 20 Hz or more, **UDP Format** 2025.
3. **UDP IP Address:** `127.0.0.1` if the game runs on the same PC as the server; otherwise the server's address on your network (the setup card lists it). PlayStation and Xbox work the same way, with the server's network address.
4. Start practice, qualifying or a race. The dashboard opens by itself, with your car selected.

<p align="center"><img src="screenshots/game-setup.webp" alt="The F1 25 setup card: the in-game settings and whether anything arrives" width="480"></p>

- **Docker:** the port is published as `20777:20777/udp` in `docker-compose.yml`. Inside the container the server only sees its own address, so use the one of the machine Docker runs on.
- **Firewall:** let UDP port 20777 in on the server (on Windows, allow Node.js on private networks when asked). Keep it to your home network and don't forward it from your router: anything that reaches the port can start a game session on the server. `GAME_TELEMETRY=off` turns game telemetry off, `GAME_UDP=off` only closes the UDP port (relays still send).
- **Other telemetry apps:** only one program can receive on a port. If you also use SimHub or a wheel's dashboard, let that app forward the telemetry to the server, or give Gapline another port with `GAME_UDP_PORT`.
- **Track map:** the game doesn't send the track's layout, only where the cars are. So the server fits the real circuit (the outline used for F1's own sessions, with corner numbers) onto the game's coordinates once the cars have driven about a third of a lap, and keeps the fit for the next time at that track (`DATA_DIR/game/tracks`). Without the internet, and at tracks with no real counterpart (Hanoi, the short layouts), the map is learned from where the cars drive and appears once they have driven most of a lap.
- **Progress:** every recorded session of yours is summarised on the **F1 25** page (it appears in the navigation once a game session exists): per track the personal best, the best lap, the ideal lap and the median lap of each session, with a chart over the sessions. The car setup of each session (wings, differential, camber and toe, suspension, brakes, tyre pressures, fuel) is read from the game's car setup packet and shown side by side for the latest sessions; a value that changed since the session before is marked. Sessions recorded before this was added have no setup.
- **Limits:** the server follows one game at a time: if another game sends too, it is ignored until the first one has stopped for a few seconds. Online, the car status of other players only shows if their telemetry is public. Push notifications and team radio are for F1's live timing only.
- **Something looks wrong?** Run the server with `GAME_CAPTURE=data/capture.bin`, drive the session, and send the file with an issue: `pnpm --filter @gapline/server game:replay data/capture.bin` plays it back into a server.
- **Without the game:** `pnpm --filter @gapline/server game:demo` sends a short made-up race to `127.0.0.1:20777` (options: `host:port`, `--laps`, `--lap-ms`, `--rate`).

The game's UDP format is documented by EA in the "F1 25 UDP Specification". The F1 25 game is a trademark of Electronic Arts; Gapline is not affiliated with it.

## Server somewhere else: the relay

If the game can't reach the server with UDP (it runs on the internet, or in a container without the UDP port), a small script on the gaming PC takes the game's telemetry and sends it to Gapline over the web connection, the same HTTPS/WebSocket connection the dashboard uses. Browsers can't receive UDP themselves, so it takes this helper; Windows has everything it needs.

1. Set `ADMIN_TOKEN` on the server: the script carries a key that lets anyone send game data, so only the admin can download it.
2. On the Live page, switch to **F1 25**, enter the admin token in the **Relay script** card and download `gapline-relay.ps1`. The setup page puts the relay first and recommends it when the UDP port looks out of reach: the server could not open it, the page was opened over the internet or a proxy, or nothing has arrived for 45 seconds (in a container it also reminds you to publish the port).
3. On the gaming PC, right-click the file: **Run with PowerShell**, and leave the window open while you play. (From a terminal: `powershell -ExecutionPolicy Bypass -File .\gapline-relay.ps1`.)
4. In the game, set UDP Telemetry On, UDP Broadcast Mode Off, UDP IP Address `127.0.0.1` and UDP Port `20777`.

The script window shows every few seconds how many packets come from the game and how many go on to Gapline. When nothing comes from the game it lists what to check: the telemetry settings above, the game picking them up (back in a session, or after a restart), and other telemetry apps such as SimHub holding the port. It listens on all of the PC's addresses, so it also hears the game when it sends to the PC's network address or as a broadcast, but without `-Lan` it only takes packets from the PC itself.

### Only the relay: no open UDP port

On a server the game can't reach anyway (a VPS, say), the UDP port does not need to be open at all. Switch **UDP port open** off in the **F1 25** card on the admin page, or start the server with `GAME_UDP=off`: the server stops listening on the port and only relays send. With Docker, also remove the `20777:20777/udp` line from `docker-compose.yml` (with the Traefik override, set `GAME_UDP_PUBLISH=127.0.0.1`), so the port isn't published on the host either.

The same card switches game telemetry and relays on and off, and changes the UDP port, while the server runs. What is set there is kept in `DATA_DIR/game/settings.json` and takes precedence over `GAME_TELEMETRY`, `GAME_UDP` and `GAME_UDP_PORT` until **Back to .env** resets it.

The script only passes on the packets Gapline reads, about 2 Mbit/s of upload at a 20 Hz send rate. With `-Lan` it also takes telemetry from a console sending to the gaming PC. **New key** in the setup card (or `GAME_RELAY_KEY`) replaces the key; scripts downloaded before stop working.
