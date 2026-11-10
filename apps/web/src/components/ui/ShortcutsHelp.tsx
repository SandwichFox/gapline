import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

const SHORTCUTS: [string, string][] = [
  ['Ctrl/⌘ K', 'shortcuts.palette'],
  ['?', 'shortcuts.help'],
  ['1 – 6', 'shortcuts.presets'],
  ['7 – 9', 'shortcuts.userPresets'],
  ['F', 'shortcuts.fullscreen'],
  ['Esc', 'shortcuts.close'],
  ['Space', 'shortcuts.playPause'],
  ['← / →', 'shortcuts.seek10'],
  ['Shift ← / →', 'shortcuts.seek60'],
  [', / .', 'shortcuts.lap'],
  ['[ / ]', 'shortcuts.speed'],
  ['< / >', 'shortcuts.moment'],
];

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={t('shortcuts.title')}
        className="w-full max-w-md rounded-dialog border border-line bg-surface-1 p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center">
          <h2 className="font-semibold">{t('shortcuts.title')}</h2>
          <button
            type="button"
            className="ml-auto text-ink-3 hover:text-ink-1"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X size={18} />
          </button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {SHORTCUTS.map(([keys, label]) => (
            <div key={keys} className="contents">
              <dt>
                <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs">
                  {keys}
                </kbd>
              </dt>
              <dd className="text-ink-2">{t(label)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-ink-3">{t('shortcuts.replayNote')}</p>
      </div>
    </div>
  );
}
