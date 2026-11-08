// Team logos as formula1.com shows them on its team pages, loaded from its media server like the
// driver headshots (nothing is bundled). formula1.com has them for 2024 on; older seasons and teams
// it does not list get none.

/** formula1.com's name for a team (by Jolpica constructor id), by season. */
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
const DARK = new Set(['mercedes', 'audi']);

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
  const y = Math.min(year, now);
  const white = variant === 'white' || DARK.has(id);
  const name = `${y}${slug(y)}${white ? 'logowhite' : 'logo'}`;
  return `https://media.formula1.com/image/upload/c_fit,h_${height}/q_auto/v1740000001/common/f1/${y}/${slug(y)}/${name}.webp`;
}
