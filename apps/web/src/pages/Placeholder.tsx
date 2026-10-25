import { useTranslation } from 'react-i18next';

export function Placeholder({ title }: { title: string }) {
  const { t } = useTranslation();
  return (
    <div className="p-6 text-ink-2">
      <h1 className="text-lg font-semibold text-ink-1">{title}</h1>
      <p>{t('common.comingSoon')}</p>
    </div>
  );
}
