import { describe, expect, it } from 'vitest';
import { teamLogo } from './teamlogos';

describe('team logos', () => {
  it('points at formula1.com’s logo for the season', () => {
    expect(teamLogo('red_bull', 2026, 'colour', 256, 2026)).toBe(
      'https://media.formula1.com/image/upload/c_fit,h_256/q_auto/v1740000001/common/f1/2026/redbullracing/2026redbullracinglogo.webp',
    );
    expect(teamLogo('mercedes', 2025, 'white', 64, 2026)).toMatch(
      /h_64\/.*\/2025\/mercedes\/2025mercedeslogowhite\.webp$/,
    );
  });

  it('takes the white logo where the coloured one is black', () => {
    expect(teamLogo('mercedes', 2026, 'colour', 256, 2026)).toMatch(/2026mercedeslogowhite\.webp$/);
  });

  it('follows renamed teams', () => {
    expect(teamLogo('rb', 2024, 'colour', 256, 2026)).toMatch(/\/2024\/rb\/2024rblogo\.webp$/);
    expect(teamLogo('rb', 2025, 'colour', 256, 2026)).toMatch(/\/2025\/racingbulls\//);
    expect(teamLogo('haas', 2024, 'colour', 256, 2026)).toMatch(/\/2024\/haas\//);
    expect(teamLogo('haas', 2026, 'colour', 256, 2026)).toMatch(/\/2026\/haasf1team\//);
  });

  it('has none before 2024, for unknown teams, and takes this year’s for a later one', () => {
    expect(teamLogo('ferrari', 2023)).toBeUndefined();
    expect(teamLogo('minardi', 2026)).toBeUndefined();
    expect(teamLogo('ferrari', 2027, 'colour', 256, 2026)).toMatch(/\/2026\/ferrari\//);
  });
});
