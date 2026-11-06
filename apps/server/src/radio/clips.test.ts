import { describe, expect, it } from 'vitest';
import { isRadioPath } from './clips';

describe('radio path validation', () => {
  it('accepts team radio clips only', () => {
    expect(
      isRadioPath(
        '2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/TeamRadio/VER_3_20261025_155317.mp3',
      ),
    ).toBe(true);
    expect(
      isRadioPath(
        '2026/2026-11-08_São_Paulo_Grand_Prix/2026-11-06_Practice_2/TeamRadio/NOR_4_20261106_190512.mp3',
      ),
    ).toBe(true);
    expect(
      isRadioPath('2026/2026-10-25_United_States_Grand_Prix/2026-10-25_Race/TimingData.jsonStream'),
    ).toBe(false);
    expect(isRadioPath('../etc/passwd')).toBe(false);
    expect(isRadioPath('2026/../../x/TeamRadio/a.mp3')).toBe(false);
    expect(isRadioPath('https://evil.example/TeamRadio/a.mp3')).toBe(false);
    expect(isRadioPath('2026/São/../TeamRadio/a.mp3')).toBe(false);
    expect(isRadioPath('2026/a b/c/TeamRadio/a.mp3')).toBe(false);
  });
});
