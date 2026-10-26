import { expect, test } from '@playwright/test';

// Team radio as text: the demo race comes with ready transcripts (the server transcribes nothing
// in these tests).

test('team radio shows what was said, in English or German', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=19');
  const panel = page.getByTestId('panel-radio');
  const texts = panel.getByTestId('radio-text');
  await expect(panel.getByTestId('team-radio').getByRole('listitem')).toHaveCount(4);
  await expect(texts).toHaveCount(4);
  await expect(texts.first()).toHaveText('Copy. Two laps to go, bring it home.');
  await expect(panel).toContainText('Text recognised automatically');

  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Deutsch' }).click();
  await page.goto('/replays/demo-race?lap=19');
  await expect(texts.first()).toHaveText('Verstanden. Noch zwei Runden, bring es nach Hause.');
  // The original stays in the tooltip; the DE chip switches back to it.
  await expect(texts.first()).toHaveAttribute('title', 'Copy. Two laps to go, bring it home.');
  await panel.getByRole('button', { name: 'DE', exact: true }).click();
  await expect(texts.first()).toHaveText('Copy. Two laps to go, bring it home.');
});

test('a driver sees only their own radio', async ({ page }) => {
  await page.goto('/replays/demo-race?lap=10');
  const panel = page.getByTestId('panel-radio');
  // Two clips so far; the one of lap 8 is Dubois asking for the stop under the safety car.
  await expect(panel.getByTestId('radio-text')).toHaveCount(2);
  await page.getByTestId('tower-row').filter({ hasText: 'DUB' }).click();
  await panel.getByRole('button', { name: 'Selected driver' }).click();
  await expect(panel.getByTestId('radio-text')).toHaveText(['Safety car, safety car. Box this lap, box.']);
});
