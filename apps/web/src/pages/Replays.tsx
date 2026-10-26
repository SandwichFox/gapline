import type { CatalogEntry, CatalogMeeting, Fidelity } from '@f1dash/core';
import { Database, Download, Radio } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { replayDownloadUrl, useCatalog } from '../lib/api';
import { formatDate } from '../lib/format';

const FIRST_YEAR = 1996;
/** Seasons with sectors, telemetry and radio: OpenF1 without a token, F1's archive with one. */
const FIRST_OPENF1_YEAR = 2023;
const FIRST_ARCHIVE_YEAR = 2018;

export function Replays() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const thisYear = new Date().getFullYear();
  const year = Number(params.get('year')) || thisYear;
  const { data, isLoading, error } = useCatalog(year);
  const years = Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => thisYear - i);

  return (
    <div className="mx-auto max-w-7xl p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t('replays.title')}</h1>
        <label className="ml-auto flex items-center gap-2 text-sm text-ink-2">
          {t('replays.season')}
          <select
            value={year}
            onChange={(e) => setParams({ year: e.target.value })}
            className="rounded-md border border-line bg-surface-2 px-2 py-1 text-ink-1"
            data-testid="season-select"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {data?.sources.openf1 === 'locked' ? (
        <p
          role="status"
          className="mb-3 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2"
        >
          {t('replays.openf1Locked')}
        </p>
      ) : null}
      {year < (data?.sources.archive === 'ok' ? FIRST_ARCHIVE_YEAR : FIRST_OPENF1_YEAR) ? (
        <p className="mb-3 text-sm text-ink-3">
          {t('replays.lapsOnlyNote', {
            year: data?.sources.archive === 'ok' ? FIRST_ARCHIVE_YEAR : FIRST_OPENF1_YEAR,
          })}
        </p>
      ) : null}

      {isLoading ? <p className="text-ink-3">{t('common.loading')}</p> : null}
      {error ? (
        <p className="text-s-critical">{t('common.error', { message: String(error.message) })}</p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="meetings">
        {data?.meetings.map((m) => (
          <MeetingCard key={m.key} meeting={m} />
        ))}
      </div>
      {data && data.meetings.length === 0 ? <p className="text-ink-3">{t('replays.none')}</p> : null}
    </div>
  );
}

function MeetingCard({ meeting }: { meeting: CatalogMeeting }) {
  const { t } = useTranslation();
  return (
    <article className="glass rounded-panel border border-line bg-surface-1 p-4">
      <header className="mb-2">
        <div className="text-[0.6875rem] font-medium tracking-wide text-ink-3 uppercase">
          {meeting.round ? t('replays.round', { round: meeting.round }) : t('replays.testing')}
          {meeting.start ? ` · ${formatDate(meeting.start)}` : ''}
        </div>
        <h2 className="font-semibold">{meeting.name}</h2>
        <p className="text-xs text-ink-2">
          {[meeting.circuit, meeting.location, meeting.country].filter(Boolean).join(' · ')}
        </p>
      </header>
      <ul className="flex flex-col">
        {meeting.sessions.map((s) => (
          <SessionRow key={s.id} session={s} />
        ))}
      </ul>
    </article>
  );
}

function SessionRow({ session: s }: { session: CatalogEntry }) {
  const { t } = useTranslation();
  const content = (
    <>
      <span className="min-w-0 flex-1 truncate">{s.sessionName}</span>
      {s.sources.includes('recording') ? (
        <span title={t('replays.recorded')}>
          <Radio size={12} className="text-accent" />
        </span>
      ) : null}
      <FidelityBadge fidelity={s.fidelity} />
      <span className="w-24 text-right text-xs text-ink-3 tabular">
        {s.start
          ? formatDate(s.start, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
          : ''}
      </span>
    </>
  );
  return (
    <li className="-mx-1.5 flex items-center">
      {s.replayable ? (
        <Link
          to={`/replays/${s.id}`}
          data-testid="session-link"
          className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-surface-2"
        >
          {content}
        </Link>
      ) : (
        <div
          className="flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1 text-sm text-ink-3"
          title={t('replays.notYet')}
        >
          {content}
        </div>
      )}
      {/* Sessions stored on this server can be saved as a file. */}
      {s.prepared ? (
        <a
          href={replayDownloadUrl(s.id)}
          download
          data-testid="replay-download"
          title={t('replays.download')}
          aria-label={t('replays.download')}
          className="rounded p-1 text-ink-3 hover:bg-surface-2 hover:text-ink-1"
        >
          <Download size={13} />
        </a>
      ) : (
        <span className="w-[21px]" aria-hidden />
      )}
    </li>
  );
}

export function FidelityBadge({ fidelity }: { fidelity: Fidelity }) {
  const { t } = useTranslation();
  return (
    <span
      title={t(`fidelity.${fidelity}Title`)}
      className={`inline-flex items-center gap-1 rounded px-1 text-[0.625rem] font-semibold uppercase ${
        fidelity === 'full'
          ? 'bg-t-green/15 text-t-green'
          : fidelity === 'timing'
            ? 'bg-t-pit/15 text-t-pit'
            : 'bg-surface-3 text-ink-2'
      }`}
    >
      <Database size={9} />
      {t(`fidelity.${fidelity}`)}
    </span>
  );
}
