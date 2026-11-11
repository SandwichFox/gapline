// Driver photos for the season pages and the live dashboard: formula1.com's season photo first,
// OpenF1's (or the live timing's) headshot after.

import type { DriverRow, SeasonResponse } from '@gapline/core';
import { useCallback } from 'react';
import { largeHeadshot } from '../../components/profile/parts';
import { useHeadshots } from './api';
import { useSession } from '../session/store';
import { countryCodeFlag, countryCodeName, driverPhoto, teamIdFromName } from './f1media';

/** Every picture there may be of a driver, best first: formula1.com's for the season, then OpenF1's. */
export function usePhotos(year: number, season?: SeasonResponse) {
  const shots = useHeadshots(year).data;
  return useCallback(
    (id: string, size = 440): (string | undefined)[] => {
      const d = season?.drivers.find((x) => x.id === id);
      if (!d) return [];
      const openf1 = d.code ? shots?.[d.code] : undefined;
      return [driverPhoto(d, year, size, openf1), openf1 && largeHeadshot(openf1)];
    },
    [season, shots, year],
  );
}

/** What the live dashboard shows of a driver in the new look: photos, team (for its logo) and flag. */
export interface LiveDriverMedia {
  photos: (size?: number) => (string | undefined)[];
  teamId?: string;
  year: number;
  flag?: string;
  country?: string;
}

/**
 * A driver of the live timing as the season pages show them: formula1.com's season photo for the
 * team they drive for (found by the live timing's reference), the feed's own headshot after it,
 * their team's logo and their flag.
 */
export function liveDriverMedia(
  row: Pick<DriverRow, 'name' | 'team' | 'headshot' | 'reference' | 'countryCode'>,
  year: number,
): LiveDriverMedia {
  const teamId = teamIdFromName(row.team);
  return {
    photos: (size = 160) => [
      teamId ? driverPhoto({ name: row.name, team: teamId, reference: row.reference }, year, size, row.headshot) : undefined,
      row.headshot && largeHeadshot(row.headshot),
    ],
    teamId,
    year,
    flag: countryCodeFlag(row.countryCode, 48),
    country: countryCodeName(row.countryCode),
  };
}

/** The season of the session being shown. */
export function useSessionYear() {
  const start = useSession((s) => s.state.topics.SessionInfo?.StartDate);
  return Number(start?.slice(0, 4)) || new Date().getFullYear();
}
