// Drivers and teams as the new tables show them: the driver's photo, flag, name and team (with its
// logo), or the team's logo on its colour with its drivers; and a small photo with the driver's
// code for the narrower columns. Shared by the standings, season and results pages.

import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { nationalityFlag, teamLogo } from '../../lib/data/f1media';
import { Headshot, TeamLogo } from './parts';

export interface DriverLike {
  name: string;
  nationality?: string;
  teamId?: string;
  team?: string;
  color?: string;
}

/** A driver in a table: photo, flag, name and team (with its logo). */
export function DriverIdentity({
  row,
  year,
  photos,
  extra,
}: {
  row: DriverLike;
  year: number;
  photos: (string | undefined)[];
  /** After the team, on the second line: the car number, say. */
  extra?: ReactNode;
}) {
  const flag = nationalityFlag(row.nationality, 48);
  const [first, ...rest] = row.name.split(' ');
  return (
    <span className="flex items-center gap-3">
      <Headshot urls={photos} name={row.name} color={row.color} className="size-10" />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2">
          {flag ? (
            <img
              src={flag}
              alt={row.nationality}
              title={row.nationality}
              loading="lazy"
              className="h-3 w-4.5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/20"
            />
          ) : null}
          <span className="truncate group-hover:underline">
            {rest.length ? <span className="max-sm:hidden">{first} </span> : null}
            <b className="font-display font-bold uppercase">{rest.length ? rest.join(' ') : first}</b>
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-xs text-ink-3">
          {row.teamId && teamLogo(row.teamId, year) ? (
            <TeamLogo id={row.teamId} year={year} height={48} className="h-4 w-5 shrink-0" />
          ) : (
            <span
              className="h-3 w-1 shrink-0 rounded-sm"
              style={{ background: row.color ?? 'var(--ink-3)' }}
            />
          )}
          <span className="truncate">{row.team}</span>
          {extra}
        </span>
      </span>
    </span>
  );
}

/** A team in a table: its logo on its colour, its name and its drivers. */
export function TeamIdentity({
  row,
  year,
  drivers,
}: {
  row: { id?: string; name: string; color?: string };
  year: number;
  drivers: { id: string; name: string }[];
}) {
  const color = row.color ?? 'var(--ink-3)';
  return (
    <span className="flex items-center gap-3">
      <TeamBadge id={row.id} name={row.name} color={color} year={year} />
      <span className="flex min-w-0 flex-col">
        <b className="truncate font-display font-bold uppercase group-hover:underline">{row.name}</b>
        {drivers.length ? (
          <span className="truncate text-xs text-ink-3">{drivers.map((d) => d.name).join(' · ')}</span>
        ) : null}
      </span>
    </span>
  );
}

/** A team's white logo in a circle of its colour; its initial where there is no logo. */
export function TeamBadge({
  id,
  name,
  color,
  year,
  className = 'size-10',
}: {
  id?: string;
  name: string;
  color?: string;
  year: number;
  className?: string;
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full ${className}`}
      style={{ background: `color-mix(in srgb, ${color ?? 'var(--ink-3)'} 70%, #000)` }}
    >
      {id && teamLogo(id, year) ? (
        <TeamLogo id={id} year={year} variant="white" height={64} className="size-[60%]" />
      ) : (
        <span aria-hidden className="font-display text-sm font-bold text-white">
          {name.slice(0, 1)}
        </span>
      )}
    </span>
  );
}

/** A driver in a narrow column: a small photo and their code, linking to their page. */
export function DriverChip({
  id,
  code,
  name,
  color,
  year,
  photos,
}: {
  id: string;
  code?: string;
  name?: string;
  color?: string;
  year: number;
  photos: (string | undefined)[];
}) {
  return (
    <Link
      to={`/drivers/${id}?year=${year}`}
      className="group inline-flex items-center gap-1.5 font-display font-bold"
      title={name}
      data-testid="driver-chip"
    >
      <Headshot urls={photos} name={name ?? code ?? id} color={color} className="size-6 text-[0.5rem]" />
      <span className="group-hover:underline">{code ?? name ?? id}</span>
    </Link>
  );
}
