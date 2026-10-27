import type { CatalogEntry, CatalogMeeting, Fidelity } from '@f1dash/core';
import { Database, Download, Gamepad2, Radio } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { PillSelect } from '../components/PillSelect';
import { TopBar } from '../components/TopBar';
import { replayDownloadUrl, useCatalog } from '../lib/api';
import { formatDate } from '../lib/format';
import { useGameSessions, type GameSessionEntry } from '../lib/game';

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
      <TopBar title={t('replays.title')} className="mb-4">
        <label className="ml-auto flex items-center gap-2 text-sm text-ink-2">
          {t('replays.season')}
          <PillSelect
            value={year}
            onChange={(e) => setParams({ year: e.target.value })}
            selectClassName="text-sm"
            data-testid="season-select"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </PillSelect>
        </label>
      </TopBar>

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

      <GameSessions />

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

const GAME_SHOWN = 8;

/** Sessions recorded from the F1 25 game, newest first; only when there are any. */
function GameSessions() {
  const { t } = useTranslation();
  const { data } = useGameSessions();
  const [all, setAll] = useState(false);
  if (!data?.length) return null;
  const shown = all ? data : data.slice(0, GAME_SHOWN);
  return (
    <article
      className="glass mb-4 rounded-panel border border-line bg-surface-1 p-4"
      data-testid="game-sessions"
    >
      <header className="mb-2 flex items-center gap-2">
        <Gamepad2 size={16} className="text-ink-2" />
        <h2 className="font-semibold">{t('game.replays.title')}</h2>
        <span className="text-xs text-ink-3">{t('game.replays.count', { count: data.length })}</span>
      </header>
      <ul className="grid gap-x-6 sm:grid-cols-2">
        {shown.map((s) => (
          <GameSessionRow key={s.id} session={s} />
        ))}
      </ul>
      {data.length > GAME_SHOWN ? (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-2 text-xs text-ink-2 hover:text-ink-1"
        >
          {all ? t('game.replays.fewer') : t('game.replays.all', { count: data.length })}
        </button>
      ) : null}
    </article>
  );
}

function GameSessionRow({ session: s }: { session: GameSessionEntry }) {
  const { t } = useTranslation();
  return (
    <li className="-mx-1.5 flex items-center">
      <Link
        to={`/replays/${s.id}`}
        data-testid="game-session-link"
        className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-surface-2"
      >
        <span className="min-w-0 flex-1 truncate">
          {s.meetingName.replace(/ \(F1 25\)$/, '')} · {s.sessionName}
        </span>
        {s.live ? (
          <span className="rounded bg-s-critical/15 px-1 text-[0.625rem] font-semibold text-s-critical uppercase">
            {t('header.live')}
          </span>
        ) : !s.complete ? (
          <span className="text-[0.625rem] text-ink-3" title={t('game.replays.partialTitle')}>
            {t('game.replays.partial')}
          </span>
        ) : null}
        <span className="w-24 text-right text-xs text-ink-3 tabular">
          {s.start
            ? formatDate(s.start, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
            : ''}
        </span>
      </Link>
      {!s.live ? (
        <a
          href={replayDownloadUrl(s.id)}
          download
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
