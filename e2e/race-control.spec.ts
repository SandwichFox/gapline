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

test('race control notifications announce new messages, dismiss, and clear on seeking', async ({ page }) => {
  let send: ((message: string) => void) | undefined;
  await page.clock.install();
  await page.routeWebSocket('**/ws', (socket) => {
    const server = socket.connectToServer();
    send = (message) => socket.send(message);
    server.onMessage((message) => socket.send(message));
  });
  await page.goto('/replays/demo-race?lap=18');
  // The jump to lap 18 arrives as a second snapshot after the join, and a snapshot clears the
  // notifications: wait for it before announcing anything, then hold the replay still.
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 18');
  await page.getByTestId('play-toggle').click();
  await expect(page.getByRole('button', { name: 'Play (space)' })).toBeVisible();
  await expect(page.getByTestId('rc-message').first()).toBeVisible();
  await expect(page.getByTestId('rc-notification')).toHaveCount(0);
  const announce = (id: number, Message: string, Flag?: string) =>
    send!(
      JSON.stringify({
        type: 'events',
        events: [
          { topic: 'RaceControlMessages', t: Date.now(), data: { Messages: { [id]: { Message, Flag } } } },
        ],
      }),
    );
  announce(1000, 'TEST SAFETY CAR DEPLOYED');
  const card = page.getByTestId('rc-notification');
  await expect(card).toContainText('TEST SAFETY CAR DEPLOYED');
  await card.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(card).toHaveCount(0);
  announce(1001, 'TEST BLUE FLAG', 'BLUE');
  announce(1002, 'TEST YELLOW FLAG', 'YELLOW');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('TEST YELLOW FLAG');
  await page.clock.fastForward(10_500);
  await expect(card).toHaveCount(0);
  announce(1003, 'TEST RED FLAG', 'RED');
  await expect(card).toContainText('TEST RED FLAG');
  await page.keyboard.press('.');
  await expect(page.getByTestId('replay-lap')).toContainText('Lap 19');
  await expect(card).toHaveCount(0);
});

test('race control notification preference persists', async ({ page }) => {
  await page.goto('/settings#timing');
  const setting = page.getByRole('switch', { name: 'Race control pop-up notifications', exact: true });
  await expect(setting).toBeChecked();
  await setting.click();
  await page.reload();
  await expect(setting).not.toBeChecked();
});
