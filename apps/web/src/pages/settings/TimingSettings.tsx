import { Clapperboard, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { PRESET_IDS, useLayout } from '../../lib/ui/layout';
import { DEFAULT_COLUMNS, useSettings, type ColumnId } from '../../lib/ui/settings';
import { CheckChips, Choice, Row, Rows, SwitchRow } from './controls';

/** The timing tower, race control, favourite drivers, the dashboard's layouts and the overlay. */
export function TimingSettings() {
  const { t } = useTranslation();
  const s = useSettings();
  const layout = useLayout();
  const [fav, setFav] = useState('');
  const columns = Object.keys(DEFAULT_COLUMNS) as ColumnId[];
  return (
    <Rows>
      <Row label={t('settings.gap')}>
        <Choice
          label={t('settings.gap')}
          value={s.gapMode}
          options={[
            ['interval', t('tower.interval')],
            ['gap', t('settings.gapToLeader')],
          ]}
          onChange={(gapMode) => s.set({ gapMode })}
        />
      </Row>
      <Row label={t('settings.columns')} hint={t('settings.columnsHint')} wide>
        <CheckChips
          options={columns.map((c) => [c, t(`settings.column.${c}`)] as const)}
          checked={columns.filter((c) => s.columns[c])}
          onChange={(on) => {
            for (const c of columns) if (on.includes(c) !== s.columns[c]) s.toggleColumn(c);
          }}
        />
      </Row>
      <SwitchRow
        label={t('settings.rcNotifications')}
        checked={s.rcNotifications}
        onChange={(rcNotifications) => s.set({ rcNotifications })}
      />
      <SwitchRow label={t('settings.chime')} checked={s.rcChime} onChange={(rcChime) => s.set({ rcChime })} />
      <SwitchRow
        label={t('rc.blueTitle')}
        checked={!s.rcHideBlue}
        onChange={(show) => s.set({ rcHideBlue: !show })}
      />
      <Row label={t('settings.favorites')} hint={t('settings.favoritesHint')}>
        <div className="flex flex-wrap items-center gap-1.5">
          {s.favorites.map((f) => (
            <span key={f} className="chip inline-flex items-center gap-1 py-1 pr-1.5 pl-3 text-sm font-bold">
              {f}
              <button
                type="button"
                aria-label={`${t('tower.unfavorite')} ${f}`}
                onClick={() => s.toggleFavorite(f)}
                className="rounded-full p-0.5 text-ink-3 hover:text-ink-1"
              >
                <X size={14} />
              </button>
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const tla = fav.trim().toUpperCase();
              if (/^[A-Z]{3}$/.test(tla) && !s.favorites.includes(tla)) s.toggleFavorite(tla);
              setFav('');
            }}
          >
            <input
              value={fav}
              onChange={(e) => setFav(e.target.value)}
              maxLength={3}
              placeholder="VER"
              aria-label={t('settings.addFavorite')}
              className="w-20 rounded-full border border-line bg-transparent px-3 py-1 text-sm uppercase"
            />
          </form>
        </div>
      </Row>
      <Row label={t('layout.presets')} hint={t('settings.presetsHint')}>
        <div className="flex flex-wrap gap-1.5">
          {PRESET_IDS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={layout.preset === id}
              onClick={() => layout.applyPreset(id)}
              className="chip px-3 py-1 text-sm font-semibold"
            >
              {t(`layout.preset.${id}`)}
            </button>
          ))}
        </div>
      </Row>
      <Row
        label={t('sync.presets')}
        hint={
          t('settings.delayNow', { s: (s.liveDelayMs / 1000).toFixed(1) }) +
          (s.delayPresets.length
            ? ` · ${s.delayPresets.map((p) => `${p.name} (${(p.delayMs / 1000).toFixed(1)} s)`).join(', ')}`
            : '')
        }
      />
      <Row label={t('stream.title')} hint={t('stream.subtitle')}>
        <Link
          to="/stream"
          className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink-1 px-3.5 py-1 text-sm font-bold whitespace-nowrap text-ink-1 hover:bg-ink-1 hover:text-page"
        >
          <Clapperboard size={14} />
          {t('stream.open')}
        </Link>
      </Row>
    </Rows>
  );
}
