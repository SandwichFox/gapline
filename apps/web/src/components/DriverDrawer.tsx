import { selectDriverRows } from '@f1dash/core';
import { X } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../lib/store';
import { useUi } from '../lib/ui';
import { DriverDetails } from './driver/DriverDetails';
import { DriverHeader } from './driver/DriverHeader';
import { markScrolled } from './Panel';

export function DriverDrawer() {
  const { t } = useTranslation();
  const open = useUi((s) => s.drawerOpen);
  const num = useUi((s) => s.selected);
  const close = useUi((s) => s.closeDrawer);
  const state = useSession((s) => s.state);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const row = rows.find((r) => r.num === num);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  if (!open || !row) return null;
  return (
    <aside
      role="dialog"
      aria-label={row.name}
      data-testid="driver-drawer"
      className="fixed inset-y-0 right-0 z-40 glass-menu flex w-full max-w-md flex-col border-l border-line bg-surface-1 shadow-2xl"
    >
      <DriverHeader row={row}>
        <button
          type="button"
          onClick={close}
          aria-label={t('common.close')}
          className="text-ink-3 hover:text-ink-1"
        >
          <X size={20} />
        </button>
      </DriverHeader>
      <div className="scroll-thin min-h-0 flex-1 overflow-auto" onScroll={markScrolled}>
        <DriverDetails row={row} rows={rows} onLapCompare={close} />
      </div>
    </aside>
  );
}
