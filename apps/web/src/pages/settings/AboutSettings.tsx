import { useTranslation } from 'react-i18next';
import { useServerStatus } from '../../lib/api';
import { Row, Rows, StatusLine } from './controls';

/** Where the data comes from right now, and what Gapline is. */
export function AboutSettings() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  const live = data?.live;
  return (
    <Rows>
      {data ? (
        <Row label={t('settings.sources')} wide>
          <div data-testid="sources" className="flex flex-col gap-1.5">
            <StatusLine ok={live?.connected} warn={live ? !live.connected : false}>
              {live
                ? live.connected
                  ? t('settings.liveConnected', {
                      transport: live.transport ?? '–',
                      topics: live.topics.length,
                    })
                  : t('settings.liveDisconnected', { error: live.error ?? '' })
                : t('settings.liveOff', { source: data.liveSource })}
            </StatusLine>
            <StatusLine ok={live?.topics.includes('Position') || live?.topics.includes('Position.z')}>
              {live?.topics.some((x) => x.startsWith('Position'))
                ? t('settings.positionsYes')
                : t('settings.positionsNo')}
            </StatusLine>
            <StatusLine ok={data.archive === true}>
              {data.archive ? t('settings.archiveYes') : t('settings.archiveNo')}
            </StatusLine>
            <StatusLine ok>{t('settings.openf1')}</StatusLine>
          </div>
        </Row>
      ) : null}
      <Row label="Gapline" hint={t('settings.disclaimer')} />
      <Row label={t('settings.dataCredits')} hint={t('settings.credits')} />
    </Rows>
  );
}
