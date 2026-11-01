import { expect, test } from '@playwright/test';

// The title fight on the standings page: who can still win it, and how the leader clinches it.

const row = (position: number, code: string, name: string, points: number, wins: number) => ({
  position,
  positionText: String(position),
  points,
  wins,
  name,
  code,
  team: 'Team',
});
const round = (n: number, name: string) => ({
  round: n,
  name,
  circuit: '',
  locality: '',
  country: '',
  sessions: [{ name: 'Race', kind: 'race', start: `2026-11-${String(n).padStart(2, '0')}T18:00:00Z` }],
});

test('the title fight: who can still win it, and where the rival must finish for it to be decided', async ({
  page,
}) => {
  await page.route('**/api/standings?year=2026', (r) =>
    r.fulfill({
      json: {
        year: 2026,
        round: 21,
        drivers: [
          row(1, 'ANT', 'Andrea Kimi Antonelli', 300, 8),
          row(2, 'RUS', 'George Russell', 270, 4),
          row(3, 'VER', 'Max Verstappen', 200, 3),
        ],
        constructors: [],
      },
    }),
  );
  await page.route('**/api/schedule?year=2026', (r) =>
    r.fulfill({
      json: {
        year: 2026,
        rounds: [
          round(21, 'Las Vegas Grand Prix'),
          round(22, 'Qatar Grand Prix'),
          round(23, 'Abu Dhabi Grand Prix'),
        ],
      },
    }),
  );
  await page.route('**/api/season/*', (r) => r.fulfill({ status: 404, json: {} }));
  await page.goto('/standings?year=2026');
  const fight = page.getByTestId('title-fight');
  await expect(fight).toContainText('2 Grands Prix left: up to 50 points for a driver.');
  // RUS can still win; VER, 100 behind, can't.
  await expect(page.getByTestId('title-contenders').locator('li')).toHaveCount(2);
  await expect(page.getByTestId('title-contenders')).toContainText('30 behind, can reach 320');
  // 30 ahead with two to go: clinched in Qatar if RUS can't get within 25.
  const next = page.getByTestId('title-next');
  await expect(next).toContainText('Antonelli is champion at the Qatar Grand Prix if he finishes:');
  await expect(next.locator('li').first()).toHaveText('P1: whatever the others do');
  await expect(next.locator('li').nth(1)).toHaveText('P2: RUS P2 or lower');
  await expect(next.locator('li').last()).toHaveText('outside the points: RUS P8 or lower');
});

test('the title widget: live, who would be champion if the race ended now', async ({ page }) => {
  await page.route('**/api/standings?year=2026', (r) =>
    r.fulfill({
      json: { year: 2026, round: 1, drivers: [row(1, 'RIV', 'Alex Rivera', 248, 2)], constructors: [] },
    }),
  );
  await page.route('**/api/schedule?year=2026', (r) =>
    r.fulfill({
      json: { year: 2026, rounds: [round(1, 'Opener'), round(2, 'Demo Grand Prix'), round(3, 'Finale')] },
    }),
  );
  // Lap 12 of the demo race, which carries F1's live prediction: RIV 33 ahead of KOV, with one
  // race left after it (25 points) RIV would be champion.
  await page.goto('/overlay/title?replay=demo-race&lap=12&pause=1');
  const widget = page.getByTestId('ov-title');
  await expect(widget).toHaveAttribute('data-live', '');
  await expect(widget).toContainText('If the race ended now');
  await expect(page.getByTestId('ov-title-champion')).toContainText(/RIV\s*would be champion/i);
});
