import { keyMoments, visibleMoments } from '@gapline/core';
import { Rewind } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connection } from '../../lib/session/connection';
import { usePlaybackNow } from '../../lib/session/hooks';
import { isNewDesign } from '../../lib/ui/designs';
import { useSettings } from '../../lib/ui/settings';
import { playbackNow, useSession } from '../../lib/session/store';
import { Battles } from '../panels/Battles';
import { momentText } from './KeyMoments';

/**
 * What did I miss?: the known events of the last minutes. Under the session's bar in the F1 design;
 * in the Broadcast design a button among the bar's tools that opens it as a menu.
 */
export function CatchUp() {
  const { t } = useTranslation();
  const menu = useSettings((s) => isNewDesign(s.design));
  const [minutes, setMinutes] = useState(5);
  const [open, setOpen] = useState(false);
  const state = useSession((s) => s.state);
  const canSeek = useSession((s) => s.capabilities?.seek);
  const mode = useSession((s) => s.mode);
  const now = usePlaybackNow();
  // Build from the viewer's reduced state, never from the final recording or wall clock.
  const moments = useMemo(() => (open ? keyMoments(state) : []), [state, open]);
  const recent = visibleMoments(moments, now, minutes * 60_000).sort((a, b) => a.knownAt! - b.knownAt!);
  // As a menu, its button counts what it would show; worked out every few seconds, not per update.
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!menu) return;
    const update = () =>
      setCount(
        visibleMoments(keyMoments(useSession.getState().state), playbackNow(), minutes * 60_000).length,
      );
    update();
    const id = setInterval(update, 10_000);
    return () => clearInterval(id);
  }, [menu, minutes]);
  return (
    <details
      className={menu ? 'catch-up-menu relative' : 'mt-2 rounded-md border border-line p-2'}
      data-testid="catch-up"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        className={
          menu
            ? 'inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap text-ink-1 hover:bg-surface-2'
            : 'cursor-pointer text-sm font-semibold'
        }
      >
        {menu ? <Rewind size={13} aria-hidden /> : null}
        {t('briefing.title')}
        {menu && count > 0 ? (
          <span
            data-testid="catch-up-count"
            className="rounded-full bg-accent px-1.5 text-[0.625rem] leading-4 font-bold text-white tabular"
          >
            {count}
          </span>
        ) : null}
      </summary>
      {open ? (
        <div
          className={
            menu
              ? 'scroll-thin absolute top-full right-0 z-40 mt-1 max-h-[70vh] w-[min(36rem,calc(100vw-1.5rem))] overflow-auto rounded-menu border border-line bg-surface-2 p-3 shadow-xl'
              : 'mt-2'
          }
        >
          <label className="flex items-center gap-2 text-xs">
            {t('briefing.window')}
            <select
              className="rounded bg-surface-2 p-1"
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
            >
              {[5, 10].map((n) => (
                <option key={n} value={n}>
                  {t('briefing.minutes', { n })}
                </option>
              ))}
            </select>
          </label>
          <p className="my-2 text-xs text-ink-3">{t('briefing.hint')}</p>
          {recent.length ? (
            <ul className="grid gap-1 sm:grid-cols-2">
              {recent.map((m) => (
                <li key={`${m.kind}-${m.t}-${m.cars.join('-')}`}>
                  <button
                    type="button"
                    disabled={!canSeek}
                    className="rounded px-2 py-1 text-left text-xs hover:bg-surface-2 disabled:cursor-default"
                    onClick={() => {
                      connection.send({ type: 'seek', t: m.t });
                      setOpen(false);
                    }}
                  >
                    {m.lap !== undefined ? `${t('moments.lap', { lap: m.lap })} · ` : ''}
                    {momentText(t, m)}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2 text-sm text-ink-3">{t('briefing.empty')}</p>
          )}
          <h3 className="mt-2 text-xs font-semibold">{t('briefing.battles')}</h3>
          <Battles />
          {mode === 'live' ? (
            <button
              type="button"
              className="text-xs underline"
              onClick={() => {
                connection.send({ type: 'delay', delayMs: useSettings.getState().liveDelayMs });
                setOpen(false);
              }}
            >
              {t('briefing.return')}
            </button>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}
