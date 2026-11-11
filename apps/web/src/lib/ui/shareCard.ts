// Renders a 16:9 PNG summary card onto an HTML canvas for Session Summary, Standings, and
// Driver Head-to-Head Compare, so it can be saved and shared in chats or social posts.

import {
  compareDrivers,
  type DriverSeason,
  type SeasonResponse,
  type SessionMeta,
  type SessionSummary,
  type StandingRow,
  type StandingsBy,
} from '@gapline/core';
import { compoundColor, compoundLetter } from '../../components/ui/TyreBadge';

type Translate = (key: string, opts?: Record<string, unknown>) => string;
type PhotoSources = readonly (string | undefined)[];

const WIDTH = 1600;
const HEIGHT = 900;
const DISPLAY_FONT = "'F1 Display', 'Saira Variable', system-ui, sans-serif";
const BODY_FONT = "'Titillium Web', system-ui, sans-serif";

export const cardSlug = (s: string | undefined) =>
  (s ?? '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '-');

function createCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not supported');
  return [canvas, ctx];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill = '#1e1e2a',
  stroke = '#2e2e3e',
  r = 16,
): void {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}\u2026`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}\u2026`;
}

function hexToRgba(hex: string | undefined, alpha: number): string {
  const clean = (hex ?? '#888888').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(225, 6, 0, ${alpha})`;
  const n = Number.parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** External photos need CORS for a canvas that can be saved; leave the card readable if absent. */
async function loadPhoto(sources: PhotoSources): Promise<HTMLImageElement | undefined> {
  const load = (url: string) =>
    new Promise<HTMLImageElement | undefined>((resolve) => {
      const image = new Image();
      const timeout = setTimeout(() => resolve(undefined), 2500);
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        clearTimeout(timeout);
        resolve(image);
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

function drawPortrait(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  if (!image) return;
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  const iw = image.naturalWidth * scale;
  const ih = image.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(image, x + (w - iw) / 2, y + h - ih, iw, ih);
  ctx.restore();
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  opts: { badge: string; title: string; subtitle?: string; footerRight?: string },
): void {
  // Carbon background
  ctx.fillStyle = '#15151e';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Racing-red hero header
  const headerH = 176;
  const grad = ctx.createLinearGradient(0, 0, WIDTH, headerH);
  grad.addColorStop(0, '#e10600');
  grad.addColorStop(1, '#a80400');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WIDTH, headerH);

  // Subtle diagonal F1 speed stripes on the right of the header
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  for (let i = 0; i < 4; i++) {
    const x0 = WIDTH - 360 + i * 95;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + 55, 0);
    ctx.lineTo(x0 - 65, headerH);
    ctx.lineTo(x0 - 120, headerH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Eyebrow badge
  ctx.font = `700 16px ${DISPLAY_FONT}`;
  const badgeText = opts.badge.toUpperCase();
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 24;
  roundRect(ctx, 40, 26, badgeW, 30, 6);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(badgeText, 52, 41);

  // Main title
  ctx.font = `900 44px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fitText(ctx, opts.title.toUpperCase(), WIDTH - 80), 40, 110);

  // Subtitle
  if (opts.subtitle) {
    ctx.font = `600 21px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillText(fitText(ctx, opts.subtitle, WIDTH - 80), 40, 148);
  }

  // Footer
  ctx.strokeStyle = '#2a2a38';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(40, HEIGHT - 48);
  ctx.lineTo(WIDTH - 40, HEIGHT - 48);
  ctx.stroke();

  ctx.fillStyle = '#e10600';
  roundRect(ctx, 40, HEIGHT - 33, 6, 18, 2);
  ctx.fill();

  ctx.font = `800 16px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#f3f3f7';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('GAPLINE', 54, HEIGHT - 24);

  if (opts.footerRight) {
    ctx.font = `600 15px ${BODY_FONT}`;
    ctx.fillStyle = '#8e8e9e';
    ctx.textAlign = 'right';
    ctx.fillText(opts.footerRight, WIDTH - 40, HEIGHT - 24);
    ctx.textAlign = 'left';
  }
}

export async function renderSummaryCard(
  s: SessionSummary & { meta: SessionMeta },
  t: Translate,
  photos?: (car: SessionSummary['result'][number]) => PhotoSources,
): Promise<HTMLCanvasElement> {
  await document.fonts?.ready?.catch(() => undefined);
  const [canvas, ctx] = createCanvas();
  const leaderPhoto = photos && s.result[0] ? await loadPhoto(photos(s.result[0])) : undefined;

  const badge = s.meta.round ? `R${s.meta.round} \u00b7 ${s.meta.year}` : String(s.meta.year);
  const subtitle = [s.meta.circuitName, s.meta.location, s.meta.country].filter(Boolean).join(' \u00b7 ');
  drawFrame(ctx, {
    badge,
    title: `${s.meta.meetingName} \u2013 ${s.meta.sessionName}`,
    subtitle,
    footerRight: s.penaltiesApplied ? t('summary.penaltiesApplied') : undefined,
  });

  // Left panel: Top 10 classification
  const leftX = 40;
  const topY = 200;
  const leftW = 880;
  const panelH = 632;
  fillPanel(ctx, leftX, topY, leftW, panelH);

  ctx.font = `800 18px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(t('summary.result').toUpperCase(), leftX + 24, topY + 38);

  const rows = s.result.slice(0, 10);
  const rowStart = topY + 56;
  const rowH = 56;
  rows.forEach((r, i) => {
    const y = rowStart + i * rowH;
    if (i > 0) {
      ctx.strokeStyle = '#2a2a38';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftX + 20, y);
      ctx.lineTo(leftX + leftW - 20, y);
      ctx.stroke();
    }
    const midY = y + rowH / 2;
    ctx.textBaseline = 'middle';

    // Position
    ctx.font = `800 22px ${DISPLAY_FONT}`;
    ctx.fillStyle = r.retired ? '#7c7c8c' : '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(String(r.position ?? '\u2013'), leftX + 52, midY);

    // Team bar
    ctx.fillStyle = r.color || '#888888';
    roundRect(ctx, leftX + 68, midY - 15, 5, 30, 2);
    ctx.fill();

    // TLA & Name
    ctx.textAlign = 'left';
    ctx.font = `800 21px ${DISPLAY_FONT}`;
    ctx.fillStyle = r.retired ? '#8e8e9e' : '#ffffff';
    ctx.fillText(r.tla, leftX + 86, midY);

    ctx.font = `600 18px ${BODY_FONT}`;
    ctx.fillStyle = '#c8c8d4';
    const nameX = leftX + 152;
    const nameText = r.name && r.name !== r.tla ? fitText(ctx, r.name, 260) : '';
    if (nameText) ctx.fillText(nameText, nameX, midY);

    ctx.font = `600 15px ${BODY_FONT}`;
    ctx.fillStyle = '#8e8e9e';
    const teamX = nameText ? nameX + ctx.measureText(nameText).width + 20 : nameX;
    ctx.fillText(fitText(ctx, r.team, leftX + leftW - 240 - teamX), teamX, midY);

    // Result / Gap / Penalty
    ctx.textAlign = 'right';
    let rightEdge = leftX + leftW - 24;
    if (r.gap) {
      ctx.font = `600 16px ${BODY_FONT}`;
      ctx.fillStyle = '#8e8e9e';
      ctx.fillText(r.gap, rightEdge, midY);
      rightEdge -= ctx.measureText(r.gap).width + 12;
    }
    ctx.font = `700 20px ${DISPLAY_FONT}`;
    ctx.fillStyle = i === 0 && !r.retired ? '#ffffff' : '#e4e4ec';
    ctx.fillText(r.result, rightEdge, midY);
    rightEdge -= ctx.measureText(r.result).width + 10;

    if (r.penaltyMs > 0) {
      const penText = `+${r.penaltyMs / 1000}s`;
      ctx.font = `700 14px ${DISPLAY_FONT}`;
      const pw = ctx.measureText(penText).width + 12;
      roundRect(ctx, rightEdge - pw, midY - 11, pw, 22, 4);
      ctx.fillStyle = '#e10600';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(penText, rightEdge - pw / 2, midY);
    }
    ctx.textAlign = 'left';
  });

  // Right column: Highlights
  const rightX = 944;
  const rightW = 616;
  let curY = topY;

  // 1. Winner / Leader card
  const leader = s.result[0];
  if (leader) {
    const cardH = 164;
    const cGrad = ctx.createLinearGradient(rightX, curY, rightX + rightW, curY + cardH);
    cGrad.addColorStop(0, hexToRgba(leader.color, 0.92));
    cGrad.addColorStop(1, '#1e1e2a');
    fillPanel(ctx, rightX, curY, rightW, cardH, '#1e1e2a', leader.color);
    roundRect(ctx, rightX, curY, rightW, cardH, 16);
    ctx.fillStyle = cGrad;
    ctx.fill();
    drawPortrait(ctx, leaderPhoto, rightX + rightW - 195, curY, 185, cardH);

    ctx.font = `900 96px ${DISPLAY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('P1', rightX + rightW - 20, curY + 132);

    ctx.textAlign = 'left';
    ctx.font = `800 15px ${DISPLAY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillText(
      (s.kind === 'quali' ? t('season.pole') : s.kind === 'race' ? t('season.winner') : 'P1').toUpperCase(),
      rightX + 24,
      curY + 34,
    );

    ctx.font = `900 32px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, leader.name || leader.tla, rightW - 230), rightX + 24, curY + 76);

    ctx.font = `600 18px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillText(fitText(ctx, leader.team, rightW - 230), rightX + 24, curY + 104);

    ctx.font = `800 26px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(leader.result, rightX + 24, curY + 144);
    curY += cardH + 18;
  }

  // 2. Fastest lap card
  if (s.fastest) {
    const cardH = 118;
    fillPanel(ctx, rightX, curY, rightW, cardH);
    ctx.fillStyle = '#b266ff';
    roundRect(ctx, rightX + 20, curY + 20, 5, cardH - 40, 2);
    ctx.fill();

    ctx.font = `800 15px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#b266ff';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(t('summary.fastest').toUpperCase(), rightX + 38, curY + 36);

    ctx.font = `800 24px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, s.fastest.name || s.fastest.tla, 340), rightX + 38, curY + 68);

    ctx.font = `600 16px ${BODY_FONT}`;
    ctx.fillStyle = '#8e8e9e';
    ctx.fillText(s.fastest.team, rightX + 38, curY + 94);

    ctx.textAlign = 'right';
    ctx.font = `900 28px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#b266ff';
    ctx.fillText(s.fastest.time, rightX + rightW - 24, curY + 68);
    if (s.fastest.lap) {
      ctx.font = `600 15px ${BODY_FONT}`;
      ctx.fillStyle = '#8e8e9e';
      ctx.fillText(t('summary.onLap', { lap: s.fastest.lap }), rightX + rightW - 24, curY + 94);
    }
    ctx.textAlign = 'left';
    curY += cardH + 18;
  }

  // 3. Qualifying parts OR Tyre strategies OR Movers
  const remH = topY + panelH - curY;
  if (remH >= 140) {
    if (s.qualiParts?.length) {
      fillPanel(ctx, rightX, curY, rightW, remH);
      ctx.font = `800 17px ${DISPLAY_FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t('results.qualifying').toUpperCase(), rightX + 24, curY + 36);

      const prefix = s.meta.kind === 'sprint-qualifying' ? 'SQ' : 'Q';
      s.qualiParts.forEach((p, idx) => {
        const py = curY + 62 + idx * 78;
        ctx.fillStyle = '#262636';
        roundRect(ctx, rightX + 20, py, rightW - 40, 66, 10);
        ctx.fill();

        ctx.font = `900 22px ${DISPLAY_FONT}`;
        ctx.fillStyle = '#e10600';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${prefix}${p.part}`, rightX + 36, py + 33);

        if (p.fastest) {
          ctx.font = `700 18px ${DISPLAY_FONT}`;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(`${p.fastest.tla}  ${p.fastest.time}`, rightX + 100, py + 24);
        }
        if (p.cutoff && p.firstOut) {
          ctx.font = `600 15px ${BODY_FONT}`;
          ctx.fillStyle = '#8e8e9e';
          ctx.fillText(
            `${t('quali.cutoff')}: P${p.cutoff.position} ${p.cutoff.tla} (${p.cutoff.time}) \u00b7 ${p.firstOut.tla} ${p.firstOut.gap}`,
            rightX + 100,
            py + 46,
          );
        } else if (p.part === 3 && p.fastest) {
          ctx.font = `600 15px ${BODY_FONT}`;
          ctx.fillStyle = '#8e8e9e';
          ctx.fillText(t('season.pole'), rightX + 100, py + 46);
        }
      });
    } else if (s.strategies.length) {
      fillPanel(ctx, rightX, curY, rightW, remH);
      ctx.font = `800 17px ${DISPLAY_FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(t('summary.strategies').toUpperCase(), rightX + 24, curY + 36);

      const stratRows = s.strategies.slice(0, 7);
      const maxLaps = Math.max(1, ...s.strategies.map((y) => y.stints.reduce((a, b) => a + b.laps, 0)));
      stratRows.forEach((st, idx) => {
        const sy = curY + 56 + idx * 36;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = st.color || '#888888';
        roundRect(ctx, rightX + 24, sy, 4, 22, 2);
        ctx.fill();

        ctx.font = `700 16px ${DISPLAY_FONT}`;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(st.tla, rightX + 36, sy + 11);

        let barX = rightX + 96;
        const totalBarW = rightW - 120;
        st.stints.forEach((seg) => {
          const w = Math.max(8, (seg.laps / maxLaps) * totalBarW - 2);
          roundRect(ctx, barX, sy + 1, w, 20, 4);
          ctx.fillStyle = compoundColor(seg.compound);
          ctx.fill();
          if (w >= 22) {
            ctx.font = `800 13px ${DISPLAY_FONT}`;
            ctx.fillStyle = '#15151e';
            ctx.textAlign = 'center';
            ctx.fillText(compoundLetter(seg.compound), barX + w / 2, sy + 11);
            ctx.textAlign = 'left';
          }
          barX += w + 2;
        });
      });
    }
  }

  return canvas;
}

export async function renderStandingsCard(opts: {
  year: number;
  round?: number;
  by: StandingsBy;
  rows: StandingRow[];
  t: Translate;
  photos?: (row: StandingRow) => PhotoSources;
}): Promise<HTMLCanvasElement> {
  await document.fonts?.ready?.catch(() => undefined);
  const { year, round, by, rows, t, photos } = opts;
  const [canvas, ctx] = createCanvas();
  const podiumPhotos = await Promise.all(rows.slice(0, 3).map((row) => loadPhoto(photos?.(row) ?? [])));

  const subtitle = round ? t('standings.afterRound', { round }) : undefined;
  drawFrame(ctx, {
    badge: String(year),
    title: `${t('standings.title')} \u2013 ${by === 'driver' ? t('standings.drivers') : t('standings.constructors')}`,
    subtitle,
  });

  const leader = rows[0]?.points ?? 0;
  const topY = 200;

  // Top 3 podium cards
  const cardW = 496;
  const cardH = 210;
  const gapX = 16;
  rows.slice(0, 3).forEach((r, i) => {
    const x = 40 + i * (cardW + gapX);
    const color = r.color ?? '#e10600';
    const grad = ctx.createLinearGradient(x, topY, x + cardW, topY + cardH);
    grad.addColorStop(0, hexToRgba(color, 0.9));
    grad.addColorStop(1, '#1e1e2a');
    fillPanel(ctx, x, topY, cardW, cardH, '#1e1e2a', color);
    roundRect(ctx, x, topY, cardW, cardH, 16);
    ctx.fillStyle = grad;
    ctx.fill();
    drawPortrait(ctx, podiumPhotos[i], x + cardW - 176, topY + 8, 168, cardH - 8);

    ctx.font = `900 100px ${DISPLAY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`P${r.position ?? i + 1}`, x + cardW - 18, topY + 150);

    ctx.textAlign = 'left';
    ctx.font = `900 28px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, r.name, cardW - 210), x + 24, topY + 52);

    if (r.team) {
      ctx.font = `600 18px ${BODY_FONT}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.fillText(fitText(ctx, r.team, cardW - 210), x + 24, topY + 82);
    }

    ctx.font = `900 40px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${r.points}`, x + 24, topY + 156);
    const ptsW = ctx.measureText(`${r.points}`).width;
    ctx.font = `700 18px ${DISPLAY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillText(t('home.pts').toUpperCase(), x + 32 + ptsW, topY + 156);

    const diff = leader - r.points;
    if (diff > 0) {
      ctx.font = `600 16px ${BODY_FONT}`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.fillText(`\u2212${diff} ${t('home.pts')}`, x + 24, topY + 186);
    }
  });

  // Remaining rows (P4–P11) in two columns
  const rest = rows.slice(3, 11);
  if (rest.length) {
    const listY = topY + cardH + 22;
    const listH = 400;
    fillPanel(ctx, 40, listY, WIDTH - 80, listH);

    const colW = (WIDTH - 80) / 2;
    rest.forEach((r, idx) => {
      const col = idx < 4 ? 0 : 1;
      const rowIdx = idx % 4;
      const rx = 40 + col * colW;
      const ry = listY + 16 + rowIdx * 92;
      const midY = ry + 42;

      if (rowIdx > 0) {
        ctx.strokeStyle = '#2a2a38';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rx + 20, ry);
        ctx.lineTo(rx + colW - 20, ry);
        ctx.stroke();
      }

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.font = `800 24px ${DISPLAY_FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(r.positionText || String(r.position ?? idx + 4), rx + 54, midY);

      ctx.fillStyle = r.color ?? '#888888';
      roundRect(ctx, rx + 70, midY - 18, 5, 36, 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.font = `800 22px ${DISPLAY_FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fitText(ctx, r.name, 340), rx + 88, r.team ? midY - 10 : midY);

      if (r.team) {
        ctx.font = `600 16px ${BODY_FONT}`;
        ctx.fillStyle = '#8e8e9e';
        ctx.fillText(fitText(ctx, r.team, 340), rx + 88, midY + 15);
      }

      ctx.textAlign = 'right';
      ctx.font = `800 24px ${DISPLAY_FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${r.points} ${t('home.pts')}`, rx + colW - 28, midY - 8);

      const diff = leader - r.points;
      if (diff > 0) {
        ctx.font = `600 15px ${BODY_FONT}`;
        ctx.fillStyle = '#8e8e9e';
        ctx.fillText(`\u2212${diff}`, rx + colW - 28, midY + 16);
      }
      ctx.textAlign = 'left';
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
  await document.fonts?.ready?.catch(() => undefined);
  const { season, a, b, t, photos } = opts;
  const [canvas, ctx] = createCanvas();
  const [photoA, photoB] = await Promise.all([loadPhoto(photos?.(a) ?? []), loadPhoto(photos?.(b) ?? [])]);

  const names = new Map(season.drivers.map((d) => [d.id, d]));
  const teams = new Map(season.teams.map((tm) => [tm.id, tm.name]));
  const da = names.get(a);
  const db = names.get(b);
  if (!da || !db) return canvas;

  const ca = da.color ?? '#e10600';
  const cb = db.color && db.color !== da.color ? db.color : '#8a8f98';
  const c = compareDrivers(season, a, b);

  drawFrame(ctx, {
    badge: String(season.year),
    title: `${da.name} vs ${db.name}`,
    subtitle: `${t('driverCompare.title')} \u00b7 ${t('driverCompare.weekends', { count: c.h2h.weekends })}`,
  });

  const topY = 200;
  const halfW = (WIDTH - 96) / 2;
  const bannerH = 176;

  // Driver A & Driver B cards
  (
    [
      { d: da, stat: c.a, color: ca, x: 40, align: 'left' as const, photo: photoA },
      { d: db, stat: c.b, color: cb, x: 40 + halfW + 16, align: 'right' as const, photo: photoB },
    ] as const
  ).forEach(({ d, stat, color, x, align, photo }) => {
    const grad = ctx.createLinearGradient(
      align === 'left' ? x : x + halfW,
      topY,
      align === 'left' ? x + halfW : x,
      topY + bannerH,
    );
    grad.addColorStop(0, hexToRgba(color, 0.9));
    grad.addColorStop(1, '#1e1e2a');
    fillPanel(ctx, x, topY, halfW, bannerH, '#1e1e2a', color);
    roundRect(ctx, x, topY, halfW, bannerH, 16);
    ctx.fillStyle = grad;
    ctx.fill();
    drawPortrait(ctx, photo, align === 'left' ? x + halfW - 180 : x + 12, topY + 5, 168, bannerH - 5);

    const textX = align === 'left' ? x + 28 : x + halfW - 28;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';

    ctx.font = `900 32px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(fitText(ctx, d.name, halfW - 220), textX, topY + 52);

    ctx.font = `600 18px ${BODY_FONT}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    const teamLabel = [teams.get(d.team) ?? d.team, d.number ? `#${d.number}` : '']
      .filter(Boolean)
      .join(' \u00b7 ');
    ctx.fillText(fitText(ctx, teamLabel, halfW - 220), textX, topY + 84);

    ctx.font = `900 44px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${stat.points} ${t('home.pts')}`, textX, topY + 148);
  });

  // Head-to-head duel bars
  const duelY = topY + bannerH + 18;
  const duelH = 148;
  fillPanel(ctx, 40, duelY, WIDTH - 80, duelH);

  const duels: { label: string; va: number; vb: number }[] = [
    { label: t('profile.h2hRace'), va: c.h2h.race[0], vb: c.h2h.race[1] },
    { label: t('driverCompare.h2hQuali'), va: c.quali[0], vb: c.quali[1] },
    { label: t('profile.h2hPoints'), va: c.h2h.points[0], vb: c.h2h.points[1] },
  ];
  const duelW = (WIDTH - 80) / 3;
  duels.forEach((d, idx) => {
    const dx = 40 + idx * duelW;
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 16px ${BODY_FONT}`;
    ctx.fillStyle = '#c8c8d4';
    ctx.textAlign = 'center';
    ctx.fillText(d.label, dx + duelW / 2, duelY + 42);

    ctx.font = `900 28px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(String(d.va), dx + 28, duelY + 86);
    ctx.textAlign = 'right';
    ctx.fillText(String(d.vb), dx + duelW - 28, duelY + 86);

    const barX = dx + 28;
    const barW = duelW - 56;
    const barY = duelY + 104;
    const total = Math.max(1, d.va + d.vb);
    const wa = (d.va / total) * barW;
    roundRect(ctx, barX, barY, barW, 14, 7);
    ctx.fillStyle = cb;
    ctx.fill();
    if (wa > 0) {
      roundRect(ctx, barX, barY, wa, 14, 7);
      ctx.fillStyle = ca;
      ctx.fill();
    }
  });

  // Season figures grid (2 rows x 4 columns)
  const gridY = duelY + duelH + 18;
  const gridH = 272;
  fillPanel(ctx, 40, gridY, WIDTH - 80, gridH);

  const cellW = (WIDTH - 80) / 4;
  const cellH = gridH / 2;
  COMPARE_STATS.forEach((row, idx) => {
    const col = idx % 4;
    const r = Math.floor(idx / 4);
    const cx = 40 + col * cellW;
    const cy = gridY + r * cellH;

    if (col > 0) {
      ctx.strokeStyle = '#2a2a38';
      ctx.beginPath();
      ctx.moveTo(cx, cy + 16);
      ctx.lineTo(cx, cy + cellH - 16);
      ctx.stroke();
    }
    if (r > 0) {
      ctx.strokeStyle = '#2a2a38';
      ctx.beginPath();
      ctx.moveTo(cx + 16, cy);
      ctx.lineTo(cx + cellW - 16, cy);
      ctx.stroke();
    }

    const va = c.a[row.key] as number | undefined;
    const vb = c.b[row.key] as number | undefined;
    const fmt = (v: number | undefined) =>
      v === undefined ? '\u2013' : row.decimals ? v.toFixed(row.decimals) : String(v);
    const aWins = va !== undefined && vb !== undefined && va !== vb && (row.lower ? va < vb : va > vb);
    const bWins = va !== undefined && vb !== undefined && va !== vb && (row.lower ? vb < va : vb > va);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 16px ${BODY_FONT}`;
    ctx.fillStyle = '#8e8e9e';
    ctx.fillText(t(`driverCompare.stat.${row.key}`), cx + cellW / 2, cy + 44);

    ctx.font = `900 32px ${DISPLAY_FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = aWins ? '#ffffff' : '#7c7c8c';
    ctx.fillText(fmt(va), cx + 36, cy + 96);

    ctx.textAlign = 'right';
    ctx.fillStyle = bWins ? '#ffffff' : '#7c7c8c';
    ctx.fillText(fmt(vb), cx + cellW - 36, cy + 96);
  });

  ctx.textAlign = 'left';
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
