import { translateRc, type RcMessage } from '@gapline/core';
import { Flag, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { beep, newRaceControlMessages } from '../../lib/session/rc-notifications';
import { useSession } from '../../lib/session/store';
import { useSettings } from '../../lib/ui/settings';
import { FLAG_STYLE, messageKind } from '../panels/RaceControl';

/** One notification host per dashboard, independent of the selected panel layout. */
export function RaceControlNotifications() {
  const { t, i18n } = useTranslation();
  const { rcNotifications, rcHideBlue, rcTranslate } = useSettings();
  const [cards, setCards] = useState<(RcMessage & { expires: number })[]>([]);

  useEffect(() => {
    const unsubscribe = useSession.subscribe((current, previous) => {
      if (current.epoch !== previous.epoch || current.session !== previous.session) {
        setCards([]);
        return;
      }
      const fresh = newRaceControlMessages(current, previous);
      const prefs = useSettings.getState();
      if (prefs.rcChime && fresh.some((m) => m.Flag !== 'BLUE')) beep();
      const visible = fresh.filter((m) => !prefs.rcHideBlue || m.Flag !== 'BLUE');
      if (prefs.rcNotifications && visible.length) {
        const expires = Date.now() + 10_000;
        setCards((old) => [...visible.map((m) => ({ ...m, expires })), ...old].slice(0, 3));
      }
    });
    const timer = setInterval(() => {
      setCards((old) => {
        const next = old.filter((m) => m.expires > Date.now());
        return next.length === old.length ? old : next;
      });
    }, 250);
    const unsubscribeSettings = useSettings.subscribe((current, previous) => {
      if (current.rcNotifications !== previous.rcNotifications) setCards([]);
    });
    return () => {
      unsubscribe();
      unsubscribeSettings();
      clearInterval(timer);
    };
  }, []);

  return (
    <aside
      aria-label={t('panels.raceControl')}
      aria-live="polite"
      aria-relevant="additions"
      className="pointer-events-none fixed right-3 bottom-4 left-3 z-50 flex flex-col gap-2 sm:left-auto sm:w-96"
    >
      {rcNotifications &&
        cards
          .filter((m) => !rcHideBlue || m.Flag !== 'BLUE')
          .map((m) => {
            const flag = m.Flag ? FLAG_STYLE[m.Flag] : undefined;
            const kind = messageKind(m);
            const colour =
              flag?.bg ?? (kind === 'sc' || kind === 'stewards' ? 'var(--s-warning)' : 'var(--ink-3)');
            const text =
              i18n.language.startsWith('de') && rcTranslate && m.Message
                ? (translateRc(m.Message) ?? m.Message)
                : m.Message;
            return (
              <div
                key={m.id}
                data-testid="rc-notification"
                className="pointer-events-auto rounded-xl border border-line border-l-4 bg-surface-1 p-4 shadow-xl"
                style={{ borderLeftColor: colour }}
              >
                <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide">
                  <Flag size={16} style={{ color: colour }} />
                  <span className="flex-1">{t('panels.raceControl')}</span>
                  {m.Lap ? <span className="text-ink-3">{t('rc.lap', { lap: m.Lap })}</span> : null}
                  <button
                    type="button"
                    aria-label={t('common.close')}
                    className="rounded p-1 text-ink-3 hover:text-ink-1"
                    onClick={() => setCards((old) => old.filter((c) => c.id !== m.id))}
                  >
                    <X size={16} />
                  </button>
                </div>
                <p
                  className="text-sm font-medium text-ink-1"
                  title={text !== m.Message ? m.Message : undefined}
                >
                  {text}
                </p>
              </div>
            );
          })}
    </aside>
  );
}
