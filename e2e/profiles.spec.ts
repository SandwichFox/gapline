import { expect, test } from '@playwright/test';
import { seasonFixture, standingsFixture } from './fixtures/season';

// The driver and team pages, with the season stood in for (no network) and no headshots.

const YEAR = 2025;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(YEAR) }));
  await page.route('**/api/standings?**', (route) => route.fulfill({ json: standingsFixture(YEAR) }));
  await page.route('**/api/headshots/*', (route) => route.fulfill({ json: {} }));
  // formula1.com's team logos and driver photos, stood in for by a pixel.
  await page.route('**/api/media/media.formula1.com/**', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );
});

test('the drivers in championship order, each leading to their page', async ({ page }) => {
  await page.goto(`/drivers?year=${YEAR}`);
  const cards = page.getByTestId('driver-card');
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toContainText(/P1\s*Max\s*Verstappen\s*Red Bull\s*66/);
  // The season's photo from formula1.com, cut to head and shoulders.
  await expect(cards.first().getByTestId('driver-photo')).toHaveAttribute(
    'src',
    /c_fill,g_north,.*\/2025\/redbullracing\/maxver01\/2025redbullracingmaxver01right\.webp$/,
  );
  await cards.first().click();
  await expect(page).toHaveURL(`/drivers/verstappen?year=${YEAR}`);
  await expect(page.getByTestId('profile-standing')).toContainText('P1');
  await expect(page.getByTestId('profile-figures')).toContainText(/Lead over Leclerc\s*\+2/);
});

test('a driver’s season: figures, teammate duel and weekend by weekend', async ({ page }) => {
  await page.goto(`/drivers/leclerc?year=${YEAR}`);
  await expect(page.getByTestId('profile-header')).toContainText('Leclerc');
  await expect(page.getByTestId('profile-figures')).toContainText(/Behind Verstappen\s*−2/);
  // Leclerc 64 against Hamilton's 34: ahead in all three Grands Prix.
  await expect(page.getByTestId('profile-figures')).toContainText(/Vs teammate\s*\+30\s*ahead of Hamilton/);
  await expect(page.getByTestId('tile-wins')).toContainText(/Grand Prix wins\s*1/);
  await expect(page.getByTestId('tile-poles')).toContainText(/Poles\s*2/);
  await expect(page.getByTestId('head-to-head')).toContainText(/3\s*Ahead in the Grand Prix\s*0/);
  const rows = page.getByTestId('profile-results').locator('tbody tr');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText(/Australian\s*POLE/);
  await expect(page.getByTestId('finish-distribution')).toContainText('P1');
  await page.getByRole('link', { name: 'Ferrari' }).first().click();
  await expect(page).toHaveURL(`/teams/ferrari?year=${YEAR}`);
});

test('the teams in championship order and a team’s season', async ({ page }) => {
  await page.goto(`/teams?year=${YEAR}`);
  const cards = page.getByTestId('team-card');
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toContainText(/P1\s*Ferrari/);
  await expect(cards.first()).toContainText('98');
  // The season's car from formula1.com, with the team's logo in white by its name.
  await expect(cards.first().getByTestId('team-car')).toHaveAttribute(
    'src',
    /c_lfill,w_700\/.*\/2025\/ferrari\/2025ferraricarright\.webp$/,
  );
  await expect(cards.first().getByTestId('team-logo')).toHaveAttribute(
    'src',
    /\/2025\/ferrari\/2025ferrarilogowhite\.webp$/,
  );
  await cards.first().click();
  await expect(page.getByTestId('profile-standing')).toContainText(/P1\s*98 pts/);
  await expect(page.getByTestId('team-drivers').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('team-drivers').locator('li').first()).toContainText(/Charles Leclerc\s*64/);
  await expect(page.getByTestId('team-results').locator('tbody tr')).toHaveCount(3);
  await page.getByTestId('team-drivers').getByRole('link').last().click();
  await expect(page).toHaveURL(`/drivers/hamilton?year=${YEAR}`);
});

test('the standings and the season link to the driver pages', async ({ page }) => {
  await page.goto(`/standings?year=${YEAR}`);
  await expect(
    page.getByTestId('driver-standings').getByRole('link', { name: 'Max Verstappen' }),
  ).toHaveAttribute('href', `/drivers/verstappen?year=${YEAR}`);
  await page.goto(`/season?year=${YEAR}`);
  await page.getByTestId('season-gp').getByRole('link', { name: 'Lando Norris' }).click();
  await expect(page).toHaveURL(`/drivers/norris?year=${YEAR}`);
});

test('a season without results points to the year before', async ({ page }) => {
  await page.route('**/api/season/*', (route) =>
    route.fulfill({ json: { year: YEAR, rounds: [], drivers: [], teams: [] } }),
  );
  await page.goto(`/drivers?year=${YEAR}`);
  await expect(page.getByTestId('profile-empty')).toContainText(`No results for ${YEAR} yet.`);
});

test('a team of the current season with its car and facts', async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(2026) }));
  await page.goto('/teams/ferrari?year=2026');
  await expect(page.getByTestId('profile-header').getByTestId('team-car')).toHaveAttribute(
    'src',
    /\/2026\/ferrari\/2026ferraricarright\.webp$/,
  );
  const facts = page.getByTestId('team-facts');
  await expect(facts).toContainText(/Base\s*Maranello, Italy/);
  await expect(facts).toContainText(/Chassis\s*SF-26/);
  await expect(facts).toContainText(/Power unit\s*Ferrari/);
});

test('earlier seasons have no team facts', async ({ page }) => {
  await page.goto(`/teams/ferrari?year=${YEAR}`);
  await expect(page.getByTestId('profile-standing')).toBeVisible();
  await expect(page.getByTestId('team-facts')).toHaveCount(0);
});

test('drivers and teams show their nationality’s flag', async ({ page }) => {
  await page.goto(`/drivers/leclerc?year=${YEAR}`);
  const header = page.getByTestId('profile-header');
  await expect(header).toContainText('Monegasque');
  await expect(header.getByTestId('nationality-flag')).toHaveAttribute('src', /\/flags\/Monaco\.jpg$/);
  await page.goto(`/teams/ferrari?year=${YEAR}`);
  await expect(page.getByTestId('profile-header').getByTestId('nationality-flag')).toHaveAttribute(
    'src',
    /\/flags\/Italy\.jpg$/,
  );
});
