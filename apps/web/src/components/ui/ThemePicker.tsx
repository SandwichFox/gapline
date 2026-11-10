import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../lib/ui/settings';
import { PALETTES, THEME_IDS, type ThemeId } from '../../lib/ui/themes';

/** What a theme's card shows: its page, panels and text (dark and light are the F1 design's own). */
function look(theme: ThemeId): { page: string; panel: string; ink: string } {
  if (theme === 'dark' || theme === 'system') return { page: '#15151e', panel: '#1f1f27', ink: '#cdcdcd' };
  if (theme === 'light') return { page: '#f7f4f1', panel: '#ffffff', ink: '#47464c' };
  const [page, panel, ink] = PALETTES[theme].swatch;
  return { page, panel, ink };
}

/** A small picture of the dashboard in a theme: the bar, the timing and the map. */
function Preview({ theme }: { theme: ThemeId }) {
  if (theme === 'system')
    return (
      <span className="relative block h-16 overflow-hidden rounded-md">
        <span className="absolute inset-0" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}>
          <Preview theme="dark" />
        </span>
        <span className="absolute inset-0" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}>
          <Preview theme="light" />
        </span>
      </span>
    );
  const { page, panel: background, ink } = look(theme);
  const panel: CSSProperties =
    theme === 'oled' ? { background, border: '1px solid rgb(255 255 255 / 0.55)' } : { background };
  return (
    <span className="relative block h-16 overflow-hidden rounded-md" style={{ background: page }}>
      <span
        className="absolute top-1.5 right-1.5 left-1.5 flex h-2 items-center rounded-sm px-1"
        style={panel}
      >
        <span className="h-1 w-1.5 -skew-x-12 rounded-[1px] bg-accent" />
      </span>
      <span
        className="absolute top-5 bottom-1.5 left-1.5 flex w-[56%] flex-col gap-1 rounded-sm p-1"
        style={panel}
      >
        {[0.9, 0.7, 0.8].map((w, i) => (
          <span
            key={i}
            className="h-0.5 rounded-full"
            style={{ width: `${w * 100}%`, background: ink, opacity: 0.8 }}
          />
        ))}
      </span>
      <span className="absolute top-5 right-1.5 bottom-1.5 w-[32%] rounded-sm" style={panel} />
    </span>
  );
}

/** The themes as cards, each a small picture of the dashboard in it. */
export function ThemePicker() {
  const { t } = useTranslation();
  const theme = useSettings((s) => s.theme);
  const set = useSettings((s) => s.set);
  const label = (id: ThemeId) =>
    id === 'dark' || id === 'light' || id === 'system' ? t(`settings.${id}`) : t(`settings.palette.${id}`);
  return (
    <div className="flex max-w-full flex-wrap gap-2" role="radiogroup" data-testid="theme-picker">
      {THEME_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={theme === id}
          onClick={() => set({ theme: id })}
          className={`flex w-[7.5rem] flex-col gap-1 rounded-lg border p-1 text-left ${
            theme === id ? 'border-ink-1 bg-surface-3' : 'border-line bg-surface-2 hover:border-ink-3'
          }`}
        >
          <Preview theme={id} />
          <span
            className={`px-0.5 text-xs leading-tight ${theme === id ? 'font-semibold text-ink-1' : 'text-ink-2'}`}
          >
            {label(id)}
          </span>
        </button>
      ))}
    </div>
  );
}
