import { expect, test } from '@playwright/test';

// The replay page's guide: a preview before watching, the watch-later list, and in the player the
// excitement strip, the chapters, following a driver and the highlights.

test('preview a session, put it on the watch-later list, then watch it', async ({ page }) => {
  await page.goto('/replays?year=2026');
  await page.getByTestId('replay-search').fill('demo');
  await page.getByTestId('meetings').getByTestId('session-link').filter({ hasText: 'Race' }).click();
  const preview = page.getByTestId('replay-preview');
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId('preview-rating')).toContainText('/10');
  await expect(preview.getByTestId('preview-counts')).toContainText('Pit stops');
  await expect(preview.getByTestId('preview-grid').locator('li')).toHaveCount(10);

  await preview.getByTestId('preview-watchlist').click();
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(page.getByTestId('watchlist')).toContainText('Demo Grand Prix');

  // Spoiler-free: the result waits for a click.
  await page.getByTestId('spoiler-toggle').check();
  await page.getByTestId('meetings').getByTestId('session-link').filter({ hasText: 'Race' }).click();
  await expect(preview.getByTestId('preview-reveal')).toBeVisible();

  await preview.getByTestId('preview-play').click();
  await expect(page).toHaveURL(/\/replays\/demo-race/);
  await expect(page.getByTestId('replay-controls')).toBeVisible();
});

test('the player: excitement strip, chapters, follow a driver, highlights', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=2');
  await expect(page.getByTestId('excitement').locator('span')).toHaveCount(20);
  const chapters = page.getByTestId('chapter');
  await expect(chapters.filter({ hasText: 'Safety car' })).toHaveCount(1);
  await expect(chapters.filter({ hasText: 'Final laps' })).toHaveCount(1);

  // A chapter is a click away.
  await chapters.filter({ hasText: 'Final laps' }).click();
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 16');
  await expect(page.locator('[data-testid=chapter][aria-current]')).toContainText('Final laps');

  // Following a driver: only their moments.
  await page.getByTestId('follow-select').selectOption('KOV');
  const moments = page.getByTestId('key-moments').getByTestId('moment');
  await expect(moments.first()).toBeVisible();
  for (const text of await moments.allTextContents()) expect(text).toContain('KOV');

  // Highlights from the start: straight to the first of them.
  await chapters.filter({ hasText: 'Start' }).click();
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 1');
  await page.getByTestId('pace-highlights').click();
  await expect(page.getByTestId('pace-highlights')).toHaveAttribute('aria-checked', 'true');
  const playing = await page.getByTestId('play-toggle').getAttribute('aria-label');
  if (playing?.startsWith('Play')) await page.getByTestId('play-toggle').click();
  // KOV's first: DUB passing them on lap 5.
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 5', { timeout: 10_000 });
});

test('scrubbing seeks as it goes and snaps to a moment', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=1');
  const bar = page.getByTestId('scrubber');
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  const y = box.y + 22;
  await page.mouse.move(box.x + box.width * 0.1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 6 });
  // The dashboard follows before the pointer is let go.
  await expect(page.getByTestId('replay-lap')).not.toHaveText(/^Lap 1\b/);
  await expect(page.getByTestId('scrubber-tip')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('scrubber-tip')).toBeVisible();

  // Over a moment's dot, the tip names it.
  const tick = page.getByTestId('moment-tick').first();
  const t = (await tick.boundingBox())!;
  await page.mouse.move(t.x + t.width / 2 + 3, y);
  await expect(page.getByTestId('scrubber-tip')).toContainText('passes');
});

test('scrubbing to the end while playing stays at the end', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=2');
  const toggle = page.getByTestId('play-toggle');
  await expect(toggle).toHaveAttribute('aria-label', /^Pause/);
  const bar = page.getByTestId('scrubber');
  const box = (await bar.boundingBox())!;
  const y = box.y + 22;
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 40, y, { steps: 6 });
  await page.mouse.up();
  await expect(toggle).toHaveAttribute('aria-label', /^Play/);
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 20');
});
