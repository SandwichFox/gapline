// The stream overlay builder: choose the widgets' look and options, copy their URLs into OBS
// browser sources, and see them as they will look. The overlays follow this browser's dashboard.

import { Check, Copy, RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../components/Card';
import { PillSelect } from '../components/PillSelect';
import { TopBar } from '../components/TopBar';
import { ACCENTS } from '../lib/appearance';
import { newOverlayKey, overlayKey, useSettings } from '../lib/settings';
import { useSession } from '../lib/store';
import {
  DEFAULT_OVERLAY,
  EDGE,
  overlayPath,
  overlayQuery,
  parseOverlay,
  POSITIONS,
  LAP_CARS,
  SIZE,
  WIDGETS,
  type OverlayOptions,
  type Position,
  type Widget,
} from '../overlay/params';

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
  telemetry: [400, 170],
  grid: [620, 520],
  full: [1920, 1080],
};
/** What each lap card after the first adds to the source's height, stacked. */
const LAP_CARD_HEIGHT = 157;

export function Stream() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const key = settings.overlayKey || overlayKey();
  // Until something is chosen, the overlays speak the app's language.
  const saved = parseOverlay(settings.overlayPrefs || `lang=${i18n.language.startsWith('de') ? 'de' : 'en'}`);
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
  // The lap card's cars: those of the session the dashboard has open.
  const driverList = useSession((s) => s.state.topics.DriverList);
  const drivers = Object.values(driverList ?? {})
    .filter((d) => d?.Tla)
    .sort((a, b) => (a!.Line ?? 99) - (b!.Line ?? 99))
    .map((d) => d!.Tla!);
  // How many cars the leaderboard and the tyres list.
  const rowsChoice = (
    <Row label={t('stream.rows')}>
      <PillSelect
        value={o.rows}
        onChange={(e) => update({ rows: Number(e.target.value) })}
        aria-label={t('stream.rows')}
      >
        {[3, 5, 10, 15, 20, 22].map((n) => (
          <option key={n} value={n}>
            {n === 22 ? t('stream.allCars') : t('stream.topN', { n })}
          </option>
        ))}
      </PillSelect>
    </Row>
  );
  // Driver picks: the lap card's cars, the battle's pair. One select more than chosen, up to `max`;
  // the first left empty is the automatic choice.
  const carPicks = (chosen: string[], max: number, auto: string, set: (cars: string[]) => void) => (
    <Row label={t('stream.lapCars')}>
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
            aria-label={t('stream.carN', { n: i + 1 })}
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
  const size = (w: Widget | 'full'): [number, number] => {
    if (w === 'full') return SIZES.full;
    const h = SIZES[w][1] + (w === 'lap' ? Math.max(0, o.cars.length - 1) * LAP_CARD_HEIGHT : 0);
    return [Math.round(SIZES[w][0] * o.scale), Math.round(h * o.scale)];
  };

  return (
    <div className="page flex flex-col gap-4" data-testid="stream">
      <TopBar title={t('stream.title')} subtitle={t('stream.subtitle')} />

      <Card title={t('stream.howTitle')}>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-2">
          <li>{t('stream.how1')}</li>
          <li>{t('stream.how2')}</li>
          <li>{t('stream.how3')}</li>
        </ol>
        <p className="mt-3 text-sm text-ink-2">{t('stream.follows')}</p>
      </Card>

      <Card title={t('stream.look')}>
        <div className="flex flex-col gap-3">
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
            <Seg
              value={o.lang}
              options={[
                ['en', 'English'],
                ['de', 'Deutsch'],
              ]}
              onChange={(lang) => update({ lang })}
            />
          </Row>
          <Row label={t('stream.scale')}>
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label={t('stream.scale')}
                min={0.5}
                max={2}
                step={0.05}
                value={o.scale}
                onChange={(e) => update({ scale: Number(e.target.value) })}
                className="w-48 accent-[var(--accent)]"
              />
              <span className="text-sm text-ink-2 tabular">{Math.round(o.scale * 100)} %</span>
            </div>
          </Row>
          <Check2
            label={t('stream.favorites', { list: settings.favorites.join(', ') || '–' })}
            checked={o.favorites.length > 0}
            disabled={!settings.favorites.length}
            onChange={(on) => update({ favorites: on ? settings.favorites : [] })}
          />
        </div>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <WidgetCard
          widget="leaderboard"
          title={t('stream.widget.leaderboard')}
          text={t('stream.widgetText.leaderboard')}
          url={url('leaderboard')}
          size={size('leaderboard')}
        >
          {rowsChoice}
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
        </WidgetCard>

        <WidgetCard
          widget="session"
          title={t('stream.widget.session')}
          text={t('stream.widgetText.session')}
          url={url('session')}
          size={size('session')}
        >
          <Check2
            label={t('stream.weather')}
            checked={o.weather}
            onChange={(weather) => update({ weather })}
          />
        </WidgetCard>

        <WidgetCard
          widget="messages"
          title={t('stream.widget.messages')}
          text={t('stream.widgetText.messages')}
          url={url('messages')}
          size={size('messages')}
          hint={t('stream.messagesHint')}
        >
          <Check2 label={t('stream.rc')} checked={o.rc} onChange={(rc) => update({ rc })} />
          <Check2 label={t('stream.radio')} checked={o.radio} onChange={(radio) => update({ radio })} />
          <Row label={t('stream.secs')}>
            <div className="flex items-center gap-3">
              <input
                type="range"
                aria-label={t('stream.secs')}
                min={3}
                max={30}
                step={1}
                value={o.secs}
                onChange={(e) => update({ secs: Number(e.target.value) })}
                className="w-40 accent-[var(--accent)]"
              />
              <span className="text-sm text-ink-2 tabular">{o.secs} s</span>
            </div>
          </Row>
        </WidgetCard>

        <WidgetCard
          widget="map"
          title={t('stream.widget.map')}
          text={t('stream.widgetText.map')}
          url={url('map')}
          size={size('map')}
        >
          <Check2 label={t('stream.labels')} checked={o.labels} onChange={(labels) => update({ labels })} />
        </WidgetCard>

        <WidgetCard
          widget="lap"
          title={t('stream.widget.lap')}
          text={t('stream.widgetText.lap')}
          url={url('lap')}
          size={size('lap')}
          hint={t('stream.lapHint')}
        >
          {carPicks(o.cars, LAP_CARS, t('stream.carAuto'), (cars) => update({ cars }))}
        </WidgetCard>

        <WidgetCard
          widget="battle"
          title={t('stream.widget.battle')}
          text={t('stream.widgetText.battle')}
          url={url('battle')}
          size={size('battle')}
          hint={t('stream.battleHint')}
        >
          {carPicks(o.pair, 2, t('stream.pairAuto'), (pair) => update({ pair }))}
        </WidgetCard>

        <WidgetCard
          widget="strategy"
          title={t('stream.widget.strategy')}
          text={t('stream.widgetText.strategy')}
          url={url('strategy')}
          size={size('strategy')}
        >
          {rowsChoice}
        </WidgetCard>

        <WidgetCard
          widget="results"
          title={t('stream.widget.results')}
          text={t('stream.widgetText.results')}
          url={url('results')}
          size={size('results')}
          hint={t('stream.resultsHint')}
        >
          {null}
        </WidgetCard>

        <WidgetCard
          widget="pits"
          title={t('stream.widget.pits')}
          text={t('stream.widgetText.pits')}
          url={url('pits')}
          size={size('pits')}
          hint={t('stream.pitsHint')}
        >
          {null}
        </WidgetCard>
      </div>

      <WidgetCard
        title={t('stream.full')}
        text={t('stream.fullText')}
        url={url()}
        size={size('full')}
        testId="overlay-card-full"
        hint={o.cycle ? t('stream.turnsHint') : undefined}
      >
        <Row label={t('stream.edge')}>
          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label={t('stream.edge')}
              min={EDGE.min}
              max={EDGE.max}
              step={4}
              value={o.edge}
              onChange={(e) => update({ edge: Number(e.target.value) })}
              className="w-48 accent-[var(--accent)]"
            />
            <span className="text-sm text-ink-2 tabular">{o.edge} px</span>
          </div>
        </Row>
        <Row label={t('stream.sameSpot')}>
          <div className="flex flex-wrap items-center gap-2" data-testid="same-spot">
            <Seg
              value={o.cycle ? 'turns' : 'stack'}
              options={[
                ['stack', t('stream.stack')],
                ['turns', t('stream.turns')],
              ]}
              onChange={(v) => update({ cycle: v === 'turns' ? 15 : 0 })}
            />
            {o.cycle ? (
              <PillSelect
                value={o.cycle}
                onChange={(e) => update({ cycle: Number(e.target.value) })}
                aria-label={t('stream.cycleSecs')}
              >
                {[...new Set([10, 15, 20, 30, 60, o.cycle])]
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
        <div className="grid gap-2 sm:grid-cols-2">
          {WIDGETS.map((w) => {
            const name = t(`stream.widget.${w}`);
            const pos = o.layout[w];
            const pct = Math.round((o.sizes[w] ?? 1) * 100);
            return (
              <div
                key={w}
                data-testid={`layout-${w}`}
                className="flex items-center gap-3 rounded-lg border border-line p-2.5"
              >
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
                  <div className="truncate text-sm font-medium">{name}</div>
                  <div className="text-xs text-ink-3">{t(`stream.pos.${pos ?? 'off'}`)}</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="range"
                      aria-label={t('stream.widgetSize', { widget: name })}
                      min={SIZE.min * 100}
                      max={SIZE.max * 100}
                      step={5}
                      value={pct}
                      disabled={!pos}
                      onChange={(e) => {
                        const sizes = { ...o.sizes, [w]: Number(e.target.value) / 100 };
                        if (sizes[w] === 1) delete sizes[w];
                        update({ sizes });
                      }}
                      className="w-28 accent-[var(--accent)] disabled:opacity-40"
                    />
                    <span className="text-xs text-ink-2 tabular">{pct} %</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </WidgetCard>

      <Card title={t('stream.key')}>
        <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
          <p className="min-w-0 flex-1">{t('stream.keyText')}</p>
          <button
            type="button"
            onClick={() => settings.set({ overlayKey: newOverlayKey() })}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm text-ink-1 hover:bg-surface-2"
          >
            <RefreshCw size={14} />
            {t('stream.newKey')}
          </button>
        </div>
      </Card>
    </div>
  );
}

function WidgetCard({
  widget,
  title,
  text,
  url,
  size,
  testId,
  hint,
  children,
}: {
  widget?: Widget;
  /** Said under the preview, for a widget that is often empty. */
  hint?: string;
  title: string;
  text: string;
  url: string;
  size: [number, number];
  testId?: string;
  children: ReactNode;
}) {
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
    <section
      className="flex flex-col gap-3 rounded-panel border border-line bg-surface-1 p-4"
      data-testid={testId ?? `overlay-card-${widget}`}
    >
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-ink-3">{text}</p>
      </div>
      <div className="flex flex-col gap-2">{children}</div>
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
      <p className="text-xs text-ink-3">{t('stream.size', { w: size[0], h: size[1] })}</p>
      <Preview url={url} size={size} />
      {hint ? <p className="-mt-1 text-xs text-ink-3">{hint}</p> : null}
    </section>
  );
}

/** The overlay as OBS will show it, scaled down to the card, over a stand-in for the video. */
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
          // The overlay's page is see-through; the frame must not paint its own backdrop.
          style={{ width: w, height: h, transform: `scale(${scale})`, colorScheme: 'normal' }}
          className="absolute top-0 left-0 origin-top-left border-0"
        />
      ) : null}
    </div>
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
  onChange: (pos?: Position) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <div
        role="radiogroup"
        aria-label={label}
        className="grid grid-cols-3 gap-0.5 rounded-md bg-surface-2 p-1"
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
            className="h-4 w-6 rounded-sm border border-line hover:bg-surface-3 aria-checked:border-transparent aria-checked:bg-[var(--accent)]"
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

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[9rem_1fr] sm:items-center">
      <div className="text-sm text-ink-2">{label}</div>
      <div>{children}</div>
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
