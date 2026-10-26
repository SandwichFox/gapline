import { expect, test } from '@playwright/test';

test('race control messages are translated for a German interface', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Deutsch' }).click();
  await page.goto('/replays/demo-race?lap=18');
  const panel = page.getByTestId('panel-raceControl');
  const penalty = panel.getByTestId('rc-message').filter({ hasText: 'Zeitstrafe' });
  await expect(penalty).toContainText(
    'FIA-Kommissare: 5-Sekunden-Zeitstrafe für Auto 9 (BRE) – Verursachen einer Kollision',
  );
  // The original stays in the tooltip, and the search finds either.
  await expect(penalty.locator('[title^="FIA STEWARDS"]')).toHaveCount(1);
  await panel.getByLabel('Suchen').fill('CAUSING');
  await expect(panel.getByTestId('rc-message')).toHaveCount(2);
  await panel.getByLabel('Suchen').fill('');
  await panel.getByRole('button', { name: 'DE', exact: true }).click();
  await expect(panel.getByTestId('rc-message').filter({ hasText: 'SECOND TIME PENALTY' })).toHaveCount(1);
});
