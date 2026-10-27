import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Timer } from 'lucide-react';
import { Dashboard } from '../components/Dashboard';
import { GameSetup } from '../components/GameSetup';
import { openBroadcastSync } from '../components/GlobalShortcuts';
import { SegIndicator } from '../components/SegIndicator';
import { useServerStatus } from '../lib/api';
import { connection } from '../lib/connection';
import { useGameStatus } from '../lib/game';
import { PRESET_IDS, useLayout } from '../lib/layout';
import { useSettings } from '../lib/settings';
import { useShareParams } from '../lib/share';
import { useSession } from '../lib/store';

export function Live() {
  const { t } = useTranslation();
  const liveDelayMs = useSettings((s) => s.liveDelayMs);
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
  useShareParams();

  useEffect(() => {
    const delayMs = useSettings.getState().liveDelayMs;
    connection.open(source === 'game' ? { type: 'join-game', delayMs } : { type: 'join-live', delayMs });
  }, [source]);

  // The join already carries the delay; only later changes are sent.
  const sentDelay = useRef(liveDelayMs);
  useEffect(() => {
    if (sentDelay.current === liveDelayMs) return;
    sentDelay.current = liveDelayMs;
    connection.send({ type: 'delay', delayMs: liveDelayMs });
  }, [liveDelayMs]);

  let banner: string | undefined;
  if (source === 'game') {
    if (session && liveStatus && !liveStatus.connected)
      banner = t('game.paused', { name: `${session.meetingName} – ${session.sessionName}` });
    else if (session && gameStatus?.otherGame) banner = t('game.otherGame');
  } else if (error?.code === 'live-disabled') banner = t('live.disabled');
  else if (liveStatus && !liveStatus.connected)
    banner = t('live.connecting', { error: liveStatus.error ?? '' });
  else if (archived && session)
    banner = t('live.noSession', { name: `${session.meetingName} – ${session.sessionName}` });

  return (
    <Dashboard
      headerRight={
        <>
          {status.data?.game ? <SourceSwitch source={source} /> : null}
          <button
            type="button"
            onClick={openBroadcastSync}
            data-testid="sync-button"
            title={t('sync.title')}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs whitespace-nowrap text-ink-2 hover:bg-surface-2"
          >
            <Timer size={13} />
            {liveDelayMs ? t('header.delay', { s: (liveDelayMs / 1000).toFixed(1) }) : t('sync.button')}
          </button>
        </>
      }
      footer={
        banner ? (
          <div
            role="status"
            className="rounded-lg border border-line bg-surface-2 px-4 py-2 text-sm text-ink-2"
          >
            {banner}
          </div>
        ) : null
      }
      body={source === 'game' && !session ? <GameSetup /> : undefined}
    />
  );
}

/** F1's live timing or the game. Built-in layouts follow: the game layout for the game, Race back. */
function SourceSwitch({ source }: { source: 'f1' | 'game' }) {
  const { t } = useTranslation();
  const pick = (next: 'f1' | 'game') => {
    if (next === source) return;
    useSettings.getState().set({ liveSource: next });
    const layout = useLayout.getState();
    const builtIn = (PRESET_IDS as string[]).includes(layout.preset);
    if (next === 'game' && builtIn) layout.applyPreset('game');
    if (next === 'f1' && layout.preset === 'game') layout.applyPreset('race');
  };
  return (
    <div
      className="seg inline-flex gap-0.5 rounded-full bg-surface-2 p-0.5"
      role="radiogroup"
      aria-label={t('game.source')}
    >
      <SegIndicator />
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
          onClick={() => pick(value)}
          className={`rounded-full px-2.5 py-1 text-xs whitespace-nowrap ${source === value ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
