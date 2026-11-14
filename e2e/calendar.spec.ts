import { expect, test } from '@playwright/test';
import type { CatalogResponse, ScheduleResponse } from '../packages/core/src/protocol/api';
import type { CatalogEntry } from '../packages/core/src/state/session';
import { seasonFixture } from './fixtures/season';

// The schedule and the replays. The schedule: a strip of every weekend to pick from and a panel on
// the one picked (sessions at your time or the track's, the podium once done). The replays, laid out
// as formula1.com's: the latest weekend to replay up front, then every weekend to narrow down.

const YEAR = new Date().getFullYear();
const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString();

test('the schedule: every weekend in the strip, the next one picked, a weekend done with its podium', async ({
  page,
}) => {
  // Races at 05:00 UTC: 14:00 in Tokyo.
  const today = new Date();
  const day = (n: number) => Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + n, 5);
  const round = (n: number, name: string, country: string, raceIn: number) => ({
    round: n,
    name,
    circuit: `${country} Circuit`,
    locality: country,
    country,
    timeZone: 'Asia/Tokyo',
    outline: [
      [0, 0],
      [100, 0],
      [100, 50],
      [0, 50],
    ] as [number, number][],
    sessions: [
      { name: 'Practice 1', kind: 'practice' as const, start: iso(day(raceIn - 2)) },
      { name: 'Qualifying', kind: 'qualifying' as const, start: iso(day(raceIn - 1)) },
      { name: 'Race', kind: 'race' as const, start: iso(day(raceIn)) },
    ],
  });
  const schedule: ScheduleResponse = {
    year: YEAR,
    rounds: [
      round(1, 'Bahrain Grand Prix', 'Bahrain', -30),
      round(2, 'Saudi Arabian Grand Prix', 'Saudi Arabia', -20),
      round(3, 'Australian Grand Prix', 'Australia', -10),
      round(4, 'Japanese Grand Prix', 'Japan', 5),
      round(5, 'Chinese Grand Prix', 'China', 12),
    ],
  };
  await page.route(`**/api/schedule?year=${YEAR}`, (r) => r.fulfill({ json: schedule }));
  await page.route(`**/api/season/${YEAR}`, (r) => r.fulfill({ json: seasonFixture(YEAR) }));
  await page.route('**/api/weather/**', (r) => r.fulfill({ status: 404, json: { error: 'none' } }));
  await page.goto('/schedule');

  await expect(page.getByTestId('next-session')).toContainText('Japanese Grand Prix');
  const strip = page.getByTestId('schedule-strip').getByTestId('schedule-round');
  await expect(strip).toHaveCount(5);
  await expect(strip.nth(0)).toContainText('Completed');
  await expect(strip.nth(3)).toContainText('Up next');
  await expect(strip.nth(4)).toContainText('Upcoming');
  await expect(strip.nth(3)).toHaveAttribute('aria-pressed', 'true');

  // The weekend next is picked; its sessions at the track's time on request.
  const panel = page.getByTestId('schedule-panel');
  await expect(panel).toContainText('Japan');
  await expect(panel).toContainText('Japanese Grand Prix');
  await expect(panel).toContainText('UTC+9');
  await panel.getByRole('button', { name: 'Track time' }).click();
  await expect(panel.getByTestId('schedule-sessions').getByRole('listitem').last()).toContainText('14:00');

  // A weekend done: its podium and results.
  await strip.nth(2).click();
  await expect(page).toHaveURL(/round=3/);
  await expect(panel).toContainText('Australian Grand Prix');
  await expect(panel.getByTestId('round-podium')).toHaveText(/1\s*LEC.*2\s*HAM.*3\s*VER/s);
  await expect(panel.getByRole('link', { name: 'Results' })).toHaveAttribute('href', `/results/${YEAR}/3`);

  // Step back a weekend.
  await page.getByRole('button', { name: 'Previous round' }).click();
  await expect(panel).toContainText('Saudi Arabian Grand Prix');

  // Without the globe the circuit lies tilted, a car lapping it; with reduced motion it waits.
  const car = page.getByTestId('schedule-stage-car');
  await expect(page.getByTestId('schedule-stage-track')).toBeVisible();
  await expect(car).toHaveCSS('animation-name', 'track-stage-lap');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(car).toHaveCSS('animation-name', 'none');
});

test('on a phone the schedule loads the globe only when asked', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.route('**/api/status', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), mapboxToken: 'pk.test' } });
  });
  // Mapbox turns the token down: no requests leave the test.
  await page.route(/mapbox\.com/, (route) =>
    route.fulfill({ status: 401, json: { message: 'Not Authorized' } }),
  );
  const mapbox: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('mapbox-gl')) mapbox.push(r.url());
  });
  await page.goto('/schedule');

  const load = page.getByTestId('schedule-load-globe');
  await expect(load).toBeVisible();
  await expect(page.getByTestId('schedule-stage')).toBeVisible();
  await expect(page.getByTestId('schedule-map')).toHaveCount(0);
  expect(mapbox).toEqual([]);

  await load.click();
  await expect(page.getByTestId('schedule-map')).toBeAttached();
  await expect(load).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('the replays: the latest weekend up front, every weekend to search and narrow down', async ({
  page,
}) => {
  const now = Date.now();
  const session = (
    id: string,
    meetingName: string,
    sessionName: string,
    kind: CatalogEntry['kind'],
    at: number,
    extra: Partial<CatalogEntry> = {},
  ): CatalogEntry => ({
    id,
    year: YEAR,
    meetingName,
    sessionName,
    kind,
    start: iso(at),
    sources: [],
    fidelity: 'full',
    prepared: false,
    replayable: true,
    ...extra,
  });
  const catalog: CatalogResponse = {
    year: YEAR,
    meetings: [
      {
        key: 'testing',
        year: YEAR,
        name: 'Pre-Season Testing',
        country: 'Bahrain',
        start: iso(now - 60 * DAY),
        sessions: [session('t1', 'Pre-Season Testing', 'Day 1', 'practice', now - 60 * DAY)],
      },
      {
        key: 'm1',
        year: YEAR,
        round: 1,
        name: 'Bahrain Grand Prix',
        country: 'Bahrain',
        start: iso(now - 20 * DAY),
        sessions: [
          session('a1', 'Bahrain Grand Prix', 'Qualifying', 'qualifying', now - 19 * DAY),
          session('a2', 'Bahrain Grand Prix', 'Race', 'race', now - 18 * DAY, { prepared: true }),
        ],
      },
      {
        key: 'm2',
        year: YEAR,
        round: 2,
        name: 'Chinese Grand Prix',
        country: 'China',
        start: iso(now - 6 * DAY),
        sessions: [
          session('b1', 'Chinese Grand Prix', 'Sprint Qualifying', 'sprint-qualifying', now - 6 * DAY),
          session('b2', 'Chinese Grand Prix', 'Sprint', 'sprint', now - 5 * DAY),
          session('b3', 'Chinese Grand Prix', 'Qualifying', 'qualifying', now - 5 * DAY + 3600_000),
          session('b4', 'Chinese Grand Prix', 'Race', 'race', now - 4 * DAY),
        ],
      },
      {
        key: 'm3',
        year: YEAR,
        round: 3,
        name: 'Japanese Grand Prix',
        country: 'Japan',
        start: iso(now + 10 * DAY),
        sessions: [
          session('c1', 'Japanese Grand Prix', 'Race', 'race', now + 12 * DAY, { replayable: false }),
        ],
      },
    ],
    sources: { openf1: 'ok', jolpica: 'ok', archive: 'ok' },
  };
  await page.route(`**/api/catalog?year=${YEAR}`, (r) => r.fulfill({ json: catalog }));
  await page.route('**/api/game/sessions', (r) => r.fulfill({ json: [] }));
  await page.goto('/replays');

  const latest = page.getByTestId('replay-latest');
  await expect(latest).toContainText('Chinese Grand Prix');
  await expect(latest.getByRole('link', { name: 'Watch: Race' })).toHaveAttribute('href', '/replays/b4');

  // The latest first, testing last; the weekend still to come is on the schedule instead.
  const cards = page.getByTestId('meetings').locator('article');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText('Chinese Grand Prix');
  await expect(cards.nth(2)).toContainText('Pre-Season Testing');
  await expect(page.getByTestId('meetings')).not.toContainText('Japanese Grand Prix');

  await page.getByTestId('replay-filter-race').click();
  await expect(page.getByTestId('meetings').getByTestId('session-link')).toHaveCount(2);
  await page.getByTestId('replay-filter-sprint').click();
  await expect(page.getByTestId('meetings').getByTestId('session-link')).toHaveText([
    /Sprint Qualifying/,
    /Sprint/,
  ]);
  await page.getByTestId('replay-filter-stored').click();
  await expect(cards).toHaveCount(1);
  await expect(page.getByTestId('meetings').getByTestId('replay-download')).toHaveAttribute(
    'href',
    /\/api\/replays\/a2\/download$/,
  );

  await page.getByTestId('replay-filter-all').click();
  await page.getByTestId('replay-search').fill('bahr');
  await expect(cards).toHaveCount(2);
  await page.getByTestId('replay-search').fill('nowhere');
  await expect(page.getByText('Nothing matches.')).toBeVisible();
});
