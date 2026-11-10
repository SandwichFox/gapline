// A session in one page once it is over: the result (a race's with the time penalties still open
// added), the fastest lap, the tyres, the penalties, who moved most and the last team radio, with
// a short text of it to share.

import { Check, Copy, Play } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { radioNames, type SessionMeta, type SessionSummary } from '@gapline/core';
import { Card } from '../components/ui/Card';
import { Empty } from '../components/ui/Panel';
import { TopBar } from '../components/ui/TopBar';
import { compoundColor, compoundLetter } from '../components/ui/TyreBadge';
import { ApiError, useRadioTranscripts, useSessionSummary } from '../lib/api';
import { formatDate } from '../lib/format';

type Summary = SessionSummary & { meta: SessionMeta };

export function Summary() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const q = useSessionSummary(id);
  const s = q.data;
  if (q.error)
    return (
      <div className="page flex flex-col gap-4">
        <TopBar title={t('summary.title')} />
        <Empty>
          {q.error instanceof ApiError && q.error.status === 404 ? (
            <>
              {t('summary.notStored')}{' '}
              <Link to={`/replays/${id}`} className="text-accent hover:underline">
                {t('summary.openReplay')}
              </Link>
            </>
          ) : (
            String(q.error.message)
          )}
        </Empty>
      </div>
    );
  if (!s) return <Empty>{t('common.loading')}</Empty>;
  const de = i18n.language.startsWith('de');
  return (
    <div className="page flex flex-col gap-4" data-testid="summary">
      <TopBar
        title={`${s.meta.meetingName} – ${s.meta.sessionName}`}
        subtitle={s.meta.start ? formatDate(s.meta.start, { dateStyle: 'full' }) : undefined}
      />
      <div className="flex flex-wrap items-center gap-2">
        <CopyText text={summaryText(s, t)} />
        {id !== 'live' ? (
          <Link
            to={`/replays/${id}`}
            className="rounded-full border border-line px-3 py-1.5 text-sm text-ink-1 hover:bg-surface-2"
          >
            {t('summary.watchReplay')}
          </Link>
        ) : null}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          title={t('summary.result')}
          note={s.penaltiesApplied ? t('summary.penaltiesApplied') : undefined}
        >
          <ol className="flex flex-col text-sm" data-testid="summary-result">
            {s.result.map((r) => (
              <li
                key={r.num}
                className={`flex items-center gap-2 border-t border-line/50 py-1 first:border-t-0 ${r.retired ? 'text-ink-3' : ''}`}
              >
                <span className="w-6 text-right font-semibold tabular">{r.position ?? '–'}</span>
                <span className="h-4 w-1 rounded-sm" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 truncate">
                  <b>{r.tla}</b> <span className="text-ink-3">{r.team}</span>
                </span>
                {r.penaltyMs ? (
                  <span className="rounded bg-[#e10600] px-1 text-xs font-bold text-white">
                    +{r.penaltyMs / 1000}s
                  </span>
                ) : null}
                <span className="tabular">{r.result}</span>
                {r.gap ? <span className="w-20 text-right text-ink-3 tabular">{r.gap}</span> : null}
                {r.stops !== undefined ? (
                  <span className="w-16 text-right text-xs text-ink-3">
                    {t('summary.stops', { count: r.stops })}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
        <div className="flex flex-col gap-4">
          {s.fastest ? (
            <Card title={t('summary.fastest')}>
              <p className="text-sm" data-testid="summary-fastest">
                <b>{s.fastest.name}</b> <span className="text-ink-3">{s.fastest.team}</span>
                <br />
                <span className="text-lg font-semibold text-[#b146ff] tabular">{s.fastest.time}</span>
                {s.fastest.lap ? (
                  <span className="text-ink-3"> · {t('summary.onLap', { lap: s.fastest.lap })}</span>
                ) : null}
              </p>
            </Card>
          ) : null}
          {s.movers.up.length || s.movers.down.length ? (
            <Card title={t('summary.movers')}>
              <div className="grid grid-cols-2 gap-3 text-sm" data-testid="summary-movers">
                {(['up', 'down'] as const).map((k) => (
                  <ul key={k} className="flex flex-col gap-1">
                    {s.movers[k].map((m) => (
                      <li key={m.num} className="flex items-center gap-2">
                        <span className="h-3.5 w-1 rounded-sm" style={{ background: m.color }} />
                        <b>{m.tla}</b>
                        <span className="text-ink-3">
                          P{m.from} → P{m.to}
                        </span>
                        <span className={k === 'up' ? 'text-t-green' : 'text-s-critical'}>
                          {k === 'up' ? `▲${m.from - m.to}` : `▼${m.to - m.from}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            </Card>
          ) : null}
          {s.penalties.length ? (
            <Card title={t('summary.penalties')}>
              <ul className="flex flex-col gap-1.5 text-sm" data-testid="summary-penalties">
                {s.penalties.map((p, i) => (
                  <li key={i}>
                    <b>{p.tla}</b> {p.penalty}
                    <span className="text-ink-3">
                      {p.reason ? ` · ${p.reason.toLowerCase()}` : ''} ·{' '}
                      {t(p.served ? 'summary.served' : 'summary.notServed')}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Radio s={s} de={de} />
        </div>
      </div>
      {s.strategies.length ? (
        <Card title={t('summary.strategies')}>
          <div className="flex flex-col gap-1 text-xs" data-testid="summary-strategies">
            {s.strategies.map((x) => {
              const laps = Math.max(1, ...s.strategies.map((y) => y.stints.reduce((a, b) => a + b.laps, 0)));
              return (
                <div key={x.num} className="flex items-center gap-2">
                  <b className="w-9">{x.tla}</b>
                  <div className="flex h-4 min-w-0 flex-1 gap-px overflow-hidden rounded-sm bg-surface-2">
                    {x.stints.map((st, i) => (
                      <span
                        key={i}
                        className="flex items-center justify-center font-bold text-[#15151e]"
                        style={{
                          width: `${(st.laps / laps) * 100}%`,
                          background: compoundColor(st.compound),
                        }}
                        title={`${st.compound} · ${st.laps}`}
                      >
                        {st.laps >= 4 ? compoundLetter(st.compound) : ''}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** The last team radio, with the words where they have been written down. */
function Radio({ s, de }: { s: Summary; de: boolean }) {
  const { t } = useTranslation();
  const paths = s.radio.map((r) => r.path);
  // The names worth recognising in the radio: the drivers' and the teams'.
  const names = radioNames(
    Object.fromEntries(s.result.map((r) => [r.num, { FullName: r.name, TeamName: r.team }])),
  );
  const transcripts = useRadioTranscripts(paths, names).data?.items ?? {};
  if (!s.radio.length) return null;
  return (
    <Card title={t('summary.radio')}>
      <ul className="flex flex-col gap-2 text-sm" data-testid="summary-radio">
        {s.radio.map((r) => {
          const item = transcripts[r.path];
          const text = item?.state === 'done' ? (de && item.de) || item.en : undefined;
          return (
            <li key={r.path} className="flex items-start gap-2">
              <a
                href={`/api/radio?path=${encodeURIComponent(r.path)}`}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 rounded-full p-1 text-ink-2 hover:bg-surface-2"
                aria-label={t('summary.listen')}
              >
                <Play size={12} />
              </a>
              <span>
                <b>{r.tla}</b> {text ? <i>“{text}”</i> : <span className="text-ink-3">…</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The summary as a few lines of text, to paste into a chat. */
export function summaryText(s: Summary, t: (key: string, o?: Record<string, unknown>) => string): string {
  const lines = [`${s.meta.meetingName} – ${s.meta.sessionName}`];
  for (const r of s.result.slice(0, 10))
    lines.push(`${r.position ?? '–'} ${r.tla} ${r.result}${r.penaltyMs ? ` (+${r.penaltyMs / 1000}s)` : ''}`);
  if (s.fastest) lines.push(`${t('summary.fastest')}: ${s.fastest.tla} ${s.fastest.time}`);
  if (s.penalties.length)
    lines.push(`${t('summary.penalties')}: ${s.penalties.map((p) => `${p.tla} ${p.penalty}`).join(', ')}`);
  if (s.movers.up.length)
    lines.push(
      `${t('summary.movers')}: ${s.movers.up.map((m) => `${m.tla} P${m.from}→P${m.to}`).join(', ')}`,
    );
  return lines.join('\n');
}

function CopyText({ text }: { text: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      data-testid="summary-copy"
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          },
          () => window.prompt(t('share.copyManually'), text),
        )
      }
      className="inline-flex items-center gap-1.5 rounded-full bg-ink-1 px-3 py-1.5 text-sm font-medium text-page"
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? t('stream.copied') : t('summary.copy')}
    </button>
  );
}
