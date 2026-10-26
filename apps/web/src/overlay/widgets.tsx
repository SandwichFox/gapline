// The stream overlay's widgets: everything they show comes from the session store, like the
// dashboard's panels, styled for video (see the `ov-` rules in index.css).

import {
  formatClock,
  isRaceLike,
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
import { AlertTriangle, Flag, Info, Radio, ShieldAlert } from 'lucide-react';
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
  }
}

/** A panel: dark broadcast glass, or the app's own panels. */
function panel(o: OverlayOptions, extra: string): string {
  return o.look === 'app'
    ? `ov-panel glass rounded-panel border border-line bg-surface-1 ${extra}`
    : `ov-panel ${extra}`;
}

/** The lap (races) or the clock (the rest), as the session bar and the leaderboard show it. */
function Progress({ h }: { h: SessionHeader }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const now = usePlaybackNow(500);
  if (isRaceLike(h.kind) && h.lap !== undefined)
    return (
      <span>
        {t('overlay.lap')} <b>{h.lap}</b>
        {h.totalLaps ? <span className="ov-dim-text">/{h.totalLaps}</span> : null}
      </span>
    );
  const remaining = selectRemaining(state, now);
  return (
    <span>
      {h.qualiPart ? <b>Q{h.qualiPart} </b> : null}
      {remaining !== undefined ? formatClock(remaining) : '–'}
    </span>
  );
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
  return (
    <section
      className={panel(o, 'ov-board')}
      data-testid="ov-leaderboard"
      style={{ '--ov-rows': shown.length } as CSSProperties}
    >
      <header className="ov-board-head">
        <span className="truncate">{h.session ?? t('overlay.waiting')}</span>
        <Progress h={h} />
      </header>
      {/* Rows sit at their place and slide there when it changes, so overtakes show. */}
      <ol className="ov-board-rows">
        {shown.map((r, i) => (
          <li
            key={r.num}
            data-testid="ov-row"
            data-player={r.player || undefined}
            className={`ov-row ${o.favorites.includes(r.tla) || r.player ? 'ov-fav' : ''} ${
              r.retired || r.knockedOut ? 'ov-dim' : ''
            }`}
            style={{ transform: `translateY(calc(var(--ov-row) * ${i}))` }}
          >
            <span className="ov-pos">{r.showPosition && r.position ? r.position : '–'}</span>
            <span className="ov-team" style={{ background: r.color }} />
            <span className="ov-tla">{r.tla}</span>
            <span className="ov-gap">{gap(r, race, o.gap, t)}</span>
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
          </li>
        ))}
      </ol>
    </section>
  );
}

function gap(
  r: DriverRow,
  race: boolean,
  mode: OverlayOptions['gap'],
  t: (key: string) => string,
): ReactNode {
  if (r.retired) return <span className="ov-tag">{t('overlay.out')}</span>;
  if (r.stopped) return <span className="ov-tag">{t('overlay.stop')}</span>;
  if (r.inPit) return <span className="ov-tag ov-tag-pit">{t('overlay.pit')}</span>;
  if (race) {
    if (r.position === 1) return <span className="ov-leader">{t('overlay.leader')}</span>;
    return (mode === 'leader' ? r.gapToLeader : r.interval) ?? '';
  }
  // Practice and qualifying: the best lap for the fastest, the gap to it for the rest.
  if (r.position === 1 || !r.timeDiffToFastest) return r.bestLap.value ?? '';
  return r.timeDiffToFastest;
}

function SessionBar({ o }: { o: OverlayOptions }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const h = useMemo(() => selectHeader(state), [state]);
  const weather = useMemo(() => (o.weather ? selectWeather(state) : undefined), [state, o.weather]);
  const key = trackStatusKey(h.trackStatus);
  const finished =
    h.sessionStatus === 'Finished' || h.sessionStatus === 'Finalised' || h.sessionStatus === 'Ends';
  return (
    <section className={panel(o, 'ov-session')} data-testid="ov-session">
      <div className="ov-session-title">
        <b className="truncate">{h.meeting ?? t('overlay.waiting')}</b>
        {h.session ? <span className="truncate">{h.session}</span> : null}
      </div>
      <div className="ov-session-progress" data-testid="ov-progress">
        <Progress h={h} />
      </div>
      {finished ? (
        <div className="ov-status ov-chequered" data-testid="ov-status">
          {t('overlay.chequered')}
        </div>
      ) : key && key !== 'green' ? (
        <div
          className="ov-status"
          data-testid="ov-status"
          style={{ background: STATUS_COLOR[key], color: key === 'yellow' ? '#0b0b0b' : '#fff' }}
        >
          {t(`trackStatus.${key}`)}
        </div>
      ) : null}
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
          <MessageIcon m={m} />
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
            <span className="ov-team" style={{ background: teamColor(d?.TeamColour) }} />
            <b className="ov-tla">{d?.Tla ?? c.num}</b>
            <Radio size={16} aria-label={t('overlay.radio')} className="shrink-0 text-ink-3" />
            {text ? <span className="ov-quote">“{text}”</span> : <span className="ov-dim-text">…</span>}
          </div>
        );
      })}
    </div>
  );
}

function MessageIcon({ m }: { m: RcMessage }) {
  const kind = messageKind(m);
  const flag = m.Flag ? FLAG_STYLE[m.Flag] : undefined;
  const style = flag
    ? { background: flag.bg, color: flag.fg }
    : kind === 'sc'
      ? { background: 'var(--s-serious)', color: '#fff' }
      : kind === 'stewards'
        ? { background: 'var(--s-warning)', color: '#0b0b0b' }
        : { background: 'rgb(255 255 255 / 0.14)', color: 'var(--ink-1)' };
  const Icon = kind === 'sc' ? ShieldAlert : kind === 'stewards' ? AlertTriangle : flag ? Flag : Info;
  return (
    <span className="ov-msg-kind" style={style}>
      <Icon size={16} />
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
