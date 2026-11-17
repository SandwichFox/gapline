import { expect, test, type Page } from '@playwright/test';
import type { CatalogResponse, ResultsResponse, ScheduleResponse } from '../packages/core/src/protocol/api';
import { standingsFixture } from './fixtures/season';

// The start page, and where the app opens: Home, or Live while a session is on.

const YEAR = new Date().getFullYear();
const DAY = 86400_000;
const iso = (t: number) => new Date(t).toISOString();

/** Last weekend's race is over; the next weekend starts in two days. */
async function season(page: Page) {
  const now = Date.now();
  const weekend = (round: number, name: string, at: number) => ({
    round,
    name,
    circuit: 'Circuit',
    locality: 'Town',
    country: 'Country',
    outline: [
      [0, 0],
      [100, 0],
      [100, 50],
      [0, 50],
    ] as [number, number][],
    sessions: [
      { name: 'Practice 1', kind: 'practice' as const, start: iso(at) },
      { name: 'Qualifying', kind: 'qualifying' as const, start: iso(at + DAY) },
      { name: 'Race', kind: 'race' as const, start: iso(at + 2 * DAY) },
    ],
  });
  const schedule: ScheduleResponse = {
    year: YEAR,
    rounds: [
      weekend(1, 'Lastweek Grand Prix', now - 9 * DAY),
      weekend(2, 'Nextweek Grand Prix', now + 2 * DAY),
    ],
  };
  const row = (position: string, code: string, name: string, time: string) => ({
    position,
    number: position,
    code,
    name,
    team: 'Team',
    status: 'Finished',
    time,
  });
  const results: ResultsResponse = {
    year: YEAR,
    round: 1,
    name: 'Lastweek Grand Prix',
    circuit: 'Circuit',
    date: iso(now - 7 * DAY).slice(0, 10),
    race: [
      row('1', 'VER', 'Max Verstappen', '1:30:00.000'),
      row('2', 'LEC', 'Charles Leclerc', '+1.000'),
      row('3', 'NOR', 'Lando Norris', '+2.000'),
    ],
    sprint: [],
    qualifying: [],
  };
  const session = (id: string, sessionName: string, kind: 'race' | 'practice', start: number) => ({
    id,
    year: YEAR,
    round: 1,
    meetingName: 'Lastweek Grand Prix',
    sessionName,
    kind,
    start: iso(start),
    sources: [],
    fidelity: 'full' as const,
    prepared: kind === 'practice',
    replayable: true,
  });
  const catalog: CatalogResponse = {
    year: YEAR,
    meetings: [
      {
        key: 'm1',
        year: YEAR,
        round: 1,
        name: 'Lastweek Grand Prix',
        sessions: [
          session('9001', 'Practice 1', 'practice', now - 9 * DAY),
          session('9005', 'Race', 'race', now - 7 * DAY),
        ],
      },
    ],
    sources: { openf1: 'ok', jolpica: 'ok', archive: 'unavailable' },
  };
  await page.route(`**/api/schedule?year=${YEAR}`, (r) => r.fulfill({ json: schedule }));
  // No constructors' table yet: the start page says so.
  await page.route(`**/api/standings?year=${YEAR}`, (r) =>
    r.fulfill({ json: { ...standingsFixture(YEAR), constructors: [] } }),
  );
  await page.route(`**/api/results/${YEAR}/1`, (r) => r.fulfill({ json: results }));
  await page.route(`**/api/catalog?year=${YEAR}`, (r) => r.fulfill({ json: catalog }));
  await page.route('**/api/game/sessions', (r) => r.fulfill({ json: [] }));
}

/**
 * The server's status with nothing on: the demo session is simulated as live, and game.spec may be
 * playing an F1 25 race into the same server meanwhile.
 */
async function nothingOn(page: Page) {
  await page.route('**/api/status', async (route) => {
    const res = await route.fetch();
    const status = await res.json();
    const game = status.game && { ...status.game, receiving: false };
    await route.fulfill({ response: res, json: { ...status, onAir: false, game } });
  });
}

test('the app opens on the start page when nothing is on', async ({ page }) => {
  await season(page);
  await nothingOn(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('home-live')).toHaveCount(0);
  const tabs = page.getByRole('navigation', { name: 'Pages' });
  await expect(tabs.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

  // The next session with a countdown to it, and the rest of its weekend.
  const next = page.getByTestId('next-session');
  await expect(next.getByRole('heading', { name: 'Nextweek Grand Prix' })).toBeVisible();
  await expect(next).toContainText('Practice 1');
  await expect(next.getByRole('timer')).toContainText(/0[12]\s*days/i);
  await expect(next.getByRole('listitem')).toHaveCount(3);

  // The tiles: the last race's winner and podium with its replay, the calendar, the title leader.
  const last = page.getByTestId('last-race');
  await expect(last).toContainText('Lastweek Grand Prix');
  await expect(last.getByTestId('last-race-podium').getByRole('listitem')).toHaveText([
    /Max Verstappen/,
    /Charles Leclerc/,
    /Lando Norris/,
  ]);
  await expect(last.getByRole('link', { name: 'Watch replay' })).toHaveAttribute('href', '/replays/9005');
  await expect(page.getByTestId('home-calendar')).toContainText('Round 2 of 2');
  // Its circuit lies tilted as on the schedule, a car lapping it.
  await expect(page.getByTestId('home-calendar-track')).toBeVisible();
  await expect(page.getByTestId('home-calendar-car')).toHaveCSS('animation-name', 'track-stage-lap');
  await expect(page.getByTestId('season-done')).toContainText('50 % of the season done');
  await expect(page.getByTestId('title-leader')).toContainText(
    /Verstappen.*66.*2 pts ahead of Charles Leclerc/s,
  );
  // Both championships side by side, as on formula1dashboard.com; no constructors' table yet.
  const drivers = page.getByTestId('home-driver-standings');
  await expect(drivers).toContainText('after round 3');
  await expect(drivers.locator('tbody').getByRole('row').first()).toContainText(/1.*Max Verstappen.*66/);
  await expect(drivers.getByRole('link', { name: 'View full standings' })).toHaveAttribute(
    'href',
    `/standings?year=${YEAR}`,
  );
  await expect(page.getByTestId('home-team-standings')).toContainText('No standings yet.');
  await expect(page.getByTestId('recent-sessions').getByRole('link', { name: /Practice 1/ })).toHaveAttribute(
    'href',
    '/replays/9001',
  );

  // The reminder button leads to the reminders in the settings.
  await next.getByRole('link', { name: 'Remind me' }).click();
  await expect(page).toHaveURL(/\/settings#notifications$/);
  await expect(page.locator('#notifications')).toBeInViewport();

  // The Live tab is Live, nothing on or not.
  await tabs.getByRole('link', { name: 'Live' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
});

test('the app opens on Live while a session is on, or as set', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page).toHaveURL(/\/$/);

  // Always Home.
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Home' }).click();
  await page.goto('/');
  await expect(page).toHaveURL(/\/home$/);

  // Always Live, even with nothing on.
  await nothingOn(page);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Live', exact: true }).click();
  await page.goto('/');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  await expect(page).toHaveURL(/\/$/);
});

test('a session on now is one tap from the start page', async ({ page }) => {
  await season(page);
  await page.goto('/home');
  // The next session hasn't started; the live timing is on (the simulated demo race).
  await expect(page.getByTestId('next-session').getByRole('timer')).toBeVisible();
  const live = page.getByTestId('home-live');
  await expect(live).toContainText('On now: Demo Grand Prix');
  await live.getByRole('link', { name: 'Watch live' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
});

test('the Broadcast start page follows its desktop and phone hierarchy', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('gapline.settings', JSON.stringify({ state: { design: 'broadcast' }, version: 4 })),
  );
  await season(page);
  const base = standingsFixture(YEAR);
  await page.route(`**/api/standings?year=${YEAR}`, (r) =>
    r.fulfill({
      json: {
        ...base,
        drivers: [
          ...base.drivers,
          {
            id: 'norris',
            position: 3,
            positionText: '3',
            points: 59,
            wins: 0,
            name: 'Lando Norris',
            code: 'NOR',
            teamId: 'mclaren',
          },
          {
            id: 'hamilton',
            position: 4,
            positionText: '4',
            points: 34,
            wins: 0,
            name: 'Lewis Hamilton',
            code: 'HAM',
            teamId: 'ferrari',
          },
          {
            id: 'piastri',
            position: 5,
            positionText: '5',
            points: 27,
            wins: 0,
            name: 'Oscar Piastri',
            code: 'PIA',
            teamId: 'mclaren',
          },
        ],
      },
    }),
  );
  await page.goto('/home');

  const next = page.getByTestId('next-session');
  const calendar = page.getByTestId('home-calendar');
  const drivers = page.getByTestId('home-driver-standings');
  const teams = page.getByTestId('home-team-standings');
  await expect(page.getByTestId('home-live')).toBeVisible();
  await expect(page.getByTestId('home-game-progress')).toBeVisible();
  await expect(next).toContainText('Nextweek Grand Prix');
  await expect(drivers.locator('tbody tr:visible')).toHaveCount(5);

  const nextBox = (await next.boundingBox())!;
  const calendarBox = (await calendar.boundingBox())!;
  const driversBox = (await drivers.boundingBox())!;
  const teamsBox = (await teams.boundingBox())!;
  expect(nextBox.x + nextBox.width).toBeLessThan(calendarBox.x);
  expect(driversBox.y).toBeGreaterThan(nextBox.y + nextBox.height);
  expect(driversBox.y).toBeCloseTo(teamsBox.y, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  const phoneNext = (await next.boundingBox())!;
  const phoneDrivers = (await drivers.boundingBox())!;
  expect(phoneDrivers.y).toBeGreaterThan(phoneNext.y + phoneNext.height);
  await expect(drivers.locator('tbody tr:visible')).toHaveCount(3);
  await expect(page.getByTestId('home-live')).toBeInViewport();
});

test('watching stays on Live when the session ends', async ({ page }) => {
  // On when the app opens, over at the next status poll.
  let polls = 0;
  await page.route('**/api/status', async (route) => {
    const res = await route.fetch();
    const status = { ...(await res.json()), onAir: polls++ === 0 };
    await route.fulfill({ response: res, json: status });
  });
  // The page's clock skips ahead to the next poll instead of waiting for it.
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
  const next = page.waitForRequest('**/api/status');
  await page.clock.fastForward(15_000);
  await next;
  await expect.poll(() => polls).toBeGreaterThan(1);
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('tower-row')).toHaveCount(10);
});
