// The overlay manager: the full-screen overlay on a stage as OBS will show it, a preset or every
// widget placed by hand, each widget's options, and the look they share. The URLs go into OBS
// browser sources; the overlays follow this browser's dashboard.

import { Check, ChevronDown, Copy, RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Hero, HeroBadge } from '../components/ui/Hero';
import { PillSelect } from '../components/ui/PillSelect';
import { ACCENTS } from '../lib/ui/appearance';
import { newOverlayKey, overlayKey, useSettings } from '../lib/ui/settings';
import { useSession } from '../lib/session/store';
import {
  CYCLE,
  DEFAULT_OVERLAY,
  EDGE,
  LAP_CARS,
  overlayPath,
  overlayQuery,
  parseOverlay,
  POSITIONS,
  PRESETS,
  presetOf,
  SIZE,
  WIDGETS,
  type OverlayOptions,
  type Position,
  type Preset,
  type Widget,
} from '../overlay/params';
import { LanguageFlag } from '../components/ui/LanguageFlag';
import { isLanguage, LANGUAGE_NAMES, LANGUAGES } from '../i18n/languages';

/** Browser source sizes that fit each widget at scale 1. */
const SIZES: Record<Widget | 'full', [number, number]> = {
  leaderboard: [300, 700],
  session: [980, 80],
  messages: [760, 300],
  map: [496, 368],
  lap: [400, 170],
  battle: [600, 120],
  strategy: [480, 720],
  results: [900, 480],
  pits: [720, 130],
  championship: [380, 480],
  prediction: [380, 480],
  telemetry: [400, 170],
  grid: [620, 520],
  title: [440, 240],
  full: [1920, 1080],
};
/** What each lap card after the first adds to the source's height, stacked. */
const LAP_CARD_HEIGHT = 157;
/** Widgets that are often empty: said under their preview. */
const HINTS: Partial<Record<Widget, string>> = {
  messages: 'stream.messagesHint',
  lap: 'stream.lapHint',
  battle: 'stream.battleHint',
  results: 'stream.resultsHint',
  pits: 'stream.pitsHint',
  championship: 'stream.championshipHint',
  prediction: 'stream.predictionHint',
  telemetry: 'stream.telemetryHint',
  grid: 'stream.gridHint',
  title: 'stream.titleHint',
};

/**
 * Where each widget shows at its best in the made-up demo race (which every server has), held
 * still there: the previews' example. Options that name real drivers are left out.
 */
const EXAMPLES: Record<
  Widget | 'full',
  { lap?: number; after?: number; at?: 'end'; extra?: Partial<OverlayOptions> }
> = {
  leaderboard: { lap: 6 },
  session: { lap: 6 },
  messages: { lap: 10, extra: { secs: 60 } },
  map: { lap: 6 },
  lap: { lap: 6, extra: { cars: [] } },
  battle: { lap: 5, extra: { pair: [] } },
  strategy: { lap: 14 },
  results: { at: 'end' },
  pits: { lap: 10, after: 30 },
  championship: { lap: 12 },
  prediction: { lap: 12 },
  telemetry: { lap: 5, extra: { driver: undefined } },
  grid: {},
  title: { lap: 12 },
  full: { lap: 10, after: 30, extra: { cars: [], pair: [], driver: undefined, secs: 60 } },
};

export function Stream() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const key = settings.overlayKey || overlayKey();
  // Until something is chosen, the overlays speak the app's language.
  const saved = parseOverlay(
    settings.overlayPrefs || `lang=${isLanguage(i18n.language) ? i18n.language : 'en'}`,
  );
  // The app look takes the app's design as it is now; the broadcast look keeps its own accent.
  const o: OverlayOptions = {
    ...saved,
    source: { kind: 'follow', key },
    favorites: saved.favorites.length ? settings.favorites : [],
    ...(saved.look === 'app' ? { accent: settings.accent, radius: settings.radius } : {}),
  };
  const update = (patch: Partial<OverlayOptions>) =>
    settings.set({
      overlayPrefs: overlayQuery({ ...saved, ...patch, source: DEFAULT_OVERLAY.source }),
    });
  const url = (widget?: Widget) => `${location.origin}${overlayPath(o, widget)}`;
  // The previews: an example from the demo race, or what the dashboard plays now.
  const [example, setExample] = useState(true);
  const previewUrl = (widget?: Widget) => {
    if (!example) return url(widget);
    const { extra, ...moment } = EXAMPLES[widget ?? 'full'];
    const source = { kind: 'replay' as const, id: 'demo-race', ...moment, paused: true };
    return overlayPath({ ...o, ...extra, favorites: [], source }, widget);
  };
  const size = (w: Widget | 'full'): [number, number] => {
    if (w === 'full') return SIZES.full;
    const h = SIZES[w][1] + (w === 'lap' ? Math.max(0, o.cars.length - 1) * LAP_CARD_HEIGHT : 0);
    return [Math.round(SIZES[w][0] * o.scale), Math.round(h * o.scale)];
  };
  const [selected, setSelected] = useState<Widget>('leaderboard');
  const inspector = useRef<HTMLDivElement>(null);
  const select = (w: Widget) => {
    setSelected(w);
    // Below the widgets on narrow screens: bring the settings into view.
    if (!matchMedia('(min-width: 80rem)').matches)
      requestAnimationFrame(() => inspector.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const preset = presetOf(o);

  return (
    <div className="page flex flex-col gap-4" data-testid="stream">
      <Hero
        page
        eyebrow={<HeroBadge>OBS</HeroBadge>}
        title={t('stream.title')}
        subtitle={t('stream.subtitle')}
        testId="stream-hero"
      />

      <details className="group rounded-panel border border-line bg-surface-1 px-4 py-3 text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold">
          {t('stream.howTitle')}
          <ChevronDown size={16} className="text-ink-3 transition-transform group-open:rotate-180" />
          <span className="ml-auto hidden font-normal text-ink-3 sm:inline">{t('stream.howShort')}</span>
        </summary>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-ink-2">
          <li>{t('stream.how1')}</li>
          <li>{t('stream.how2')}</li>
          <li>{t('stream.how3')}</li>
        </ol>
        <p className="mt-3 text-ink-2">{t('stream.follows')}</p>
      </details>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_25rem]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* The stage: the full-screen overlay as OBS will show it. */}
          <section
            className="flex flex-col gap-3 rounded-panel border border-line bg-surface-1 p-4"
            data-testid="overlay-card-full"
          >
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold">{t('stream.full')}</h2>
                <p className="text-xs text-ink-3">{t('stream.fullText')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2" data-testid="presets">
                <span className="text-xs text-ink-3">{t('stream.presets')}</span>
                <Seg<Preset | ''>
                  value={preset ?? ''}
                  options={(Object.keys(PRESETS) as Preset[]).map((p) => [p, t(`stream.preset.${p}`)])}
                  onChange={(p) =>
                    p &&
                    update({
                      layout: { ...PRESETS[p].layout },
                      sizes: {},
                      cycle: PRESETS[p].cycle,
                      auto: PRESETS[p].auto,
                    })
                  }
                />
              </div>
            </div>
            <UrlBar url={url()} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-3">
                {t(example ? 'stream.exampleNote' : 'stream.liveNote')}
              </span>
              <div data-testid="preview-source">
                <Seg
                  value={example ? 'example' : 'live'}
                  options={[
                    ['example', t('stream.example')],
                    ['live', t('stream.live')],
                  ]}
                  onChange={(v) => setExample(v === 'example')}
                />
              </div>
            </div>
            <Preview url={previewUrl()} size={size('full')} />
            <p className="text-xs text-ink-3">
              {t('stream.size', { w: SIZES.full[0], h: SIZES.full[1] })}
              {o.auto ? ` · ${t('stream.autoHint')}` : o.cycle ? ` · ${t('stream.turnsHint')}` : ''}
            </p>
          </section>

          {/* Every widget: where it sits; a click opens its settings. */}
          <section className="flex flex-col gap-2" data-testid="widget-list">
            <h2 className="px-1 text-sm font-semibold">{t('stream.widgets')}</h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {WIDGETS.map((w) => {
                const pos = o.layout[w];
                return (
                  <button
                    key={w}
                    type="button"
                    data-testid={`widget-${w}`}
                    aria-pressed={selected === w}
                    onClick={() => select(w)}
                    className="flex min-w-0 items-start gap-3 rounded-panel border border-line bg-surface-1 p-3 text-left transition-colors hover:border-ink-3 aria-pressed:border-[var(--accent)] aria-pressed:bg-surface-2"
                  >
                    <SpotMini value={pos} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">{t(`stream.widget.${w}`)}</span>
                        <span
                          className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] ${
                            pos ? 'bg-[var(--accent)] text-white' : 'bg-surface-3 text-ink-3'
                          }`}
                        >
                          {t(`stream.pos.${pos ?? 'off'}`)}
                        </span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-ink-3">
                        {t(`stream.widgetText.${w}`)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <aside ref={inspector} className="flex min-w-0 scroll-mt-4 flex-col gap-4 xl:sticky xl:top-4">
          <WidgetInspector
            w={selected}
            o={o}
            update={update}
            url={url(selected)}
            previewUrl={previewUrl(selected)}
            size={size(selected)}
          />
          <LookCard o={o} update={update} />
        </aside>
      </div>
    </div>
  );
}

/** The selected widget: where it sits and how large, its options, and its own browser source. */
function WidgetInspector({
  w,
  o,
  update,
  url,
  previewUrl,
  size,
}: {
  w: Widget;
  o: OverlayOptions;
  update: (patch: Partial<OverlayOptions>) => void;
  url: string;
  /** What the preview shows: the example, or the widget as it is now. */
  previewUrl: string;
  size: [number, number];
}) {
  const { t } = useTranslation();
  const name = t(`stream.widget.${w}`);
  const pos = o.layout[w];
  const pct = Math.round((o.sizes[w] ?? 1) * 100);
  // The drivers to pick from: those of the session the dashboard has open.
  const driverList = useSession((s) => s.state.topics.DriverList);
  const drivers = Object.values(driverList ?? {})
    .filter((d) => d?.Tla && !/\d/.test(d.Tla))
    .sort((a, b) => (a!.Line ?? 99) - (b!.Line ?? 99))
    .map((d) => d!.Tla!);
  // Driver picks: one select more than chosen, up to `max`; the first left empty is automatic.
  const carPicks = (chosen: string[], max: number, auto: string, set: (cars: string[]) => void) => (
    <Row label={t(max === 1 ? 'stream.car' : 'stream.lapCars')}>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: Math.min(max, chosen.length + 1) }, (_, i) => (
          <PillSelect
            key={i}
            value={chosen[i] ?? ''}
            onChange={(e) => {
              const next = [...chosen];
              next[i] = e.target.value;
              set(next.filter(Boolean));
            }}
            aria-label={max === 1 ? t('stream.car') : t('stream.carN', { n: i + 1 })}
            // Narrow screens: the long first option shortens rather than widening the page.
            className="max-w-full"
            selectClassName="max-w-full truncate text-xs"
          >
            <option value="">{i === 0 ? auto : t('stream.carNone')}</option>
            {[...new Set([...drivers, ...chosen])]
              .filter((tla) => tla === chosen[i] || !chosen.includes(tla))
              .map((tla) => (
                <option key={tla} value={tla}>
                  {tla}
                </option>
              ))}
          </PillSelect>
        ))}
      </div>
    </Row>
  );
  const count = (label: string, value: number, set: (n: number) => void) => (
    <Row label={label}>
      <PillSelect value={value} onChange={(e) => set(Number(e.target.value))} aria-label={label}>
        {[...new Set([3, 5, 10, 15, 20, 22, value])]
          .sort((a, b) => a - b)
          .map((n) => (
            <option key={n} value={n}>
              {n === 22 ? t('stream.allCars') : t('stream.topN', { n })}
            </option>
          ))}
      </PillSelect>
    </Row>
  );
  const options: Record<Widget, ReactNode> = {
    leaderboard: (
      <>
        {count(t('stream.rows'), o.rows, (rows) => update({ rows }))}
        <Row label={t('stream.gap')}>
          <Seg
            value={o.gap}
            options={[
              ['interval', t('stream.toAhead')],
              ['leader', t('stream.toLeader')],
            ]}
            onChange={(gap) => update({ gap })}
          />
        </Row>
        <Check2 label={t('stream.tyres')} checked={o.tyres} onChange={(tyres) => update({ tyres })} />
      </>
    ),
    session: (
      <Check2 label={t('stream.weather')} checked={o.weather} onChange={(weather) => update({ weather })} />
    ),
    messages: (
      <>
        <Check2 label={t('stream.rc')} checked={o.rc} onChange={(rc) => update({ rc })} />
        <Check2 label={t('stream.radio')} checked={o.radio} onChange={(radio) => update({ radio })} />
        <Row label={t('stream.secs')}>
          <Slider
            label={t('stream.secs')}
            min={3}
            max={30}
            step={1}
            value={o.secs}
            unit="s"
            onChange={(secs) => update({ secs })}
          />
        </Row>
      </>
    ),
    map: <Check2 label={t('stream.labels')} checked={o.labels} onChange={(labels) => update({ labels })} />,
    lap: carPicks(o.cars, LAP_CARS, t('stream.carAuto'), (cars) => update({ cars })),
    battle: carPicks(o.pair, 2, t('stream.pairAuto'), (pair) => update({ pair })),
    strategy: count(t('stream.rows'), o.rows, (rows) => update({ rows })),
    results: null,
    pits: null,
    championship: (
      <>
        <Row label={t('stream.standings')}>
          <Seg
            value={o.standings}
            options={[
              ['drivers', t('stream.drivers')],
              ['teams', t('stream.teams')],
            ]}
            onChange={(standings) => update({ standings })}
          />
        </Row>
        {count(t('stream.top'), o.top, (top) => update({ top }))}
      </>
    ),
    prediction: count(t('stream.top'), o.top, (top) => update({ top })),
    telemetry: carPicks(o.driver ? [o.driver] : [], 1, t('stream.driverAuto'), ([driver]) =>
      update({ driver }),
    ),
    grid: null,
    title: null,
  };
  const hint = HINTS[w];
  return (
    <section
      className="flex flex-col gap-4 rounded-panel border border-line bg-surface-1 p-4"
      data-testid="widget-inspector"
      data-widget={w}
    >
      <div>
        <h2 className="text-base font-semibold">{name}</h2>
        <p className="text-xs text-ink-3">{t(`stream.widgetText.${w}`)}</p>
      </div>

      <div className="flex items-center gap-4" data-testid={`layout-${w}`}>
        <SpotPicker
          label={name}
          value={pos}
          onChange={(next) => {
            const layout = { ...o.layout };
            if (next) layout[w] = next;
            else delete layout[w];
            update({ layout });
          }}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{t('stream.placement')}</div>
          <div className="text-xs text-ink-3">{t(`stream.pos.${pos ?? 'off'}`)}</div>
          <div className="mt-2">
            <Slider
              label={t('stream.widgetSize', { widget: name })}
              min={SIZE.min * 100}
              max={SIZE.max * 100}
              step={5}
              value={pct}
              unit="%"
              disabled={!pos}
              onChange={(v) => {
                const sizes = { ...o.sizes, [w]: v / 100 };
                if (sizes[w] === 1) delete sizes[w];
                update({ sizes });
              }}
            />
          </div>
        </div>
      </div>

      {options[w] ? <div className="flex flex-col gap-3 border-t border-line pt-4">{options[w]}</div> : null}

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <div>
          <div className="text-sm font-medium">{t('stream.ownSource')}</div>
          <p className="text-xs text-ink-3">{t('stream.size', { w: size[0], h: size[1] })}</p>
        </div>
        <UrlBar url={url} />
        <Preview url={previewUrl} size={size} />
        {hint ? <p className="text-xs text-ink-3">{t(hint)}</p> : null}
      </div>
    </section>
  );
}

/** What all the widgets share: the look, the language, the size, and how the full screen is laid out. */
function LookCard({ o, update }: { o: OverlayOptions; update: (patch: Partial<OverlayOptions>) => void }) {
  const { t } = useTranslation();
  const settings = useSettings();
  return (
    <section
      className="flex flex-col gap-3 rounded-panel border border-line bg-surface-1 p-4"
      data-testid="look"
    >
      <h2 className="text-sm font-semibold">{t('stream.look')}</h2>
      <Row label={t('stream.style')}>
        <Seg
          value={o.look}
          options={[
            ['broadcast', t('stream.broadcast')],
            ['f1tv', t('stream.f1tv')],
            ['app', t('stream.app')],
          ]}
          onChange={(look) => update({ look })}
        />
      </Row>
      {o.look !== 'app' ? (
        <Row label={t('appearance.accent')}>
          <div className="flex flex-wrap gap-1.5" data-testid="overlay-accent">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-label={t(`appearance.accents.${a.id}`)}
                aria-pressed={o.accent === a.color}
                onClick={() => update({ accent: a.color })}
                className="size-6 rounded-full border-2 border-transparent aria-pressed:border-ink-1"
                style={{ background: a.color }}
              />
            ))}
          </div>
        </Row>
      ) : (
        <p className="text-xs text-ink-3">{t('stream.appNote')}</p>
      )}
      <Row label={t('stream.language')}>
        <div
          role="radiogroup"
          aria-label={t('stream.language')}
          data-testid="overlay-language"
          className="flex flex-wrap gap-1"
        >
          {LANGUAGES.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={o.lang === l}
              aria-label={LANGUAGE_NAMES[l]}
              title={LANGUAGE_NAMES[l]}
              onClick={() => update({ lang: l })}
              className={`rounded-md p-1.5 transition ${
                o.lang === l
                  ? 'bg-surface-3 ring-2 ring-ink-1'
                  : 'opacity-60 hover:bg-surface-2 hover:opacity-100'
              }`}
            >
              <LanguageFlag lang={l} className="block h-4 w-6" />
            </button>
          ))}
        </div>
      </Row>
      <Row label={t('stream.scale')}>
        <Slider
          label={t('stream.scale')}
          min={50}
          max={200}
          step={5}
          value={Math.round(o.scale * 100)}
          unit="%"
          onChange={(v) => update({ scale: v / 100 })}
        />
      </Row>
      <Check2
        label={t('stream.favorites', { list: settings.favorites.join(', ') || '–' })}
        checked={o.favorites.length > 0}
        disabled={!settings.favorites.length}
        onChange={(on) => update({ favorites: on ? settings.favorites : [] })}
      />

      <div className="flex flex-col gap-3 border-t border-line pt-3">
        <Row label={t('stream.edge')}>
          <Slider
            label={t('stream.edge')}
            min={EDGE.min}
            max={EDGE.max}
            step={4}
            value={o.edge}
            unit="px"
            onChange={(edge) => update({ edge })}
          />
        </Row>
        <Row label={t('stream.sameSpot')}>
          <div className="flex flex-wrap items-center gap-2" data-testid="same-spot">
            <Seg
              value={o.auto ? 'auto' : o.cycle ? 'turns' : 'stack'}
              options={[
                ['stack', t('stream.stack')],
                ['turns', t('stream.turns')],
                ['auto', t('stream.auto')],
              ]}
              onChange={(v) =>
                update(
                  v === 'auto'
                    ? { auto: true }
                    : v === 'turns'
                      ? { auto: false, cycle: o.cycle || 15 }
                      : { auto: false, cycle: 0 },
                )
              }
            />
            {o.cycle || o.auto ? (
              <PillSelect
                value={o.cycle || 15}
                onChange={(e) => update({ cycle: Number(e.target.value) })}
                aria-label={t('stream.cycleSecs')}
              >
                {[...new Set([10, 15, 20, 30, 60, o.cycle || 15])]
                  .filter((n) => n >= CYCLE.min && n <= CYCLE.max)
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      {t('stream.everyN', { n })}
                    </option>
                  ))}
              </PillSelect>
            ) : null}
          </div>
        </Row>
      </div>

      <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm">
        <div className="font-medium">{t('stream.key')}</div>
        <p className="text-xs text-ink-3">{t('stream.keyText')}</p>
        <button
          type="button"
          onClick={() => settings.set({ overlayKey: newOverlayKey() })}
          className="inline-flex items-center gap-1.5 self-start rounded-full border border-line px-3 py-1.5 text-sm text-ink-1 hover:bg-surface-2"
        >
          <RefreshCw size={14} />
          {t('stream.newKey')}
        </button>
      </div>
    </section>
  );
}

/** An overlay's URL to copy into OBS. */
function UrlBar({ url }: { url: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Plain HTTP pages have no clipboard API.
      window.prompt(t('share.copyManually'), url);
    }
  };
  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={url}
        aria-label={t('stream.url')}
        data-testid="overlay-url"
        onFocus={(e) => e.currentTarget.select()}
        className="min-w-0 flex-1 rounded-full border border-line bg-surface-2 px-3 py-1.5 font-mono text-xs text-ink-2"
      />
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink-1 px-3 py-1.5 text-xs font-medium text-page"
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
        {copied ? t('stream.copied') : t('stream.copy')}
      </button>
    </div>
  );
}

/** The overlay as OBS will show it, scaled down to fit, over a stand-in for the video. */
function Preview({ url, size: [w, h] }: { url: string; size: [number, number] }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScale(Math.min(1, el.clientWidth / w));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [w]);
  return (
    <div
      ref={box}
      className="overlay-preview relative w-full overflow-hidden rounded-lg"
      style={{ height: Math.round(h * scale) }}
    >
      {scale ? (
        <iframe
          title={t('stream.preview')}
          src={url}
          loading="lazy"
          data-testid="overlay-preview"
          // The overlay's page is see-through and light (color-scheme: normal); a frame of another
          // scheme, as a dark page's would be, paints an opaque backdrop over the stand-in video.
          style={{ width: w, height: h, transform: `scale(${scale})`, colorScheme: 'light' }}
          className="absolute top-0 left-0 origin-top-left border-0"
        />
      ) : null}
    </div>
  );
}

/** A widget's spot at a glance: the nine spots, its own filled. */
function SpotMini({ value }: { value?: Position }) {
  return (
    <span className="mt-0.5 grid shrink-0 grid-cols-3 gap-0.5" aria-hidden>
      {POSITIONS.map((p) => (
        <span
          key={p}
          className={`h-2 w-3 rounded-[1px] ${p === value ? 'bg-[var(--accent)]' : 'bg-surface-3'}`}
        />
      ))}
    </span>
  );
}

/** Where on the screen: nine spots, as on a screen; the chosen one again, or "Off", takes it off. */
function SpotPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: Position;
  onChange: (p: Position | undefined) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <div
        role="radiogroup"
        aria-label={label}
        className="grid grid-cols-3 gap-1 rounded-md bg-surface-2 p-1.5"
      >
        {POSITIONS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value === p}
            aria-label={t(`stream.pos.${p}`)}
            title={t(`stream.pos.${p}`)}
            onClick={() => onChange(value === p ? undefined : p)}
            className="h-6 w-9 rounded-sm border border-line bg-surface-3 hover:border-ink-3 aria-checked:border-transparent aria-checked:bg-[var(--accent)]"
          />
        ))}
      </div>
      <button
        type="button"
        disabled={!value}
        onClick={() => onChange(undefined)}
        className="text-[0.6875rem] text-ink-3 hover:text-ink-1 disabled:opacity-40"
      >
        {t('stream.pos.off')}
      </button>
    </div>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  unit,
  disabled,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  unit: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full max-w-40 min-w-0 accent-[var(--accent)] disabled:opacity-40"
      />
      <span className="shrink-0 text-sm whitespace-nowrap text-ink-2 tabular">
        {value} {unit}
      </span>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[7.5rem_1fr] sm:items-center">
      <div className="text-sm text-ink-2">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div
      className="seg inline-flex max-w-full flex-wrap gap-0.5 rounded-md bg-surface-2 p-1"
      role="radiogroup"
    >
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`rounded px-3 py-1 text-sm ${value === v ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Check2({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={`flex items-center gap-2 text-sm ${disabled ? 'text-ink-3' : 'text-ink-2'}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[var(--accent)]"
      />
      {label}
    </label>
  );
}
