// Renders 16:9 PNG cards (1600 × 900) for the session summary, the standings and the driver
// comparison onto a canvas, so they can be saved and shared in chats or social posts. Laid out like
// a broadcast graphic: a hero panel in the team's colour with the driver's photo, and a timing
// tower or a head-to-head beside it.

import {
  compareDrivers,
  type DriverSeason,
  type SeasonResponse,
  type SessionMeta,
  type SessionSummary,
  type StandingRow,
  type StandingsBy,
} from '@gapline/core';
import { compoundLetter } from '../../components/ui/TyreBadge';

type Translate = (key: string, opts?: Record<string, unknown>) => string;
type PhotoSources = readonly (string | undefined)[];
type Ctx = CanvasRenderingContext2D;
type Image = HTMLImageElement | undefined;

const WIDTH = 1600;
const HEIGHT = 900;
const PAD = 56;
/** Content area between the header and the footer. */
const TOP = 184;
const BOTTOM = 824;
const DISPLAY_FONT = "'F1 Display', 'Saira Variable', 'Titillium Web', system-ui, sans-serif";
const BODY_FONT = "'Titillium Web', system-ui, sans-serif";

const C = {
  bg: '#0b0b10',
  hero: '#14141c',
  panel: 'rgba(255, 255, 255, 0.04)',
  line: 'rgba(255, 255, 255, 0.08)',
  row: 'rgba(255, 255, 255, 0.035)',
  ink1: '#ffffff',
  ink2: '#d2d2dc',
  ink3: '#8f8f9e',
  ink4: '#5a5a68',
  red: '#e10600',
  purple: '#b266ff',
  green: '#3ddc84',
};

export const cardSlug = (s: string | undefined) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-');

/** First names and family name apart, for "Lando" over "NORRIS". */
export function splitName(name: string): [string, string] {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return ['', parts[0] ?? ''];
  return [parts.slice(0, -1).join(' '), parts.at(-1)!];
}

/**
 * How much of a head-to-head bar each side gets: its share of the two values, or of the other's
 * where lower is better (finishing places). Nothing when a value is missing.
 */
export function duelShare(
  a: number | undefined,
  b: number | undefined,
  lower = false,
): [number, number] | undefined {
  if (a === undefined || b === undefined) return undefined;
  const total = a + b;
  if (total <= 0) return [0, 0];
  return lower ? [b / total, a / total] : [a / total, b / total];
}

function createCanvas(): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not supported');
  return [canvas, ctx];
}

/** Web fonts load only once used on the page, so ask for each weight the card draws with. */
async function loadFonts(): Promise<void> {
  const fonts = document.fonts;
  if (!fonts) return;
  const faces = [
    `900 60px ${DISPLAY_FONT}`,
    `700 24px ${DISPLAY_FONT}`,
    `400 24px ${DISPLAY_FONT}`,
    `400 16px ${BODY_FONT}`,
    `600 16px ${BODY_FONT}`,
    `700 16px ${BODY_FONT}`,
  ];
  await Promise.all(faces.map((f) => fonts.load(f).catch(() => [])));
  await fonts.ready.catch(() => undefined);
}

/** External images need CORS for a canvas that can be saved; leave the card readable if absent. */
async function loadImage(sources: PhotoSources): Promise<Image> {
  const load = (url: string) =>
    new Promise<Image>((resolve) => {
      const image = new Image();
      const timeout = setTimeout(() => resolve(undefined), 2500);
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        clearTimeout(timeout);
        resolve(image.naturalWidth ? image : undefined);
      };
      image.onerror = () => {
        clearTimeout(timeout);
        resolve(undefined);
      };
      image.src = url;
    });
  const loaded = await Promise.all(sources.filter((url): url is string => Boolean(url)).map(load));
  return loaded.find(Boolean);
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** A parallelogram leaning right by `skew`, as F1's graphics slant their bars. */
function slant(ctx: Ctx, x: number, y: number, w: number, h: number, skew: number, fill: string): void {
  ctx.beginPath();
  ctx.moveTo(x + skew, y);
  ctx.lineTo(x + w + skew, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function hexToRgba(hex: string | undefined, alpha: number): string {
  const clean = (hex ?? '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(136, 136, 150, ${alpha})`;
  const n = Number.parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const solid = (hex: string | undefined, fallback = '#888896') =>
  hex && /^#?[0-9a-fA-F]{6}$/.test(hex.trim()) ? (hex.startsWith('#') ? hex : `#${hex}`) : fallback;

function fitText(ctx: Ctx, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function setSpacing(ctx: Ctx, px: number): void {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

interface TextStyle {
  font: string;
  color: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** Cut with an ellipsis beyond this width. */
  max?: number;
  spacing?: number;
  shadow?: boolean;
}

/** Draws one line of text and returns its width. */
function text(ctx: Ctx, s: string, x: number, y: number, style: TextStyle): number {
  ctx.save();
  ctx.font = style.font;
  ctx.fillStyle = style.color;
  ctx.textAlign = style.align ?? 'left';
  ctx.textBaseline = style.baseline ?? 'alphabetic';
  setSpacing(ctx, style.spacing ?? 0);
  if (style.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 2;
  }
  const line = style.max !== undefined ? fitText(ctx, s, style.max) : s;
  ctx.fillText(line, x, y);
  const width = ctx.measureText(line).width;
  ctx.restore();
  return width;
}

function measure(ctx: Ctx, s: string, font: string, spacing = 0): number {
  ctx.save();
  ctx.font = font;
  setSpacing(ctx, spacing);
  const w = ctx.measureText(s).width;
  ctx.restore();
  return w;
}

/** Fits an image inside a box, standing on its bottom edge. */
function drawContained(
  ctx: Ctx,
  image: Image,
  x: number,
  y: number,
  w: number,
  h: number,
  align: 'left' | 'center' | 'right' = 'center',
): void {
  if (!image) return;
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const iw = image.naturalWidth * scale;
  const ih = image.naturalHeight * scale;
  const ix = align === 'left' ? x : align === 'right' ? x + w - iw : x + (w - iw) / 2;
  ctx.drawImage(image, ix, y + h - ih, iw, ih);
}

function drawBackground(ctx: Ctx, glow?: string): void {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  if (glow) {
    const g = ctx.createRadialGradient(320, 520, 40, 320, 520, 900);
    g.addColorStop(0, hexToRgba(glow, 0.3));
    g.addColorStop(1, hexToRgba(glow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  const red = ctx.createRadialGradient(WIDTH, 0, 20, WIDTH, 0, 760);
  red.addColorStop(0, 'rgba(225, 6, 0, 0.22)');
  red.addColorStop(1, 'rgba(225, 6, 0, 0)');
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Carbon weave: fine diagonal hatching.
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.022)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -HEIGHT; x < WIDTH; x += 7) {
    ctx.moveTo(x, HEIGHT);
    ctx.lineTo(x + HEIGHT, 0);
  }
  ctx.stroke();
  ctx.restore();

  // Speed slashes in the top right corner.
  [1, 0.55, 0.25].forEach((alpha, i) => {
    slant(ctx, WIDTH - 196 + i * 44, 0, 22, 128, 52, `rgba(225, 6, 0, ${alpha})`);
  });

  const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 420, WIDTH / 2, HEIGHT / 2, 1000);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

interface TitlePart {
  text: string;
  accent?: boolean;
}

function drawHeader(ctx: Ctx, opts: { eyebrow: string; title: TitlePart[]; flag?: Image }): void {
  let x = PAD;
  if (opts.flag) {
    const fh = 28;
    const fw = Math.round((opts.flag.naturalWidth / opts.flag.naturalHeight) * fh) || 42;
    ctx.save();
    roundRect(ctx, x, 44, fw, fh, 4);
    ctx.clip();
    ctx.drawImage(opts.flag, x, 44, fw, fh);
    ctx.restore();
    roundRect(ctx, x, 44, fw, fh, 4);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    x += fw + 16;
  } else {
    slant(ctx, x, 46, 8, 24, 5, C.red);
    x += 26;
  }
  text(ctx, opts.eyebrow.toUpperCase(), x, 59, {
    font: `700 17px ${BODY_FONT}`,
    color: C.ink3,
    baseline: 'middle',
    spacing: 2.5,
    max: WIDTH - x - 300,
  });

  // The title shrinks to fit before it is cut.
  const parts = opts.title.map((p) => ({ ...p, text: p.text.toUpperCase() }));
  const joined = parts.map((p) => p.text).join(' ');
  const maxW = WIDTH - PAD * 2 - 230;
  let size = 60;
  while (size > 36 && measure(ctx, joined, `900 ${size}px ${DISPLAY_FONT}`) > maxW) size -= 2;
  const font = `900 ${size}px ${DISPLAY_FONT}`;
  const space = measure(ctx, ' ', font);
  let tx = PAD;
  for (const p of parts) {
    const room = PAD + maxW - tx;
    if (room <= 0) break;
    tx +=
      text(ctx, p.text, tx, 138, { font, color: p.accent ? C.red : C.ink1, max: room, shadow: true }) + space;
  }
}

function drawFooter(ctx: Ctx, note?: string): void {
  ctx.fillStyle = C.line;
  ctx.fillRect(PAD, 846, WIDTH - PAD * 2, 1);
  slant(ctx, PAD, 862, 7, 20, 5, C.red);
  slant(ctx, PAD + 12, 862, 7, 20, 5, 'rgba(225, 6, 0, 0.5)');
  text(ctx, 'GAPLINE', PAD + 34, 873, {
    font: `900 18px ${DISPLAY_FONT}`,
    color: C.ink1,
    baseline: 'middle',
    spacing: 4,
  });
  if (note) {
    text(ctx, note, WIDTH - PAD, 873, {
      font: `600 15px ${BODY_FONT}`,
      color: C.ink3,
      baseline: 'middle',
      align: 'right',
      max: WIDTH - PAD * 2 - 240,
    });
  }
}

function drawPanel(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  roundRect(ctx, x, y, w, h, 22);
  ctx.fillStyle = C.panel;
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function sectionLabel(ctx: Ctx, label: string, x: number, y: number, color = C.ink3): void {
  text(ctx, label.toUpperCase(), x, y, {
    font: `800 14px ${DISPLAY_FONT}`,
    color,
    baseline: 'middle',
    spacing: 3,
  });
}

interface HeroOpts {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  align?: 'left' | 'right';
  /** Small white tag above the name ("Winner"). */
  tag?: string;
  name: string;
  /** Show the name as one line rather than first names over the family name. */
  single?: boolean;
  sub?: string;
  value?: string;
  unit?: string;
  /** Huge faint figure behind the photo ("1"). */
  watermark?: string;
  photo?: Image;
  /** Where the photo stands, relative to the panel. */
  photoBox?: { x: number; y: number; w: number; h: number };
  /** Height of the darker band at the bottom for figures drawn on top. */
  footer?: number;
  /** Baseline of the value line, relative to the panel. */
  valueY?: number;
}

/** A panel washed in the team's colour, with the driver's photo and their name and figure. */
function drawHero(ctx: Ctx, o: HeroOpts): void {
  const { x, y, w, h } = o;
  const right = o.align === 'right';
  const color = solid(o.color);
  ctx.save();
  roundRect(ctx, x, y, w, h, 22);
  ctx.clip();
  ctx.fillStyle = C.hero;
  ctx.fillRect(x, y, w, h);

  const wash = ctx.createLinearGradient(right ? x + w : x, y, right ? x + w * 0.2 : x + w * 0.8, y + h);
  wash.addColorStop(0, hexToRgba(color, 0.95));
  wash.addColorStop(0.55, hexToRgba(color, 0.35));
  wash.addColorStop(1, hexToRgba(color, 0.05));
  ctx.fillStyle = wash;
  ctx.fillRect(x, y, w, h);

  // Light diagonal stripes across the colour.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let i = 0; i < 6; i++) {
    const sx = x + w * 0.35 + i * 70;
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx + 26, y);
    ctx.lineTo(sx + 26 - h * 0.6, y + h);
    ctx.lineTo(sx - h * 0.6, y + h);
    ctx.closePath();
    ctx.fill();
  }

  if (o.watermark) {
    // A huge outlined figure behind the photo.
    ctx.save();
    ctx.font = `900 360px ${DISPLAY_FONT}`;
    ctx.textAlign = right ? 'left' : 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    const wx = right ? x + 18 : x + w - 18;
    const wy = y + (o.photoBox ? o.photoBox.y + o.photoBox.h : h) - 4;
    ctx.fillText(o.watermark, wx, wy);
    ctx.strokeText(o.watermark, wx, wy);
    ctx.restore();
  }
  if (o.photo && o.photoBox) {
    const b = o.photoBox;
    drawContained(ctx, o.photo, x + b.x, y + b.y, b.w, b.h, right ? 'left' : 'right');
  }
  if (o.footer) {
    const top = y + h - o.footer;
    const fade = ctx.createLinearGradient(0, top - 70, 0, top + 10);
    fade.addColorStop(0, 'rgba(14, 14, 20, 0)');
    fade.addColorStop(1, 'rgba(14, 14, 20, 0.94)');
    ctx.fillStyle = fade;
    ctx.fillRect(x, top - 70, w, 80);
    ctx.fillStyle = 'rgba(14, 14, 20, 0.94)';
    ctx.fillRect(x, top + 10, w, o.footer);
  }

  const tx = right ? x + w - 32 : x + 32;
  const align = right ? 'right' : 'left';
  const maxW = w - 64;
  let ty = y + 40;
  if (o.tag) {
    const font = `800 14px ${DISPLAY_FONT}`;
    const label = o.tag.toUpperCase();
    const tw = measure(ctx, label, font, 2.5) + 26;
    roundRect(ctx, right ? tx - tw : tx, ty - 14, tw, 28, 6);
    ctx.fillStyle = C.ink1;
    ctx.fill();
    text(ctx, label, right ? tx - tw / 2 : tx + tw / 2, ty + 1, {
      font,
      color: '#0b0b10',
      align: 'center',
      baseline: 'middle',
      spacing: 2.5,
    });
    ty += 48;
  }
  if (o.single) {
    ty += 36;
    text(ctx, o.name.toUpperCase(), tx, ty, {
      font: `900 48px ${DISPLAY_FONT}`,
      color: C.ink1,
      align,
      max: maxW,
      shadow: true,
    });
  } else {
    const [first, last] = splitName(o.name);
    if (first) {
      ty += 24;
      text(ctx, first, tx, ty, {
        font: `400 28px ${DISPLAY_FONT}`,
        color: 'rgba(255, 255, 255, 0.92)',
        align,
        max: maxW,
        shadow: true,
      });
    }
    ty += 56;
    let size = 58;
    while (size > 34 && measure(ctx, last.toUpperCase(), `900 ${size}px ${DISPLAY_FONT}`) > maxW) size -= 2;
    text(ctx, last.toUpperCase(), tx, ty, {
      font: `900 ${size}px ${DISPLAY_FONT}`,
      color: C.ink1,
      align,
      max: maxW,
      shadow: true,
    });
  }
  if (o.sub) {
    ty += 34;
    text(ctx, o.sub.toUpperCase(), tx, ty, {
      font: `700 16px ${BODY_FONT}`,
      color: 'rgba(255, 255, 255, 0.82)',
      align,
      max: maxW,
      spacing: 1.5,
      shadow: true,
    });
  }
  if (o.value) {
    const vy = y + (o.valueY ?? h - (o.footer ?? 0) - 34);
    const vFont = `900 52px ${DISPLAY_FONT}`;
    const uFont = `800 20px ${DISPLAY_FONT}`;
    const vw = measure(ctx, o.value, vFont);
    const uw = o.unit ? measure(ctx, o.unit, uFont, 1.5) + 10 : 0;
    const vx = right ? tx - uw - vw : tx;
    text(ctx, o.value, vx, vy, { font: vFont, color: C.ink1, shadow: true });
    if (o.unit) {
      text(ctx, o.unit, vx + vw + 10, vy, {
        font: uFont,
        color: 'rgba(255, 255, 255, 0.85)',
        spacing: 1.5,
        shadow: true,
      });
    }
  }
  ctx.restore();

  roundRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 22);
  ctx.strokeStyle = hexToRgba(color, 0.55);
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** A position in a box: white for the podium, as on the timing tower. */
function positionBox(ctx: Ctx, label: string, x: number, mid: number, podium: boolean, muted = false): void {
  roundRect(ctx, x, mid - 18, 44, 36, 7);
  ctx.fillStyle = podium ? C.ink1 : 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  text(ctx, label, x + 22, mid + 1, {
    font: `900 ${label.length > 2 ? 15 : 20}px ${DISPLAY_FONT}`,
    color: podium ? '#0b0b10' : muted ? C.ink3 : C.ink1,
    align: 'center',
    baseline: 'middle',
  });
}

/** "Lando NORRIS" over the team, as a timing row shows a car. */
function nameBlock(
  ctx: Ctx,
  o: { name: string; team?: string; x: number; mid: number; max: number; muted?: boolean; single?: boolean },
): void {
  const lineY = o.team ? o.mid - 6 : o.mid + 7;
  if (o.single) {
    text(ctx, o.name.toUpperCase(), o.x, lineY, {
      font: `800 21px ${DISPLAY_FONT}`,
      color: o.muted ? C.ink3 : C.ink1,
      max: o.max,
    });
  } else {
    const [first, last] = splitName(o.name);
    const lastFont = `800 21px ${DISPLAY_FONT}`;
    const lastW = Math.min(measure(ctx, last.toUpperCase(), lastFont), o.max);
    let x = o.x;
    if (first && lastW + 40 < o.max) {
      x +=
        text(ctx, first, x, lineY, {
          font: `400 19px ${DISPLAY_FONT}`,
          color: o.muted ? C.ink4 : C.ink2,
          max: o.max - lastW - 8,
        }) + 7;
    }
    text(ctx, last.toUpperCase(), x, lineY, {
      font: lastFont,
      color: o.muted ? C.ink3 : C.ink1,
      max: o.max - (x - o.x),
    });
  }
  if (o.team) {
    text(ctx, o.team.toUpperCase(), o.x, o.mid + 16, {
      font: `700 12px ${BODY_FONT}`,
      color: C.ink3,
      max: o.max,
      spacing: 1.2,
    });
  }
}

/** A labelled line on a hero's dark band: tag on the left, a name and detail, a figure on the right. */
function statLine(
  ctx: Ctx,
  o: {
    x: number;
    y: number;
    w: number;
    tag: string;
    tagColor: string;
    main: string;
    detail?: string;
    value?: string;
    valueColor?: string;
    valueDetail?: string;
  },
): void {
  const mid = o.y + 32;
  const tagFont = `900 13px ${DISPLAY_FONT}`;
  const tw = Math.max(46, measure(ctx, o.tag, tagFont, 1.5) + 18);
  roundRect(ctx, o.x, mid - 13, tw, 26, 5);
  ctx.fillStyle = hexToRgba(o.tagColor, 0.18);
  ctx.fill();
  text(ctx, o.tag, o.x + tw / 2, mid + 1, {
    font: tagFont,
    color: o.tagColor,
    align: 'center',
    baseline: 'middle',
    spacing: 1.5,
  });
  const valueW = o.value ? measure(ctx, o.value, `900 24px ${DISPLAY_FONT}`) + 16 : 0;
  const textX = o.x + tw + 16;
  const maxText = o.w - tw - 16 - valueW;
  text(ctx, o.main, textX, o.detail ? mid - 3 : mid + 7, {
    font: `800 20px ${DISPLAY_FONT}`,
    color: C.ink1,
    max: maxText,
  });
  if (o.detail) {
    text(ctx, o.detail, textX, mid + 18, { font: `600 14px ${BODY_FONT}`, color: C.ink3, max: maxText });
  }
  if (o.value) {
    text(ctx, o.value, o.x + o.w, o.valueDetail ? mid - 3 : mid + 8, {
      font: `900 24px ${DISPLAY_FONT}`,
      color: o.valueColor ?? C.ink1,
      align: 'right',
    });
  }
  if (o.valueDetail) {
    text(ctx, o.valueDetail, o.x + o.w, mid + 18, {
      font: `600 14px ${BODY_FONT}`,
      color: C.ink3,
      align: 'right',
    });
  }
}

/** The dashboard's dark-theme tyre colours: the card is always dark. */
const TYRES: Record<string, string> = {
  SOFT: '#e8403a',
  MEDIUM: '#f5c518',
  HARD: '#ecebe6',
  INTERMEDIATE: '#3fb24a',
  WET: '#2f7fd6',
};
const tyreColor = (compound: string) => TYRES[compound] ?? C.ink4;

export async function renderSummaryCard(
  s: SessionSummary & { meta: SessionMeta },
  t: Translate,
  media?: {
    photos?: (car: SessionSummary['result'][number]) => PhotoSources;
    flag?: string;
  },
): Promise<HTMLCanvasElement> {
  const leader = s.result[0];
  const [, leaderPhoto, flag] = await Promise.all([
    loadFonts(),
    media?.photos && leader ? loadImage(media.photos(leader)) : undefined,
    media?.flag ? loadImage([media.flag]) : undefined,
  ]);
  const [canvas, ctx] = createCanvas();

  drawBackground(ctx, leader?.color);
  const place = [s.meta.circuitName, s.meta.location].filter(Boolean).join(', ');
  drawHeader(ctx, {
    eyebrow: [s.meta.round ? t('replays.round', { round: s.meta.round }) : '', String(s.meta.year), place]
      .filter(Boolean)
      .join('  ·  '),
    title: [{ text: s.meta.meetingName }, { text: s.meta.sessionName, accent: true }],
    flag,
  });
  drawFooter(ctx, s.penaltiesApplied ? t('summary.penaltiesApplied') : undefined);

  // Hero: the winner, pole sitter or fastest.
  const heroX = PAD;
  const heroW = 520;
  const heroH = BOTTOM - TOP;
  const qualiPrefix = s.meta.kind === 'sprint-qualifying' ? 'SQ' : 'Q';
  const lines: Parameters<typeof statLine>[1][] = [];
  const lineW = heroW - 64;
  if (s.qualiParts?.length) {
    for (const p of s.qualiParts.slice(0, 3)) {
      if (!p.fastest) continue;
      lines.push({
        x: 0,
        y: 0,
        w: lineW,
        tag: `${qualiPrefix}${p.part}`,
        tagColor: C.red,
        main: p.fastest.name ? splitName(p.fastest.name)[1].toUpperCase() : p.fastest.tla,
        detail:
          p.cutoff && p.firstOut
            ? `${t('quali.cutoff')} P${p.cutoff.position} ${p.cutoff.tla} · ${t('quali.firstOut')} ${p.firstOut.tla} ${p.firstOut.gap}`
            : undefined,
        value: p.fastest.time,
        valueColor: C.purple,
      });
    }
  } else {
    if (s.fastest) {
      lines.push({
        x: 0,
        y: 0,
        w: lineW,
        tag: t('summary.fastest').toUpperCase(),
        tagColor: C.purple,
        main: s.fastest.name ? splitName(s.fastest.name)[1].toUpperCase() : s.fastest.tla,
        detail: s.fastest.team,
        value: s.fastest.time,
        valueColor: C.purple,
        valueDetail: s.fastest.lap ? t('summary.onLap', { lap: s.fastest.lap }) : undefined,
      });
    }
    const mover = s.movers.up[0];
    if (mover && mover.from > mover.to) {
      lines.push({
        x: 0,
        y: 0,
        w: lineW,
        tag: '▲',
        tagColor: C.green,
        main: mover.name ? splitName(mover.name)[1].toUpperCase() : mover.tla,
        detail: t('summary.movers'),
        value: `+${mover.from - mover.to}`,
        valueColor: C.green,
        valueDetail: `P${mover.from} → P${mover.to}`,
      });
    }
  }
  const lineH = 72;
  const footer = lines.length ? lines.length * lineH + 28 : 0;

  if (leader) {
    drawHero(ctx, {
      x: heroX,
      y: TOP,
      w: heroW,
      h: heroH,
      color: leader.color,
      tag: s.kind === 'quali' ? t('season.pole') : s.kind === 'race' ? t('season.winner') : 'P1',
      name: leader.name || leader.tla,
      sub: leader.team,
      value: leader.result,
      watermark: '1',
      photo: leaderPhoto,
      photoBox: { x: heroW - 330, y: 120, w: 320, h: heroH - footer - 120 },
      footer,
    });
    const top = TOP + heroH - footer + 16;
    lines.forEach((l, i) => {
      if (i > 0) {
        ctx.fillStyle = C.line;
        ctx.fillRect(heroX + 32, top + i * lineH, lineW, 1);
      }
      statLine(ctx, { ...l, x: heroX + 32, y: top + i * lineH + 4 });
    });
  }

  // The classification as a timing tower.
  const px = heroX + heroW + 24;
  const pw = WIDTH - PAD - px;
  drawPanel(ctx, px, TOP, pw, heroH);
  sectionLabel(ctx, t('summary.result'), px + 28, TOP + 34);

  const rows = s.result.slice(0, 10);
  const strategies = new Map(s.strategies.map((st) => [st.num, st.stints]));
  const showTyres = s.kind === 'race' && s.strategies.length > 0;
  const showQuali = Boolean(s.qualiParts?.length);
  const partBest = new Map(s.qualiParts?.map((p) => [p.part, p.fastest?.time]));
  const maxLaps = Math.max(1, ...s.strategies.map((y) => y.stints.reduce((a, b) => a + b.laps, 0)));
  const rightEdge = px + pw - 28;
  const colX = px + 420;
  const colW = rightEdge - 170 - colX;

  if (showTyres) sectionLabel(ctx, t('summary.strategies'), colX, TOP + 34);
  if (showQuali) {
    [1, 2, 3].forEach((part, i) => {
      text(ctx, `${qualiPrefix}${part}`, colX + (i + 1) * (colW / 3) - 8, TOP + 35, {
        font: `800 14px ${DISPLAY_FONT}`,
        color: C.ink3,
        align: 'right',
        baseline: 'middle',
        spacing: 2,
      });
    });
  }

  const rowTop = TOP + 60;
  const rowH = Math.min(57, (heroH - 76) / Math.max(rows.length, 1));
  rows.forEach((r, i) => {
    const ry = rowTop + i * rowH;
    const mid = ry + rowH / 2;
    if (i % 2 === 0) {
      roundRect(ctx, px + 14, ry + 2, pw - 28, rowH - 4, 10);
      ctx.fillStyle = C.row;
      ctx.fill();
    }
    const podium = !r.retired && r.position !== undefined && r.position <= 3;
    positionBox(ctx, r.retired ? 'DNF' : String(r.position ?? '–'), px + 28, mid, podium, r.retired);
    slant(ctx, px + 84, mid - 17, 6, 34, 5, solid(r.color));
    nameBlock(ctx, {
      name: r.name || r.tla,
      team: r.team,
      x: px + 106,
      mid,
      max: colX - px - 126,
      muted: r.retired,
    });

    if (showTyres) {
      const stints = strategies.get(r.num) ?? [];
      let bx = colX;
      stints.forEach((seg) => {
        const w = Math.max(6, (seg.laps / maxLaps) * colW - 3);
        roundRect(ctx, bx, mid - 8, w, 16, 4);
        ctx.fillStyle = tyreColor(seg.compound);
        ctx.fill();
        if (w >= 22) {
          text(ctx, compoundLetter(seg.compound), bx + w / 2, mid + 1, {
            font: `900 11px ${DISPLAY_FONT}`,
            color: '#0b0b10',
            align: 'center',
            baseline: 'middle',
          });
        }
        bx += w + 3;
      });
    } else if (showQuali) {
      (r.quali ?? []).slice(0, 3).forEach((time, idx) => {
        const best = time && partBest.get((idx + 1) as 1 | 2 | 3) === time;
        text(ctx, time ?? '–', colX + (idx + 1) * (colW / 3) - 8, mid + 1, {
          font: `600 16px ${BODY_FONT}`,
          color: best ? C.purple : time ? C.ink2 : C.ink4,
          align: 'right',
          baseline: 'middle',
        });
      });
    }

    const resultFont = `900 22px ${DISPLAY_FONT}`;
    const resultY = r.gap ? mid - 4 : mid + 8;
    const resultColor = r.retired ? C.ink3 : i === 0 ? C.ink1 : C.ink2;
    const rw = text(ctx, r.result, rightEdge, resultY, {
      font: resultFont,
      color: resultColor,
      align: 'right',
    });
    if (r.gap) {
      text(ctx, r.gap, rightEdge, mid + 17, { font: `600 14px ${BODY_FONT}`, color: C.ink3, align: 'right' });
    }
    if (r.penaltyMs > 0) {
      const pen = `+${r.penaltyMs / 1000}s`;
      const penFont = `900 13px ${DISPLAY_FONT}`;
      const pw2 = measure(ctx, pen, penFont) + 14;
      const pxx = rightEdge - rw - 12 - pw2;
      roundRect(ctx, pxx, resultY - 18, pw2, 22, 5);
      ctx.fillStyle = C.red;
      ctx.fill();
      text(ctx, pen, pxx + pw2 / 2, resultY - 6, {
        font: penFont,
        color: C.ink1,
        align: 'center',
        baseline: 'middle',
      });
    }
  });

  return canvas;
}

export async function renderStandingsCard(opts: {
  year: number;
  round?: number;
  by: StandingsBy;
  rows: StandingRow[];
  t: Translate;
  /** The leader's photo (drivers) or car (teams). */
  photos?: (row: StandingRow) => PhotoSources;
}): Promise<HTMLCanvasElement> {
  const { year, round, by, rows, t, photos } = opts;
  const leader = rows[0];
  const [, leaderImage] = await Promise.all([
    loadFonts(),
    leader && photos ? loadImage(photos(leader)) : undefined,
  ]);
  const [canvas, ctx] = createCanvas();
  const teams = by === 'team';

  drawBackground(ctx, leader?.color);
  drawHeader(ctx, {
    eyebrow: [String(year), round ? t('standings.afterRound', { round }) : ''].filter(Boolean).join('  ·  '),
    title: [
      { text: t('standings.title') },
      { text: teams ? t('standings.constructors') : t('standings.drivers'), accent: true },
    ],
  });
  drawFooter(ctx);

  const heroW = 520;
  const heroH = BOTTOM - TOP;
  const pts = t('home.pts').toUpperCase();
  const second = rows[1];
  const footer = 128;
  if (leader) {
    drawHero(ctx, {
      x: PAD,
      y: TOP,
      w: heroW,
      h: heroH,
      color: leader.color ?? C.red,
      tag: t('standings.leader'),
      name: leader.name,
      single: teams,
      sub: teams ? undefined : leader.team,
      value: String(leader.points),
      unit: pts,
      watermark: '1',
      photo: leaderImage,
      photoBox: teams
        ? { x: 24, y: 190, w: heroW - 48, h: heroH - footer - 290 }
        : { x: heroW - 330, y: 120, w: 320, h: heroH - footer - 120 },
      footer,
    });
    // Wins and the lead over second place.
    const fy = TOP + heroH - footer + 22;
    const stats: [string, string][] = [[t('standings.wins'), String(leader.wins)]];
    if (second) {
      const lead = leader.points - second.points;
      const who = teams ? second.name : splitName(second.name)[1];
      stats.push([`P2 ${who}`, `${lead >= 0 ? '+' : '−'}${Math.abs(lead)}`]);
    }
    const cellW = (heroW - 64) / 2;
    stats.forEach(([label, value], i) => {
      const cx = PAD + 32 + i * cellW;
      if (i > 0) {
        ctx.fillStyle = C.line;
        ctx.fillRect(cx - 16, fy + 4, 1, footer - 52);
      }
      sectionLabel(ctx, label, cx, fy + 14);
      const vw = text(ctx, value, cx, fy + 70, { font: `900 44px ${DISPLAY_FONT}`, color: C.ink1 });
      if (i > 0) {
        text(ctx, pts, cx + vw + 8, fy + 70, {
          font: `800 16px ${DISPLAY_FONT}`,
          color: C.ink3,
          spacing: 1.5,
        });
      }
    });
  }

  // The rest of the table, in two columns when it is long.
  const rest = rows.slice(1, 21);
  if (rest.length) {
    const px = PAD + heroW + 24;
    const pw = WIDTH - PAD - px;
    drawPanel(ctx, px, TOP, pw, heroH);
    const cols = rest.length > 10 ? 2 : 1;
    const perCol = Math.ceil(rest.length / cols);
    const gapX = 12;
    const colW = (pw - 28 - gapX * (cols - 1)) / cols;
    const rowH = Math.min(cols === 1 ? 60 : 62, (heroH - 28) / perCol);
    const top = TOP + 14 + (heroH - 28 - rowH * perCol) / 2;
    const max = Math.max(1, leader?.points ?? 1);
    rest.forEach((r, idx) => {
      const col = Math.floor(idx / perCol);
      const rx = px + 14 + col * (colW + gapX);
      const ry = top + (idx % perCol) * rowH;
      const mid = ry + rowH / 2;
      const color = solid(r.color, C.ink3);

      roundRect(ctx, rx, ry + 3, colW, rowH - 6, 10);
      ctx.fillStyle = C.row;
      ctx.fill();
      // Points as a share of the leader's, along the foot of the row.
      const fill = (colW * Math.max(0, r.points)) / max;
      ctx.save();
      roundRect(ctx, rx, ry + 3, colW, rowH - 6, 10);
      ctx.clip();
      const g = ctx.createLinearGradient(rx, 0, rx + colW, 0);
      g.addColorStop(0, hexToRgba(color, 0.16));
      g.addColorStop(1, hexToRgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry + 3, colW, rowH - 6);
      if (fill > 1) {
        ctx.fillStyle = color;
        ctx.fillRect(rx, ry + rowH - 6, fill, 3);
      }
      ctx.restore();

      const pos = r.positionText || String(r.position ?? idx + 2);
      positionBox(ctx, pos, rx + 12, mid, Number(pos) <= 3);
      slant(ctx, rx + 66, mid - 16, 6, 32, 5, color);
      const pointsX = rx + colW - 16;
      nameBlock(ctx, {
        name: r.name,
        team: teams ? undefined : r.team,
        x: rx + 88,
        mid,
        max: pointsX - rx - 88 - 92,
        single: teams,
      });
      const diff = (leader?.points ?? r.points) - r.points;
      text(ctx, String(r.points), pointsX, diff > 0 ? mid - 2 : mid + 8, {
        font: `900 22px ${DISPLAY_FONT}`,
        color: C.ink1,
        align: 'right',
      });
      if (diff > 0) {
        text(ctx, `−${diff}`, pointsX, mid + 17, {
          font: `600 13px ${BODY_FONT}`,
          color: C.ink3,
          align: 'right',
        });
      }
    });
  }

  return canvas;
}

const COMPARE_STATS: { key: keyof DriverSeason; lower?: boolean; decimals?: number }[] = [
  { key: 'wins' },
  { key: 'podiums' },
  { key: 'poles' },
  { key: 'q3' },
  { key: 'bestFinish', lower: true },
  { key: 'avgFinish', lower: true, decimals: 1 },
  { key: 'fastestLaps' },
  { key: 'dnfs', lower: true },
];

export async function renderCompareCard(opts: {
  season: SeasonResponse;
  a: string;
  b: string;
  t: Translate;
  photos?: (id: string) => PhotoSources;
}): Promise<HTMLCanvasElement> {
  const { season, a, b, t, photos } = opts;
  const [, photoA, photoB] = await Promise.all([
    loadFonts(),
    loadImage(photos?.(a) ?? []),
    loadImage(photos?.(b) ?? []),
  ]);
  const [canvas, ctx] = createCanvas();

  const drivers = new Map(season.drivers.map((d) => [d.id, d]));
  const teams = new Map(season.teams.map((tm) => [tm.id, tm.name]));
  const da = drivers.get(a);
  const db = drivers.get(b);
  if (!da || !db) return canvas;

  const ca = solid(da.color, C.red);
  const cb = db.color && db.color !== da.color ? solid(db.color) : '#9aa0aa';
  const c = compareDrivers(season, a, b);

  drawBackground(ctx);
  drawHeader(ctx, {
    eyebrow: [
      String(season.year),
      t('driverCompare.title'),
      t('driverCompare.weekends', { count: c.h2h.weekends }),
    ].join('  ·  '),
    title: [{ text: splitName(da.name)[1] }, { text: 'vs', accent: true }, { text: splitName(db.name)[1] }],
  });
  drawFooter(ctx);

  const sideW = 420;
  const h = BOTTOM - TOP;
  const pts = t('home.pts').toUpperCase();
  (
    [
      { d: da, stat: c.a, color: ca, x: PAD, align: 'left' as const, photo: photoA },
      { d: db, stat: c.b, color: cb, x: WIDTH - PAD - sideW, align: 'right' as const, photo: photoB },
    ] as const
  ).forEach(({ d, stat, color, x, align, photo }) => {
    drawHero(ctx, {
      x,
      y: TOP,
      w: sideW,
      h,
      color,
      align,
      name: d.name,
      sub: [teams.get(d.team) ?? d.team, d.number ? `#${d.number}` : ''].filter(Boolean).join('  ·  '),
      value: String(stat.points),
      unit: pts,
      valueY: 240,
      watermark: d.number ? String(d.number) : undefined,
      photo,
      photoBox: { x: 10, y: 262, w: sideW - 20, h: h - 262 },
    });
  });

  // Head to head down the middle: mirrored bars, longer for the better side.
  const cx0 = PAD + sideW + 24;
  const cw = WIDTH - PAD - sideW - 24 - cx0;
  const centre = cx0 + cw / 2;
  const rows: { label: string; va?: number; vb?: number; lower?: boolean; decimals?: number }[] = [
    { label: t('profile.h2hRace'), va: c.h2h.race[0], vb: c.h2h.race[1] },
    { label: t('driverCompare.h2hQuali'), va: c.quali[0], vb: c.quali[1] },
    { label: t('profile.h2hPoints'), va: c.h2h.points[0], vb: c.h2h.points[1] },
    ...COMPARE_STATS.map((row) => ({
      label: t(`driverCompare.stat.${row.key}`),
      va: c.a[row.key] as number | undefined,
      vb: c.b[row.key] as number | undefined,
      lower: row.lower,
      decimals: row.decimals,
    })),
  ];
  const groupGap = 22;
  const rowH = (h - groupGap) / rows.length;
  const half = cw / 2 - 96;
  rows.forEach((row, i) => {
    const ry = TOP + i * rowH + (i >= 3 ? groupGap : 0);
    const mid = ry + rowH / 2;
    if (i === 3) {
      ctx.fillStyle = C.line;
      ctx.fillRect(cx0 + 24, ry - groupGap / 2, cw - 48, 1);
    }
    roundRect(ctx, cx0, ry + 3, cw, rowH - 6, 10);
    ctx.fillStyle = i % 2 === 0 ? C.row : 'rgba(255, 255, 255, 0.015)';
    ctx.fill();

    const { va, vb } = row;
    const fmt = (v: number | undefined) =>
      v === undefined ? '–' : row.decimals ? v.toFixed(row.decimals) : String(v);
    const aWins = va !== undefined && vb !== undefined && va !== vb && (row.lower ? va < vb : va > vb);
    const bWins = va !== undefined && vb !== undefined && va !== vb && (row.lower ? vb < va : vb > va);

    text(ctx, row.label.toUpperCase(), centre, mid - 9, {
      font: `700 13px ${BODY_FONT}`,
      color: C.ink3,
      align: 'center',
      baseline: 'middle',
      spacing: 1.5,
      max: cw - 220,
    });
    const valueFont = `900 28px ${DISPLAY_FONT}`;
    const tied = !aWins && !bWins;
    text(ctx, fmt(va), cx0 + 22, mid + 10, {
      font: valueFont,
      color: aWins ? C.ink1 : tied ? C.ink2 : C.ink4,
      baseline: 'middle',
    });
    text(ctx, fmt(vb), cx0 + cw - 22, mid + 10, {
      font: valueFont,
      color: bWins ? C.ink1 : tied ? C.ink2 : C.ink4,
      align: 'right',
      baseline: 'middle',
    });

    const share = duelShare(va, vb, row.lower);
    const barY = mid + 6;
    roundRect(ctx, centre - half, barY, half * 2, 8, 4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    if (share) {
      const la = share[0] * half;
      const lb = share[1] * half;
      if (la > 0.5) {
        roundRect(ctx, centre - 2 - la, barY, la, 8, 4);
        ctx.fillStyle = aWins || !bWins ? ca : hexToRgba(ca, 0.4);
        ctx.fill();
      }
      if (lb > 0.5) {
        roundRect(ctx, centre + 2, barY, lb, 8, 4);
        ctx.fillStyle = bWins || !aWins ? cb : hexToRgba(cb, 0.4);
        ctx.fill();
      }
    }
    ctx.fillStyle = C.bg;
    ctx.fillRect(centre - 1, barY - 3, 2, 14);
  });

  return canvas;
}

export async function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (blob) setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
