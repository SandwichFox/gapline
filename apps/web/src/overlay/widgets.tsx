// The stream overlay's widgets: everything they show comes from the session store, like the
// dashboard's panels, styled for video (see the `ov-` rules in index.css).

import {
  bestSectors,
  formatClock,
  formatLapTime,
  isRaceLike,
  kindOfInfo,
  parseLapTime,
  radioNames,
  selectDriverRows,
  selectHeader,
  selectRaceControl,
  selectRemaining,
  selectStints,
  selectTeamRadio,
  selectWeather,
  teamColor,
  trackStatusKey,
  translateRc,
  type CellColor,
  type DriverRow,
  type F1State,
  type RcMessage,
  type SessionHeader,
} from '@f1dash/core';
import { AlertTriangle, Flag, Info, Radio, ShieldAlert, Timer } from 'lucide-react';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Mark } from '../components/Mark';
import { FLAG_STYLE, messageKind } from '../components/RaceControl';
import { TrackMap } from '../components/TrackMap';
import { STATUS_COLOR } from '../components/TrackStatusPill';
import { compoundColor, compoundLetter, knownCompound } from '../components/TyreBadge';
import { useRadioTranscripts } from '../lib/api';
import { formatNumber, formatTemp } from '../lib/format';
import { usePlaybackNow } from '../lib/hooks';
import { useSession } from '../lib/store';
import { pickBattle } from './battle';
import { autoCars, lapLimit, lapView, sessionEnd, splitGap, standing, type LapView } from './lap';
import { LAP_CARS, type OverlayOptions, type Widget } from './params';

export function OverlayWidget({ widget, o }: { widget: Widget; o: OverlayOptions }) {
  switch (widget) {
    case 'leaderboard':
      return <Leaderboard o={o} />;
    case 'session':
      return <SessionBar o={o} />;
    case 'messages':
      return <Messages o={o} />;
    case 'map':
      return <MapWidget o={o} />;
    case 'lap':
      return <LapCards o={o} />;
    case 'battle':
      return <BattleWidget o={o} />;
    case 'strategy':
      return <StrategyWidget o={o} />;
    case 'results':
      return <ResultsWidget o={o} />;
    case 'pits':
      return <PitWidget o={o} />;
  }
}

/** A panel: dark broadcast panels, or the app's own. */
function panel(o: OverlayOptions, extra: string): string {
  return o.look === 'app'
    ? `ov-panel rounded-panel border border-line bg-surface-1 ${extra}`
    : `ov-panel ${extra}`;
}

/**
 * The lap (races) or the clock (the rest), as the broadcast shows it: a small label, the number
 * large, then the laps to go.
 */
function Counter({ h }: { h: SessionHeader }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const now = usePlaybackNow(500);
  if (isRaceLike(h.kind) && h.lap !== undefined)
    return (
      <span className="ov-counter">
        <small>{t('overlay.lap')}</small> <b>{h.lap}</b>
        {h.totalLaps ? <span className="ov-dim-text">/{h.totalLaps}</span> : null}
      </span>
    );
  const remaining = selectRemaining(state, now);
  return (
    <span className="ov-counter">
      <small>{h.qualiPart ? `Q${h.qualiPart}` : (h.session ?? '')}</small>{' '}
      <b>{remaining !== undefined ? formatClock(remaining) : '–'}</b>
    </span>
  );
}

/** The broadcast's yellow: flags, the safety car and the virtual one. */
const TV_YELLOW = '#ffd400';

/** Safety car, flags, the chequered flag: what the broadcast shows across its graphics. */
function TrackStatus({ h, o, testId }: { h: SessionHeader; o: OverlayOptions; testId: string }) {
  const { t } = useTranslation();
  const key = trackStatusKey(h.trackStatus);
  const finished =
    h.sessionStatus === 'Finished' || h.sessionStatus === 'Finalised' || h.sessionStatus === 'Ends';
  if (finished)
    return (
      <div className="ov-status ov-chequered" data-testid={testId}>
        {t('overlay.chequered')}
      </div>
    );
  if (!key || key === 'green') return null;
  // The TV graphics show the safety car in yellow too; the app look keeps the app's colours.
  const tv = o.look !== 'app';
  const yellow = key === 'yellow' || (tv && key !== 'red');
  const background = tv && key !== 'red' ? TV_YELLOW : STATUS_COLOR[key];
  return (
    <div
      className="ov-status"
      data-testid={testId}
      style={{ background, color: yellow ? '#0b0b0b' : '#fff' }}
    >
      {t(`trackStatus.${key}`)}
    </div>
  );
}

/** Black or white, whichever reads better on a team's colour. */
function inkOn(color: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return '#fff';
  const n = parseInt(hex, 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#15151e' : '#fff';
}

function Leaderboard({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const h = useMemo(() => selectHeader(state), [state]);
  const race = isRaceLike(h.kind);
  // In game sessions the player's car stays on the board, in the last row if it is further back.
  const shown = topRows(rows, o.rows);
  const fastest = parseLapTime(rows.find((r) => r.position === 1)?.bestLap.value);
  const cut = cutOf(state, h);
  return (
    <section
      className={panel(o, 'ov-board')}
      data-testid="ov-leaderboard"
      style={{ '--ov-rows': shown.length } as CSSProperties}
    >
      <header className="ov-board-head">
        <Mark className="ov-mark" />
        {h.session ? <Counter h={h} /> : <span className="truncate">{t('overlay.waiting')}</span>}
      </header>
      <TrackStatus h={h} o={o} testId="ov-board-status" />
      {/* Rows sit at their place and slide there when it changes, so overtakes show. Placed by
          their own height: OBS's Chromium (before 128) doesn't zoom lengths in a transform, so a
          resized board would otherwise spill its rows. */}
      <ol className="ov-board-rows">
        {shown.map((r, i) => (
          <li
            key={r.num}
            data-testid="ov-row"
            data-player={r.player || undefined}
            data-pos={r.showPosition && r.position ? r.position : undefined}
            // Qualifying: the cars that would drop out now, under a line where the cut is.
            data-drop={(cut !== undefined && inDropZone(r, cut)) || undefined}
            data-cut={(cut !== undefined && r.position === cut + 1 && !r.knockedOut) || undefined}
            className={`ov-row ${o.favorites.includes(r.tla) || r.player ? 'ov-fav' : ''} ${
              r.retired || r.knockedOut ? 'ov-dim' : ''
            }`}
            style={{ transform: `translateY(${i * 100}%)` }}
          >
            <span className="ov-pos">{r.showPosition && r.position ? r.position : '–'}</span>
            <span className="ov-team" style={{ background: r.color }} />
            <span className="ov-tla">{r.tla}</span>
            {race && r.bestLap.overallBest ? (
              <span className="ov-fastest" title={t('overlay.fastestLap')}>
                <Timer size={11} strokeWidth={2.5} />
              </span>
            ) : null}
            <span className="ov-gap">{gap(r, race, o, t, fastest)}</span>
            {o.tyres ? <Tyre r={r} /> : null}
            {/* F1 TV marks a car in the pits with a tab on the tower's edge. */}
            {o.look === 'f1tv' && r.inPit ? (
              <span className="ov-pit-tab" title={t('overlay.pit')}>
                P
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function gap(
  r: DriverRow,
  race: boolean,
  o: OverlayOptions,
  t: (key: string) => string,
  fastest: number | undefined,
): ReactNode {
  if (r.retired) return <span className="ov-tag">{t('overlay.out')}</span>;
  if (r.stopped) return <span className="ov-tag">{t('overlay.stop')}</span>;
  // F1 TV keeps the time and marks the pits on the tower's edge.
  if (r.inPit && o.look !== 'f1tv') return <span className="ov-tag ov-tag-pit">{t('overlay.pit')}</span>;
  if (race) {
    if (r.position === 1) return <span className="ov-leader">{t('overlay.leader')}</span>;
    return (o.gap === 'leader' ? r.gapToLeader : r.interval) ?? '';
  }
  // Practice and qualifying: the best lap for the fastest, the gap to it for the rest.
  if (!r.bestLap.value)
    return <span className="ov-note">{t(r.pitOut ? 'overlay.outLap' : 'overlay.noTime')}</span>;
  if (r.position === 1) return r.bestLap.value;
  if (r.timeDiffToFastest) return r.timeDiffToFastest;
  // Without the feed's gap, from the lap times.
  const ms = parseLapTime(r.bestLap.value);
  return ms !== undefined && fastest !== undefined ? `+${formatLapTime(ms - fastest)}` : r.bestLap.value;
}

function SessionBar({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const h = useMemo(() => selectHeader(state), [state]);
  const weather = useMemo(() => (o.weather ? selectWeather(state) : undefined), [state, o.weather]);
  return (
    <section className={panel(o, 'ov-session')} data-testid="ov-session">
      <div className="ov-session-title">
        <Mark className="ov-mark" />
        <div className="min-w-0">
          <b className="block truncate">{h.meeting ?? t('overlay.waiting')}</b>
          {/* The session, where the counter beside doesn't name it already (a race's lap, Q1–Q3). */}
          {h.session && ((isRaceLike(h.kind) && h.lap !== undefined) || h.qualiPart) ? (
            <span className="block truncate">{h.session}</span>
          ) : null}
        </div>
      </div>
      <div className="ov-session-progress" data-testid="ov-progress">
        <Counter h={h} />
      </div>
      <TrackStatus h={h} o={o} testId="ov-status" />
      {weather ? (
        <div className="ov-weather">
          {formatTemp(weather.trackTemp, 'c')} <span className="ov-dim-text">/</span>{' '}
          {formatTemp(weather.airTemp, 'c')}
        </div>
      ) : null}
    </section>
  );
}

/** How long a radio subtitle stays at least: the transcript may take a few seconds to come. */
const RADIO_MIN_MS = 15_000;
/** Messages fade out over their last moment. */
const FADE_MS = 600;

function Messages({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const now = usePlaybackNow(250);
  const rc = useMemo(() => selectRaceControl(state), [state]);
  const radio = useMemo(() => selectTeamRadio(state), [state]);
  const drivers = state.topics.DriverList;
  const names = useMemo(() => radioNames(drivers), [drivers]);
  const sessionPath = state.topics.SessionInfo?.Path;
  // What is shown follows the playback time, so seeking around never floods the screen.
  const span = o.secs * 1000;
  const radioSpan = Math.max(span, RADIO_MIN_MS);
  const age = (x: { t?: number }) => (x.t === undefined ? Infinity : now - x.t);
  const messages = o.rc
    ? rc
        .filter((m) => age(m) >= 0 && age(m) < span && m.Flag !== 'BLUE')
        .slice(0, 3)
        .reverse()
    : [];
  const clips = o.radio
    ? radio
        .filter((c) => age(c) >= 0 && age(c) < radioSpan)
        .slice(0, 2)
        .reverse()
    : [];
  const paths = sessionPath ? clips.map((c) => sessionPath + c.path) : [];
  const transcripts = useRadioTranscripts(paths, names).data?.items ?? {};

  return (
    <div className="ov-messages" data-testid="ov-messages">
      {messages.map((m) => (
        <div
          key={`rc-${m.id}`}
          data-testid="ov-rc"
          className={panel(o, `ov-msg ${age(m) > span - FADE_MS ? 'ov-out' : ''}`)}
        >
          <MessageLabel m={m} tv={o.look !== 'app'} />
          <span className="ov-msg-text">
            {(o.lang === 'de' && m.Message ? translateRc(m.Message) : undefined) ?? m.Message}
          </span>
        </div>
      ))}
      {clips.map((c) => {
        const d = drivers?.[c.num];
        const item = sessionPath ? transcripts[sessionPath + c.path] : undefined;
        const text = item?.state === 'done' ? (o.lang === 'de' && item.de) || item.en : undefined;
        return (
          <div
            key={`radio-${c.id}`}
            data-testid="ov-radio"
            className={panel(o, `ov-radio ${age(c) > radioSpan - FADE_MS ? 'ov-out' : ''}`)}
          >
            <span
              className="ov-msg-label"
              style={{ background: teamColor(d?.TeamColour), color: inkOn(teamColor(d?.TeamColour)) }}
            >
              {/* Who is speaking, as F1 pictures them; nothing where the picture doesn't load. */}
              {d?.HeadshotUrl ? (
                <img
                  className="ov-radio-face"
                  data-testid="ov-radio-face"
                  src={d.HeadshotUrl}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : null}
              <Radio size={14} aria-label={t('overlay.radio')} />
              {d?.Tla ?? c.num}
            </span>
            <span className="ov-msg-text">
              {text ? <span className="ov-quote">“{text}”</span> : <span className="ov-dim-text">…</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** A race control message's label, as the broadcast's: in the flag's colour where there is one. */
function MessageLabel({ m, tv }: { m: RcMessage; tv: boolean }) {
  const { t } = useTranslation();
  const kind = messageKind(m);
  const flag = m.Flag ? FLAG_STYLE[m.Flag] : undefined;
  const style = flag
    ? { background: flag.bg, color: flag.fg }
    : kind === 'sc'
      ? tv
        ? { background: TV_YELLOW, color: '#0b0b0b' }
        : { background: 'var(--s-serious)', color: '#fff' }
      : kind === 'stewards'
        ? { background: 'var(--s-warning)', color: '#0b0b0b' }
        : { background: 'var(--accent)', color: '#fff' };
  const Icon = kind === 'sc' ? ShieldAlert : kind === 'stewards' ? AlertTriangle : flag ? Flag : Info;
  return (
    <span className="ov-msg-label" style={style}>
      <Icon size={14} />
      {t('overlay.raceControl')}
    </span>
  );
}

function MapWidget({ o }: { o: OverlayOptions }) {
  const circuit = useSession(
    (s) =>
      s.state.topics.SessionInfo?.Meeting?.Circuit?.Key ?? (s.state.topics.GameTrack?.X?.length || undefined),
  );
  const player = useSession((s) => {
    const d = s.state.topics.DriverList;
    return d ? Object.values(d).find((x) => x?.IsPlayer)?.Tla : undefined;
  });
  // Nothing on stream until there is a circuit to draw (in game sessions: until it is learned).
  if (!circuit) return <div className="ov-map-empty" data-testid="ov-map" />;
  // The circuit itself over the stream, without a panel behind it.
  return (
    <section className="ov-map" data-testid="ov-map">
      <TrackMap labels={o.labels} highlight={player ? [...o.favorites, player] : o.favorites} />
    </section>
  );
}

/**
 * The lap cards, as F1 TV's: a card for each car while it drives a timed lap, its time to the
 * tenth against the fastest and the sectors in their colours as they are done; for a moment after
 * the line, the lap's time and, outside races, where it puts the car. They follow the cars asked
 * for; else, in practice and qualifying, up to three on a timed lap (the player's and the
 * favourites first), and in a race the player's and the favourites, or the leader. Side by side
 * at the top or bottom centre, stacked elsewhere.
 */
function LapCards({ o }: { o: OverlayOptions }) {
  const state = useSession((s) => s.state);
  const now = usePlaybackNow(100);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const session = useMemo(() => {
    // The times that count: in qualifying this part's, of the cars still in it.
    const part = state.topics.TimingData?.SessionPart;
    const times = new Map<string, number>();
    for (const r of rows) {
      const ms = parseLapTime(part ? r.qualiTimes[part - 1] : r.bestLap.value);
      if (ms !== undefined && !(part && r.knockedOut)) times.set(r.num, ms);
    }
    // The time to beat, and who set it.
    let fastest: { ms: number; row: DriverRow } | undefined;
    for (const r of rows) {
      const ms = times.get(r.num);
      if (ms !== undefined && (!fastest || ms < fastest.ms)) fastest = { ms, row: r };
    }
    const best = [0, 1, 2].map((i) => {
      const all = rows.map((r) => bestSectors(state, r.num)[i]).filter((v) => v !== undefined);
      return all.length ? Math.min(...all) : undefined;
    });
    // The fastest lap's sectors, to compare the laps being driven with at each split; without
    // that lap on record, its driver's best sectors.
    const reference = fastest
      ? (state.derived.laps[fastest.row.num]?.find((l) => l.time === fastest.ms)?.sectors ??
        bestSectors(state, fastest.row.num))
      : [];
    return {
      times,
      fastest,
      reference,
      cut: cutOf(state, selectHeader(state)),
      race: isRaceLike(kindOfInfo(state.topics.SessionInfo)),
      endedAt: sessionEnd(state.derived.sessionStatusLog),
      best,
    };
  }, [state, rows]);
  const view = (r: DriverRow) => {
    const laps = state.derived.laps[r.num];
    return lapView(r, state.derived.inProgress[r.num], laps?.[laps.length - 1], { ...session, now });
  };
  const shown = (list: DriverRow[]) =>
    list.flatMap((r) => {
      const v = view(r);
      return v ? [{ r, view: v }] : [];
    });
  const featured = [rows.find((r) => r.player), ...o.favorites.map((tla) => rows.find((r) => r.tla === tla))]
    .filter((r, i, all): r is DriverRow => r !== undefined && all.indexOf(r) === i)
    .slice(0, LAP_CARS);
  const cards = o.cars.length
    ? shown(o.cars.flatMap((tla) => rows.filter((r) => r.tla === tla)))
    : session.race
      ? shown(featured.length ? featured : rows.slice(0, 1))
      : autoCars(
          shown(rows).map((c) => ({ ...c, rank: c.r.player ? 0 : o.favorites.includes(c.r.tla) ? 1 : 2 })),
          LAP_CARS,
        );
  const lastName = (x: DriverRow) => state.topics.DriverList?.[x.num]?.LastName ?? x.tla;
  // Where a time puts the car, against the others' (in qualifying, behind the cut or not).
  const place = (r: DriverRow, ms: number) => {
    const s = standing(
      ms,
      [...session.times].filter(([num]) => num !== r.num).map(([, t]) => t),
    );
    return { ...s, drop: session.cut !== undefined && s.position > session.cut };
  };
  return (
    <div className="ov-laps" data-testid="ov-laps">
      {cards.map(({ r, view }) => {
        // Running: the gap to the fastest lap at the last split, and where the lap is heading if
        // it keeps it to the line. Outside races, where a lap's place is what matters.
        const gap =
          view.kind === 'running' && !session.race && session.fastest
            ? splitGap(view.sectors, session.reference)
            : undefined;
        return (
          <LapCard
            key={r.num}
            o={o}
            r={r}
            view={view}
            fastest={session.fastest}
            gap={gap}
            heading={gap ? place(r, session.fastest!.ms + gap.ms) : undefined}
            // Where the lap just done puts the car.
            standing={view.kind === 'done' && !session.race ? place(r, view.ms) : undefined}
            lastName={lastName}
          />
        );
      })}
    </div>
  );
}

function LapCard({
  o,
  r,
  view,
  fastest,
  gap,
  heading,
  standing,
  lastName,
}: {
  o: OverlayOptions;
  r: DriverRow;
  view: LapView;
  fastest?: { ms: number; row: DriverRow };
  gap?: { at: number; ms: number };
  heading?: { position: number; drop: boolean };
  standing?: { position: number; gap?: number; drop: boolean };
  lastName: (r: DriverRow) => string;
}) {
  const { t } = useTranslation();
  // The colours the timing gives this car's last lap and sectors, where they are these.
  const colorOf = (cell: { value?: string; color: CellColor } | undefined, ms: number) =>
    cell && parseLapTime(cell.value) === ms ? cell.color : 'none';
  return (
    <section className={panel(o, 'ov-lap')} data-testid="ov-lap" data-car={r.tla} data-state={view.kind}>
      <header className="ov-lap-head" style={{ '--team': r.color } as CSSProperties}>
        <span className="ov-lap-pos">{r.showPosition && r.position ? r.position : '–'}</span>
        <span className="ov-team" style={{ background: r.color }} />
        <b className="ov-lap-name">{lastName(r)}</b>
        {heading ? (
          <span
            className="ov-lap-heading"
            data-testid="ov-lap-heading"
            data-drop={heading.drop || undefined}
            title={t('overlay.heading')}
          >
            P{heading.position}
          </span>
        ) : null}
      </header>
      <div className="ov-lap-body">
        {view.kind === 'running' ? (
          <span className="ov-lap-time" data-testid="ov-lap-time">
            {formatLapTime(Math.floor(view.ms / 100) * 100, 1)}
          </span>
        ) : (
          <span className="ov-lap-time" data-testid="ov-lap-time" data-color={colorOf(r.lastLap, view.ms)}>
            {formatLapTime(view.ms)}
          </span>
        )}
        {standing ? (
          <span
            className="ov-lap-standing"
            data-testid="ov-lap-standing"
            data-drop={standing.drop || undefined}
          >
            <b>P{standing.position}</b>
            {standing.gap !== undefined ? (
              <span data-fastest={standing.gap < 0 || undefined}>
                {standing.gap < 0 ? '−' : '+'}
                {(Math.abs(standing.gap) / 1000).toFixed(3)}
              </span>
            ) : null}
          </span>
        ) : gap && fastest ? (
          <span className="ov-lap-best" data-testid="ov-lap-gap" title={t('overlay.gapToFastest')}>
            <b data-ahead={gap.ms < 0 || undefined}>
              {gap.ms < 0 ? '−' : '+'}
              {(Math.abs(gap.ms) / 1000).toFixed(3)}
            </b>
            <span>{lastName(fastest.row)}</span>
          </span>
        ) : fastest ? (
          <span className="ov-lap-best" title={t('overlay.fastestLap')}>
            <b>{formatLapTime(fastest.ms)}</b>
            <span>{lastName(fastest.row)}</span>
          </span>
        ) : null}
      </div>
      <div className="ov-lap-sectors">
        {[0, 1, 2].map((i) => {
          const ms = view.sectors[i];
          return (
            <span
              key={i}
              className="ov-sector"
              data-testid="ov-sector"
              data-color={ms === undefined ? undefined : colorOf(r.sectors[i], ms)}
            >
              <span>
                S{i + 1}
                {ms !== undefined ? <small>{formatLapTime(ms)}</small> : null}
              </span>
              <i />
            </span>
          );
        })}
      </div>
    </section>
  );
}

/**
 * The classification once the session is over, as the TV shows it after the flag: every car in
 * two columns. In a race the winner, the gaps (or laps down, or out), the fastest lap and the
 * stops; in qualifying the time each car set in the last part it ran; in practice the fastest
 * lap and the gaps to it. Nothing while the session runs.
 */
function ResultsWidget({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const h = useMemo(() => selectHeader(state), [state]);
  const over =
    h.sessionStatus === 'Finished' || h.sessionStatus === 'Finalised' || h.sessionStatus === 'Ends';
  const placed = rows
    .filter((r) => r.position !== undefined)
    .sort((a, b) => Number(a.retired) - Number(b.retired) || a.position! - b.position!);
  if (!over || !placed.length) return null;
  const race = isRaceLike(h.kind);
  const fastest = parseLapTime(placed[0]!.bestLap.value);
  const result = (r: DriverRow): ReactNode => {
    if (race) {
      if (r.retired) return t('overlay.dnf');
      if (r.position === 1) return t('overlay.winner');
      return r.gapToLeader ?? '';
    }
    // Qualifying: the time of the last part the car ran in.
    const time = h.qualiPart ? r.qualiTimes.filter(Boolean).at(-1) : r.bestLap.value;
    if (!time) return <span className="ov-note">{t('overlay.noTime')}</span>;
    if (h.qualiPart || r.position === 1) return time;
    if (r.timeDiffToFastest) return r.timeDiffToFastest;
    const ms = parseLapTime(time);
    return ms !== undefined && fastest !== undefined ? `+${formatLapTime(ms - fastest)}` : time;
  };
  return (
    <section className={panel(o, 'ov-results')} data-testid="ov-results">
      <header className="ov-results-head">
        <Mark className="ov-mark" />
        <span className="truncate">{h.meeting}</span>
        <b>
          {h.session} · {t('overlay.classification')}
        </b>
      </header>
      <ol className="ov-results-rows" style={{ '--ov-half': Math.ceil(placed.length / 2) } as CSSProperties}>
        {placed.map((r) => (
          <li
            key={r.num}
            data-testid="ov-result"
            data-car={r.tla}
            data-pos={r.retired ? undefined : r.position}
            className={`ov-result ${o.favorites.includes(r.tla) || r.player ? 'ov-fav' : ''} ${r.retired ? 'ov-dim' : ''}`}
          >
            <span className="ov-res-pos">{r.retired ? '–' : r.position}</span>
            <span className="ov-team" style={{ background: r.color }} />
            <span className="ov-res-name">{state.topics.DriverList?.[r.num]?.LastName ?? r.tla}</span>
            {race && r.bestLap.overallBest ? (
              <span className="ov-fastest" title={t('overlay.fastestLap')}>
                <Timer size={12} strokeWidth={2.5} />
              </span>
            ) : null}
            <span className="ov-res-gap">{result(r)}</span>
            {race ? (
              <span className="ov-res-stops">
                {r.pitStops ? t('overlay.stops', { count: r.pitStops }) : ''}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A stop shows from pit entry until this long after the car leaves the pit lane (ms). */
const PIT_AFTER_MS = 10_000;
/** A car in the pit lane longer than this is in the garage, not making a stop (ms). */
const PIT_LONGEST_MS = 60_000;

/**
 * Pit stops in a race, as the TV shows them: the car, how long it stood still, the tyres before
 * and after and the places it lost or gained, from when it enters the pit lane until a moment
 * after it leaves. Two at most, the player's and the favourites' first, else the latest.
 */
function PitWidget({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const now = usePlaybackNow(250);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const race = isRaceLike(kindOfInfo(state.topics.SessionInfo));
  if (!race) return null;
  const byNum = new Map(rows.map((r) => [r.num, r]));
  const mine = (r: DriverRow) => Boolean(r.player || o.favorites.includes(r.tla));
  const stops = Object.entries(state.derived.pitStops)
    .flatMap(([num, list]) => {
      const p = list[list.length - 1];
      const r = byNum.get(num);
      if (!p || !r || now < p.inT) return [];
      const on = p.outT === undefined ? now - p.inT < PIT_LONGEST_MS : now - p.outT < PIT_AFTER_MS;
      return on ? [{ ...p, r }] : [];
    })
    .sort((a, b) => Number(mine(b.r)) - Number(mine(a.r)) || b.inT - a.inT)
    .slice(0, 2);
  if (!stops.length) return null;
  return (
    <div className="ov-pits" data-testid="ov-pits">
      {stops.map((p) => {
        const r = p.r;
        // Where it was before the stop: its place at the last line it crossed before.
        const laps = state.derived.laps[r.num] ?? [];
        const before = laps.filter((l) => l.t <= p.inT).at(-1)?.position;
        const out = p.outT !== undefined;
        const moved =
          out && before !== undefined && r.position !== undefined ? before - r.position : undefined;
        return (
          <section
            key={`${r.num}-${p.inT}`}
            className={panel(o, 'ov-pit')}
            data-testid="ov-pit"
            data-car={r.tla}
            data-out={out || undefined}
          >
            <span className="ov-pit-label">{t('overlay.pitStop')}</span>
            <span className="ov-team" style={{ background: r.color }} />
            <b className="ov-pit-name">{state.topics.DriverList?.[r.num]?.LastName ?? r.tla}</b>
            <span className="ov-pit-time" data-testid="ov-pit-time">
              {p.stopMs !== undefined ? (
                `${formatNumber(p.stopMs / 1000, 1)} s`
              ) : (
                <span className="ov-note">{t(out ? 'overlay.pitOut' : 'overlay.pitIn')}</span>
              )}
            </span>
            <span className="ov-pit-tyres">
              <Compound c={p.compoundBefore} />
              <span className="ov-dim-text">→</span>
              <Compound c={p.compoundAfter ?? (out ? r.tyre.compound : undefined)} />
            </span>
            {moved !== undefined ? (
              <span className="ov-pit-places" data-testid="ov-pit-places" data-moved={Math.sign(moved)}>
                P{before} → P{r.position}
              </span>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/** A compound as the broadcast's tyre: its letter in its colour, or a blank one while unknown. */
function Compound({ c }: { c: string | undefined }) {
  const known = knownCompound(c);
  return (
    <span
      className="ov-tyre"
      data-unknown={known ? undefined : ''}
      style={{ '--tyre': compoundColor(c) } as CSSProperties}
    >
      {known ? compoundLetter(c) : ''}
    </span>
  );
}

/** In Q1 and Q2 (or SQ1, SQ2): how many cars go through to the next part. */
function cutOf(state: F1State, h: SessionHeader): number | undefined {
  return h.qualiPart ? state.topics.TimingData?.NoEntries?.[h.qualiPart] : undefined;
}

/** Still in this part of qualifying, and behind the cut: out, if it ended now. */
function inDropZone(r: DriverRow, cut: number): boolean {
  return !r.knockedOut && !r.retired && r.position !== undefined && r.position > cut;
}

/** The first rows of the race order; the player's car stays in, in the last row if further back. */
function topRows(rows: DriverRow[], n: number): DriverRow[] {
  const player = rows.findIndex((r) => r.player);
  return player >= n ? [...rows.slice(0, n - 1), rows[player]!] : rows.slice(0, n);
}

/** A car's tyre: the compound's letter in its colour (none while the feed doesn't know it), and the laps the set has done. */
function Tyre({ r }: { r: DriverRow }) {
  const known = knownCompound(r.tyre.compound);
  return (
    <span className="ov-tyre-wrap">
      <span
        className="ov-tyre"
        data-unknown={known ? undefined : ''}
        style={{ '--tyre': compoundColor(r.tyre.compound) } as CSSProperties}
      >
        {known ? compoundLetter(r.tyre.compound) : ''}
      </span>
      <span className="ov-tyre-age">{r.tyre.age ?? ''}</span>
    </span>
  );
}

/**
 * The battle, as the TV shows one: the fight for a place, a car either side of the gap between
 * them, and how much it shrinks or grows a lap. In races, while there is a fight.
 */
function BattleWidget({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const race = isRaceLike(kindOfInfo(state.topics.SessionInfo));
  const now = usePlaybackNow(1000);
  const fighting = useMemo(() => {
    // After the flag a car is done fighting once it has crossed the line, and two laps on, all are.
    const end = sessionEnd(state.derived.sessionStatusLog);
    if (end === undefined) return rows;
    const best = Math.min(...rows.map((r) => parseLapTime(r.bestLap.value) ?? Infinity));
    if (now - end > lapLimit(Number.isFinite(best) ? best : undefined)) return [];
    return rows.filter((r) => {
      const laps = state.derived.laps[r.num];
      return !(laps?.length && laps[laps.length - 1]!.t >= end);
    });
  }, [state, rows, now]);
  const b = race ? pickBattle(fighting, state.derived.laps, o) : undefined;
  if (!b) return null;
  const name = (r: DriverRow) => state.topics.DriverList?.[r.num]?.LastName ?? r.tla;
  const rate = b.closingMsPerLap;
  // Under a twentieth of a second a lap, the gap holds.
  const trend = rate === undefined || Math.abs(rate) < 50 ? undefined : rate > 0 ? 'closing' : 'pulling';
  const fighter = (r: DriverRow, side: 'ahead' | 'behind') => (
    <div className={`ov-fighter ov-fighter-${side}`} data-testid={`ov-battle-${side}`} data-car={r.tla}>
      <span className="ov-fighter-pos">{r.position}</span>
      <span className="ov-team" style={{ background: r.color }} />
      <span className="ov-fighter-name">
        <b>{name(r)}</b>
        <Tyre r={r} />
      </span>
    </div>
  );
  return (
    <section className={panel(o, 'ov-battle')} data-testid="ov-battle">
      <header className="ov-battle-head">{t('overlay.battleFor', { pos: b.ahead.position })}</header>
      <div className="ov-battle-body">
        {fighter(b.ahead, 'ahead')}
        <div className="ov-battle-gap" data-close={(b.gap && 'ms' in b.gap && b.gap.ms <= 1000) || undefined}>
          <b data-testid="ov-battle-gap">
            {b.gap === undefined
              ? '–'
              : 'laps' in b.gap
                ? t('overlay.lapsDown', { count: b.gap.laps })
                : `+${(b.gap.ms / 1000).toFixed(3)}`}
          </b>
          {trend ? (
            <span data-trend={trend} data-testid="ov-battle-trend">
              {t(`overlay.${trend}`, { s: formatNumber(Math.abs(rate!) / 1000, 2) })}
            </span>
          ) : null}
        </div>
        {fighter(b.behind, 'behind')}
      </div>
    </section>
  );
}

/**
 * The tyres, as the TV's tyre history: a row per car in race order, its stints along the race in
 * their compounds' colours, the set it is on and how old, and its stops.
 */
function StrategyWidget({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const stints = useMemo(() => selectStints(state), [state]);
  const h = useMemo(() => selectHeader(state), [state]);
  const shown = topRows(rows, o.rows);
  // Stints along the race distance; outside races, along the most laps anyone has done.
  const total =
    state.topics.LapCount?.TotalLaps ??
    Math.max(1, ...Object.values(stints).map((s) => s[s.length - 1]?.endLap ?? 0));
  return (
    <section
      className={panel(o, 'ov-board ov-strategy')}
      data-testid="ov-strategy"
      style={{ '--ov-rows': shown.length } as CSSProperties}
    >
      <header className="ov-board-head">
        <Mark className="ov-mark" />
        <span className="ov-strategy-title">{t('overlay.tyres')}</span>
        {h.session ? <Counter h={h} /> : null}
      </header>
      <ol className="ov-board-rows">
        {shown.map((r, i) => (
          <li
            key={r.num}
            data-testid="ov-srow"
            data-car={r.tla}
            className={`ov-row ${o.favorites.includes(r.tla) || r.player ? 'ov-fav' : ''} ${r.retired ? 'ov-dim' : ''}`}
            style={{ transform: `translateY(${i * 100}%)` }}
          >
            <span className="ov-pos">{r.showPosition && r.position ? r.position : '–'}</span>
            <span className="ov-team" style={{ background: r.color }} />
            <span className="ov-tla">{r.tla}</span>
            <span className="ov-stints">
              {(stints[r.num] ?? []).map((s, k) => (
                <i
                  key={k}
                  data-testid="ov-stint"
                  data-compound={s.compound}
                  style={
                    {
                      '--tyre': compoundColor(s.compound),
                      left: `${((s.startLap - 1) / total) * 100}%`,
                      width: `${(Math.max(s.endLap - s.startLap + 1, 0) / total) * 100}%`,
                    } as CSSProperties
                  }
                />
              ))}
            </span>
            <Tyre r={r} />
            <span className="ov-stops">{r.pitStops ? t('overlay.stops', { count: r.pitStops }) : ''}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
