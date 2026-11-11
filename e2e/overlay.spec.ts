import { expect, test, type Page } from '@playwright/test';
import { DEMO_QUALI_FOCUS, VAL_LAST_LAP } from '../apps/server/src/cli/demo-sessions';

// Stream overlays for OBS: transparent pages that follow the streamer's dashboard.

/** The alpha of a pixel of the page's screenshot without a default background. */
async function alphaAt(page: Page, x: number, y: number) {
  const png = (await page.screenshot({ omitBackground: true })).toString('base64');
  return page.evaluate(
    async ([data, px, py]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(Number(px), Number(py), 1, 1).data[3];
    },
    [png, x, y] as const,
  );
}

const lapOf = async (page: Page, testId: string) =>
  Number((await page.getByTestId(testId).textContent())!.match(/\d+/)![0]);

test('a widget is a see-through page without the app around it', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 500 });
  await page.goto('/overlay/leaderboard?replay=demo-race&lap=10');
  const board = page.getByTestId('ov-leaderboard');
  await expect(board.getByTestId('ov-row')).toHaveCount(10);
  await expect(board).toContainText('Leader');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  // The board is drawn; the rest of the page lets the stream through.
  expect(await alphaAt(page, 395, 495)).toBe(0);
  // The broadcast panels let a little of the stream through too.
  expect(await alphaAt(page, 40, 60)).toBeGreaterThan(200);

  await page.goto('/overlay/leaderboard?replay=demo-race&lap=10&rows=3&tyres=0&lang=de');
  await expect(board.getByTestId('ov-row')).toHaveCount(3);
  await expect(board).toContainText('Führend');
  await expect(board.locator('.ov-tyre')).toHaveCount(0);
});

test('the overlay follows the dashboard: its replay, pauses and jumps', async ({ page, browser }) => {
  await page.goto('/replays/demo-race?lap=5');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page.getByTestId('replay-lap')).toContainText('5');
  const key = await page.evaluate(
    () => JSON.parse(localStorage.getItem('gapline.settings')!).state.overlayKey as string,
  );
  expect(key).toMatch(/^[A-Za-z0-9_-]{24}$/);

  // OBS is a browser of its own: nothing shared but the key in the URL.
  const obs = await browser.newContext({ viewport: { width: 980, height: 120 } });
  const overlay = await obs.newPage();
  await overlay.goto(`/overlay/session?key=${key}`);
  await expect(overlay.getByTestId('ov-session')).toContainText('Demo Grand Prix');
  await expect.poll(() => lapOf(overlay, 'ov-progress')).toBe(await lapOf(page, 'lap-counter'));

  await page.getByTestId('play-toggle').click();
  // One lap at a time: each jump starts from where the last one landed.
  for (const next of [6, 7]) {
    await page.getByRole('button', { name: 'Next lap' }).click();
    await expect(page.getByTestId('replay-lap')).toContainText(new RegExp(`\\b${next}\\b`));
  }
  // The overlay reads the same lap counter as the dashboard's header.
  await expect
    .poll(async () => (await lapOf(overlay, 'ov-progress')) - (await lapOf(page, 'lap-counter')))
    .toBe(0);
  // Paused with the dashboard.
  const clock = await overlay.getByTestId('ov-progress').textContent();
  await overlay.waitForTimeout(2500);
  await expect(overlay.getByTestId('ov-progress')).toHaveText(clock!);
  await obs.close();
});

test('race control messages come and go with the playback', async ({ page }) => {
  await page.goto('/overlay/messages?replay=demo-race&lap=10&secs=4');
  const clear = page.getByTestId('ov-rc').filter({ hasText: 'TRACK CLEAR' });
  await expect(clear).toBeVisible();
  await expect(clear).toHaveCount(0, { timeout: 15_000 });

  // In German, as the race control panel translates them (the incident is noted 10 s into lap 15).
  await page.goto('/overlay/messages?replay=demo-race&lap=15&secs=60&lang=de');
  await expect(page.getByTestId('ov-rc').filter({ hasText: 'Kollision' })).toContainText(
    'Verursachen einer Kollision',
    { timeout: 25_000 },
  );
});

test('the full-screen overlay puts the widgets where they were placed', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/overlay?replay=demo-race&lap=8&w=leaderboard:tr,session:bc');
  const board = (await page.getByTestId('ov-slot-tr').getByTestId('ov-leaderboard').boundingBox())!;
  expect(1920 - (board.x + board.width)).toBeLessThan(60);
  expect(board.y).toBeLessThan(60);
  const bar = (await page.getByTestId('ov-slot-bc').getByTestId('ov-session').boundingBox())!;
  expect(Math.abs(bar.x + bar.width / 2 - 960)).toBeLessThan(2);
  expect(1080 - (bar.y + bar.height)).toBeLessThan(60);
  await expect(page.getByTestId('ov-map')).toHaveCount(0);
});

test('nine spots, a size for each widget, and the distance from the edge', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const board = page.getByTestId('ov-leaderboard');
  await page.goto('/overlay?replay=demo-race&lap=8&w=leaderboard:ml,map:mc');
  await expect(board.getByTestId('ov-row')).toHaveCount(10);
  const plain = (await board.boundingBox())!;

  await page.goto('/overlay?replay=demo-race&lap=8&w=leaderboard:ml:1.25,map:mc&edge=16');
  await expect(page.getByTestId('ov-slot-ml').getByTestId('ov-row')).toHaveCount(10);
  const big = (await board.boundingBox())!;
  expect(big.x).toBeCloseTo(16, 0);
  expect(Math.abs(big.y + big.height / 2 - 540)).toBeLessThan(2);
  expect(big.width / plain.width).toBeCloseTo(1.25, 2);
  const map = (await page.getByTestId('ov-slot-mc').getByTestId('ov-map').boundingBox())!;
  expect(Math.abs(map.x + map.width / 2 - 960)).toBeLessThan(2);
  expect(Math.abs(map.y + map.height / 2 - 540)).toBeLessThan(2);
});

test('the overlay manager: presets, each widget placed and set up, the look they share', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/stream');
  const presets = page.getByTestId('presets');
  const fullUrl = page.getByTestId('overlay-card-full').getByTestId('overlay-url');
  // A preset lays the full screen out at once; on a shared spot the widget that matters most shows.
  await presets.getByRole('radio', { name: 'Race' }).click();
  await expect(fullUrl).toHaveValue(
    /&w=leaderboard:tl,session:tc,messages:bc,map:br,battle:tr,results:mc,pits:tr,grid:mc&auto=1$/,
  );
  await expect(presets.getByRole('radio', { name: 'Race' })).toHaveAttribute('aria-checked', 'true');
  await presets.getByRole('radio', { name: 'Minimal' }).click();
  await expect(fullUrl).toHaveValue(/&w=leaderboard:tl,session:tc$/);

  // The leaderboard: ten cars, and its own URL to copy.
  const inspector = page.getByTestId('widget-inspector');
  await page.getByTestId('widget-leaderboard').click();
  await expect(inspector).toHaveAttribute('data-widget', 'leaderboard');
  await inspector.getByRole('combobox', { name: 'Cars' }).selectOption('10');
  const url = inspector.getByTestId('overlay-url');
  await expect(url).toHaveValue(/\/overlay\/leaderboard\?key=[\w-]{24}&rows=10$/);
  await inspector.getByRole('button', { name: 'Copy' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await url.inputValue());
  await expect(inspector.getByRole('button', { name: 'Copied' })).toBeVisible();

  // Placed by hand: the leaderboard on the middle left and larger, the map added, closer to the edge.
  await page.getByTestId('layout-leaderboard').getByRole('radio', { name: 'Middle left' }).click();
  await inspector.getByRole('slider', { name: 'Leaderboard size' }).fill('125');
  await page.getByTestId('widget-map').click();
  await page.getByTestId('layout-map').getByRole('radio', { name: 'Bottom right' }).click();
  await page.getByTestId('look').getByRole('slider', { name: 'Distance from the edge' }).fill('16');
  await expect(fullUrl).toHaveValue(/&w=leaderboard:ml:1.25,session:tc,map:br&edge=16$/);
  // No preset any more; the tiles say where each widget is.
  await expect(presets.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByTestId('widget-map')).toContainText('Bottom right');
  await expect(page.getByTestId('widget-lap')).toContainText('Off');
  // Two previews: the full screen and the widget's own. They show an example from the demo race,
  // held still where each widget has something to show; or what the dashboard plays.
  const previews = page.getByTestId('overlay-preview');
  await expect(previews).toHaveCount(2);
  await expect(previews.first()).toHaveAttribute(
    'src',
    /^\/overlay\?replay=demo-race&lap=10&after=30&pause=1&/,
  );
  await page.getByTestId('widget-results').click();
  await expect(previews.nth(1)).toHaveAttribute(
    'src',
    /^\/overlay\/results\?replay=demo-race&at=end&pause=1/,
  );
  await expect(
    page.frameLocator('[data-testid=overlay-preview] >> nth=1').getByTestId('ov-results'),
  ).toBeVisible();
  // Over the stand-in video, not a white backdrop, whatever the page's scheme.
  await expect(previews.first()).toHaveCSS('color-scheme', 'light');
  await page.getByTestId('preview-source').getByRole('radio', { name: 'Live' }).click();
  await expect(previews.first()).toHaveAttribute('src', /\/overlay\?key=[\w-]{24}&/);
  await page.getByTestId('preview-source').getByRole('radio', { name: 'Example' }).click();

  // The F1 TV look, and the lap card for a chosen car.
  await page.getByTestId('look').getByRole('radio', { name: 'F1 TV 2025' }).click();
  await page.getByTestId('widget-lap').click();
  await inspector
    .getByRole('combobox', { name: 'Car 1' })
    .selectOption({ label: 'Automatic: cars on a flying lap, yours and favourites first' });
  await expect(inspector.getByTestId('overlay-url')).toHaveValue(/\/overlay\/lap\?key=[\w-]{24}&look=f1tv$/);
  // The teams' championship, the top five.
  await page.getByTestId('widget-championship').click();
  await inspector.getByRole('radio', { name: 'Teams' }).click();
  await inspector.getByRole('combobox', { name: 'How many' }).selectOption('5');
  await expect(inspector.getByTestId('overlay-url')).toHaveValue(
    /\/overlay\/championship\?key=[\w-]{24}&look=f1tv&standings=teams&top=5$/,
  );
  // Kept for next time.
  await page.reload();
  await expect(fullUrl).toHaveValue(/&w=leaderboard:ml:1.25,session:tc,map:br&edge=16$/);
  await expect(page.getByTestId('look').getByRole('radio', { name: 'F1 TV 2025' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('the F1 TV look: a red square for P1, No Time, and a tab for a car in the pits', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 700 });
  // Qualifying before the start: every car in its garage, none with a time.
  await page.goto('/overlay/leaderboard?replay=demo-quali&look=f1tv');
  const board = page.getByTestId('ov-leaderboard');
  await expect(board.getByTestId('ov-row')).toHaveCount(10);
  await expect(board.locator('.ov-pit-tab')).toHaveCount(10);
  await expect(board.getByTestId('ov-row').first()).toContainText('No Time');
  // In the race, the leader's number sits on the accent's red.
  await page.goto('/overlay/leaderboard?replay=demo-race&lap=12&look=f1tv');
  await expect(board.locator('[data-pos="1"] .ov-pos')).toHaveCSS('background-color', 'rgb(225, 6, 0)');
  await expect(board.getByTestId('ov-row').first()).toContainText('Leader');
});

test('the lap card runs the lap and fills in the sectors', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 300 });
  // The last car, a good way behind the leader: most of its lap done when the leader starts lap 12.
  await page.goto('/overlay/lap?replay=demo-race&lap=12&car=BRE');
  const card = page.getByTestId('ov-lap');
  await expect(card).toContainText('BRE');
  const time = card.getByTestId('ov-lap-time');
  const seconds = async () => {
    const [m, s] = (await time.textContent())!.includes(':')
      ? (await time.textContent())!.split(':').map(Number)
      : [0, Number(await time.textContent())];
    return m! * 60 + s!;
  };
  const before = await seconds();
  await expect.poll(seconds).toBeGreaterThan(before + 1);
  // A sector done shows its time, in its colour.
  const done = card.locator('[data-testid=ov-sector][data-color]').first();
  await expect(done).toBeVisible({ timeout: 35_000 });
  await expect(done).toContainText(/S\d\s*\d+\.\d{3}/);
});

test('the lap cards: three cars side by side at the bottom centre', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 500 });
  // Three cars on track (DUB, in the pits at this point, would be left out).
  await page.goto('/overlay?replay=demo-race&lap=12&car=BRE,KOV,HAL&w=lap:bc');
  const cards = page.getByTestId('ov-lap');
  await expect(cards).toHaveCount(3);
  expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-car')))).toEqual([
    'BRE',
    'KOV',
    'HAL',
  ]);
  // Where they settle, once they have slid in.
  await cards.evaluateAll((els) => Promise.all(els.flatMap((e) => e.getAnimations().map((x) => x.finished))));
  const [a, b, c] = await Promise.all([0, 1, 2].map((i) => cards.nth(i).boundingBox()));
  expect(a!.y).toBe(b!.y);
  expect(b!.y).toBe(c!.y);
  expect(a!.x + a!.width).toBeLessThan(b!.x);
  expect(b!.x + b!.width).toBeLessThan(c!.x);
});

/**
 * The demo qualifying on the dashboard, held still at `t` (give or take the moment the pause
 * takes, at a quarter of the speed); the overlay key it publishes on.
 */
async function qualiAt(page: Page, t: number): Promise<string> {
  await page.goto(`/replays/demo-quali?t=${t}&speed=0.25`);
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await page.getByRole('button', { name: 'Pause (space)' }).click();
  await expect(page.getByRole('button', { name: 'Play (space)' })).toBeVisible();
  return page.evaluate(
    () => JSON.parse(localStorage.getItem('gapline.settings')!).state.overlayKey as string,
  );
}

// BRE's last Q1 lap ends 6.4 s before the focus: this is 1.4 s after it.
const BRE_OVER_THE_LINE = DEMO_QUALI_FOCUS - 5000;

test('the lap cards show a car only on a timed lap', async ({ page, browser }) => {
  // Q1 near its end: VAL on a push lap, BRE just over the line after one, RIV on its in-lap.
  const key = await qualiAt(page, BRE_OVER_THE_LINE);
  const obs = await browser.newContext({ viewport: { width: 500, height: 600 } });
  const overlay = await obs.newPage();
  await overlay.goto(`/overlay/lap?key=${key}&car=RIV,VAL,BRE`);
  const cards = overlay.getByTestId('ov-lap');
  await expect(cards).toHaveCount(2);
  const val = overlay.locator('[data-car=VAL]');
  await expect(val).toHaveAttribute('data-state', 'running');
  await expect(overlay.locator('[data-car=BRE]')).toHaveAttribute('data-state', 'done');
  await expect(overlay.locator('[data-car=BRE]').getByTestId('ov-lap-time')).toHaveText('1:28.150');

  // A few seconds on, BRE's time is down and its in-lap no lap time to watch.
  await qualiAt(page, DEMO_QUALI_FOCUS);
  await expect(cards).toHaveCount(1);
  await expect(val).toHaveAttribute('data-state', 'running');
  await expect(val.locator('[data-testid=ov-sector][data-color]')).toHaveCount(2);
  // Two tenths up on the fastest (RIV's 1:27.700) after two sectors, in purple: on for P1.
  await expect(val.getByTestId('ov-lap-gap')).toHaveText(/^−0\.2\d\dRIV$/);
  await expect(val.getByTestId('ov-lap-gap').locator('[data-ahead]')).toHaveCSS('color', 'rgb(177, 70, 255)');
  await expect(val.getByTestId('ov-lap-heading')).toHaveText('P1');

  // Over the line: the lap's time.
  const end = VAL_LAST_LAP.start + VAL_LAST_LAP.ms;
  await qualiAt(page, end + 1000);
  await expect(val).toHaveAttribute('data-state', 'done');
  await expect(val.getByTestId('ov-lap-time')).toHaveText('1:27.400');
  await expect(val.locator('[data-testid=ov-sector][data-color]')).toHaveCount(3);
  // Where it puts VAL: top of Q1, ahead of the fastest before by three tenths, in purple.
  await expect(val.getByTestId('ov-lap-standing')).toHaveText('P1−0.300');
  await expect(val.getByTestId('ov-lap-standing').locator('[data-fastest]')).toHaveCSS(
    'color',
    'rgb(177, 70, 255)',
  );

  // For a few seconds: the in-lap after it is no lap time to watch.
  await qualiAt(page, end + 8000);
  await expect(cards).toHaveCount(0);
  await obs.close();
});

test('in qualifying the tower shows who would drop out now, under the cut', async ({ page, browser }) => {
  // Q1 near its end: seven of the ten go through; VAL's lap in progress isn't in yet.
  const key = await qualiAt(page, DEMO_QUALI_FOCUS);
  const obs = await browser.newContext({ viewport: { width: 400, height: 700 } });
  const overlay = await obs.newPage();
  await overlay.goto(`/overlay/leaderboard?key=${key}`);
  const rows = overlay.getByTestId('ov-row');
  await expect(rows).toHaveCount(10);
  await expect
    .poll(() =>
      overlay.locator('[data-testid=ov-row][data-drop]').evaluateAll((els) => els.map((e) => e.dataset.pos)),
    )
    .toEqual(['8', '9', '10']);
  // The line under the last car through.
  await expect(overlay.locator('[data-testid=ov-row][data-cut]')).toHaveAttribute('data-pos', '8');
  await expect(overlay.getByTestId('ov-leaderboard')).toContainText('Q1');
  await obs.close();
});

test('the automatic lap cards follow cars on a timed lap, a favourite first', async ({ page, browser }) => {
  // Four cars on a timed lap or just over the line: BRE first, then LUN, VAL and MAR.
  const key = await qualiAt(page, BRE_OVER_THE_LINE);
  const obs = await browser.newContext({ viewport: { width: 500, height: 700 } });
  const overlay = await obs.newPage();
  const cars = () =>
    overlay.getByTestId('ov-lap').evaluateAll((els) => els.map((e) => e.getAttribute('data-car')));
  // The first three to begin theirs.
  await overlay.goto(`/overlay/lap?key=${key}`);
  await expect.poll(cars).toEqual(['BRE', 'LUN', 'VAL']);
  // A favourite goes ahead of the rest, in the order the laps began.
  await overlay.goto(`/overlay/lap?key=${key}&fav=MAR`);
  await expect.poll(cars).toEqual(['BRE', 'LUN', 'MAR']);
  // BRE just over the line: sixth in Q1, 0.450 off the fastest.
  await expect(overlay.locator('[data-car=BRE]').getByTestId('ov-lap-standing')).toHaveText('P6+0.450');
  await obs.close();
});

test('after the flag, the results: every car with its gap, the winner first', async ({ page, browser }) => {
  // Nothing while the race runs.
  await page.goto('/overlay?replay=demo-race&lap=5&w=leaderboard:tl,results:mc');
  await expect(page.getByTestId('ov-row')).toHaveCount(10);
  await expect(page.getByTestId('ov-results')).toHaveCount(0);

  // The last lap at 16 times the speed: the flag in a few seconds.
  await page.goto('/replays/demo-race?lap=20&speed=16');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const key = await page.evaluate(
    () => JSON.parse(localStorage.getItem('gapline.settings')!).state.overlayKey as string,
  );
  const obs = await browser.newContext({ viewport: { width: 1000, height: 520 } });
  const overlay = await obs.newPage();
  await overlay.goto(`/overlay/results?key=${key}&fav=VAL`);
  await expect(overlay.getByTestId('ov-results')).toBeVisible({ timeout: 40_000 });
  await expect(overlay.getByTestId('ov-results')).toContainText('Race · Classification');
  const rows = overlay.getByTestId('ov-result');
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toHaveAttribute('data-pos', '1');
  await expect(rows.first()).toContainText('Winner');
  await expect(rows.nth(1).locator('.ov-res-gap')).toHaveText(/^\+\d+\.\d{3}$/);
  await expect(rows.first()).toContainText('1 stop');
  // Two columns: P6 heads the second.
  const [p1, p6] = await Promise.all([rows.nth(0).boundingBox(), rows.nth(5).boundingBox()]);
  expect(p6!.x).toBeGreaterThan(p1!.x + p1!.width - 1);
  expect(p6!.y).toBe(p1!.y);
  await expect(overlay.locator('[data-testid=ov-result][data-car=VAL]')).toHaveClass(/ov-fav/);
  // BRE's five seconds from lap 17, never served, drop it from third to fifth.
  await expect(overlay.getByTestId('ov-results')).toContainText('Time penalties included');
  const bre = overlay.locator('[data-testid=ov-result][data-car=BRE]');
  await expect(bre).toHaveAttribute('data-pos', '5');
  await expect(bre.getByTestId('ov-pen')).toHaveText('+5s');
  await obs.close();
});

test('the tower marks a penalty not served yet', async ({ page }) => {
  await page.goto('/overlay/leaderboard?replay=demo-race&lap=18');
  await expect(page.getByTestId('ov-row')).toHaveCount(10);
  const bre = page.getByTestId('ov-row').filter({ hasText: 'BRE' });
  await expect(bre.getByTestId('ov-pen')).toHaveText('+5s');
  await expect(page.getByTestId('ov-pen')).toHaveCount(1);
});

test('a pit stop: the car, how long it stood, the tyres and the places it lost', async ({
  page,
  browser,
}) => {
  // Lap 10 at four times the speed: KOV, SAN and BRE stop under the safety car.
  await page.goto('/replays/demo-race?lap=10&speed=4');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const key = await page.evaluate(
    () => JSON.parse(localStorage.getItem('gapline.settings')!).state.overlayKey as string,
  );
  const obs = await browser.newContext({ viewport: { width: 800, height: 200 } });
  const overlay = await obs.newPage();
  await overlay.goto(`/overlay/pits?key=${key}`);
  // Two at most, from the pit entry until a moment after the exit.
  await expect(overlay.getByTestId('ov-pit').first()).toBeVisible({ timeout: 40_000 });
  expect(await overlay.getByTestId('ov-pit').count()).toBeLessThanOrEqual(2);
  const out = overlay.locator('[data-testid=ov-pit][data-out]').first();
  await expect(out).toBeVisible({ timeout: 40_000 });
  await expect(out).toContainText('Pit stop');
  await expect(out.getByTestId('ov-pit-time')).toHaveText(/^\d\.\d s$/);
  await expect(out.locator('.ov-tyre')).toHaveText(['M', 'H']);
  await expect(out.getByTestId('ov-pit-places')).toHaveText(/^P\d+ → P\d+$/);
  await obs.close();
});

test('the race prediction: the likeliest winners with their chances', async ({ page }) => {
  await page.goto('/overlay/prediction?replay=demo-race&lap=12&top=5');
  const board = page.getByTestId('ov-prediction');
  await expect(board).toContainText('Chance to win');
  const rows = page.getByTestId('ov-prediction-row');
  await expect(rows).toHaveCount(5);
  await expect(rows.first().locator('.ov-gap')).toHaveText(/^\d+%$/);
  // Nothing outside races.
  await page.goto('/overlay?replay=demo-quali&w=leaderboard:tl,prediction:tr');
  await expect(page.getByTestId('ov-row').first()).toBeVisible();
  await expect(board).toHaveCount(0);
});

test('the championship if the race ended now: points, what the race adds, places moved', async ({ page }) => {
  await page.goto('/overlay/championship?replay=demo-race&lap=12&top=5&fav=VAL');
  const board = page.getByTestId('ov-championship');
  await expect(board).toContainText("Drivers' championship · live");
  const rows = page.getByTestId('ov-champ-row');
  await expect(rows).toHaveCount(5);
  // RIV leads into the race and keeps it; VAL, a favourite further back, takes the last row.
  await expect(rows.first()).toHaveAttribute('data-pos', '1');
  await expect(rows.first()).toContainText('RIV');
  await expect(rows.first().locator('.ov-champ-gain')).toHaveText(/^\+\d+$/);
  await expect(rows.last()).toContainText('VAL');
  await expect(rows.last()).toHaveClass(/ov-fav/);
  // The teams'.
  await page.goto('/overlay/championship?replay=demo-race&lap=12&standings=teams');
  await expect(board).toContainText("Teams' championship · live");
  await expect(rows.first()).toContainText('Aurora Racing');
  // Nothing where F1 sends no prediction.
  await page.goto('/overlay?replay=demo-quali&w=leaderboard:tl,championship:tr');
  await expect(page.getByTestId('ov-row').first()).toBeVisible();
  await expect(board).toHaveCount(0);
});

test('one car’s telemetry: speed, gear, throttle and brake', async ({ page }) => {
  await page.goto('/overlay/telemetry?replay=demo-race&lap=5&driver=VAL');
  const card = page.getByTestId('ov-telemetry');
  await expect(card).toHaveAttribute('data-car', 'VAL');
  await expect(card.getByTestId('ov-tel-speed')).toHaveText(/^\d{2,3}km\/h$/i);
  await expect(card.getByTestId('ov-tel-gear')).toHaveText(/^[N1-8]gear$/i);
  await expect(card.locator('.ov-tel-pedal')).toHaveCount(2);
  // Without a car asked for, the leader's.
  await page.goto('/overlay/telemetry?replay=demo-race&lap=5');
  await expect(card).toHaveAttribute('data-car', /^[A-Z]{3}$/);
});

test('the start: the grid two by two before it, the first lap’s movers after', async ({ page }) => {
  await page.goto('/overlay/grid?replay=demo-race');
  const grid = page.getByTestId('ov-grid');
  await expect(grid).toContainText('Starting grid');
  const slots = page.getByTestId('ov-grid-slot');
  await expect(slots).toHaveCount(10);
  // P2 starts half a slot behind P1, on the other side.
  const [p1, p2] = await Promise.all([slots.nth(0).boundingBox(), slots.nth(1).boundingBox()]);
  expect(p2!.x).toBeGreaterThan(p1!.x + p1!.width);
  expect(p2!.y).toBeGreaterThan(p1!.y);
  // Through the second lap: who gained and who lost.
  await page.goto('/overlay/grid?replay=demo-race&lap=2');
  await expect(page.getByTestId('ov-movers')).toContainText('After lap 1');
  await expect(page.getByTestId('ov-movers-up')).toContainText(/▲\d/);
  // Gone once the race is under way.
  await page.goto('/overlay?replay=demo-race&lap=6&w=leaderboard:tl,grid:mc');
  await expect(page.getByTestId('ov-row').first()).toBeVisible();
  await expect(page.locator('[data-testid=ov-grid], [data-testid=ov-movers]')).toHaveCount(0);
});

test('the battle: two cars asked for, one car’s closest fight, or by itself the fight within a second', async ({
  page,
}) => {
  await page.setViewportSize({ width: 700, height: 200 });
  const battle = page.getByTestId('ov-battle');
  const cars = async () => [
    await battle.getByTestId('ov-battle-ahead').getAttribute('data-car'),
    await battle.getByTestId('ov-battle-behind').getAttribute('data-car'),
  ];
  // Lap 5, before the stops: RIV leads, MAR runs tenth half a second behind VAL, and the pack
  // between them changes places.
  await page.goto('/overlay/battle?replay=demo-race&lap=5&pair=MAR,RIV');
  await expect(battle).toContainText('Battle for P1');
  expect(await cars()).toEqual(['RIV', 'MAR']);
  // Not next to each other: from their gaps to the leader.
  await expect(battle.getByTestId('ov-battle-gap')).toHaveText(/^\+\d+\.\d{3}$/);

  await page.goto('/overlay/battle?replay=demo-race&lap=5&pair=MAR');
  await expect(battle).toContainText('Battle for P9');
  expect(await cars()).toEqual(['VAL', 'MAR']);

  // By itself: a fight within a second, in green, and which way it goes.
  await page.goto('/overlay/battle?replay=demo-race&lap=5');
  await expect(battle.getByTestId('ov-battle-gap')).toHaveText(/^\+0\.\d{3}$/);
  await expect(battle.getByTestId('ov-battle-gap')).toHaveCSS('color', 'rgb(47, 210, 92)');
  await expect(battle.getByTestId('ov-battle-trend')).toHaveText(/^(Closing|Pulling away) \d\.\d\d s a lap$/);

  // No fights outside races.
  await page.goto('/overlay/battle?replay=demo-quali');
  await expect(page.getByTestId('overlay')).toBeAttached();
  await page.waitForTimeout(1000);
  await expect(battle).toHaveCount(0);
});

test('the tyres: each car’s stints along the race, its set and its stops', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 400 });
  await page.goto('/overlay/strategy?replay=demo-race&lap=14&rows=5');
  const board = page.getByTestId('ov-strategy');
  await expect(board.getByTestId('ov-srow')).toHaveCount(5);
  // KOV stopped on lap 9: mediums, then hards.
  const kov = board.locator('[data-testid=ov-srow][data-car=KOV]');
  await expect(kov.getByTestId('ov-stint')).toHaveCount(2);
  expect(
    await kov.getByTestId('ov-stint').evaluateAll((els) => els.map((e) => e.getAttribute('data-compound'))),
  ).toEqual(['MEDIUM', 'HARD']);
  await expect(kov).toContainText('1 stop');
  // MAR has not stopped yet.
  const mar = board.locator('[data-testid=ov-srow][data-car=MAR]');
  await expect(mar.getByTestId('ov-stint')).toHaveCount(1);
  await expect(mar).not.toContainText('stop');
});

test('automatically, the widget that matters most takes the spot', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // Lap 5: a fight within a second matters more than the tyres, and keeps the spot past their turn.
  await page.clock.install();
  await page.goto('/overlay?replay=demo-race&lap=5&w=battle:bc,strategy:bc&cycle=5&auto=1');
  const battle = page.getByTestId('ov-size-battle');
  await expect(battle).toHaveAttribute('data-turn', 'on');
  await expect(page.getByTestId('ov-battle')).toHaveAttribute('data-urgency', '50');
  await page.clock.runFor(7000);
  await expect(battle).toHaveAttribute('data-turn', 'on');

  // The session bar keeps its place beside them.
  await page.goto('/overlay?replay=demo-race&lap=5&w=session:bc,battle:bc,strategy:bc&auto=1');
  await expect(page.getByTestId('ov-session')).toBeVisible();
  await expect(page.getByTestId('ov-battle')).toBeVisible();
  await expect(page.getByTestId('ov-size-session')).not.toHaveAttribute('data-turn');

  // After the flag, the results take over from the tyres at once.
  await page.goto('/replays/demo-race?lap=20&speed=16');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const key = await page.evaluate(
    () => JSON.parse(localStorage.getItem('gapline.settings')!).state.overlayKey as string,
  );
  const obs = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const overlay = await obs.newPage();
  await overlay.goto(`/overlay?key=${key}&w=strategy:mc,results:mc&auto=1`);
  await expect(overlay.getByTestId('ov-size-strategy')).toHaveAttribute('data-turn', 'on');
  await expect(overlay.getByTestId('ov-size-results')).toHaveAttribute('data-turn', 'on', {
    timeout: 40_000,
  });
  await expect(overlay.getByTestId('ov-results')).toBeVisible();
  await obs.close();
});

test('widgets on one spot take turns, passing over one with nothing to show', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // Lap 5 of the race: a fight within a second, and the tyres.
  // The page's clock runs the turns through instead of waiting for them.
  await page.clock.install();
  await page.goto('/overlay?replay=demo-race&lap=5&w=battle:bc,strategy:bc&cycle=5');
  const battle = page.getByTestId('ov-size-battle');
  const tyres = page.getByTestId('ov-size-strategy');
  await expect(battle).toHaveAttribute('data-turn', 'on');
  await expect(page.getByTestId('ov-battle')).toBeVisible();
  await expect(page.getByTestId('ov-strategy')).toBeHidden();
  // Five seconds on, the tyres' turn; then the battle's again.
  await page.clock.runFor(5000);
  await expect(tyres).toHaveAttribute('data-turn', 'on');
  await expect(page.getByTestId('ov-strategy')).toBeVisible();
  await expect(page.getByTestId('ov-battle')).toBeHidden();
  await page.clock.runFor(5000);
  await expect(battle).toHaveAttribute('data-turn', 'on');

  // Qualifying has no fights: the tyres keep the spot.
  await page.goto('/overlay?replay=demo-quali&w=battle:bc,strategy:bc&cycle=5');
  await expect(tyres).toHaveAttribute('data-turn', 'on');
  await page.clock.runFor(6000);
  await expect(tyres).toHaveAttribute('data-turn', 'on');
  await expect(page.getByTestId('ov-strategy')).toBeVisible();
});
