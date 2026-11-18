import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Timer } from 'lucide-react';
import { CatchUp } from '../components/session/CatchUp';
import { Dashboard } from '../components/session/Dashboard';
import { GameSetup } from '../components/session/GameSetup';
import { openBroadcastSync } from '../components/ui/GlobalShortcuts';
import { useServerStatus } from '../lib/data/api';
import { formatDate } from '../lib/ui/format';
import { connection } from '../lib/session/connection';
import { chooseLiveSource, useGameStatus } from '../lib/data/game';
import { isNewDesign } from '../lib/ui/designs';
import { useSettings } from '../lib/ui/settings';
import { useShareParams } from '../lib/ui/share';
import { selectSessionEnded, useSession } from '../lib/session/store';

/** A session F1's live timing shows this long before it starts has not begun (ms). */
const EARLY_MS = 60 * 60_000;

export function Live() {
  const { t } = useTranslation();
  const liveDelayMs = useSettings((s) => s.liveDelayMs);
  // The Broadcast design has What did I miss? among the bar's tools rather than under them.
  const catchUpInTools = useSettings((s) => isNewDesign(s.design));
  const status = useServerStatus();
  // The game is offered when the server listens for it; until the status is in, keep the choice.
  const gameAvailable = status.data ? Boolean(status.data.game) : true;
  const source = useSettings((s) => (s.liveSource === 'game' && gameAvailable ? 'game' : 'f1'));
  // Polled in game mode, to say when another game is sending too.
  const gameStatus = useGameStatus(source === 'game').data;
  const liveStatus = useSession((s) => s.liveStatus);
  const error = useSession((s) => s.error);
  const session = useSession((s) => s.session);
  const archived = useSession((s) => s.state.topics.SessionInfo?.ArchiveStatus?.Status === 'Complete');
  // After the flag: the session in one page.
  const over = useSession((s) =>
    ['Finished', 'Finalised', 'Ends'].includes(s.state.topics.SessionStatus?.Status ?? ''),
  );
  const ended = useSession((s) => source === 'f1' && selectSessionEnded(s));
  // Catching up and lining up with the TV only make sense while F1's session runs: the game has no
  // broadcast to line up with, and its player is there for all of it.
  const broadcast = source === 'f1' && !ended;
  // F1 now and then runs a test on a session's timing before it starts (a medical car exercise,
  // say), and leaves its live timing there: what that shows is not the session.
  const early = session?.start !== undefined && Date.parse(session.start) - Date.now() > EARLY_MS;
  useShareParams();

  // The join already carries the delay; only later changes are sent.
  const sentDelay = useRef(liveDelayMs);
  // The TV delay is for F1's broadcast; the game is shown as it is played.
  useEffect(() => {
    const delayMs = useSettings.getState().liveDelayMs;
    connection.open(source === 'game' ? { type: 'join-game', delayMs: 0 } : { type: 'join-live', delayMs });
    sentDelay.current = delayMs;
  }, [source]);

  useEffect(() => {
    if (source === 'game' || sentDelay.current === liveDelayMs) return;
    sentDelay.current = liveDelayMs;
    connection.send({ type: 'delay', delayMs: liveDelayMs });
  }, [liveDelayMs, source]);

  let banner: string | undefined;
  if (source === 'game') {
    if (session && liveStatus && !liveStatus.connected)
      banner = t('game.paused', { name: `${session.meetingName} – ${session.sessionName}` });
    else if (session && gameStatus?.otherGame) banner = t('game.otherGame');
  } else if (error?.code === 'live-disabled') banner = t('live.disabled');
  else if (liveStatus && !liveStatus.connected)
    banner = t('live.connecting', { error: liveStatus.error ?? '' });
  else if (early && session)
    banner = t('live.early', {
      name: `${session.meetingName} – ${session.sessionName}`,
      start: formatDate(session.start, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
    });
  else if (archived && session)
    banner = t('live.noSession', { name: `${session.meetingName} – ${session.sessionName}` });

  return (
    <Dashboard
      player={broadcast && !catchUpInTools ? <CatchUp /> : undefined}
      headerAside={status.data?.game ? <SourceSwitch source={source} /> : undefined}
      headerRight={
        <>
          {broadcast && catchUpInTools ? <CatchUp /> : null}
          {broadcast ? (
            <button
              type="button"
              onClick={openBroadcastSync}
              data-testid="sync-button"
              title={t('sync.title')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap text-ink-2 hover:bg-surface-2"
            >
              <Timer size={13} />
              <span className="sync-label">
                {liveDelayMs ? t('header.delay', { s: (liveDelayMs / 1000).toFixed(1) }) : t('sync.button')}
              </span>
            </button>
          ) : null}
        </>
      }
      footer={
        banner || (over && source === 'f1') ? (
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm text-ink-2"
          >
            {banner ? <span className="min-w-0 flex-1">{banner}</span> : null}
            {over && source === 'f1' ? (
              <Link
                to="/summary/live"
                data-testid="live-summary"
                className="font-medium text-accent hover:underline"
              >
                {t('summary.title')}
              </Link>
            ) : null}
          </div>
        ) : null
      }
      body={source === 'game' && !session ? <GameSetup /> : undefined}
    />
  );
}

/** F1's live timing or the game. */
function SourceSwitch({ source }: { source: 'f1' | 'game' }) {
  const { t } = useTranslation();
  return (
    <div
      className="seg inline-flex gap-0.5 rounded-full bg-surface-2 p-0.5"
      role="radiogroup"
      aria-label={t('game.source')}
    >
      {(
        [
          ['f1', t('game.sourceF1')],
          ['game', t('game.sourceGame')],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={source === value}
          data-testid={`source-${value}`}
          onClick={() => chooseLiveSource(value)}
          className={`rounded-full px-2.5 py-1 text-xs whitespace-nowrap ${source === value ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
