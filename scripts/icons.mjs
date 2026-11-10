// Draws Gapline's icons from its mark (apps/web/src/components/ui/Mark.tsx): the favicon, the app's
// icons for home screens, the notifications' badge, and the browser extension's. Run `pnpm icons`
// after changing the mark; `pnpm icons badge` draws only the files whose name has "badge" in it.

import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const mark = readFileSync('apps/web/src/components/ui/Mark.tsx', 'utf8');
const constant = (name) => mark.match(new RegExp(`${name} =\\s*'([^']+)'`))[1];
const [, , vw, vh] = constant('MARK_VIEWBOX').split(' ').map(Number);
const PATH = constant('MARK_PATH');
const TRANSFORM = constant('MARK_TRANSFORM');

const CARBON = '#15151e';
const RED = '#e10600';

/**
 * The mark in red on carbon black, `width` of the square wide; with rounded corners (`radius`, a
 * share of the side) where the platform doesn't round icons itself.
 */
function icon({ width, radius = 0 }) {
  const w = 32 * width;
  const h = (w * vh) / vw;
  const s = w / vw;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<rect width="32" height="32" rx="${+(32 * radius).toFixed(2)}" fill="${CARBON}"/>` +
    `<g transform="translate(${+((32 - w) / 2).toFixed(2)} ${+((32 - h) / 2).toFixed(2)}) scale(${+s.toFixed(4)})">` +
    `<path d="${PATH}" transform="${TRANSFORM}" fill="${RED}" fill-rule="evenodd"/></g></svg>`
  );
}

/**
 * The notifications' badge: Android draws it in the status bar from its shape alone, so it is the
 * mark in white on nothing (a coloured or opaque icon there shows as a white square).
 */
function badge({ width }) {
  const w = 32 * width;
  const h = (w * vh) / vw;
  const s = w / vw;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<g transform="translate(${+((32 - w) / 2).toFixed(2)} ${+((32 - h) / 2).toFixed(2)}) scale(${+s.toFixed(4)})">` +
    `<path d="${PATH}" transform="${TRANSFORM}" fill="#fff" fill-rule="evenodd"/></g></svg>`
  );
}

const rounded = icon({ width: 0.76, radius: 0.22 });
const PNGS = [
  // Browsers and Android round nothing themselves.
  ['apps/web/public/icon-192.png', 192, rounded],
  ['apps/web/public/icon-512.png', 512, rounded],
  // iOS rounds the corners; Android's maskable icons are cropped to a circle at most 80 % wide.
  ['apps/web/public/apple-touch-icon.png', 180, icon({ width: 0.66 })],
  ['apps/web/public/icon-maskable-512.png', 512, icon({ width: 0.6 })],
  // The notifications' badge, at the size Android asks for (24 dp at 4x).
  ['apps/web/public/badge-96.png', 96, badge({ width: 0.9 })],
  // The extension's toolbar icon: the mark as large as it goes at 16 px.
  ['apps/extension/static/icons/16.png', 16, icon({ width: 0.92, radius: 0.16 })],
  ['apps/extension/static/icons/32.png', 32, icon({ width: 0.84, radius: 0.2 })],
  ['apps/extension/static/icons/48.png', 48, rounded],
  ['apps/extension/static/icons/128.png', 128, rounded],
];

const only = process.argv[2];
if (!only) writeFileSync('apps/web/public/favicon.svg', `${icon({ width: 0.84, radius: 0.2 })}\n`);
const browser = await chromium.launch();
const page = await browser.newPage();
const drawn = PNGS.filter(([file]) => !only || file.includes(only));
for (const [file, size, svg] of drawn) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.screenshot({ path: file, omitBackground: true });
}
await browser.close();
console.log(only ? `${drawn.length} icons drawn` : `favicon.svg and ${drawn.length} icons drawn`);
