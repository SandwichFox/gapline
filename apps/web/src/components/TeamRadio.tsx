import { selectTeamRadio, teamColor } from '@f1dash/core';
import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTimeOfDay } from '../lib/format';
import { usePlaybackNow } from '../lib/hooks';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { Chip, Empty } from './Panel';

export function radioUrl(sessionPath: string | undefined, clipPath: string): string | undefined {
  if (!sessionPath) return undefined;
  return `/api/radio?path=${encodeURIComponent(sessionPath + clipPath)}`;
}

export function TeamRadio({ driver }: { driver?: string }) {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const drivers = state.topics.DriverList ?? {};
  const sessionPath = state.topics.SessionInfo?.Path;
  const gmtOffset = state.topics.SessionInfo?.GmtOffset;
  const timeZone = useSettings((s) => s.timeZone);
  const selected = useUi((s) => s.selected);
  const [onlySelected, setOnlySelected] = useState(false);
  const now = usePlaybackNow(5000);
  const clips = useMemo(() => selectTeamRadio(state), [state]);
  const filterBy = driver ?? (onlySelected ? selected : undefined);
  const visible = filterBy ? clips.filter((c) => c.num === filterBy) : clips;

  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string>();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const a = new Audio();
    audio.current = a;
    a.ontimeupdate = () => setProgress(a.duration ? a.currentTime / a.duration : 0);
    a.onended = () => setPlaying(undefined);
    a.onerror = () => setPlaying(undefined);
    return () => {
      a.pause();
      audio.current = null;
    };
  }, []);

  const toggle = (url: string) => {
    const a = audio.current;
    if (!a) return;
    if (playing === url) {
      a.pause();
      setPlaying(undefined);
      return;
    }
    a.src = url;
    setProgress(0);
    void a.play().then(
      () => setPlaying(url),
      () => setPlaying(undefined),
    );
  };

  return (
    <div className="flex h-full flex-col">
      {!driver ? (
        <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
          <Chip active={!onlySelected} onClick={() => setOnlySelected(false)}>
            {t('radio.all')}
          </Chip>
          <Chip active={onlySelected} onClick={() => setOnlySelected(true)}>
            {t('radio.selected')}
          </Chip>
        </div>
      ) : null}
      {visible.length === 0 ? (
        <Empty>{t('radio.empty')}</Empty>
      ) : (
        <ul className="scroll-thin min-h-0 flex-1 overflow-auto" data-testid="team-radio">
          {visible.map((c) => {
            const d = drivers[c.num];
            const url = radioUrl(sessionPath, c.path);
            const isPlaying = url !== undefined && playing === url;
            const fresh = c.t !== undefined && now - c.t < 60_000 && now >= c.t;
            return (
              <li
                key={c.id}
                className={`flex items-center gap-2 border-b border-line/50 px-3 py-1.5 ${fresh ? 'flash-in' : ''}`}
              >
                <button
                  type="button"
                  disabled={!url}
                  onClick={() => url && toggle(url)}
                  aria-label={isPlaying ? t('radio.pause') : t('radio.play')}
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-1 hover:bg-ink-1 hover:text-page disabled:opacity-40"
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
                </button>
                <span
                  className="h-4 w-1 rounded-sm"
                  style={{ background: teamColor(d?.TeamColour) }}
                  aria-hidden
                />
                <span className="w-9 font-bold">{d?.Tla ?? c.num}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-ink-3">{d?.TeamName}</span>
                {isPlaying ? (
                  <span className="h-1 w-14 overflow-hidden rounded bg-surface-3" aria-hidden>
                    <span className="block h-full bg-ink-1" style={{ width: `${progress * 100}%` }} />
                  </span>
                ) : null}
                <span className="text-[11px] text-ink-3 tabular">
                  {formatTimeOfDay(c.t, timeZone, gmtOffset)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
