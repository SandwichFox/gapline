import { Check, ImageDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadCanvasPng } from '../../lib/ui/shareCard';

export function ShareCardButton({
  filename,
  render,
  light,
  testId = 'share-card',
}: {
  filename: string;
  render: () => Promise<HTMLCanvasElement>;
  /** On a coloured Hero card: white outline. Otherwise matches TopBar controls. */
  light?: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const onClick = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const canvas = await render();
      await downloadCanvasPng(canvas, filename);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } finally {
      setBusy(false);
    }
  };

  const look = light
    ? 'rounded-full border-2 border-white px-4 py-1.5 text-sm font-bold text-white hover:bg-white hover:text-black'
    : 'rounded-full border border-line bg-surface-1 px-3 py-1.5 text-xs font-bold text-ink-1 hover:bg-surface-2';

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={() => void onClick()}
      disabled={busy}
      className={`inline-flex items-center gap-1.5 ${look}`}
    >
      {saved ? <Check size={14} /> : <ImageDown size={14} />}
      {saved ? t('share.cardSaved') : t('share.saveCard')}
    </button>
  );
}
