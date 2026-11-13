# Strategy tools

[Back to README](../README.md#guides)

- **Wheel of Doom:** the field laid out around one lap of time, with a ghost showing where the chosen driver would rejoin after a stop now. It flags traffic at the rejoin point, switches pit loss automatically between green, VSC and SC, and adds open time penalties from race control. ([How it works](#how-the-wheel-of-doom-works))
- **Undercut / overcut calculator** against any rival, with every model input visible and editable, plus an undercut threat indicator for the car behind and a **pit window** for the next stop. Until a stint has enough laps, tyre degradation comes from this weekend's practice long runs.
- **Cheap stop:** for every car, where it rejoins after a stop now versus under green flags, live under SC/VSC and as a what-if otherwise.
- **Strategy sensitivity:** undercut/overcut margins include ranges based on the input sources and independent stop variation. A range crossing zero marks the advantage uncertain. The spread is adjustable; these are sensitivity scenarios, not calibrated confidence intervals.
- **Strategy sandbox**, in the Strategy layout or the panel menu: freeze inputs at any race/replay lap and compare staying out, one stop and two stops through the finish, with a cumulative gap chart. Edit stop laps, compounds, each stop's pit loss, pace, degradation, warm-up and penalties. It checks observed/planned dry compound use (wet use and sprints are exempt); future stops start with green-flag loss. This is a free-air model without traffic, future weather, tyre inventory or a tyre-cliff model.
- **Race prediction:** each car's chance of winning, a podium and points, and its expected finishing position, in races and sprints (F1 25 races too) and as a stream overlay widget. See [How the race prediction works](#how-the-race-prediction-works).
- Battle tracker: cars within DRS range, trains, closing rates and laps until DRS. Head-to-head driver comparison.

## How the Wheel of Doom works

- **Gaps:** taken from the times at which cars crossed the same timing point, which is exact even for lapped cars. The circle represents one lap at the chosen driver's recent clean-lap pace.
- **Pit loss:** measured from in-laps and out-laps during this session when possible, otherwise taken from circuit data. It switches to the SC or VSC value under those conditions, and can be overridden by hand.
- **Undercut/overcut:** each car runs its current pace plus tyre degradation (a linear fit over its current stint) until it stops. The stop costs the pit loss plus an out-lap warm-up, and fresh tyres then run faster by the fresh-tyre gain, measured from this session's stops when available. The margin is who is ahead once both cars have stopped. It is an estimate, and every input can be changed in the panel.

## How the race prediction works

- **When:** each time the leader completes a lap, from the laps driven up to then. In a replay it never looks past the playback position. The chart's earlier laps are worked out the same way, in the background.
- **The model:** the rest of the race is played out 1,000 times (a Monte Carlo simulation). Each car starts from its gap to the leader and runs its recent clean-lap pace plus the tyre wear of its current stint (a linear fit), with random variation as large as its own lap-to-lap spread.
- **Stops:** a car still has to stop if it hasn't used a second dry compound in a race, or if its tyres can't last to the end (about 24 laps on softs, 34 on mediums, 44 on hards). A stop costs this session's measured pit loss, or the circuit's. Open time penalties are added at the end.
- **On track:** a car only gets past the one ahead when it is at least 0.3 s a lap faster on pace; otherwise it mostly stays behind.
- **Chance events:** a safety car comes out in about one race in two (it bunches the field up and makes a stop cheap), and a car or two retires per race.
- **Not in it:** weather changes, team orders, tyre cliffs, damage and real overtaking difficulty at each circuit. It is an estimate with stated assumptions, not betting odds.
