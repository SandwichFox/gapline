// Retakes the screenshots in docs/screenshots from the end-to-end tests' demo server, after a
// design change. Run `pnpm build` first, then `pnpm screenshots`, or name some: `pnpm screenshots
// dashboard overlay`. Not retaken: game.webp, whose real Zandvoort map comes from a session of the
// game (the demo's cars drive an oval), and game-setup.webp.
/* global document, window, Image -- used in code that runs in the page */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'docs/screenshots');
const port = 3310;
const base = `http://127.0.0.1:${port}`;
const only = process.argv.slice(2);

const server = spawn(process.execPath, [path.join(root, 'e2e/serve.mjs'), String(port)], {
  stdio: 'ignore',
  detached: true,
});
try {
  for (let i = 0; ; i++) {
    if (
      await fetch(`${base}/api/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 200) throw new Error('the demo server did not start');
    await new Promise((r) => setTimeout(r, 300));
  }
  const browser = await chromium.launch();

  /**
   * One screenshot, as WebP: the settings and layout it opens with, then what `go` does. When `go`
   * returns a PNG (an exported card), that image is converted instead of the page.
   */
  async function shot(
    name,
    { viewport = { width: 1440, height: 900 }, scale = 1, settings = {}, preset, size, go },
  ) {
    if (only.length && !only.includes(name)) return;
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: scale,
      colorScheme: 'dark',
      locale: 'en-GB',
      timezoneId: 'Europe/Berlin',
    });
    await context.addInitScript(
      ([s, l]) => {
        if (sessionStorage.getItem('seeded')) return;
        localStorage.setItem('gapline.settings', s);
        if (l) localStorage.setItem('gapline.layout', l);
        sessionStorage.setItem('seeded', '1');
      },
      [
        JSON.stringify({ state: { language: 'en', openOn: 'live', ...settings }, version: 3 }),
        preset ? JSON.stringify({ state: { preset }, version: 1 }) : null,
      ],
    );
    const page = await context.newPage();
    const exported = await go(page);
    let png;
    if (exported) png = exported.toString('base64');
    else {
      await page.mouse.move(0, viewport.height - 1);
      await page.waitForTimeout(800);
      png = (await page.screenshot()).toString('base64');
    }
    // Chromium encodes the WebP, scaled to `size` where given.
    const webp = await page.evaluate(
      async ([png, size]) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const [w, h] = size ?? [img.width, img.height];
        const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const g = canvas.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, w, h);
        return canvas.toDataURL('image/webp', 0.82).split(',')[1];
      },
      [png, size],
    );
    await fs.writeFile(path.join(out, `${name}.webp`), Buffer.from(webp, 'base64'));
    console.log(`docs/screenshots/${name}.webp`);
    await context.close();
  }

  /** Live, once the simulated race has reached a lap. */
  const live = async (page, lap) => {
    await page.goto(`${base}/`);
    await page.getByTestId('tower-row').first().waitFor();
    await page.waitForFunction(
      (lap) => {
        const text = document.querySelector('[data-testid="lap-counter"]')?.textContent ?? '';
        return Number(text.match(/(\d+)\s*\//)?.[1] ?? 0) >= lap;
      },
      lap,
      { timeout: 240_000 },
    );
  };

  await shot('dashboard', { go: (p) => live(p, 12) });
  await shot('strategy', { preset: 'strategy', go: (p) => live(p, 13) });
  await shot('phone', { viewport: { width: 390, height: 520 }, scale: 2, go: (p) => live(p, 14) });
  await shot('light', {
    settings: { theme: 'light' },
    go: async (p) => {
      await p.goto(`${base}/home`);
      await p.waitForLoadState('networkidle');
    },
  });
  await shot('analysis', {
    go: async (p) => {
      await p.goto(`${base}/analysis/laps`);
      await p.getByText('Lap time evolution').first().waitFor({ timeout: 30_000 });
      // Down to the charts: lap evolution, consistency and the fastest laps.
      await p.evaluate(() => window.scrollTo(0, 545));
      await p.waitForTimeout(1500);
    },
  });
  // At 1080p, as in OBS, on a backdrop standing in for the broadcast.
  await shot('overlay', {
    viewport: { width: 1920, height: 1080 },
    size: [1440, 810],
    go: async (p) => {
      await p.goto(
        `${base}/overlay?replay=demo-race&lap=12&after=75&pause=1&look=f1tv&w=leaderboard:tl,lap:bc&car=BRE,KOV,HAL`,
      );
      await p.addStyleTag({
        content:
          'html,body{background:radial-gradient(circle at 28% 22%,#3a4a63,#1b2230 55%,#141821) !important}',
      });
      await p.waitForTimeout(4000);
    },
  });
  // A replay playing, with the leader's speed, throttle, brake, RPM and gear on the gauge.
  await shot('telemetry', {
    go: async (p) => {
      await p.goto(`${base}/replays/demo-race?lap=12`);
      await p.getByTestId('tower-row').first().waitFor();
      await p.getByTestId('play-toggle').click();
      await p.getByTestId('tower-row').filter({ hasText: 'RIV' }).click();
      await p.keyboard.press('Escape');
      // The row of charts, telemetry, weather and team radio at the top.
      await p.evaluate(() => {
        const panel = document.querySelector('[data-testid="panel-telemetry"]');
        window.scrollTo(0, panel.getBoundingClientRect().top + window.scrollY - 20);
      });
      await p.waitForFunction(
        () => !/–/.test(document.querySelector('[data-testid="telemetry-speed"]')?.textContent ?? '–'),
        null,
        { timeout: 30_000 },
      );
      await p.waitForTimeout(1500);
    },
  });
  await shot('qualifying', {
    go: async (p) => {
      await p.goto(`${base}/analysis/laps?year=2026&session=demo-quali`);
      const progression = p.getByTestId('quali-progression');
      await progression.waitFor({ timeout: 30_000 });
      // From the session's header down to the progression table.
      await p.evaluate(() => {
        const header = document.querySelector('[data-testid="analysis-header"]');
        window.scrollTo(0, header.getBoundingClientRect().top + window.scrollY - 20);
      });
      await p.waitForTimeout(1500);
    },
  });
  // The race summary's 16:9 PNG card, as exported.
  await shot('share-card', {
    size: [1440, 810],
    go: async (p) => {
      await p.goto(`${base}/summary/demo-race`);
      const [download] = await Promise.all([
        p.waitForEvent('download', { timeout: 60_000 }),
        p.getByTestId('share-card').click({ timeout: 30_000 }),
      ]);
      return fs.readFile(await download.path());
    },
  });
  await browser.close();
} finally {
  process.kill(-server.pid);
}
