import { weatherCondition, type ForecastHour, type WeatherCondition } from '@gapline/core';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  CloudSunRain,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatTemp } from '../../lib/ui/format';
import { useSettings } from '../../lib/ui/settings';

const ICONS: Record<WeatherCondition, LucideIcon> = {
  clear: Sun,
  mainlyClear: Sun,
  partlyCloudy: CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  showers: CloudSunRain,
  snow: CloudSnow,
  thunderstorm: CloudLightning,
};

export function WeatherIcon({ condition, size = 16 }: { condition?: WeatherCondition; size?: number }) {
  const { t } = useTranslation();
  if (!condition) return null;
  const Icon = ICONS[condition];
  return (
    <Icon size={size} aria-label={t(`weather.condition.${condition}`)} role="img" className="shrink-0" />
  );
}

/** Icon, temperature and chance of rain of a forecast hour, in one line. */
export function ForecastLine({ hour, detail = false }: { hour: ForecastHour; detail?: boolean }) {
  const { t } = useTranslation();
  const tempUnit = useSettings((s) => s.tempUnit);
  const condition = weatherCondition(hour.code);
  return (
    <span
      className="inline-flex items-center gap-1.5 tabular"
      title={condition ? t(`weather.condition.${condition}`) : undefined}
      data-testid="forecast"
    >
      <WeatherIcon condition={condition} size={detail ? 18 : 14} />
      {detail && condition ? <span>{t(`weather.condition.${condition}`)}</span> : null}
      {hour.tempC !== undefined ? <span>{formatTemp(hour.tempC, tempUnit)}</span> : null}
      {hour.rainChance !== undefined ? (
        <span className={hour.rainChance >= 40 ? 'text-t-pit' : 'text-ink-3'}>
          {t('weather.rainChance', { p: hour.rainChance })}
        </span>
      ) : null}
      {detail && hour.windKmh !== undefined ? (
        <span className="text-ink-3">{t('weather.windKmh', { v: Math.round(hour.windKmh) })}</span>
      ) : null}
    </span>
  );
}

/** Open-Meteo's terms ask for attribution. */
export function WeatherAttribution() {
  const { t } = useTranslation();
  return (
    <a
      href="https://open-meteo.com/"
      target="_blank"
      rel="noreferrer"
      className="text-[0.625rem] text-ink-3 underline-offset-2 hover:underline"
    >
      {t('weather.attribution')}
    </a>
  );
}
