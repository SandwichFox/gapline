import { expect, test } from '@playwright/test';

test('spoiler mode hides future moments and result routes, and reveals elapsed events', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=2');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 2');
  await page.getByTestId('spoiler-toggle').check();
  await expect(page.getByTestId('moment').filter({ hasText: 'Safety car' })).toHaveCount(0);
  await expect(page.getByTestId('moment').filter({ hasText: 'DUB passes KOV' })).toHaveCount(0);
  await page.keyboard.press('>');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 2');
  await expect(page.getByTestId('scrubber').locator('[title="SAFETY CAR DEPLOYED"]')).toHaveCount(0);

  await page.goto('/replays/demo-race?lap=7');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 7');
  await expect(page.getByTestId('moment').filter({ hasText: 'DUB passes KOV' })).toHaveCount(1);
  await page.goto('/summary/demo-race');
  await expect(page.getByTestId('spoiler-notice')).toBeVisible();
  await page.goto('/standings');
  await expect(page.getByTestId('spoiler-notice')).toBeVisible();
  await page.goto('/home');
  await expect(page.getByTestId('spoiler-notice')).toBeVisible();
});

test('catch-up shows recent known events and seeks back to their replay', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=7');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 7');
  const briefing = page.getByTestId('catch-up');
  await briefing.locator('summary').click();
  await expect(briefing).toContainText('DUB passes KOV');
  await expect(briefing).not.toContainText('Chequered flag');
  await briefing.getByRole('button', { name: /DUB passes KOV/ }).click();
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 5');
});

test('replays resume saved progress while explicit lap links take precedence', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=7');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 7');
  // SPA navigation saves the last cursor even before the periodic save.
  await page.getByRole('link', { name: 'Home', exact: true }).first().click();
  const resume = page.getByTestId('continue-watching');
  await expect(resume).toBeVisible();
  await resume.getByRole('link').first().click();
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 7');
  await page.goto('/replays/demo-race?lap=3');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 3');
});

test('strategy scenarios stay frozen and recalculate when stop assumptions change', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=7');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 7');
  await page.keyboard.press('3');
  const sandbox = page.getByTestId('strategy-sandbox');
  await sandbox.getByRole('button', { name: 'Start from this lap' }).click();
  await expect(sandbox).toContainText('Frozen at lap 7');
  await expect(sandbox.getByTestId('strategy-plan-chart')).toBeVisible();
  const plan = sandbox.getByTestId('plan-1');
  const before = await plan.innerText();
  await plan.getByLabel('Pit loss (s)').fill('40');
  await expect(plan).not.toHaveText(before);
  await page.getByRole('button', { name: 'Next lap (.)', exact: true }).click();
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 8');
  await expect(sandbox).toContainText('Frozen at lap 7');
  await sandbox.getByRole('button', { name: 'Reset from current lap' }).click();
  await expect(sandbox).toContainText('Frozen at lap 8');
  await expect(page.getByTestId('strategy-uncertainty')).toContainText('not statistical confidence');
});

test('the race prediction gives each car its chances from the laps so far', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=7');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 7');
  await page.keyboard.press('3');
  const panel = page.getByTestId('race-prediction');
  const rows = panel.getByTestId('prediction-row');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(5);
  // The chances to win add up to all of it.
  const wins = await panel.getByTestId('prediction-win').allInnerTexts();
  const sum = wins.reduce((a, w) => a + (Number(w.replace(/[<%]/g, '')) || 0), 0);
  expect(sum).toBeGreaterThan(95);
  expect(sum).toBeLessThan(105);
  await expect(panel.getByTestId('prediction-chart')).toBeVisible();
  await expect(panel).toContainText('An estimate, not betting odds.');
});
