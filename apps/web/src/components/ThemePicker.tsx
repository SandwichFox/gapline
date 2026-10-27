import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../lib/settings';
import { PALETTES, THEME_IDS, type ThemeId } from '../lib/themes';

const DARK = '#05060a';
const LIGHT = '#e8ebf2';

/** What a theme's card shows: its page, two background colours, and its panels. */
function look(theme: ThemeId): { page: string; a: string; b: string; base: 'dark' | 'light' } {
  if (theme === 'dark' || theme === 'system')
    return { page: DARK, a: 'var(--accent)', b: '#1d4ed8', base: 'dark' };
  if (theme === 'light') return { page: LIGHT, a: 'var(--accent)', b: '#1d4ed8', base: 'light' };
  const p = PALETTES[theme];
  return { page: p.swatch[0], a: p.swatch[1], b: p.swatch[2], base: p.base };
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
  const { page, a, b, base } = look(theme);
  const solid = theme === 'oled';
  const panel: CSSProperties = solid
    ? { background: '#000', border: '1px solid rgb(255 255 255 / 0.55)' }
    : { background: base === 'dark' ? 'rgb(255 255 255 / 0.09)' : 'rgb(255 255 255 / 0.72)' };
  const ink = base === 'dark' ? 'rgb(255 255 255 / 0.75)' : 'rgb(0 0 0 / 0.55)';
  return (
    <span className="relative block h-16 overflow-hidden rounded-md" style={{ background: page }}>
      {solid ? null : (
        <span
          className="absolute inset-0"
          style={{
            background: `radial-gradient(circle at 15% 10%, ${a}, transparent 62%), radial-gradient(circle at 90% 95%, ${b}, transparent 58%)`,
            opacity: base === 'dark' ? 0.75 : 0.5,
          }}
        />
      )}
      <span className="absolute top-1.5 right-1.5 left-1.5 h-2 rounded-sm" style={panel} />
      <span
        className="absolute top-5 bottom-1.5 left-1.5 flex w-[56%] flex-col gap-1 rounded-sm p-1"
        style={panel}
      >
        {[0.9, 0.7, 0.8].map((w, i) => (
          <span key={i} className="h-0.5 rounded-full" style={{ width: `${w * 100}%`, background: ink }} />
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
