import { selectWeather, weatherCondition } from '@gapline/core';
import { ArrowUp, CloudRain, Droplets, Gauge, Sun, Thermometer, Wind } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLiveWeather } from '../../lib/data/api';
import { formatNumber, formatTemp } from '../../lib/ui/format';
import { useIsGame } from '../../lib/data/game';
import { useWallNow } from '../../lib/session/hooks';
import { useSettings } from '../../lib/ui/settings';
import { useSession } from '../../lib/session/store';
import { useLayout } from '../../lib/ui/layout';
import { Empty } from '../ui/Panel';
import { ForecastLine, WeatherAttribution, WeatherIcon } from '../ui/WeatherIcon';

export function Weather() {
  const { t } = useTranslation();
  const state = useSession((s) => s.state);
  const { tempUnit, speedUnit } = useSettings();
  const mode = useSession((s) => s.mode);
  const w = useMemo(() => selectWeather(state), [state]);
  // The feed only says rain or dry; live, the forecast service adds the sky and what's coming
  // (not for the game's weather).
  const isGame = useIsGame();
  const live = useLiveWeather(mode === 'live' && !isGame);
  const now = useWallNow(60_000);
  if (!w) return <Empty>{t('weather.empty')}</Empty>;
  const condition = w.rainfall ? 'rain' : weatherCondition(live.data?.current?.code);
  const next = live.data?.sessions.find((s) => s.forecast && Date.parse(s.start) > now);
  const wind =
    w.windSpeed === undefined
      ? '–'
      : speedUnit === 'mph'
        ? `${formatNumber(w.windSpeed * 2.23694, 1)} mph`
        : `${formatNumber(w.windSpeed * 3.6, 1)} km/h`;
  return (
    <div
      className={`grid h-full grid-cols-3 text-sm ${next?.forecast ? 'grid-rows-[auto_1fr_1fr_auto]' : 'grid-rows-[auto_1fr_1fr]'}`}
      data-testid="weather"
    >
      <button className="col-span-3 chip" onClick={() => useLayout.getState().showPanel('radar')}>
        {t('panels.radar')}
      </button>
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
      {condition ? (
        <Tile
          icon={<WeatherIcon condition={condition} size={14} />}
          label={t('weather.conditionLabel')}
          value={<span data-testid="weather-condition">{t(`weather.condition.${condition}`)}</span>}
        />
      ) : (
        <Tile
          icon={w.rainfall ? <CloudRain size={14} /> : <Sun size={14} />}
          label={t('weather.rainfall')}
          value={w.rainfall ? t('weather.rain') : t('weather.dry')}
        />
      )}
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
      {next?.forecast ? (
        <div className="col-span-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line px-3 py-2 text-xs">
          <span className="text-ink-3">
            {t('weather.forecastFor', {
              session: t(`schedule.session.${next.name}`, { defaultValue: next.name }),
            })}
          </span>
          <ForecastLine hour={next.forecast} />
          <span className="ml-auto">
            <WeatherAttribution />
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Tile({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col justify-center border-line px-3 py-2 not-nth-[3n]:border-r nth-[-n+3]:border-b">
      <div className="flex items-center gap-1 text-[0.625rem] font-medium tracking-wide text-ink-3 uppercase">
        {icon}
        {label}
      </div>
      <div className="mt-0.5 font-semibold tabular">{value}</div>
    </div>
  );
}
