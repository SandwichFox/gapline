import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useServerStatus, type ServerStatus } from '../../lib/data/api';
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
      {data?.adminEnabled ? (
        <Row label={t('admin.title')} hint={t('admin.linkHint')}>
          <Link
            to="/admin"
            data-testid="admin-link"
            className="inline-flex items-center rounded-full border-2 border-ink-1 px-3.5 py-1 text-sm font-bold text-ink-1 hover:bg-ink-1 hover:text-page"
          >
            {t('admin.open')}
          </Link>
        </Row>
      ) : null}
      <Row label="Gapline" hint={t('settings.disclaimer')} />
      {data?.build ? <BuildRow build={data.build} /> : null}
      <Row label={t('settings.dataCredits')} hint={t('settings.credits')} />
    </Rows>
  );
}

/** The version, git branch and commit the server was built from. */
function BuildRow({ build }: { build: ServerStatus['build'] }) {
  const { t } = useTranslation();
  const parts = [
    build.version ? `v${build.version}` : null,
    build.branch,
    build.commit ? build.commit.slice(0, 7) : null,
  ].filter(Boolean);
  return (
    <Row label={t('settings.build')} hint={t('settings.buildHint')}>
      <span data-testid="build" title={build.commit ?? undefined} className="font-mono text-sm">
        {parts.length > 0 ? parts.join(' · ') : t('settings.buildUnknown')}
      </span>
    </Row>
  );
}
