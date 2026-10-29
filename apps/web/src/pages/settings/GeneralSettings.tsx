import { useTranslation } from 'react-i18next';
import { useSettings } from '../../lib/settings';
import { Choice, Row, Rows } from './controls';

/** Language, where the app opens, times and units. */
export function GeneralSettings() {
  const { t } = useTranslation();
  const s = useSettings();
  return (
    <Rows>
      <Row label={t('settings.language')}>
        <Choice
          label={t('settings.language')}
          value={s.language}
          options={[
            ['auto', t('settings.auto')],
            ['en', 'English'],
            ['de', 'Deutsch'],
          ]}
          onChange={(language) => s.set({ language })}
        />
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
