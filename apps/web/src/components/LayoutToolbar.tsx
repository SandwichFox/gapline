import { Check, LayoutGrid, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PANEL_IDS, PRESET_IDS, useLayout } from '../lib/layout';
import { PANELS } from '../panels/registry';

export function LayoutToolbar() {
  const { t } = useTranslation();
  const { preset, placements, editing, applyPreset, setEditing, togglePanel } = useLayout();
  const shown = new Set(placements.map((p) => p.i));
  return (
    <div className="flex flex-wrap items-center gap-1" data-testid="layout-toolbar">
      <LayoutGrid size={14} className="text-ink-3" aria-hidden />
      <div className="flex rounded-md bg-surface-2 p-0.5" role="group" aria-label={t('layout.presets')}>
        {PRESET_IDS.map((id, i) => (
          <button
            key={id}
            type="button"
            title={`${t(`layout.preset.${id}`)} (${i + 1})`}
            aria-pressed={preset === id}
            onClick={() => applyPreset(id)}
            className={`rounded px-1.5 py-0.5 text-xs ${preset === id ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
          >
            {t(`layout.preset.${id}`)}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setEditing(!editing)}
        aria-pressed={editing}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs ${editing ? 'bg-ink-1 text-page' : 'text-ink-2 hover:bg-surface-2'}`}
      >
        {editing ? <Check size={13} /> : <Pencil size={13} />}
        {editing ? t('layout.done') : t('layout.customize')}
      </button>
      {editing ? (
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-md px-2 py-1 text-xs text-ink-2 hover:bg-surface-2">
            {t('layout.panels')} ({shown.size})
          </summary>
          <div className="absolute right-0 z-40 mt-1 w-56 rounded-md border border-line bg-surface-2 p-1 shadow-xl">
            {PANEL_IDS.map((id) => (
              <label
                key={id}
                className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-surface-3"
              >
                <input type="checkbox" checked={shown.has(id)} onChange={() => togglePanel(id)} />
                {t(PANELS[id].title)}
              </label>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
