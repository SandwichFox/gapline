import type { DriverRow } from '@gapline/core';
import { liveDriverMedia, useSessionYear } from '../../lib/data/photos';
import { Headshot } from '../profile/parts';

/**
 * A driver of the live session as a small round photo with a border in their team colour, as the
 * driver pages show them; their initials where there is no photo.
 */
export function LiveFace({
  row,
  className = 'size-5 text-[0.4375rem]',
}: {
  row: Pick<DriverRow, 'name' | 'team' | 'color' | 'headshot' | 'reference' | 'countryCode'> | undefined;
  className?: string;
}) {
  const year = useSessionYear();
  if (!row) return null;
  const media = liveDriverMedia(row, year);
  return (
    <Headshot
      urls={media.photos(96)}
      name={row.name}
      color={row.color}
      className={`border-[1.5px] ${className}`}
      style={{ borderColor: row.color }}
    />
  );
}
