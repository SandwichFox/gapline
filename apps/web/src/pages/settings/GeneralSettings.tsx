import { SpoilerControl } from '../../components/ui/SpoilerControl';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../../lib/ui/settings';
import { Choice, Row, Rows } from './controls';
import { Globe } from 'lucide-react';
import { LanguageFlag } from '../../components/ui/LanguageFlag';
import { LANGUAGE_NAMES, LANGUAGES } from '../../i18n/languages';

/** Language, where the app opens, times and units. */
export function GeneralSettings() {
  const { t } = useTranslation();
  const s = useSettings();
  return (
    <Rows>
      <Row label={t('spoiler.label')} hint={t('spoiler.hint')}>
        <SpoilerControl />
      </Row>
      <Row label={t('settings.language')} wide>
        <div
          role="radiogroup"
          aria-label={t('settings.language')}
          data-testid="language"
          className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
        >
          {(['auto', ...LANGUAGES] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={s.language === l}
              onClick={() => s.set({ language: l })}
              className={`flex items-center gap-2.5 rounded-panel border py-2 pr-3.5 pl-3 text-left text-sm font-semibold transition-colors ${
                s.language === l
                  ? 'border-ink-1 bg-surface-3 text-ink-1'
                  : 'border-line bg-surface-2 text-ink-2 hover:border-ink-3 hover:text-ink-1'
              }`}
            >
              {l === 'auto' ? (
                <Globe size={18} className="shrink-0 text-ink-3" aria-hidden />
              ) : (
                <LanguageFlag lang={l} className="h-4 w-6 shrink-0" />
              )}
              {l === 'auto' ? t('settings.auto') : LANGUAGE_NAMES[l]}
            </button>
          ))}
        </div>
      </Row>
      <Row label={t('settings.openOn')} hint={t('settings.openHint')}>
        <Choice
          label={t('settings.openOn')}
          value={s.openOn}
          options={[
            ['smart', t('settings.openSmart')],
            ['home', t('nav.home')],
            ['live', t('nav.live')],
          ]}
          onChange={(openOn) => s.set({ openOn })}
        />
      </Row>
      <Row label={t('settings.timeZone')} hint={t('settings.timeZoneHint')}>
        <Choice
          label={t('settings.timeZone')}
          value={s.timeZone}
          options={[
            ['local', t('settings.localTime')],
            ['track', t('settings.trackTime')],
          ]}
          onChange={(timeZone) => s.set({ timeZone })}
        />
      </Row>
      <Row label={t('settings.speed')}>
        <Choice
          label={t('settings.speed')}
          value={s.speedUnit}
          options={[
            ['kmh', 'km/h'],
            ['mph', 'mph'],
          ]}
          onChange={(speedUnit) => s.set({ speedUnit })}
        />
      </Row>
      <Row label={t('settings.temperature')}>
        <Choice
          label={t('settings.temperature')}
          value={s.tempUnit}
          options={[
            ['c', '°C'],
            ['f', '°F'],
          ]}
          onChange={(tempUnit) => s.set({ tempUnit })}
        />
      </Row>
    </Rows>
  );
}
