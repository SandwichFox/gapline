// The driver and team cards of the driver, team and standings pages: a card in the team's colour
// with the driver's photo over the team's logo, or the team's logo, drivers and car.

import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { nationalityFlag, teamCar, teamLogo } from '../../lib/data/f1media';
import { Headshot, Photo, SplitName, TeamCar, TeamLogo } from './parts';

/** The points, and how far behind the leader they are when that is asked for. */
function Points({ points, gap }: { points: number; gap?: number }) {
  const { t } = useTranslation();
  return (
    <span className="relative mt-auto flex items-baseline gap-2 font-display text-lg font-bold">
      <span>
        {points} <span className="text-xs font-semibold">{t('home.pts')}</span>
      </span>
      {gap ? (
        <span className="text-sm font-semibold text-white/70" data-testid="card-gap">
          −{gap}
        </span>
      ) : null}
    </span>
  );
}

export function DriverCard({
  to,
  name,
  teamId,
  teamName,
  year,
  color,
  number,
  nationality,
  position,
  points,
  gap,
  photos,
  eager = false,
  stat,
  className = 'h-40',
}: {
  to: string;
  name: string;
  /** Jolpica id of the team, for its logo. */
  teamId?: string;
  teamName?: string;
  year: number;
  color?: string;
  number?: string;
  nationality?: string;
  position?: number;
  points: number;
  /** Points behind the leader. */
  gap?: number;
  photos: (string | undefined)[];
  /** In view as the page opens: its photo is fetched at once. */
  eager?: boolean;
  /** Shown at the bottom instead of the points: a race time, say. */
  stat?: ReactNode;
  className?: string;
}) {
  const flag = nationalityFlag(nationality, 48);
  return (
    <Link
      to={to}
      className={`podium-card relative flex overflow-hidden rounded-panel p-4 transition-transform hover:-translate-y-0.5 ${className}`}
      style={{ '--team': color ?? 'var(--accent)' } as CSSProperties}
      data-testid="driver-card"
    >
      {teamId && teamLogo(teamId, year) ? (
        <TeamLogo
          id={teamId}
          year={year}
          className="logo-fade absolute top-1/2 right-0 h-32 w-72 -translate-y-1/2 object-[35%_50%]"
        />
      ) : number ? (
        <span
          aria-hidden
          className="absolute right-28 -bottom-5 font-display text-[6rem] leading-none font-black text-white/10"
        >
          {number}
        </span>
      ) : null}
      <Photo
        urls={photos}
        eager={eager}
        className="absolute right-0 bottom-0 h-[92%] object-contain object-bottom"
      />
      <div className="relative flex min-w-0 flex-col">
        <span className="flex items-center gap-2 font-display text-sm font-bold text-white/80">
          {position ? `P${position}` : ''}
          {flag ? (
            <img
              src={flag}
              alt={nationality}
              title={nationality}
              loading="lazy"
              className="h-3 w-4.5 rounded-[2px] object-cover ring-1 ring-black/20"
              data-testid="nationality-flag"
            />
          ) : null}
        </span>
        <SplitName name={name} />
        <span className="text-xs text-white/75">
          {teamName}
          {number ? <span className="ml-2 font-display font-bold text-white">{number}</span> : null}
        </span>
        {stat !== undefined ? (
          <span className="relative mt-auto font-display text-lg font-bold tabular" data-testid="card-stat">
            {stat}
          </span>
        ) : (
          <Points points={points} gap={gap} />
        )}
      </div>
    </Link>
  );
}

export function TeamCard({
  to,
  id,
  name,
  year,
  color,
  position,
  points,
  gap,
  drivers,
  photos,
  className = 'h-48',
}: {
  to: string;
  /** Jolpica id of the team. */
  id: string;
  name: string;
  year: number;
  color?: string;
  position?: number;
  points: number;
  /** Points behind the leader. */
  gap?: number;
  /** Its drivers, most races first. */
  drivers: { id: string; name: string }[];
  photos: (id: string, size?: number) => (string | undefined)[];
  className?: string;
}) {
  const car = Boolean(teamCar(id, year));
  return (
    <Link
      to={to}
      className={`podium-card relative flex flex-col overflow-hidden rounded-panel p-4 transition-transform hover:-translate-y-0.5 ${className}`}
      style={{ '--team': color ?? 'var(--accent)' } as CSSProperties}
      data-testid="team-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="font-display text-sm font-bold text-white/80">
            {position ? `P${position}` : ''}
          </span>
          <span className="flex items-center gap-2 font-display text-2xl font-extrabold uppercase">
            {car ? (
              <TeamLogo id={id} year={year} variant="white" height={96} className="h-7 w-9 shrink-0" />
            ) : null}
            <span className="truncate">{name}</span>
          </span>
        </div>
        <div className="flex -space-x-3">
          {drivers.map((d) => (
            <Headshot
              key={d.id}
              urls={photos(d.id, 200)}
              name={d.name}
              color={color}
              className="size-14 border-2 border-white/30"
            />
          ))}
        </div>
      </div>
      <span className="mt-1 truncate text-xs text-white/75">{drivers.map((d) => d.name).join(' · ')}</span>
      {car ? (
        <TeamCar
          id={id}
          year={year}
          width={700}
          className="absolute right-2 -bottom-1 w-[62%] object-right-bottom drop-shadow-lg"
        />
      ) : (
        <TeamLogo
          id={id}
          year={year}
          className="absolute right-4 bottom-3 h-24 w-40 object-right-bottom opacity-90"
        />
      )}
      <Points points={points} gap={gap} />
    </Link>
  );
}
