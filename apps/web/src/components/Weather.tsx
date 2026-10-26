import { selectWeather } from '@f1dash/core';
import { ArrowUp, CloudRain, Droplets, Gauge, Sun, Thermometer, Wind } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, formatTemp } from '../lib/format';
import { useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import { Empty } from './Panel';

export function Weather() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const { tempUnit, speedUnit } = useSettings();
  const w = useMemo(() => selectWeather(state), [state]);
  if (!w) return <Empty>{t('weather.empty')}</Empty>;
  const wind =
    w.windSpeed === undefined
      ? '–'
      : speedUnit === 'mph'
        ? `${formatNumber(w.windSpeed * 2.23694, 1)} mph`
        : `${formatNumber(w.windSpeed * 3.6, 1)} km/h`;
  return (
    <div className="grid grid-cols-3 gap-px bg-line text-sm" data-testid="weather">
      <Tile
        icon={<Thermometer size={14} />}
        label={t('weather.track')}
        value={formatTemp(w.trackTemp, tempUnit)}
      />
      <Tile
        icon={<Thermometer size={14} />}
        label={t('weather.air')}
        value={formatTemp(w.airTemp, tempUnit)}
      />
      <Tile
        icon={w.rainfall ? <CloudRain size={14} /> : <Sun size={14} />}
        label={t('weather.rainfall')}
        value={w.rainfall ? t('weather.rain') : t('weather.dry')}
      />
      <Tile
        icon={<Droplets size={14} />}
        label={t('weather.humidity')}
        value={`${formatNumber(w.humidity)} %`}
      />
      <Tile
        icon={<Gauge size={14} />}
        label={t('weather.pressure')}
        value={`${formatNumber(w.pressure)} hPa`}
      />
      <Tile
        icon={<Wind size={14} />}
        label={t('weather.wind')}
        value={
          <span className="inline-flex items-center gap-1">
            {wind}
            {w.windDirection !== undefined ? (
              <ArrowUp
                size={14}
                aria-label={t('weather.windFrom', { deg: w.windDirection })}
                // Direction is where the wind comes from; the arrow points where it blows.
                style={{ transform: `rotate(${(w.windDirection + 180) % 360}deg)` }}
              />
            ) : null}
          </span>
        }
      />
    </div>
  );
}

function Tile({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="bg-surface-1 px-3 py-2">
      <div className="flex items-center gap-1 text-[10px] font-medium tracking-wide text-ink-3 uppercase">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 font-semibold tabular">{value}</div>
    </div>
  );
}
