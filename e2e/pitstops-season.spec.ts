import { expect, test } from '@playwright/test';
import { pitStopsFixture, seasonFixture } from './fixtures/season';

// A season's pit stops, with the season and Jolpica's stops stood in for (no network).

const YEAR = 2025;
test.beforeEach(async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(YEAR) }));
  await page.route('**/api/headshots/*', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: pitStopsFixture(YEAR) }));
  await page.route('https://media.formula1.com/**', (route) => route.fulfill({ status: 404 }));
});

test('the season’s stops judged against each race’s median', async ({ page }) => {
  await page.goto(`/teams?year=${YEAR}`);
  await page.getByTestId('teams-pitstops').click();
  await expect(page).toHaveURL(`/teams/pitstops?year=${YEAR}`);
  const figures = page.getByTestId('pit-season-figures');
  await expect(figures).toContainText(/Quickest stop\s*−0\.90 s\s*24\.1 s · VER · Saudi Arabian/);
  await expect(figures).toContainText(/Quickest team\s*McLaren/);
  await expect(figures).toContainText(/Stops counted\s*10\s*1 long stop left out/);
  await expect(page.getByTestId('pit-season-top').locator('tbody tr').first()).toContainText(
    /Max Verstappen\s*Saudi Arabian\s*20\s*24\.100\s*−0\.90 s/,
  );
  await expect(page.getByTestId('pit-season-rounds').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('pit-season-rounds')).toContainText(
    /Bahrain\s*5\s*21\.0\s*Lando Norris\s*20\.200/,
  );
});

test('a season without pit stop data says so', async ({ page }) => {
  await page.route('**/api/pitstops/*', (route) => route.fulfill({ json: { year: YEAR, rounds: [] } }));
  await page.goto(`/teams/pitstops?year=${YEAR}`);
  await expect(page.getByTestId('pit-season-empty')).toContainText(`No pit stop data for ${YEAR}.`);
});
