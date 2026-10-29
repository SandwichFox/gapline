// The stream overlay's widgets: everything they show comes from the session store, like the
// dashboard's panels, styled for video (see the `ov-` rules in index.css).

import {
  formatClock,
  formatLapTime,
  isRaceLike,
  parseLapTime,
  radioNames,
  selectDriverRows,
  selectHeader,
  selectRaceControl,
  selectRemaining,
  selectTeamRadio,
  selectWeather,
  teamColor,
  trackStatusKey,
  translateRc,
  type DriverRow,
  type RcMessage,
  type SessionHeader,
} from '@f1dash/core';
import { AlertTriangle, Flag, Info, Radio, ShieldAlert, Timer } from 'lucide-react';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FLAG_STYLE, messageKind } from '../components/RaceControl';
import { TrackMap } from '../components/TrackMap';
import { STATUS_COLOR } from '../components/TrackStatusPill';
import { compoundColor, compoundLetter } from '../components/TyreBadge';
import { useRadioTranscripts } from '../lib/api';
import { formatTemp } from '../lib/format';
import { usePlaybackNow } from '../lib/hooks';
import { useSession } from '../lib/store';
import type { OverlayOptions, Widget } from './params';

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
      return <LapCard o={o} />;
  }
}

/** A panel: dark broadcast panels, or the app's own. */
function panel(o: OverlayOptions, extra: string): string {
  return o.look === 'app'
    ? `ov-panel rounded-panel border border-line bg-surface-1 ${extra}`
    : `ov-panel ${extra}`;
}

/** The app's mark, where the broadcast has its logo. */
function Mark() {
  return (
    <svg viewBox="6 11 20 10" className="ov-mark" aria-hidden>
      <path d="M6 21 13 11h13l-3 4h-8l-1.4 2H22l-3 4z" fill="var(--accent)" />
    </svg>
  );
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
  const player = rows.findIndex((r) => r.player);
  const shown = player >= o.rows ? [...rows.slice(0, o.rows - 1), rows[player]!] : rows.slice(0, o.rows);
  const fastest = parseLapTime(rows.find((r) => r.position === 1)?.bestLap.value);
  return (
    <section
      className={panel(o, 'ov-board')}
      data-testid="ov-leaderboard"
      style={{ '--ov-rows': shown.length } as CSSProperties}
    >
      <header className="ov-board-head">
        <Mark />
        {h.session ? <Counter h={h} /> : <span className="truncate">{t('overlay.waiting')}</span>}
      </header>
      <TrackStatus h={h} o={o} testId="ov-board-status" />
      {/* Rows sit at their place and slide there when it changes, so overtakes show. */}
      <ol className="ov-board-rows">
        {shown.map((r, i) => (
          <li
            key={r.num}
            data-testid="ov-row"
            data-player={r.player || undefined}
            data-pos={r.showPosition && r.position ? r.position : undefined}
            className={`ov-row ${o.favorites.includes(r.tla) || r.player ? 'ov-fav' : ''} ${
              r.retired || r.knockedOut ? 'ov-dim' : ''
            }`}
            style={{ transform: `translateY(calc(var(--ov-row) * ${i}))` }}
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
            {o.tyres ? (
              <span className="ov-tyre-wrap">
                <span
                  className="ov-tyre"
                  style={{ '--tyre': compoundColor(r.tyre.compound) } as CSSProperties}
                >
                  {r.tyre.compound ? compoundLetter(r.tyre.compound) : ''}
                </span>
                <span className="ov-tyre-age">{r.tyre.age ?? ''}</span>
              </span>
            ) : null}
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
        <Mark />
        <div className="min-w-0">
          <b className="block truncate">{h.meeting ?? t('overlay.waiting')}</b>
          {h.session ? <span className="block truncate">{h.session}</span> : null}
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
  return (
    <section className={panel(o, 'ov-map')} data-testid="ov-map">
      <TrackMap labels={o.labels} highlight={player ? [...o.favorites, player] : o.favorites} />
    </section>
  );
}

/** The car the lap card follows: the one asked for, the player's, the first favourite, the leader. */
function featured(rows: DriverRow[], o: OverlayOptions): DriverRow | undefined {
  return (
    (o.car ? rows.find((r) => r.tla === o.car) : undefined) ??
    rows.find((r) => r.player) ??
    rows.find((r) => o.favorites.includes(r.tla)) ??
    rows[0]
  );
}

/**
 * The lap card, as F1 TV's: a car's lap as it is driven, to the tenth, against the session's
 * fastest, and the sectors of this lap in their colours as they are done.
 */
function LapCard({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const now = usePlaybackNow(100);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const r = featured(rows, o);
  if (!r) return <div className="ov-map-empty" data-testid="ov-lap" />;
  const lastName = (x: DriverRow) => state.topics.DriverList?.[x.num]?.LastName ?? x.tla;
  const lap = state.derived.inProgress[r.num];
  // The time to beat: the session's fastest lap, and who set it.
  let best: { ms: number; row: DriverRow } | undefined;
  for (const x of rows) {
    const ms = parseLapTime(x.bestLap.value);
    if (ms !== undefined && (!best || ms < best.ms)) best = { ms, row: x };
  }
  // A lap as it is driven; not one in the pits, nor one far slower than the fastest (a car
  // idling between its runs): those show the last lap, as the TV does.
  const elapsed = lap?.startT !== undefined ? Math.max(0, now - lap.startT) : undefined;
  const running =
    elapsed !== undefined && !r.inPit && !r.retired && !r.stopped && (!best || elapsed < best.ms * 1.5)
      ? elapsed
      : undefined;
  return (
    <section className={panel(o, 'ov-lap')} data-testid="ov-lap">
      <header className="ov-lap-head" style={{ '--team': r.color } as CSSProperties}>
        <span className="ov-lap-pos">{r.showPosition && r.position ? r.position : '–'}</span>
        <span className="ov-team" style={{ background: r.color }} />
        <b className="ov-lap-name">{lastName(r)}</b>
      </header>
      <div className="ov-lap-body">
        <span className="ov-lap-time" data-testid="ov-lap-time">
          {lap?.pitOut && !r.inPit ? (
            <span className="ov-lap-note">{t('overlay.outLap')}</span>
          ) : running !== undefined ? (
            formatLapTime(Math.floor(running / 100) * 100, 1)
          ) : (
            (r.lastLap.value ?? '–')
          )}
        </span>
        {best ? (
          <span className="ov-lap-best" title={t('overlay.fastestLap')}>
            <b>{formatLapTime(best.ms)}</b>
            <span>{lastName(best.row)}</span>
          </span>
        ) : null}
      </div>
      <div className="ov-lap-sectors">
        {[0, 1, 2].map((i) => {
          const ms = lap?.sectors[i];
          return (
            <span
              key={i}
              className="ov-sector"
              data-testid="ov-sector"
              data-color={ms === undefined ? undefined : (r.sectors[i]?.color ?? 'none')}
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
