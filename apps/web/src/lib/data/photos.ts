// Driver photos for the season pages: formula1.com's season photo first, OpenF1's headshot after.

import type { SeasonResponse } from '@gapline/core';
import { useCallback } from 'react';
import { largeHeadshot } from '../../components/profile/parts';
import { useHeadshots } from './api';
import { driverPhoto } from './f1media';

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
