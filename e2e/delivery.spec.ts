import { expect, test } from '@playwright/test';

// How the app reaches a browser: compressed, the build's files (named after their content) kept
// for good, and the page that names them checked each time, so a new version shows at once.

test('the app is sent compressed, its built files cached for good', async ({ request }) => {
  const accept = { 'accept-encoding': 'br, gzip' };
  const page = await request.get('/', { headers: accept });
  expect(page.headers()['content-encoding']).toBe('br');
  expect(page.headers()['cache-control']).toBe('no-cache');

  const script = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text())![1]!;
  const asset = await request.get(script, { headers: accept });
  expect(asset.headers()['content-encoding']).toBe('br');
  expect(asset.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  // A browser that takes only gzip gets gzip.
  const gz = await request.get(script, { headers: { 'accept-encoding': 'gzip' } });
  expect(gz.headers()['content-encoding']).toBe('gzip');

  // The API's answers too.
  const api = await request.get('/api/catalog', { headers: accept });
  expect(api.headers()['content-encoding']).toBe('br');
  expect((await api.json()) as unknown).toBeTruthy();
});
