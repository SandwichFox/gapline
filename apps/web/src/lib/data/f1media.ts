// Team logos and driver photos as formula1.com shows them on its team and driver pages, loaded from
// its media server through the dashboard's server, which keeps a copy of each (nothing is bundled). formula1.com has them for 2024 on, each season's own (a
// rookie's picture as soon as the season's line-up is out); older seasons and teams it does not list
// get none.

/** formula1.com's name for a team (by Jolpica constructor id), by season. */
/**
 * An image of formula1.com's media server or flagcdn.com, through the server's image cache
 * (/api/media/<host>/<path>): fetched there once, then answered from its disk for every browser.
 * Other addresses stay as they are.
 */
export function cachedImage(url: string): string;
export function cachedImage(url: string | undefined): string | undefined;
export function cachedImage(url: string | undefined): string | undefined {
  const m = url && /^https:\/\/(media\.formula1\.com|flagcdn\.com)\/([^?#]+)$/.exec(url);
  return m ? `/api/media/${m[1]}/${m[2]}` : url;
}

const SLUGS: Record<string, (year: number) => string> = {
  alpine: () => 'alpine',
  aston_martin: () => 'astonmartin',
  audi: () => 'audi',
  cadillac: () => 'cadillac',
  ferrari: () => 'ferrari',
  haas: (y) => (y <= 2024 ? 'haas' : 'haasf1team'),
  mclaren: () => 'mclaren',
  mercedes: () => 'mercedes',
  rb: (y) => (y <= 2024 ? 'rb' : 'racingbulls'),
  red_bull: () => 'redbullracing',
  sauber: () => 'kicksauber',
  williams: () => 'williams',
};

const FIRST = 2024;

/** Logos drawn in black, which vanish on a card in the team's colour: these take the white one. */
const DARK = new Set(['mercedes', 'audi', 'aston_martin', 'cadillac']);

/** formula1.com's 2024 logos sit on a square of the team colour; a 2024 season takes 2025's. */
const CUTOUT_LOGOS = 2025;

/** A team's logo in its own colours (white where those are black) or in white, `height` pixels high. */
export function teamLogo(
  id: string,
  year: number,
  variant: 'colour' | 'white' = 'colour',
  height = 256,
  now = new Date().getFullYear(),
): string | undefined {
  const slug = SLUGS[id];
  if (!slug || year < FIRST) return undefined;
  const y = Math.max(CUTOUT_LOGOS, Math.min(year, now));
  const white = variant === 'white' || DARK.has(id);
  const name = `${y}${slug(y)}${white ? 'logowhite' : 'logo'}`;
  return cachedImage(`https://media.formula1.com/image/upload/c_fit,h_${height}/q_auto/v1740000001/common/f1/${y}/${slug(y)}/${name}.webp`);
}

/**
 * formula1.com's reference for a driver: the first three letters of the first and the family name,
 * then 01 ("arvlin01"). Taken from an OpenF1 headshot address when there is one, as that is exact.
 */
export function driverRef(name: string, headshot?: string, reference?: string): string | undefined {
  if (reference && /^[a-z]{6}\d{2}$/i.test(reference)) return reference.toLowerCase();
  const known = headshot?.match(/\/([a-z]{6}\d{2})\.png/)?.[1];
  if (known) return known;
  const words = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z]/g, ''))
    .filter(Boolean);
  const [first, last] = [words[0], words.at(-1)];
  if (!first || !last || words.length < 2) return undefined;
  return `${first.slice(0, 3)}${last.slice(0, 3)}01`;
}

/**
 * A driver's photo for a season from formula1.com, cut to head and shoulders, `size` pixels square;
 * `team` is the Jolpica id of the team they raced for, `reference` the live timing's ("MAXVER01").
 */
export function driverPhoto(
  driver: { name: string; team: string; reference?: string },
  year: number,
  size = 440,
  headshot?: string,
  now = new Date().getFullYear(),
): string | undefined {
  const slug = SLUGS[driver.team];
  const ref = driverRef(driver.name, headshot, driver.reference);
  if (!slug || !ref || year < FIRST || year > now) return undefined;
  const team = slug(year);
  return cachedImage(`https://media.formula1.com/image/upload/c_fill,g_north,w_${size},h_${size}/q_auto/v1740000001/common/f1/${year}/${team}/${ref}/${year}${team}${ref}right.webp`);
}

/** A season's car from the side, nose to the right, `width` pixels wide (2024 on; no later than this year). */
export function teamCar(
  id: string,
  year: number,
  width = 1200,
  now = new Date().getFullYear(),
): string | undefined {
  const slug = SLUGS[id];
  if (!slug || year < FIRST) return undefined;
  const y = Math.min(year, now);
  const team = slug(y);
  return cachedImage(`https://media.formula1.com/image/upload/c_lfill,w_${width}/q_auto/v1740000001/common/f1/${y}/${team}/${y}${team}carright.webp`);
}

/** The Jolpica id for a team as the live timing names it ("Red Bull Racing", "Kick Sauber"…). */
export function teamIdFromName(name: string): string | undefined {
  const n = name.toLowerCase().replace(/[^a-z]/g, '');
  if (!n) return undefined;
  if (n.includes('racingbulls') || n === 'rb' || n.includes('alphatauri') || n.includes('visacashapp'))
    return 'rb';
  if (n.includes('redbull')) return 'red_bull';
  if (n.includes('sauber') || n.includes('stake')) return 'sauber';
  if (n.includes('astonmartin')) return 'aston_martin';
  if (n.includes('haas')) return 'haas';
  return Object.keys(SLUGS).find((id) => n.includes(id.replace('_', '')));
}

/** Jolpica's nationalities and the country formula1.com names their flag after. */
const FLAG_COUNTRIES: Record<string, string> = {
  American: 'United States',
  Argentine: 'Argentina',
  Argentinian: 'Argentina',
  Australian: 'Australia',
  Austrian: 'Austria',
  Belgian: 'Belgium',
  Brazilian: 'Brazil',
  British: 'United Kingdom',
  Canadian: 'Canada',
  Chinese: 'China',
  Danish: 'Denmark',
  Dutch: 'Netherlands',
  Finnish: 'Finland',
  French: 'France',
  German: 'Germany',
  Hungarian: 'Hungary',
  Italian: 'Italy',
  Japanese: 'Japan',
  Malaysian: 'Malaysia',
  Mexican: 'Mexico',
  Monegasque: 'Monaco',
  'New Zealander': 'New Zealand',
  Polish: 'Poland',
  Portuguese: 'Portugal',
  Russian: 'Russia',
  Spanish: 'Spain',
  Swedish: 'Sweden',
  Swiss: 'Switzerland',
  Thai: 'Thailand',
  Venezuelan: 'Venezuela',
};

/** formula1.com's flag for a nationality as Jolpica gives it ("Italian"); nothing for others. */
export function nationalityFlag(nationality: string | undefined, width = 64): string | undefined {
  const country = nationality ? FLAG_COUNTRIES[nationality] : undefined;
  return country ? f1Flag(country, width) : undefined;
}

/** The live timing's three-letter driver countries and the country formula1.com names their flag after. */
const CODE_COUNTRIES: Record<string, string> = {
  ARG: 'Argentina',
  AUS: 'Australia',
  AUT: 'Austria',
  BEL: 'Belgium',
  BRA: 'Brazil',
  CAN: 'Canada',
  CHN: 'China',
  DEN: 'Denmark',
  ESP: 'Spain',
  FIN: 'Finland',
  FRA: 'France',
  GBR: 'United Kingdom',
  GER: 'Germany',
  HUN: 'Hungary',
  ITA: 'Italy',
  JPN: 'Japan',
  MAS: 'Malaysia',
  MEX: 'Mexico',
  MON: 'Monaco',
  NED: 'Netherlands',
  NZL: 'New Zealand',
  POL: 'Poland',
  POR: 'Portugal',
  RUS: 'Russia',
  SUI: 'Switzerland',
  SWE: 'Sweden',
  THA: 'Thailand',
  USA: 'United States',
  VEN: 'Venezuela',
};

/** formula1.com's flag for a driver's country as the live timing gives it ("NED"); nothing for others. */
export function countryCodeFlag(code: string | undefined, width = 64): string | undefined {
  const country = code ? CODE_COUNTRIES[code.toUpperCase()] : undefined;
  return country ? f1Flag(country, width) : undefined;
}

/** The country's name for a live timing country code, for a flag's alt text. */
export function countryCodeName(code: string | undefined): string | undefined {
  return code ? CODE_COUNTRIES[code.toUpperCase()] : undefined;
}

function f1Flag(country: string, width: number) {
  return cachedImage(`https://media.formula1.com/image/upload/c_fit,w_${width}/q_auto/v1677245035/content/dam/fom-website/flags/${encodeURIComponent(country)}.jpg`);
}

/** Jolpica's race countries and their ISO 3166 codes. */
const COUNTRY_CODES: Record<string, string> = {
  Argentina: 'ar',
  Australia: 'au',
  Austria: 'at',
  Azerbaijan: 'az',
  Bahrain: 'bh',
  Belgium: 'be',
  Brazil: 'br',
  Canada: 'ca',
  China: 'cn',
  France: 'fr',
  Germany: 'de',
  Hungary: 'hu',
  India: 'in',
  Italy: 'it',
  Japan: 'jp',
  Korea: 'kr',
  Malaysia: 'my',
  Mexico: 'mx',
  Monaco: 'mc',
  Morocco: 'ma',
  Netherlands: 'nl',
  Portugal: 'pt',
  Qatar: 'qa',
  Russia: 'ru',
  'Saudi Arabia': 'sa',
  Singapore: 'sg',
  'South Africa': 'za',
  Spain: 'es',
  Sweden: 'se',
  Switzerland: 'ch',
  Turkey: 'tr',
  UAE: 'ae',
  UK: 'gb',
  'United States': 'us',
  USA: 'us',
  Vietnam: 'vn',
};

/**
 * The flag of a race's country as Jolpica names it ("UK", "UAE"), from flagcdn.com: formula1.com
 * has no flag for some of the race countries. Nothing for countries it does not know.
 */
export function countryFlag(country: string | undefined, width: 40 | 80 | 160 = 80): string | undefined {
  const code = country ? COUNTRY_CODES[country] : undefined;
  return code ? cachedImage(`https://flagcdn.com/w${width}/${code}.png`) : undefined;
}
