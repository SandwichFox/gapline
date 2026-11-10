import { selectDriverRows } from '@gapline/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session/store';
import { useUi } from '../../lib/ui/ui';
import { DriverDetails } from '../driver/DriverDetails';
import { DriverHeader } from '../driver/DriverHeader';
import { Empty } from '../ui/Panel';

/** The driver drawer's content as a panel: follows the selected driver, else shows the leader. */
export function DriverPanel() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const selected = useUi((s) => s.selected);
  const select = useUi((s) => s.select);
  const rows = useMemo(() => selectDriverRows(state), [state]);
  const row = rows.find((r) => r.num === selected) ?? rows[0];

  if (!row) return <Empty>{t('tower.empty')}</Empty>;
  return (
    <div data-testid="driver-panel">
      <DriverHeader row={row}>
        <select
          value={row.num}
          onChange={(e) => select(e.target.value)}
          aria-label={t('drawer.pick')}
          className="rounded-md border border-line bg-surface-2 px-1.5 py-1 text-xs"
        >
          {rows.map((r) => (
            <option key={r.num} value={r.num}>
              {r.tla}
            </option>
          ))}
        </select>
      </DriverHeader>
      <DriverDetails row={row} rows={rows} />
    </div>
  );
}
