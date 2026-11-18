import { radioNames, selectTeamRadio, teamColor } from '@gapline/core';
import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRadioTranscripts } from '../../lib/data/api';
import { teamIdFromName } from '../../lib/data/f1media';
import { useSessionYear } from '../../lib/data/photos';
import { formatTimeOfDay } from '../../lib/ui/format';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { LiveFace } from '../driver/LiveFace';
import { TeamLogo } from '../profile/parts';
import { HeadTabs, TeamBar, useHeadSlot } from '../ui/HeadTabs';
import { Chip, Empty, InPanelHead } from '../ui/Panel';

export function radioUrl(sessionPath: string | undefined, clipPath: string): string | undefined {
  if (!sessionPath) return undefined;
  return `/api/radio?path=${encodeURIComponent(sessionPath + clipPath)}`;
}

/** Clips to fetch transcripts for at a time: the most recent of those shown. */
const TRANSCRIBE = 30;

export function TeamRadio({ driver }: { driver?: string }) {
  const { t, i18n } = useTranslation();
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
  const radioTranslate = useSettings((s) => s.radioTranslate);
  const setSettings = useSettings((s) => s.set);
  const german = i18n.language.startsWith('de');
  const driverList = state.topics.DriverList;
  const names = useMemo(() => radioNames(driverList), [driverList]);
  const paths = sessionPath ? visible.slice(0, TRANSCRIBE).map((c) => sessionPath + c.path) : [];
  const year = useSessionYear();
  const transcripts = useRadioTranscripts(paths, names).data?.items ?? {};
  const anyText = Object.values(transcripts).some((x) => x.state === 'done' && x.en);
  const head = useHeadSlot();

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

  const translate =
    german && anyText ? (
      <span className="ml-auto">
        <Chip
          active={radioTranslate}
          onClick={() => setSettings({ radioTranslate: !radioTranslate })}
          title={t('radio.translateTitle')}
        >
          DE
        </Chip>
      </span>
    ) : null;

  return (
    <div className="flex h-full flex-col">
      {driver ? null : head ? (
        <>
          <InPanelHead head={head}>
            <HeadTabs
              label={t('panels.radio')}
              items={[
                ['all', t('radio.all')],
                ['selected', t('radio.selected')],
              ]}
              value={onlySelected ? 'selected' : 'all'}
              onChange={(v) => setOnlySelected(v === 'selected')}
            />
          </InPanelHead>
          {translate ? <div className="flex px-3 pb-1.5">{translate}</div> : null}
        </>
      ) : (
        <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
          <Chip active={!onlySelected} onClick={() => setOnlySelected(false)}>
            {t('radio.all')}
          </Chip>
          <Chip active={onlySelected} onClick={() => setOnlySelected(true)}>
            {t('radio.selected')}
          </Chip>
          {translate}
        </div>
      )}
      {visible.length === 0 ? (
        <Empty>{t('radio.empty')}</Empty>
      ) : (
        <ul className="scroll-thin min-h-0 flex-1 overflow-auto" data-testid="team-radio">
          {visible.map((c) => {
            const d = drivers[c.num];
            const teamId = d?.TeamName ? teamIdFromName(d.TeamName) : undefined;
            const url = radioUrl(sessionPath, c.path);
            const isPlaying = url !== undefined && playing === url;
            const fresh = c.t !== undefined && now - c.t < 60_000 && now >= c.t;
            const text = sessionPath ? transcripts[sessionPath + c.path] : undefined;
            return (
              <li
                key={c.id}
                className={`radio-clip border-b border-line/50 px-3 py-1.5 ${fresh ? 'flash-in' : ''}`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!url}
                    onClick={() => url && toggle(url)}
                    aria-label={isPlaying ? t('radio.pause') : t('radio.play')}
                    className="radio-play flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 text-ink-1 hover:bg-ink-1 hover:text-page disabled:opacity-40"
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} className="ml-0.5" />}
                  </button>
                  <TeamBar color={d ? teamColor(d.TeamColour) : undefined} />
                  <LiveFace
                    row={
                      d && {
                        name: d.FullName ?? d.BroadcastName ?? c.num,
                        team: d.TeamName ?? '',
                        color: teamColor(d.TeamColour),
                        headshot: d.HeadshotUrl,
                        reference: d.Reference,
                      }
                    }
                    className="size-8 text-[0.5625rem]"
                  />
                  <span className="w-9 font-bold">{d?.Tla ?? c.num}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-ink-3">
                    {teamId ? (
                      <TeamLogo id={teamId} year={year} height={48} className="h-4 w-5 shrink-0" />
                    ) : null}
                    <span className="truncate">{d?.TeamName}</span>
                  </span>
                  {isPlaying ? (
                    <span className="h-1 w-14 overflow-hidden rounded bg-surface-3" aria-hidden>
                      <span className="block h-full bg-ink-1" style={{ width: `${progress * 100}%` }} />
                    </span>
                  ) : null}
                  <span className="text-[0.6875rem] text-ink-3 tabular">
                    {formatTimeOfDay(c.t, timeZone, gmtOffset)}
                  </span>
                </div>
                {text?.state === 'done' && text.en ? (
                  <p
                    className="mt-1 pl-[4.75rem] text-xs leading-snug text-ink-2"
                    title={german && radioTranslate && text.de ? text.en : undefined}
                    data-testid="radio-text"
                  >
                    {german && radioTranslate && text.de ? text.de : text.en}
                  </p>
                ) : text?.state === 'pending' ? (
                  <p className="mt-1 pl-[4.75rem] text-xs text-ink-3 italic" data-testid="radio-pending">
                    {t('radio.transcribing')}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {anyText ? (
        <p className="border-t border-line px-3 py-1 text-[0.625rem] text-ink-3">{t('radio.auto')}</p>
      ) : null}
    </div>
  );
}
