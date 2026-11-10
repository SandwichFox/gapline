import { trackStatusKey } from '@gapline/core';
import { useTranslation } from 'react-i18next';

export const STATUS_COLOR: Record<string, string> = {
  green: 'var(--s-good)',
  yellow: 'var(--s-warning)',
  sc: 'var(--s-serious)',
  vsc: 'var(--s-serious)',
  'vsc-ending': 'var(--s-serious)',
  red: 'var(--s-critical)',
};

export function TrackStatusPill({ code }: { code?: string }) {
  const { t } = useTranslation();
  const key = trackStatusKey(code);
  if (!key) return null;
  const color = STATUS_COLOR[key];
  const dark = key === 'yellow';
  return (
    <span
      data-testid="track-status"
      className="track-pill inline-flex shrink-0 items-center gap-1.5 rounded px-2 py-1 text-xs font-bold tracking-wide whitespace-nowrap uppercase"
      style={{ background: color, color: dark ? '#0b0b0b' : '#ffffff' }}
    >
      {t(`trackStatus.${key}`)}
    </span>
  );
}
