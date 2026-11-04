import { expect, test } from '@playwright/test';

// Webhooks in the notification settings: added, shown shortened, changed and deleted by the
// browser that added them.

test('a webhook can be added, changed and deleted', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('gapline.settings'))
      localStorage.setItem('gapline.settings', JSON.stringify({ state: { language: 'en' }, version: 3 }));
  });
  await page.goto('/settings#notifications');
  const section = page.getByTestId('webhooks');
  await expect(section.getByRole('heading', { name: 'Webhooks' })).toBeVisible();
  await expect(section).toContainText('No webhooks yet.');

  // A URL that isn't Discord's is turned down, with the reason.
  await section.getByTestId('webhook-add').click();
  const editor = section.getByTestId('webhook-editor');
  await editor.getByLabel('Name').fill('Race chat');
  await editor.getByLabel('Webhook URL').fill('https://example.com/not-discord');
  await editor.getByTestId('webhook-save').click();
  await expect(editor.getByTestId('webhook-error')).toContainText('not a Discord webhook URL');

  await editor.getByLabel('Webhook URL').fill('https://discord.com/api/webhooks/42/very-secret-token');
  await editor.getByLabel('Car alerts only for these drivers').fill('nor, pia');
  await editor.getByTestId('webhook-save').click();
  const hook = section.getByTestId('webhook');
  await expect(hook).toHaveCount(1);
  await expect(hook).toContainText('Race chat');
  await expect(hook).toContainText('discord.com/api/webhooks/42/…');
  await expect(hook).toContainText('NOR, PIA');
  await expect(section).not.toContainText('very-secret-token');

  // Still there after a reload: this browser kept its key.
  await page.reload();
  await expect(hook).toContainText('Race chat');

  await hook.getByRole('button', { name: 'Edit' }).click();
  await editor.getByLabel('Name').fill('Paddock');
  await editor.getByTestId('webhook-save').click();
  await expect(hook).toContainText('Paddock');
  await expect(hook).toContainText('discord.com/api/webhooks/42/…');

  page.once('dialog', (d) => void d.accept());
  await hook.getByRole('button', { name: 'Delete' }).click();
  await expect(hook).toHaveCount(0);
  await expect(section).toContainText('No webhooks yet.');
});
