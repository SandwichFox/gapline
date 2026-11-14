import { expect, test } from '@playwright/test';
import { pitStopsFixture, seasonFixture } from './fixtures/season';

// A season's pit stops, with the season and Jolpica's stops stood in for (no network).

const YEAR = 2025;
test.beforeEach(async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(YEAR) }));
  await page.route('**/api/headshots/*', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: pitStopsFixture(YEAR) }));
  await page.route('**/api/media/media.formula1.com/**', (route) => route.fulfill({ status: 404 }));
});

test('the season’s stops judged against each race’s median', async ({ page }) => {
  // Without standing times the quickest stops are those furthest under their race's median.
  const fixture = pitStopsFixture(YEAR);
  for (const r of fixture.rounds) r.stops = r.stops.map(({ stationary: _, ...s }) => s);
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: fixture }));
  await page.goto(`/teams?year=${YEAR}`);
  await page.getByTestId('teams-pitstops').click();
  await expect(page).toHaveURL(`/teams/pitstops?year=${YEAR}`);
  const figures = page.getByTestId('pit-season-figures');
  await expect(page.getByTestId('pit-podium-card').first()).toContainText(
    /P1\s*Max\s*Verstappen\s*Saudi Arabian · Lap 20\s*−0\.90 s\s*against the race median/,
  );
  await expect(figures).toContainText(/Quickest team\s*McLaren/);
  await expect(figures).toContainText(/Stops counted\s*10\s*1 long stop left out/);
  await expect(page.getByTestId('pit-season-top').locator('tbody tr').first()).toContainText(
    /Max Verstappen\s*Red Bull\s*Saudi Arabian\s*Lap 20\s*−0\.90 s\s*24\.100/,
  );
  await expect(page.getByTestId('pit-season-rounds').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('pit-season-rounds')).toContainText(
    /Bahrain\s*5\s*21\.0\s*(LN)?Lando Norris\s*20\.200/,
  );
  await expect(page.getByTestId('pit-standing-teams')).toHaveCount(0);
});

test('the quickest stops by time standing still, from OpenF1', async ({ page }) => {
  await page.goto(`/teams/pitstops?year=${YEAR}`);
  const figures = page.getByTestId('pit-season-figures');
  await expect(page.getByTestId('pit-podium-card').first()).toContainText(
    /P1\s*Oscar\s*Piastri\s*Bahrain · Lap 20\s*2\.1 s/,
  );
  await expect(figures).toContainText(/Quickest in the box\s*McLaren\s*2\.20 s standing still on average/);
  // McLaren's slow stop stays out of its average.
  const standing = page.getByTestId('pit-standing-teams').locator('li');
  await expect(standing.first()).toContainText(/McLaren\s*2\.20\s*best 2\.1 · 1 slow/);
  await expect(standing.nth(1)).toContainText(/Red Bull\s*2\.20/);
  await expect(page.getByTestId('pit-season-top').locator('tbody tr').first()).toContainText(
    /Oscar Piastri\s*McLaren\s*Bahrain\s*Lap 20\s*2\.1 s\s*20\.500/,
  );
  await expect(page.getByTestId('pit-video')).toHaveCount(0);
});

test('DHL’s standing times in hundredths, with the video of each race’s fastest stop', async ({ page }) => {
  const fixture = pitStopsFixture(YEAR);
  fixture.rounds[0]!.dhl = [
    {
      driver: 'piastri',
      lap: 20,
      stationary: 2.07,
      video: {
        url: 'https://media.inmotion.dhl/video/bahrain.mp4',
        poster: 'https://images.inmotion.dhl/p.jpg',
      },
    },
    { driver: 'norris', lap: 20, stationary: 2.31 },
  ];
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: fixture }));
  await page.route('https://*.inmotion.dhl/**', (route) => route.fulfill({ status: 404 }));
  await page.goto(`/teams/pitstops?year=${YEAR}`);
  const card = page.getByTestId('pit-podium-card').first();
  await expect(card).toContainText(/P1\s*Oscar\s*Piastri\s*Bahrain · Lap 20\s*2\.07 s/);
  await expect(card.getByTestId('pit-video')).toBeVisible();
  const top = page.getByTestId('pit-season-top').locator('tbody tr');
  await expect(top.first()).toContainText(/Oscar Piastri\s*McLaren\s*Bahrain\s*Lap 20\s*2\.07 s\s*20\.500/);
  // Saudi Arabia has no DHL times: OpenF1's stay.
  await expect(top.nth(1)).toContainText(/Max Verstappen\s*Red Bull\s*Saudi Arabian\s*Lap 20\s*2\.20 s/);
  await expect(page.getByTestId('pit-season-rounds').locator('tbody tr').first()).toContainText(
    /Bahrain.*PIA\s*2\.07/,
  );
  await top.first().getByTestId('pit-video').click();
  const dialog = page.getByTestId('pit-video-dialog');
  await expect(dialog).toContainText('Bahrain · 2.07 s');
  await expect(dialog.locator('video')).toHaveAttribute(
    'src',
    'https://media.inmotion.dhl/video/bahrain.mp4',
  );
  await expect(dialog.getByRole('link', { name: /DHL Fastest Pit Stop Award/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a season without pit stop data says so', async ({ page }) => {
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: { year: YEAR, rounds: [] } }));
  await page.goto(`/teams/pitstops?year=${YEAR}`);
  await expect(page.getByTestId('pit-season-empty')).toContainText(`No pit stop data for ${YEAR}.`);
});
