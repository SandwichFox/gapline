// A session in one page once it is over: the result (a race's with the time penalties still open
// added), the fastest lap, the tyres, the penalties, who moved most and the last team radio, with
// a short text of it to share.

import { ChartSpline, Check, Copy, Play } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { radioNames, type SessionMeta, type SessionSummary, type SummaryCar } from '@gapline/core';
import { Headshot, largeHeadshot, TeamLogo } from '../components/profile/parts';
import { Card } from '../components/ui/Card';
import { Hero, HeroBadge, HeroFlag } from '../components/ui/Hero';
import { PillLink } from '../components/ui/PageSection';
import { Empty } from '../components/ui/Panel';
import { ShareCardButton } from '../components/ui/ShareCardButton';
import { compoundColor, compoundLetter } from '../components/ui/TyreBadge';
import { ApiError, useHeadshots, useRadioTranscripts, useSessionSummary } from '../lib/data/api';
import { countryFlag, driverPhoto, teamIdFromName, teamLogo } from '../lib/data/f1media';
import { formatDate, place } from '../lib/ui/format';
import { cardSlug, renderSummaryCard } from '../lib/ui/shareCard';

type Summary = SessionSummary & { meta: SessionMeta };

export function Summary() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const q = useSessionSummary(id);
  const s = q.data;
  const shots = useHeadshots(s?.meta.year ?? 0).data;
  if (q.error)
    return (
      <div className="page flex flex-col gap-4" data-testid="summary">
        <Hero page eyebrow={<HeroBadge>{t('summary.link')}</HeroBadge>} title={t('summary.title')} />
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
  const year = s.meta.year;
  const flag = countryFlag(s.meta.country, 80);
  const where = place(s.meta.circuitName, s.meta.location, s.meta.country);
  const qualiPrefix = s.meta.kind === 'sprint-qualifying' ? 'SQ' : 'Q';
  const hasQualiParts = Boolean(s.qualiParts?.length);
  const partBest = new Map(s.qualiParts?.map((p) => [p.part, p.fastest?.time]));
  const cardFilename = `gapline_${year}_${cardSlug(s.meta.meetingName || 'session')}_${cardSlug(s.meta.sessionName || 'summary')}_summary.png`;
  const carPhotos = (c: SummaryCar, size = 160) => {
    const teamId = teamIdFromName(c.team);
    const openf1 = shots?.[c.tla];
    return [
      teamId ? driverPhoto({ name: c.name, team: teamId }, year, size, openf1) : undefined,
      openf1 ? largeHeadshot(openf1) : undefined,
    ];
  };

  return (
    <div className="page flex flex-col gap-4" data-testid="summary">
      <Hero
        page
        testId="summary-hero"
        eyebrow={
          <>
            <HeroBadge>{s.meta.round ? `R${s.meta.round}` : t('summary.link')}</HeroBadge>
            <HeroFlag src={flag} />
            {s.meta.start ? <span>{formatDate(s.meta.start, { dateStyle: 'full' })}</span> : null}
          </>
        }
        title={`${s.meta.meetingName} \u2013 ${s.meta.sessionName}`}
        subtitle={where || undefined}
        actions={
          <>
            <CopyText text={summaryText(s, t)} />
            <ShareCardButton
              light
              filename={cardFilename}
              render={() =>
                renderSummaryCard(s, t, {
                  photos: (c) => carPhotos(c, 640),
                  flag: countryFlag(s.meta.country, 160),
                })
              }
            />
            {id !== 'live' ? (
              <>
                <PillLink to={`/replays/${id}`} light primary>
                  <Play size={14} /> {t('summary.watchReplay')}
                </PillLink>
                <PillLink to={`/analysis/laps?session=${encodeURIComponent(id)}`} light>
                  <ChartSpline size={14} /> {t('nav.analysis')}
                </PillLink>
              </>
            ) : null}
          </>
        }
      />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          title={t('summary.result')}
          note={s.penaltiesApplied ? t('summary.penaltiesApplied') : undefined}
        >
          <div className="overflow-x-auto">
            <table className="f1-table w-full text-sm tabular" data-testid="summary-result">
              <thead>
                <tr>
                  <th className="w-8 pr-2 text-right">{t('tower.pos')}</th>
                  <th className="px-2 text-left">{t('tower.driver')}</th>
                  {hasQualiParts ? (
                    <>
                      <th className="px-2 text-right max-sm:hidden">{`${qualiPrefix}1`}</th>
                      <th className="px-2 text-right max-sm:hidden">{`${qualiPrefix}2`}</th>
                      <th className="px-2 text-right max-sm:hidden">{`${qualiPrefix}3`}</th>
                      <th className="pl-2 text-right">{t('tower.gap')}</th>
                    </>
                  ) : (
                    <th className="px-2 text-right">{t('results.time')}</th>
                  )}
                  {s.kind === 'race' ? (
                    <th className="pl-2 text-right max-sm:hidden">{t('pits.stops')}</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {s.result.map((r, idx) => {
                  const teamId = teamIdFromName(r.team);
                  const prev = idx > 0 ? s.result[idx - 1] : undefined;
                  const koDivider =
                    hasQualiParts && r.knockedOutIn && prev?.knockedOutIn !== r.knockedOutIn
                      ? r.knockedOutIn
                      : undefined;
                  return (
                    <Fragment key={r.num}>
                      {koDivider ? (
                        <tr
                          className="border-t border-s-critical/40 bg-s-critical/5 text-[0.6875rem] font-bold tracking-wider text-s-critical uppercase"
                          data-testid={`summary-ko-q${koDivider}`}
                        >
                          <td colSpan={6} className="px-2 py-1">
                            {`${qualiPrefix}${koDivider} \u00b7 ${t('quali.cutoff')}`}
                          </td>
                        </tr>
                      ) : null}
                      <tr className={`hover:bg-surface-2/60 ${r.retired ? 'text-ink-3' : ''}`}>
                        <td className="pr-2 text-right font-display text-base font-bold">
                          {r.position ?? '\u2013'}
                        </td>
                        <td className="px-2">
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Headshot
                              urls={carPhotos(r)}
                              name={r.name || r.tla}
                              color={r.color}
                              className="size-9 text-xs"
                            />
                            <span className="flex min-w-0 flex-col leading-tight">
                              <span className="flex items-center gap-1.5">
                                <b className="font-display font-bold">{r.tla}</b>
                                {r.name && r.name !== r.tla ? (
                                  <span className="truncate text-ink-2 max-sm:hidden">{r.name}</span>
                                ) : null}
                              </span>
                              <span className="flex items-center gap-1.5 text-xs text-ink-3">
                                {teamId && teamLogo(teamId, year) ? (
                                  <TeamLogo
                                    id={teamId}
                                    year={year}
                                    height={48}
                                    className="h-3.5 w-4 shrink-0"
                                  />
                                ) : (
                                  <span
                                    className="h-3 w-1 shrink-0 rounded-sm"
                                    style={{ background: r.color }}
                                  />
                                )}
                                <span className="truncate">{r.team}</span>
                              </span>
                            </span>
                          </span>
                        </td>
                        {hasQualiParts ? (
                          <>
                            {([1, 2, 3] as const).map((p) => {
                              const qt = r.quali?.[p - 1];
                              const fastestInPart = qt && partBest.get(p) === qt;
                              return (
                                <td
                                  key={p}
                                  className={`px-2 text-right font-display whitespace-nowrap max-sm:hidden ${
                                    fastestInPart
                                      ? 'font-bold text-t-purple'
                                      : qt
                                        ? 'font-semibold'
                                        : 'text-ink-3'
                                  }`}
                                >
                                  {qt ?? '\u2013'}
                                </td>
                              );
                            })}
                            <td className="pl-2 text-right whitespace-nowrap">
                              <span className="font-display font-semibold sm:hidden">{r.result}</span>
                              {r.gap ? (
                                <span
                                  className={`ml-1 text-xs ${r.knockedOutIn ? 'text-s-critical' : 'text-ink-3'}`}
                                >
                                  {r.gap}
                                </span>
                              ) : idx === 0 ? (
                                <span className="text-xs font-bold text-t-purple max-sm:hidden">
                                  {t('season.pole')}
                                </span>
                              ) : null}
                            </td>
                          </>
                        ) : (
                          <td className="px-2 text-right whitespace-nowrap">
                            <span className="inline-flex items-center justify-end gap-1.5">
                              {r.penaltyMs ? (
                                <span className="rounded bg-[#e10600] px-1 text-xs font-bold text-white">
                                  +{r.penaltyMs / 1000}s
                                </span>
                              ) : null}
                              <span className="font-display font-semibold">{r.result}</span>
                              {r.gap ? <span className="text-ink-3">{r.gap}</span> : null}
                            </span>
                          </td>
                        )}
                        {s.kind === 'race' ? (
                          <td className="pl-2 text-right text-xs text-ink-3 whitespace-nowrap max-sm:hidden">
                            {r.stops !== undefined ? t('summary.stops', { count: r.stops }) : ''}
                          </td>
                        ) : null}
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="flex flex-col gap-4">
          {s.fastest ? (
            <Card title={t('summary.fastest')}>
              <div className="flex items-center gap-3 text-sm" data-testid="summary-fastest">
                <Headshot
                  urls={carPhotos(s.fastest)}
                  name={s.fastest.name || s.fastest.tla}
                  color={s.fastest.color}
                  className="size-11 text-xs"
                />
                <div className="min-w-0">
                  <div className="truncate">
                    <b className="font-display font-bold">{s.fastest.name}</b>{' '}
                    <span className="text-ink-3">{s.fastest.team}</span>
                  </div>
                  <div>
                    <span className="font-display text-lg font-bold text-t-purple tabular">
                      {s.fastest.time}
                    </span>
                    {s.fastest.lap ? (
                      <span className="text-ink-3"> · {t('summary.onLap', { lap: s.fastest.lap })}</span>
                    ) : null}
                  </div>
                </div>
              </div>
            </Card>
          ) : null}
          {s.qualiParts?.length ? (
            <Card title={t('results.qualifying')}>
              <ul className="flex flex-col gap-2 text-sm tabular" data-testid="summary-quali-parts">
                {s.qualiParts.map((p) => (
                  <li
                    key={p.part}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-2/60 px-3 py-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-display text-base font-extrabold text-accent">
                        {`${qualiPrefix}${p.part}`}
                      </span>
                      {p.fastest ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-3.5 w-1 shrink-0 rounded-sm"
                            style={{ background: p.fastest.color }}
                          />
                          <b className="font-display font-bold">{p.fastest.tla}</b>
                          <span className="font-display font-bold text-t-purple">{p.fastest.time}</span>
                        </span>
                      ) : null}
                    </div>
                    {p.cutoff && p.firstOut ? (
                      <span className="text-xs text-ink-2">
                        {t('quali.cutoff')}:{' '}
                        <b className="font-display text-ink-1">
                          P{p.cutoff.position} {p.cutoff.tla}
                        </b>{' '}
                        ·{' '}
                        <span className="text-s-critical">
                          P{p.firstOut.position} {p.firstOut.tla} {p.firstOut.gap}
                        </span>
                      </span>
                    ) : p.part === 3 && p.fastest ? (
                      <span className="text-xs font-semibold text-t-purple">{t('season.pole')}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {s.movers.up.length || s.movers.down.length ? (
            <Card title={t('summary.movers')}>
              <div className="grid grid-cols-2 gap-3 text-sm" data-testid="summary-movers">
                {(['up', 'down'] as const).map((k) => (
                  <ul key={k} className="flex flex-col gap-1.5">
                    {s.movers[k].map((m) => (
                      <li key={m.num} className="flex items-center gap-2">
                        <Headshot
                          urls={carPhotos(m, 120)}
                          name={m.name || m.tla}
                          color={m.color}
                          className="size-6 text-[0.5rem]"
                        />
                        <b className="font-display font-bold">{m.tla}</b>
                        <span className="text-ink-3 tabular">
                          P{m.from} → P{m.to}
                        </span>
                        <span
                          className={`font-semibold tabular ${k === 'up' ? 'text-t-green' : 'text-s-critical'}`}
                        >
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
                  <li key={i} className="flex items-center gap-2">
                    <span className="h-3.5 w-1 shrink-0 rounded-sm" style={{ background: p.color }} />
                    <span>
                      <b className="font-display font-bold">{p.tla}</b> {p.penalty}
                      <span className="text-ink-3">
                        {p.reason ? ` · ${p.reason.toLowerCase()}` : ''} ·{' '}
                        {t(p.served ? 'summary.served' : 'summary.notServed')}
                      </span>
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
                  <span className="h-3.5 w-1 shrink-0 rounded-sm" style={{ background: x.color }} />
                  <b className="w-9 font-display">{x.tla}</b>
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
                <b className="font-display font-bold">{r.tla}</b>{' '}
                {text ? <i>“{text}”</i> : <span className="text-ink-3">…</span>}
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
  const lines = [`${s.meta.meetingName} \u2013 ${s.meta.sessionName}`];
  for (const r of s.result.slice(0, 10))
    lines.push(
      `${r.position ?? '\u2013'} ${r.tla} ${r.result}${r.penaltyMs ? ` (+${r.penaltyMs / 1000}s)` : ''}`,
    );
  if (s.fastest) lines.push(`${t('summary.fastest')}: ${s.fastest.tla} ${s.fastest.time}`);
  if (s.penalties.length)
    lines.push(`${t('summary.penalties')}: ${s.penalties.map((p) => `${p.tla} ${p.penalty}`).join(', ')}`);
  if (s.movers.up.length)
    lines.push(
      `${t('summary.movers')}: ${s.movers.up.map((m) => `${m.tla} P${m.from}\u2192P${m.to}`).join(', ')}`,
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
      className="inline-flex items-center gap-1.5 rounded-full border-2 border-white px-4 py-1.5 text-sm font-bold text-white hover:bg-white hover:text-black"
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? t('stream.copied') : t('summary.copy')}
    </button>
  );
}
