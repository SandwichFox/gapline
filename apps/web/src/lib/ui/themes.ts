// Themes: dark, light, the system's choice, and named colour themes. A colour theme sits on dark or
// light (data-theme) and recolours the page through data-palette (the tokens are in index.css).

export type PaletteId = 'midnight' | 'carbon' | 'nightrace' | 'paddock' | 'green' | 'oled';
export type ThemeId = 'dark' | 'light' | 'system' | PaletteId;

export interface Palette {
  base: 'dark' | 'light';
  /** The picker's swatch: the page, a panel and text. */
  swatch: [string, string, string];
}

export const PALETTES: Record<PaletteId, Palette> = {
  midnight: {
    base: 'dark',
    swatch: ['#060c1c', '#0d1528', '#b4c0da'],
  },
  carbon: {
    base: 'dark',
    swatch: ['#080808', '#161616', '#bdbdbd'],
  },
  nightrace: {
    base: 'dark',
    swatch: ['#0a0416', '#160b26', '#cfbfe8'],
  },
  paddock: {
    base: 'light',
    swatch: ['#efe8dc', '#fbf8f2', '#5a4f44'],
  },
  green: {
    base: 'dark',
    swatch: ['#05140d', '#0b1e15', '#cbc5a9'],
  },
  oled: {
    base: 'dark',
    swatch: ['#000000', '#000000', '#e6e6e6'],
  },
};

export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];
export const THEME_IDS: ThemeId[] = ['dark', 'light', 'system', ...PALETTE_IDS];

export const paletteOf = (theme: ThemeId | undefined): Palette | undefined =>
  theme && theme in PALETTES ? PALETTES[theme as PaletteId] : undefined;

/** The page's data-theme: dark or light, or none to follow the system. */
export function baseTheme(theme: ThemeId): 'dark' | 'light' | undefined {
  if (theme === 'system') return undefined;
  return paletteOf(theme)?.base ?? (theme as 'dark' | 'light');
}

/** Puts a theme on a document's root element. */
export function applyTheme(root: HTMLElement, theme: ThemeId): void {
  const base = baseTheme(theme);
  if (base) root.setAttribute('data-theme', base);
  else root.removeAttribute('data-theme');
  if (paletteOf(theme)) root.dataset.palette = theme;
  else delete root.dataset.palette;
}
