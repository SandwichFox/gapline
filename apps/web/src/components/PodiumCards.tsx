// The top three of a championship as formula1.com shows them: a card each in the team's colour,
// the position large, the name, the team and the points; the leader in the middle on wide screens.

import type { StandingRow } from '@gapline/core';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

const ORDER = ['sm:order-2', 'sm:order-1', 'sm:order-3'];

export function PodiumCards({
  rows,
  link,
  testId,
}: {
  rows: StandingRow[];
  /** Where a card leads: the driver's page. */
  link?: (id: string) => string;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <ol className="grid gap-3 sm:grid-cols-3" data-testid={testId}>
      {rows.slice(0, 3).map((r, i) => {
        const pos = r.position ?? i + 1;
        const [first, ...rest] = r.name.split(' ');
        return (
          <li
            key={r.name}
            className={`podium-card relative flex min-h-36 flex-col overflow-hidden rounded-panel p-4 ${ORDER[i]}`}
            style={{ '--team': r.color ?? 'var(--accent)' } as CSSProperties}
          >
            {r.number ? (
              <span
                aria-hidden
                className="absolute -right-2 -bottom-6 font-display text-[6.5rem] leading-none font-black text-white/10"
              >
                {r.number}
              </span>
            ) : null}
            <span className="font-display text-3xl leading-none font-black">
              {pos}
              <sup className="ml-0.5 align-super text-sm font-bold">{ordinalSuffix(i18n.language, pos)}</sup>
            </span>
            <span className="mt-2 leading-tight">
              {rest.length ? <span className="block text-sm">{first}</span> : null}
              <span className="block font-display text-xl font-extrabold uppercase">
                {rest.length ? rest.join(' ') : first}
              </span>
            </span>
            {r.team ? <span className="text-xs text-white/75">{r.team}</span> : null}
            <span className="mt-auto pt-3 font-display text-lg font-bold">
              {r.points} <span className="text-xs font-semibold">{t('home.pts')}</span>
            </span>
            {link && r.id ? <Link to={link(r.id)} className="absolute inset-0" aria-label={r.name} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

const english = new Intl.PluralRules('en', { type: 'ordinal' });
const SUFFIX = { one: 'st', two: 'nd', few: 'rd', other: 'th', zero: 'th', many: 'th' } as const;

/** What follows a place in the language: 1st, 1., 1er, 1º. */
function ordinalSuffix(language: string, pos: number): string {
  switch (language.split('-')[0]) {
    case 'de':
      return '.';
    case 'fr':
      return pos === 1 ? 'er' : 'e';
    case 'es':
    case 'it':
    case 'pt':
      return 'º';
    default:
      return SUFFIX[english.select(pos)];
  }
}
