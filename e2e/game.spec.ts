import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// F1 25 game mode: the server hears the game's UDP telemetry (here a made-up race, sent the way the
// game sends it) and the dashboard shows the session the player drives.

const DEMO = path.resolve(import.meta.dirname, '..', 'apps', 'server', 'dist', 'cli', 'game-demo.js');

// The setup card only shows until the first game session, so the relay comes first.
test.describe.configure({ mode: 'serial' });

test('the relay script for a server the game cannot reach, for the admin', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('source-game').click();
  const relay = page.getByTestId('game-relay');
  await expect(relay).toContainText('right-click the file');
  // Nothing says the UDP port is closed yet: the game's own settings come first.
  await expect(page.getByTestId('game-port')).toHaveAttribute('data-state', 'waiting');
  await expect(page.getByTestId('port-advice')).toHaveCount(0);
  await expect(relay).not.toHaveAttribute('data-recommended');
  await relay.getByLabel('Admin token').fill('wrong');
  await relay.getByTestId('relay-download').click();
  await expect(relay.getByRole('status')).toHaveText('That admin token is not right.');

  await relay.getByLabel('Admin token').fill('e2e-admin');
  const download = page.waitForEvent('download');
  await relay.getByTestId('relay-download').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('gapline-relay.ps1');
  const script = await fs.readFile((await file.path())!, 'utf8');
  expect(script).toMatch(/\$Server = 'ws:\/\/localhost:\d+\/ws\/game'/);
  expect(script).toMatch(/\$Key = '[\w-]{24}'/);
});

test('offers the relay script when the UDP port is closed', async ({ page, request }) => {
  const status = (await (await request.get('/api/game/status')).json()) as Record<string, unknown>;
  await page.route('/api/game/status', (route) =>
    route.fulfill({ json: { ...status, listening: false, error: 'Error: bind EADDRINUSE 0.0.0.0:20777' } }),
  );
  await page.goto('/');
  await page.getByTestId('source-game').click();
  await expect(page.getByTestId('game-port')).toHaveAttribute('data-state', 'closed');
  const advice = page.getByTestId('port-advice');
  await expect(advice).toContainText('EADDRINUSE');
  // The relay comes first, recommended, and the advice leads to it.
  const relay = page.getByTestId('game-relay');
  await expect(relay).toHaveAttribute('data-recommended');
  await expect(page.locator('[data-testid="game-relay"] + [data-testid="game-direct"]')).toHaveCount(1);
  await advice.getByTestId('port-advice-relay').click();
  await expect(relay.getByTestId('relay-download')).toBeInViewport();
});

test('the game race on the dashboard, in an overlay, and as a replay', async ({ page, browser, request }) => {
  test.setTimeout(150_000);
  const { port } = (await (await request.get('/api/game/status')).json()) as { port: number };

  await page.goto('/');
  await page.getByTestId('source-game').click();
  const setup = page.getByTestId('game-setup');
  await expect(setup).toBeVisible();
  await expect(setup.getByTestId('game-addresses')).toContainText('127.0.0.1');
  await expect(setup).toContainText(String(port));
  await expect(page.getByTestId('game-receiving')).toHaveAttribute('data-state', 'waiting');

  // The game starts its session.
  const demo = spawn(process.execPath, [DEMO, `127.0.0.1:${port}`, '--laps', '4', '--lap-ms', '5000'], {
    stdio: 'ignore',
  });
  const over = new Promise((resolve) => demo.on('exit', resolve));
  try {
    await expect(page.getByTestId('tower-row')).toHaveCount(10, { timeout: 20_000 });
    await expect(page.getByTestId('game-badge')).toHaveText('F1 25');
    await expect(page.getByTestId('session-header')).toContainText('Dutch Grand Prix');
    // Nothing to line up with a TV broadcast or to catch up on: the player is driving it.
    await expect(page.getByTestId('sync-button')).toHaveCount(0);
    await expect(page.getByTestId('catch-up')).toHaveCount(0);

    // The player's car: marked, selected, and its car status on the game layout.
    const you = page.locator('[data-testid="tower-row"][data-player]');
    await expect(you).toHaveAttribute('data-driver', 'RIV');
    await expect(you.getByTestId('you-badge')).toBeVisible();
    await expect(you).toHaveAttribute('aria-selected', 'true');
    const status = page.getByTestId('car-status');
    await expect(status).toContainText('RIV');
    await expect(status.getByTestId('fuel')).toContainText('kg');
    await expect(status.getByTestId('ers')).toContainText('%');
    await expect(status.getByTestId('tyres')).toContainText('C3');

    // The map, once the cars have driven most of a lap.
    await expect(page.getByTestId('track-map')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('lap-counter')).toContainText('/ 4');

    // A stream overlay following this dashboard shows the game, the player on the board.
    const key = await page.evaluate(
      () => JSON.parse(localStorage.getItem('gapline.settings')!).state.overlayKey as string,
    );
    const obs = await browser.newContext({ viewport: { width: 400, height: 500 } });
    const overlay = await obs.newPage();
    await overlay.goto(`/overlay/leaderboard?key=${key}&rows=5`);
    await expect(overlay.getByTestId('ov-row')).toHaveCount(5);
    await expect(overlay.locator('[data-testid="ov-row"][data-player]')).toContainText('RIV');
    await obs.close();

    // Race control in F1's words.
    await expect(page.getByTestId('rc-message').filter({ hasText: '5 SECOND TIME PENALTY' })).toHaveCount(1, {
      timeout: 40_000,
    });
  } finally {
    await over;
  }

  // The race is over: it is a replay now.
  await page.goto('/replays');
  const sessions = page.getByTestId('game-sessions');
  await expect(sessions).toContainText('Dutch Grand Prix · Race');
  await sessions.getByTestId('game-session-link').first().click();
  await expect(page).toHaveURL(/\/replays\/game-[0-9a-f]{16}/);
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page.getByTestId('game-badge')).toBeVisible();

  // The progress page lists the recorded race with the player's best lap.
  await page.getByRole('link', { name: 'F1 25', exact: true }).first().click();
  await expect(page).toHaveURL(/\/f1-25/);
  const progress = page.getByTestId('game-progress');
  // The race that has just ended is left out while the game still sends: ask again until it is in.
  await expect(async () => {
    await page.reload();
    await expect(progress.getByTestId('game-progress-row')).toHaveCount(1, { timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  await expect(progress.getByTestId('game-progress-row')).toContainText('Race');
  await expect(progress.getByTestId('game-progress-pb')).toContainText(/\d\.\d{3}/);
  await expect(progress.getByTestId('game-progress-table')).toContainText('★');

  // The setup the demo race was driven with.
  const setups = progress.getByTestId('game-setup-table');
  await expect(setups.getByTestId('game-setup-row')).toHaveCount(12);
  await expect(setups).toContainText('25 / 30');
  await expect(setups).toContainText('22.5 / 22.5');
});
