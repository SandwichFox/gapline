import { describe, expect, it } from 'vitest';
import {
  cachedImage,
  countryCodeFlag,
  countryFlag,
  driverPhoto,
  driverRef,
  nationalityFlag,
  teamCar,
  teamIdFromName,
  teamLogo,
} from './f1media';

describe('team logos', () => {
  it('points at formula1.com’s logo for the season', () => {
    expect(teamLogo('red_bull', 2026, 'colour', 256, 2026)).toBe(
      '/api/media/media.formula1.com/image/upload/c_fit,h_256/q_auto/v1740000001/common/f1/2026/redbullracing/2026redbullracinglogo.webp',
    );
    expect(teamLogo('mercedes', 2025, 'white', 64, 2026)).toMatch(
      /h_64\/.*\/2025\/mercedes\/2025mercedeslogowhite\.webp$/,
    );
  });

  it('takes the white logo where the coloured one is black', () => {
    expect(teamLogo('mercedes', 2026, 'colour', 256, 2026)).toMatch(/2026mercedeslogowhite\.webp$/);
  });

  it('follows renamed teams', () => {
    expect(teamLogo('rb', 2024, 'colour', 256, 2026)).toMatch(
      /\/2025\/racingbulls\/2025racingbullslogo\.webp$/,
    );
    expect(teamLogo('rb', 2025, 'colour', 256, 2026)).toMatch(/\/2025\/racingbulls\//);
    // 2024 takes 2025's cut-out logo; its photos keep 2024's names.
    expect(teamLogo('haas', 2024, 'colour', 256, 2026)).toMatch(/\/2025\/haasf1team\//);
    expect(teamLogo('haas', 2026, 'colour', 256, 2026)).toMatch(/\/2026\/haasf1team\//);
  });

  it('has none before 2024, for unknown teams, and takes this year’s for a later one', () => {
    expect(teamLogo('ferrari', 2023)).toBeUndefined();
    expect(teamLogo('minardi', 2026)).toBeUndefined();
    expect(teamLogo('ferrari', 2027, 'colour', 256, 2026)).toMatch(/\/2026\/ferrari\//);
  });
});

describe('driver photos', () => {
  it('takes formula1.com’s reference from an OpenF1 headshot, or makes it from the name', () => {
    const openf1 =
      'https://media.formula1.com/d_driver_fallback_image.png/content/dam/fom-website/drivers/K/ANDANT01_Kimi_Antonelli/andant01.png.transform/1col/image.png';
    expect(driverRef('Kimi Antonelli', openf1)).toBe('andant01');
    expect(driverRef('Arvid Lindblad')).toBe('arvlin01');
    expect(driverRef('Nico Hülkenberg')).toBe('nichul01');
    expect(driverRef('Andrea Kimi Antonelli')).toBe('andant01');
    expect(driverRef('Zhou')).toBeUndefined();
  });

  it('prefers the live timing’s reference', () => {
    expect(driverRef('Max VERSTAPPEN', undefined, 'MAXVER01')).toBe('maxver01');
    expect(driverRef('Kimi ANTONELLI', undefined, 'ANDANT01')).toBe('andant01');
    expect(driverRef('Alex RIVERA', undefined, 'not-a-ref')).toBe('aleriv01');
    expect(
      driverPhoto({ name: 'Kimi ANTONELLI', team: 'mercedes', reference: 'ANDANT01' }, 2026, 96, undefined, 2026),
    ).toMatch(/\/2026\/mercedes\/andant01\/2026mercedesandant01right\.webp$/);
  });

  it('points at the season’s photo for the driver’s team, cut to head and shoulders', () => {
    expect(driverPhoto({ name: 'Arvid Lindblad', team: 'rb' }, 2026, 440, undefined, 2026)).toBe(
      '/api/media/media.formula1.com/image/upload/c_fill,g_north,w_440,h_440/q_auto/v1740000001/common/f1/2026/racingbulls/arvlin01/2026racingbullsarvlin01right.webp',
    );
    expect(driverPhoto({ name: 'Nico Hülkenberg', team: 'haas' }, 2024, 200, undefined, 2026)).toMatch(
      /w_200,h_200\/.*\/2024\/haas\/nichul01\/2024haasnichul01right\.webp$/,
    );
  });

  it('has none before 2024, after this year, or for a team formula1.com does not list', () => {
    expect(driverPhoto({ name: 'Max Verstappen', team: 'red_bull' }, 2023)).toBeUndefined();
    expect(
      driverPhoto({ name: 'Max Verstappen', team: 'red_bull' }, 2027, 440, undefined, 2026),
    ).toBeUndefined();
    expect(driverPhoto({ name: 'Pedro Diniz', team: 'arrows' }, 2026)).toBeUndefined();
  });
});

describe('team cars', () => {
  it('points at formula1.com’s side view of the season’s car', () => {
    expect(teamCar('mclaren', 2026, 800, 2026)).toBe(
      '/api/media/media.formula1.com/image/upload/c_lfill,w_800/q_auto/v1740000001/common/f1/2026/mclaren/2026mclarencarright.webp',
    );
    expect(teamCar('haas', 2024, 800, 2026)).toMatch(/\/2024\/haas\/2024haascarright\.webp$/);
    expect(teamCar('rb', 2025, 800, 2026)).toMatch(/\/2025\/racingbulls\/2025racingbullscarright\.webp$/);
  });

  it('has none before 2024 or for unknown teams, and this year’s for a later one', () => {
    expect(teamCar('ferrari', 2023)).toBeUndefined();
    expect(teamCar('minardi', 2026)).toBeUndefined();
    expect(teamCar('ferrari', 2027, 800, 2026)).toMatch(/\/2026\/ferrari\//);
  });
});

describe('team names from the live timing', () => {
  it('finds the team behind each name', () => {
    expect(
      [
        'Red Bull Racing',
        'Racing Bulls',
        'RB',
        'Kick Sauber',
        'Haas F1 Team',
        'Aston Martin',
        'McLaren',
        'Mercedes',
        'Audi',
        'Cadillac',
        'Alpine',
        'Williams',
        'Ferrari',
      ].map(teamIdFromName),
    ).toEqual([
      'red_bull',
      'rb',
      'rb',
      'sauber',
      'haas',
      'aston_martin',
      'mclaren',
      'mercedes',
      'audi',
      'cadillac',
      'alpine',
      'williams',
      'ferrari',
    ]);
    expect(teamIdFromName('')).toBeUndefined();
    expect(teamIdFromName('Minardi')).toBeUndefined();
  });
});

describe('nationality flags', () => {
  it('points at formula1.com’s flag for the country', () => {
    expect(nationalityFlag('Italian', 48)).toBe(
      '/api/media/media.formula1.com/image/upload/c_fit,w_48/q_auto/v1677245035/content/dam/fom-website/flags/Italy.jpg',
    );
    expect(nationalityFlag('British')).toMatch(/\/flags\/United%20Kingdom\.jpg$/);
    expect(nationalityFlag('New Zealander')).toMatch(/\/flags\/New%20Zealand\.jpg$/);
  });

  it('has none for nationalities it does not know', () => {
    expect(nationalityFlag('Colombian')).toBeUndefined();
    expect(nationalityFlag(undefined)).toBeUndefined();
  });
});

describe('live timing country flags', () => {
  it('points at formula1.com’s flag for the three-letter code', () => {
    expect(countryCodeFlag('NED', 48)).toBe(nationalityFlag('Dutch', 48));
    expect(countryCodeFlag('gbr')).toMatch(/\/flags\/United%20Kingdom\.jpg$/);
    expect(countryCodeFlag('MON')).toMatch(/\/flags\/Monaco\.jpg$/);
  });

  it('has none for codes it does not know', () => {
    expect(countryCodeFlag('XYZ')).toBeUndefined();
    expect(countryCodeFlag(undefined)).toBeUndefined();
  });
});

describe('race country flags', () => {
  it('points at the country’s flag, by the names Jolpica uses', () => {
    expect(countryFlag('UAE')).toBe('/api/media/flagcdn.com/w80/ae.png');
    expect(countryFlag('UK', 40)).toBe('/api/media/flagcdn.com/w40/gb.png');
    expect(countryFlag('USA')).toBe(countryFlag('United States'));
  });

  it('has none for countries it does not know', () => {
    expect(countryFlag('Atlantis')).toBeUndefined();
    expect(countryFlag(undefined)).toBeUndefined();
  });
});

describe('cached images', () => {
  it('sends formula1.com’s and flagcdn.com’s images through the server’s cache', () => {
    expect(cachedImage('https://media.formula1.com/d_x.png/content/a/1col/image.png')).toBe(
      '/api/media/media.formula1.com/d_x.png/content/a/1col/image.png',
    );
    expect(cachedImage('https://flagcdn.com/w40/gb.png')).toBe('/api/media/flagcdn.com/w40/gb.png');
  });

  it('leaves other addresses as they are', () => {
    expect(cachedImage('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(cachedImage('https://flagcdn.com/w40/gb.png?x=1')).toBe('https://flagcdn.com/w40/gb.png?x=1');
    expect(cachedImage(undefined)).toBeUndefined();
  });
});
