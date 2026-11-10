import { selectRaceControl, translateRc, type RcMessage } from '@gapline/core';
import { AlertTriangle, Car, Flag, Gauge, Info, Search, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTimeOfDay } from '../../lib/ui/format';
import { usePlaybackNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { Chip, Empty } from '../ui/Panel';

export type RcFilter = 'all' | 'flags' | 'sc' | 'stewards' | 'limits' | 'drs';

export const FLAG_STYLE: Record<string, { bg: string; fg: string }> = {
  GREEN: { bg: 'var(--s-good)', fg: '#fff' },
  CLEAR: { bg: 'var(--s-good)', fg: '#fff' },
  YELLOW: { bg: 'var(--s-warning)', fg: '#0b0b0b' },
  'DOUBLE YELLOW': { bg: 'var(--s-warning)', fg: '#0b0b0b' },
  RED: { bg: 'var(--s-critical)', fg: '#fff' },
  BLUE: { bg: '#2f7fd6', fg: '#fff' },
  CHEQUERED: { bg: 'var(--ink-1)', fg: 'var(--page)' },
  'BLACK AND WHITE': { bg: 'var(--surface-3)', fg: 'var(--ink-1)' },
  BLACK: { bg: '#000', fg: '#fff' },
};

export function messageKind(m: RcMessage): Exclude<RcFilter, 'all'> | 'other' {
  const text = (m.Message ?? '').toUpperCase();
  if (m.Category === 'SafetyCar' || /SAFETY CAR|\bVSC\b/.test(text)) return 'sc';
  if (m.Category === 'Drs' || /\b(DRS|OVERTAKE) (ENABLED|DISABLED)\b/.test(text)) return 'drs';
  if (/TRACK LIMITS|DELETED/.test(text)) return 'limits';
  if (/INVESTIGATION|PENALTY|STEWARDS|NOTED|REPRIMAND|SUMMONED/.test(text)) return 'stewards';
  if (m.Category === 'Flag') return 'flags';
  return 'other';
}

function isBlueFlag(m: RcMessage) {
  return m.Flag === 'BLUE';
}

function Icon({ m }: { m: RcMessage }) {
  const kind = messageKind(m);
  const cls = 'shrink-0 text-ink-3';
  if (kind === 'sc') return <ShieldAlert size={14} className="shrink-0 text-s-serious" />;
  if (kind === 'stewards') return <AlertTriangle size={14} className="shrink-0 text-s-warning" />;
  if (kind === 'drs') return <Gauge size={14} className={cls} />;
  if (m.Category === 'Flag') return <Flag size={14} className={cls} />;
  if (m.Category === 'CarEvent') return <Car size={14} className={cls} />;
  return <Info size={14} className={cls} />;
}

export function RaceControl() {
  const { t, i18n } = useTranslation();
  const state = useSession((s) => s.state);
  const gmtOffset = state.topics.SessionInfo?.GmtOffset;
  const { timeZone, rcHideBlue, rcChime, rcTranslate, set } = useSettings();
  // Race control writes in English; with a German interface the messages can be shown in German.
  const german = i18n.language.startsWith('de');
  const translate = german && rcTranslate;
  const [filter, setFilter] = useState<RcFilter>('all');
  const [query, setQuery] = useState('');
  const now = usePlaybackNow(2000);
  const messages = useMemo(
    () =>
      selectRaceControl(state).map((m) => ({
        ...m,
        text: (translate && m.Message ? translateRc(m.Message) : undefined) ?? m.Message ?? '',
      })),
    [state, translate],
  );

  const visible = useMemo(() => {
    const q = query.trim().toUpperCase();
    return messages.filter((m) => {
      if (rcHideBlue && isBlueFlag(m)) return false;
      if (filter !== 'all' && messageKind(m) !== filter) return false;
      if (q && !`${m.Message ?? ''} ${m.text}`.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [messages, filter, query, rcHideBlue]);

  useChime(messages, rcChime);

  const filters: RcFilter[] = ['all', 'flags', 'sc', 'stewards', 'limits', 'drs'];

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
        {filters.map((f) => (
          <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
            {t(`rc.filter.${f}`)}
          </Chip>
        ))}
        <Chip active={!rcHideBlue} onClick={() => set({ rcHideBlue: !rcHideBlue })} title={t('rc.blueTitle')}>
          {t('rc.blue')}
        </Chip>
        {german ? (
          <Chip
            active={rcTranslate}
            onClick={() => set({ rcTranslate: !rcTranslate })}
            title={t('rc.translateTitle')}
          >
            DE
          </Chip>
        ) : null}
        <label className="ml-auto flex items-center gap-1 rounded bg-surface-2 px-1.5">
          <Search size={12} className="text-ink-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('rc.search')}
            aria-label={t('rc.search')}
            className="w-24 bg-transparent py-0.5 text-xs outline-none placeholder:text-ink-3"
          />
        </label>
      </div>
      {visible.length === 0 ? (
        <Empty>{t('rc.empty')}</Empty>
      ) : (
        <ol className="scroll-thin min-h-0 flex-1 overflow-auto" data-testid="race-control">
          {visible.map((m) => {
            const kind = messageKind(m);
            const fresh = m.t !== undefined && now - m.t < 10_000 && now >= m.t;
            const flag = m.Flag ? FLAG_STYLE[m.Flag] : undefined;
            return (
              <li
                key={m.id}
                data-testid="rc-message"
                className={`flex gap-2 border-b border-line/50 px-3 py-1.5 text-[0.8125rem] ${fresh ? 'flash-in' : ''} ${
                  kind === 'stewards' ? 'bg-s-warning/5' : ''
                }`}
              >
                <div className="w-14 shrink-0 pt-0.5 text-[0.6875rem] leading-tight text-ink-3 tabular">
                  {formatTimeOfDay(m.t, timeZone, gmtOffset)}
                  {m.Lap ? <div>{t('rc.lap', { lap: m.Lap })}</div> : null}
                </div>
                <div className="pt-0.5">
                  <Icon m={m} />
                </div>
                <div className="min-w-0 flex-1">
                  {flag ? (
                    <span
                      className="mr-1.5 inline-block rounded px-1 align-[1px] text-[0.5625rem] font-bold uppercase"
                      style={{ background: flag.bg, color: flag.fg }}
                    >
                      {m.Flag}
                      {m.Scope === 'Sector' && m.Sector ? ` · S${m.Sector}` : ''}
                    </span>
                  ) : null}
                  <span
                    className={kind === 'stewards' || kind === 'sc' ? 'font-medium' : 'text-ink-2'}
                    title={m.text !== m.Message ? m.Message : undefined}
                  >
                    {m.text}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/** A short beep for each new message (blue flags excluded), after the first render. */
function useChime(messages: RcMessage[], enabled: boolean) {
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    const newest = messages[0]?.id;
    const prev = seen.current;
    seen.current = newest;
    if (!enabled || prev === undefined || newest === undefined || newest <= prev) return;
    const fresh = messages.filter((m) => m.id > prev && !isBlueFlag(m));
    if (fresh.length) beep();
  }, [messages, enabled]);
}

let audio: AudioContext | undefined;
function beep() {
  try {
    audio ??= new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.25);
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.25);
  } catch {
    // audio unavailable
  }
}
