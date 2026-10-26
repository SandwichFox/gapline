import { useTranslation } from 'react-i18next';

/** Marks the player's car in game sessions. */
export function YouBadge() {
  const { t } = useTranslation();
  return (
    <span
      data-testid="you-badge"
      className="shrink-0 rounded px-1 text-[0.5625rem] leading-4 font-bold tracking-wide uppercase"
      style={{ background: 'var(--accent)', color: 'var(--page)' }}
    >
      {t('game.you')}
    </span>
  );
}
