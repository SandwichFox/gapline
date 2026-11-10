import { useTranslation } from 'react-i18next';

const COMPOUNDS: Record<string, { letter: string; color: string }> = {
  SOFT: { letter: 'S', color: 'var(--tyre-soft)' },
  MEDIUM: { letter: 'M', color: 'var(--tyre-medium)' },
  HARD: { letter: 'H', color: 'var(--tyre-hard)' },
  INTERMEDIATE: { letter: 'I', color: 'var(--tyre-inter)' },
  WET: { letter: 'W', color: 'var(--tyre-wet)' },
};

/** Whether the compound is one the timing names (the feed sends UNKNOWN until it knows). */
export function knownCompound(compound: string | undefined): boolean {
  return compound !== undefined && compound in COMPOUNDS;
}

export function compoundColor(compound: string | undefined): string {
  return COMPOUNDS[compound ?? '']?.color ?? 'var(--ink-3)';
}

export function compoundLetter(compound: string | undefined): string {
  return COMPOUNDS[compound ?? '']?.letter ?? '?';
}

export function TyreBadge({ compound, size = 18 }: { compound?: string; size?: number }) {
  const { t } = useTranslation();
  const color = compoundColor(compound);
  return (
    <span
      role="img"
      aria-label={t(`tyre.${(compound ?? 'unknown').toLowerCase()}`, { defaultValue: compound ?? '?' })}
      title={t(`tyre.${(compound ?? 'unknown').toLowerCase()}`, { defaultValue: compound ?? '?' })}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold"
      style={{
        width: size,
        height: size,
        border: `${Math.max(2, size / 7)}px solid ${color}`,
        fontSize: size * 0.5,
        color: 'var(--ink-1)',
      }}
    >
      {compoundLetter(compound)}
    </span>
  );
}
