import { expect, test } from '@playwright/test';
import { seasonFixture, standingsFixture } from './fixtures/season';

// The season page and the standings charts, with the season stood in for (no network).

const YEAR = 2025;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/season/*', (route) => route.fulfill({ json: seasonFixture(YEAR) }));
  await page.route('**/api/standings?**', (route) => route.fulfill({ json: standingsFixture(YEAR) }));
});

test('the Grands Prix: pole, sprint and podium, with links to the results', async ({ page }) => {
  await page.goto(`/season?year=${YEAR}`);
  const rows = page.getByTestId('season-gp').locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('Lando Norris');
  // Winner and team, pole, sprint winner, then second and third.
  await expect(rows.nth(1)).toContainText(
    /Saudi Arabian Grand Prix.*Max Verstappen\s*Red Bull.*LEC.*VER.*LEC.*NOR/,
  );
  // The winner with their photo, the others as small photos.
  await expect(rows.nth(1).getByTestId('driver-chip')).toHaveCount(4);
  await expect(rows.nth(0).getByRole('link', { name: 'Bahrain Grand Prix' })).toHaveAttribute(
    'href',
    `/results/${YEAR}/1`,
  );
  // The round still to come has no result to link to.
  await expect(rows.nth(3).getByRole('link')).toHaveCount(0);
});

test('the season’s figures: the leader, the most wins and poles, the winners, how far along', async ({
  page,
}) => {
  await page.goto(`/season?year=${YEAR}`);
  const figures = page.getByTestId('season-figures');
  // The leader as a card in their team's colour.
  const leader = figures.getByTestId('driver-card');
  await expect(leader).toContainText('Verstappen');
  await expect(leader).toHaveAttribute('href', `/drivers/verstappen?year=${YEAR}`);
  await expect(figures.getByTestId('season-leader')).toHaveText('66 pts');
  // Three winners with a win each; Leclerc alone with two poles.
  await expect(figures).toContainText(/Most wins\s*1.*VER, LEC, NOR/);
  await expect(figures).toContainText(/Most poles\s*2.*Charles Leclerc/);
  await expect(figures).toContainText(/Winners\s*3/);
  await expect(figures).toContainText('3 / 4');
});

test('the results matrix in championship order, with retirements', async ({ page }) => {
  await page.goto(`/season?year=${YEAR}`);
  await page.getByRole('button', { name: 'Results' }).click();
  await expect(page).toHaveURL(/view=matrix/);
  const rows = page.getByTestId('season-row');
  await expect(rows.first()).toContainText('VER');
  await expect(rows.first().locator('td').last()).toHaveText('66');
  const cells = (code: string) => rows.filter({ hasText: code }).locator('td');
  // Three rounds raced: the upcoming one gets no column.
  await expect(cells('HAM')).toHaveCount(5);
  await expect(cells('HAM').nth(1)).toHaveText('DNF');
  await expect(cells('RUS').nth(2)).toHaveText('DNS');
  await expect(cells('PIA').nth(3)).toHaveText('DSQ');
});

test('how often each driver finished where, with and without sprints', async ({ page }) => {
  await page.goto(`/season?year=${YEAR}&view=distribution`);
  const p1 = page.getByTestId('season-distribution').locator('tr', { hasText: 'VER' }).locator('td').nth(1);
  await expect(p1).toHaveText('1');
  await page.getByLabel('Include sprints').check();
  await expect(p1).toHaveText('2');
});

test('the standings show the championship computed round by round', async ({ page }) => {
  await page.goto(`/standings?year=${YEAR}`);
  await expect(page.getByTestId('driver-standings')).toContainText('Max Verstappen');
  await expect(page.getByTestId('standings-podium').getByRole('listitem').first()).toContainText('66');
  const charts = page.getByTestId('championship-charts');
  await expect(charts.getByTestId('standings-evolution')).toBeVisible();
  await expect(charts.getByTestId('point-share').locator('li').first()).toContainText('VER');
  // Sorting the statistics: only Hamilton retired (Piastri was disqualified).
  const stats = charts.getByTestId('season-stats').locator('tbody tr');
  await expect(stats.first()).toContainText('VER');
  await charts.getByRole('button', { name: 'DNF' }).click();
  await expect(stats.first()).toContainText('HAM');
  // By team: Ferrari leads on points.
  await page.getByRole('radio', { name: 'Constructors' }).click();
  await expect(charts.getByTestId('point-share').locator('li').first()).toContainText('Ferrari');
});

test('the standings switch between drivers and constructors with photos, logos and the gap', async ({
  page,
}) => {
  await page.goto(`/standings?year=${YEAR}`);
  const drivers = page.getByTestId('driver-standings');
  await expect(drivers.getByTestId('standings-gap').first()).toHaveText('Leader');
  await expect(drivers.getByTestId('standings-gap').nth(1)).toHaveText(/^−\d+$/);
  await page.getByRole('radio', { name: 'Constructors' }).click();
  await expect(page).toHaveURL(/view=teams/);
  const teams = page.getByTestId('constructor-standings');
  await expect(teams.locator('tbody tr').first()).toContainText('Ferrari');
  await expect(page.getByTestId('standings-podium').getByTestId('team-card').first()).toHaveAttribute(
    'href',
    `/teams/ferrari?year=${YEAR}`,
  );
});

test('a weekend’s results: the top three as cards, the rest with photos and teams', async ({ page }) => {
  const row = (
    position: string,
    code: string,
    name: string,
    driverId: string,
    teamId: string,
    time: string,
  ) => ({
    position,
    number: position,
    code,
    name,
    team: teamId === 'ferrari' ? 'Ferrari' : 'Red Bull',
    driverId,
    teamId,
    color: '#3671c6',
    grid: Number(position),
    laps: 57,
    time,
    status: 'Finished',
    points: [25, 18, 15, 12][Number(position) - 1],
  });
  await page.route(`**/api/results/${YEAR}/1`, (r) =>
    r.fulfill({
      json: {
        year: YEAR,
        round: 1,
        name: 'Bahrain Grand Prix',
        circuit: 'Bahrain International Circuit',
        date: `${YEAR}-03-02`,
        race: [
          row('1', 'VER', 'Max Verstappen', 'verstappen', 'red_bull', '1:31:44.742'),
          row('2', 'LEC', 'Charles Leclerc', 'leclerc', 'ferrari', '+22.457'),
          row('3', 'HAM', 'Lewis Hamilton', 'hamilton', 'ferrari', '+25.110'),
          row('4', 'PER', 'Sergio Pérez', 'perez', 'red_bull', '+39.669'),
        ],
        sprint: [],
        qualifying: [row('1', 'LEC', 'Charles Leclerc', 'leclerc', 'ferrari', '')],
      },
    }),
  );
  await page.goto(`/results/${YEAR}/1`);
  await expect(page.getByTestId('results-hero')).toContainText(`Bahrain Grand Prix ${YEAR}`);
  const podium = page.getByTestId('results-podium').getByTestId('driver-card');
  await expect(podium).toHaveCount(3);
  await expect(podium.first()).toHaveAttribute('href', `/drivers/verstappen?year=${YEAR}`);
  await expect(podium.first().getByTestId('card-stat')).toContainText('1:31:44.742');
  const rows = page.getByTestId('results').locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toContainText(/Sergio Pérez.*Red Bull/);
  await expect(rows.nth(3).getByRole('link', { name: 'Sergio Pérez' })).toHaveAttribute(
    'href',
    `/drivers/perez?year=${YEAR}`,
  );
  await page.getByRole('button', { name: 'Qualifying' }).click();
  await expect(rows).toHaveCount(1);
});
