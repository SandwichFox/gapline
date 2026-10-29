import { newestToken, SCHEDULE_KINDS, tokenStatus, type AlertKind } from '@f1dash/core';
import {
  Bookmark,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  Clapperboard,
  Copy,
  Download,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, useServerStatus } from '../lib/api';
import { formatDate } from '../lib/format';
import {
  disablePush,
  enablePush,
  needsHomeScreen,
  PushPermissionError,
  pushSupported,
  sendTest,
} from '../lib/push';
import {
  ACCENTS,
  DEFAULT_APPEARANCE,
  DEFAULT_RADIUS,
  PANEL_GAP,
  RADIUS,
  TEXT_SCALE,
} from '../lib/appearance';
import { PRESET_IDS, useLayout } from '../lib/layout';
import { DEFAULT_COLUMNS, useSettings, type ColumnId, type Settings as SettingsState } from '../lib/settings';
import { useToast } from '../lib/toast';
import { bookmarklet, useTokenHandoff } from '../lib/token-handoff';
import { BrowserLogo, type Browser } from '../components/BrowserLogo';
import { ThemePicker } from '../components/ThemePicker';
import { TopBar } from '../components/TopBar';
import { readAdmin, storeAdmin } from '../lib/admin';

export function Settings() {
  const { t } = useTranslation();
  const s = useSettings();
  const layout = useLayout();
  const [fav, setFav] = useState('');
  // Links to a section (the start page's reminder button) scroll to it.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  const choice = <K extends keyof SettingsState>(key: K, options: [SettingsState[K], string][]) => (
    <div
      className="seg inline-flex max-w-full flex-wrap gap-0.5 rounded-md bg-surface-2 p-1"
      role="radiogroup"
    >
      {options.map(([value, label]) => (
        <button
          key={String(value)}
          type="button"
          role="radio"
          aria-checked={s[key] === value}
          onClick={() => s.set({ [key]: value } as Partial<SettingsState>)}
          className={`rounded px-3 py-1 text-sm ${s[key] === value ? 'bg-ink-1 text-page' : 'text-ink-2 hover:text-ink-1'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    // A form: formula1.com's margins, at a width that keeps the fields together.
    <div className="page flex flex-col gap-5" style={{ maxWidth: '64rem' }} data-testid="settings">
      <TopBar title={t('settings.title')} />

      <Section title={t('settings.appearance')} id="appearance">
        <Field label={t('settings.theme')}>
          <ThemePicker />
        </Field>
        <Field label={t('appearance.accent')}>
          <div className="flex flex-wrap items-center gap-1.5" data-testid="accent">
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-label={t(`appearance.accents.${a.id}`)}
                title={t(`appearance.accents.${a.id}`)}
                aria-pressed={s.accent.toLowerCase() === a.color}
                onClick={() => s.set({ accent: a.color })}
                className="size-6 rounded-full border border-line ring-offset-2 ring-offset-surface-1 aria-pressed:ring-2 aria-pressed:ring-ink-1"
                style={{ background: a.color }}
              />
            ))}
            <label className="ml-1 flex items-center gap-1 text-xs text-ink-2">
              <input
                type="color"
                value={s.accent}
                onChange={(e) => s.set({ accent: e.target.value })}
                className="size-6 cursor-pointer rounded border border-line bg-transparent"
              />
              {t('appearance.custom')}
            </label>
          </div>
        </Field>
        <Field label={t('appearance.density')}>
          {choice('density', [
            ['compact', t('appearance.compact')],
            ['normal', t('appearance.normal')],
            ['comfortable', t('appearance.comfortable')],
          ])}
        </Field>
        <Field label={t('appearance.textSize')}>
          <Slider
            label={t('appearance.textSize')}
            value={s.textScale}
            min={TEXT_SCALE.min}
            max={TEXT_SCALE.max}
            step={5}
            onChange={(textScale) => s.set({ textScale })}
            format={(v) => `${v} %`}
          />
        </Field>
        <Field label={t('appearance.corners')}>
          <Slider
            label={t('appearance.corners')}
            value={s.radius ?? DEFAULT_RADIUS}
            min={RADIUS.min}
            max={RADIUS.max}
            step={1}
            onChange={(radius) => s.set({ radius })}
            format={(v) => `${v} px${s.radius === undefined ? ` · ${t('appearance.designDefault')}` : ''}`}
          />
        </Field>
        <Field label={t('appearance.panelGap')}>
          <Slider
            label={t('appearance.panelGap')}
            value={s.panelGap}
            min={PANEL_GAP.min}
            max={PANEL_GAP.max}
            step={1}
            onChange={(panelGap) => s.set({ panelGap })}
            format={(v) => `${v} px`}
          />
        </Field>
        <div>
          <button
            type="button"
            onClick={() => s.set({ ...DEFAULT_APPEARANCE, radius: undefined })}
            className="rounded-md bg-surface-2 px-2.5 py-1 text-sm text-ink-2 hover:text-ink-1"
          >
            {t('appearance.reset')}
          </button>
        </div>
        <Field label={t('settings.language')}>
          {choice('language', [
            ['auto', t('settings.auto')],
            ['en', 'English'],
            ['de', 'Deutsch'],
          ])}
        </Field>
        <Field label={t('settings.openOn')}>
          {choice('openOn', [
            ['smart', t('settings.openSmart')],
            ['home', t('nav.home')],
            ['live', t('nav.live')],
          ])}
          <p className="mt-1 text-xs text-ink-3">{t('settings.openHint')}</p>
        </Field>
      </Section>

      <Section title={t('settings.unitsTime')}>
        <Field label={t('settings.timeZone')}>
          {choice('timeZone', [
            ['local', t('settings.localTime')],
            ['track', t('settings.trackTime')],
          ])}
        </Field>
        <Field label={t('settings.speed')}>
          {choice('speedUnit', [
            ['kmh', 'km/h'],
            ['mph', 'mph'],
          ])}
        </Field>
        <Field label={t('settings.temperature')}>
          {choice('tempUnit', [
            ['c', '°C'],
            ['f', '°F'],
          ])}
        </Field>
      </Section>

      <Section title={t('settings.timing')}>
        <Field label={t('settings.gap')}>
          {choice('gapMode', [
            ['interval', t('tower.interval')],
            ['gap', t('settings.gapToLeader')],
          ])}
        </Field>
        <Field label={t('settings.columns')}>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {(Object.keys(DEFAULT_COLUMNS) as ColumnId[]).map((c) => (
              <label key={c} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={s.columns[c]} onChange={() => s.toggleColumn(c)} />
                {t(`settings.column.${c}`)}
              </label>
            ))}
          </div>
        </Field>
        <Field label={t('panels.raceControl')}>
          <div className="flex flex-col gap-1 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={s.rcChime} onChange={() => s.set({ rcChime: !s.rcChime })} />
              {t('settings.chime')}
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={!s.rcHideBlue}
                onChange={() => s.set({ rcHideBlue: !s.rcHideBlue })}
              />
              {t('rc.blueTitle')}
            </label>
          </div>
        </Field>
        <Field label={t('settings.favorites')}>
          <div className="flex flex-wrap items-center gap-1">
            {s.favorites.map((f) => (
              <span
                key={f}
                className="inline-flex items-center gap-1 rounded bg-surface-2 py-0.5 pl-2 text-sm font-semibold"
              >
                {f}
                <button
                  type="button"
                  aria-label={t('tower.unfavorite')}
                  onClick={() => s.toggleFavorite(f)}
                  className="px-1 text-ink-3 hover:text-ink-1"
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const tla = fav.trim().toUpperCase();
                if (/^[A-Z]{3}$/.test(tla) && !s.favorites.includes(tla)) s.toggleFavorite(tla);
                setFav('');
              }}
            >
              <input
                value={fav}
                onChange={(e) => setFav(e.target.value)}
                maxLength={3}
                placeholder="VER"
                aria-label={t('settings.addFavorite')}
                className="w-16 rounded border border-line bg-surface-2 px-2 py-0.5 text-sm uppercase"
              />
            </form>
          </div>
        </Field>
      </Section>

      <Section title={t('settings.layout')}>
        <Field label={t('layout.presets')}>
          <div className="flex flex-wrap gap-1">
            {PRESET_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => layout.applyPreset(id)}
                className={`rounded-md px-2.5 py-1 text-sm ${layout.preset === id ? 'bg-ink-1 text-page' : 'bg-surface-2 text-ink-2 hover:text-ink-1'}`}
              >
                {t(`layout.preset.${id}`)}
              </button>
            ))}
          </div>
        </Field>
        <Field label={t('sync.presets')}>
          <span className="text-sm text-ink-2">
            {t('settings.delayNow', { s: (s.liveDelayMs / 1000).toFixed(1) })}
            {s.delayPresets.length
              ? ` · ${s.delayPresets.map((p) => `${p.name} (${(p.delayMs / 1000).toFixed(1)} s)`).join(', ')}`
              : ''}
          </span>
        </Field>
      </Section>

      <Section title={t('stream.title')} id="stream">
        <p className="text-sm text-ink-2">{t('stream.subtitle')}</p>
        <Link
          to="/stream"
          className="inline-flex w-fit items-center gap-1.5 rounded-full bg-ink-1 px-3 py-1.5 text-sm font-medium text-page"
        >
          <Clapperboard size={14} />
          {t('stream.open')}
        </Link>
      </Section>

      <Sources />
      <Notifications />
      <TokenSection />

      <Section title={t('settings.about')}>
        <p className="text-sm text-ink-2">{t('settings.disclaimer')}</p>
        <p className="text-sm text-ink-3">{t('settings.credits')}</p>
      </Section>
    </div>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="rounded-panel border border-line bg-surface-1 p-5">
      <h2 className="panel-title mb-3">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
  format: (v: number) => string;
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
        className="w-48 accent-[var(--accent)] disabled:opacity-40"
      />
      <span className="text-sm text-ink-2 tabular">{format(value)}</span>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:items-center">
      <div className="text-sm text-ink-2">{label}</div>
      <div>{children}</div>
    </div>
  );
}

function StatusLine({ ok, warn, children }: { ok?: boolean; warn?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {ok ? (
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-s-good" />
      ) : warn ? (
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-s-warning" />
      ) : (
        <CircleDashed size={16} className="mt-0.5 shrink-0 text-ink-3" />
      )}
      <span>{children}</span>
    </div>
  );
}

function Sources() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  if (!data) return null;
  const live = data.live;
  return (
    <Section title={t('settings.sources')}>
      <div data-testid="sources" className="flex flex-col gap-1.5">
        <StatusLine ok={live?.connected} warn={live ? !live.connected : false}>
          {live
            ? live.connected
              ? t('settings.liveConnected', { transport: live.transport ?? '–', topics: live.topics.length })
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
    </Section>
  );
}

function TokenSection() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  const queryClient = useQueryClient();
  const [initialAdmin] = useState(readAdmin);
  const [admin, setAdmin] = useState(initialAdmin.value);
  const [remember, setRemember] = useState(initialAdmin.remember);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState<string>();
  const status = data?.token;
  const until = (ms: number | undefined) =>
    ms ? formatDate(ms, { dateStyle: 'medium', timeStyle: 'short' }) : '–';

  const send = async (method: 'POST' | 'DELETE', input = token, done?: string) => {
    setMessage(undefined);
    storeAdmin(admin, remember);
    try {
      await api('/api/admin/f1tv-token', {
        method,
        headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ token: input }) : undefined,
      });
      setToken('');
      setMessage(done ?? (method === 'POST' ? t('settings.tokenSaved') : t('settings.tokenRemoved')));
      void queryClient.invalidateQueries({ queryKey: ['status'] });
    } catch (err) {
      setMessage(
        err instanceof ApiError && err.status === 401
          ? t('settings.adminWrong')
          : String((err as Error).message),
      );
    }
  };

  const handoff = useTokenHandoff((values) => {
    const value = newestToken(values);
    const received = tokenStatus(value);
    if (!value || received.error) return setMessage(t('settings.handoffInvalid'));
    if (!received.valid) return setMessage(t('settings.handoffExpired'));
    if (status?.valid && received.expiresAt === status.expiresAt)
      return setMessage(t('settings.handoffSame', { until: until(received.expiresAt) }));
    if (status?.valid && (received.expiresAt ?? Infinity) < (status.expiresAt ?? Infinity))
      return setMessage(t('settings.handoffOlder', { until: until(status.expiresAt) }));
    setToken(value);
    if (admin) void send('POST', value, t('settings.handoffSaved', { until: until(received.expiresAt) }));
    else
      setMessage(
        t('settings.handoffReceived', {
          product: received.product ?? 'F1 TV',
          until: until(received.expiresAt),
        }),
      );
  });

  useEffect(() => {
    if (handoff) document.getElementById('f1tv-token')?.scrollIntoView({ block: 'start' });
  }, [handoff]);

  const shown = message ?? (handoff ? t('settings.handoffWaiting') : undefined);

  return (
    <Section title={t('settings.token')} id="f1tv-token">
      <StatusLine ok={status?.valid} warn={status?.present && !status.valid}>
        {!status?.present
          ? t('settings.tokenNone')
          : status.valid
            ? t('settings.tokenValid', {
                product: status.product ?? 'F1 TV',
                until: until(status.expiresAt),
              })
            : t('settings.tokenExpired')}
      </StatusLine>
      {shown ? (
        <p role="status" data-testid="token-message" className="text-sm font-medium">
          {shown}
        </p>
      ) : null}
      {data?.adminEnabled ? (
        <>
          <ExtensionSetup />
          <Bookmarklet />
        </>
      ) : null}
      <details className="text-sm text-ink-2">
        <summary className="cursor-pointer">{t('settings.tokenHow')}</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>{t('settings.tokenStep1')}</li>
          <li>{t('settings.tokenStep2')}</li>
          <li>{t('settings.tokenStep3')}</li>
          <li>{t('settings.tokenStep4')}</li>
        </ol>
      </details>
      {data?.adminEnabled ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send('POST');
          }}
        >
          <input
            type="password"
            value={admin}
            onChange={(e) => setAdmin(e.target.value)}
            placeholder={t('settings.adminToken')}
            aria-label={t('settings.adminToken')}
            autoComplete="off"
            className="rounded border border-line bg-surface-2 px-2 py-1 text-sm"
          />
          <label className="flex items-center gap-1.5 text-sm text-ink-2">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                setRemember(e.target.checked);
                if (admin) storeAdmin(admin, e.target.checked);
              }}
            />
            {t('settings.rememberAdmin')}
          </label>
          <textarea
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={t('settings.tokenPlaceholder')}
            aria-label={t('settings.tokenPlaceholder')}
            rows={3}
            className="rounded border border-line bg-surface-2 px-2 py-1 font-mono text-xs"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={!admin || !token}
              className="rounded-md bg-ink-1 px-3 py-1 text-sm text-page disabled:opacity-40"
            >
              {t('settings.tokenSave')}
            </button>
            {status?.present ? (
              <button
                type="button"
                disabled={!admin}
                onClick={() => void send('DELETE')}
                className="rounded-md bg-surface-2 px-3 py-1 text-sm"
              >
                {t('settings.tokenRemove')}
              </button>
            ) : null}
          </div>
        </form>
      ) : (
        <p className="text-sm text-ink-3">{t('settings.tokenEnv')}</p>
      )}
    </Section>
  );
}

/** The browser extension, which sends each new token from formula1.com by itself. */
function ExtensionSetup() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="extension">
      <div className="font-medium">{t('settings.extensionTitle')}</div>
      <p className="text-ink-2">{t('settings.extensionAbout')}</p>
      <div className="flex flex-wrap gap-2">
        <ExtensionDownload browser="chrome" label={t('settings.extensionForChrome')} />
        <ExtensionDownload browser="firefox" label={t('settings.extensionForFirefox')} />
      </div>
      <ul className="flex flex-col gap-1.5 text-ink-2">
        <li className="flex gap-2">
          <BrowserLogo browser="chrome" className="mt-0.5 size-4 shrink-0" />
          <span>{t('settings.extensionChrome')}</span>
        </li>
        <li className="flex gap-2">
          <BrowserLogo browser="firefox" className="mt-0.5 size-4 shrink-0" />
          <span>
            {t('settings.extensionFirefox')}{' '}
            <a
              href="/downloads/f1-dash-extension-source.zip"
              download
              className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2 px-2 py-0.5 font-medium text-ink-1"
            >
              <Download size={13} />
              {t('settings.extensionSource')}
            </a>
          </span>
        </li>
      </ul>
      <p className="text-ink-2">
        {t('settings.extensionConnect')}{' '}
        <span className="inline-flex items-center gap-1.5">
          <code className="rounded bg-surface-2 px-1.5 py-0.5 text-ink-1">{location.origin}</code>
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(location.origin).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
            className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs"
          >
            <Copy size={12} />
            {copied ? t('settings.copied') : t('settings.copy')}
          </button>
        </span>
      </p>
    </div>
  );
}

/** The extension's zip for a browser family (see apps/extension/build.mjs), with its logo. */
function ExtensionDownload({ browser, label }: { browser: Browser; label: string }) {
  const { t } = useTranslation();
  return (
    <a
      href={`/downloads/f1-dash-extension-${browser}.zip`}
      download
      className="flex items-center gap-3 rounded-panel border border-line bg-surface-2 py-2 pr-3.5 pl-3 text-ink-1 transition-colors hover:border-ink-3 hover:bg-surface-3"
    >
      <BrowserLogo browser={browser} className="size-7 shrink-0" />
      <span className="flex flex-col leading-tight">
        <span className="text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
          {t('settings.extensionDownloadFor')}
        </span>
        <span className="font-bold">{label}</span>
      </span>
      <Download size={16} className="ml-1 text-ink-3" />
    </a>
  );
}

/** The "get token" bookmark, to drag into the bookmarks bar. */
function Bookmarklet() {
  const { t } = useTranslation();
  const showToast = useToast((s) => s.show);
  const link = useRef<HTMLAnchorElement>(null);
  const [copied, setCopied] = useState(false);
  const href = useMemo(
    () =>
      bookmarklet(location.origin, {
        site: t('bookmarklet.site'),
        cookie: t('bookmarklet.cookie'),
        popup: t('bookmarklet.popup'),
        timeout: t('bookmarklet.timeout', { origin: location.origin }),
      }),
    [t],
  );
  // React refuses javascript: URLs as props, so the address is set on the element directly.
  useEffect(() => {
    link.current?.setAttribute('href', href);
  }, [href]);

  return (
    <div className="flex flex-col gap-1.5 text-sm" data-testid="bookmarklet">
      <div className="font-medium">{t('settings.bookmarkTitle')}</div>
      <ol className="list-decimal space-y-1.5 pl-5 text-ink-2">
        <li>
          {t('settings.bookmarkStep1')}{' '}
          <a
            ref={link}
            draggable
            onClick={(e) => {
              e.preventDefault();
              showToast(t('settings.bookmarkDrag'));
            }}
            className="ml-1 inline-flex cursor-grab items-center gap-1 rounded-md border border-line bg-surface-2 px-2 py-0.5 font-medium text-ink-1"
          >
            <Bookmark size={13} />
            {t('settings.bookmarkName')}
          </a>
        </li>
        <li>{t('settings.bookmarkStep2')}</li>
        <li>{t('settings.bookmarkStep3')}</li>
      </ol>
      <details className="text-ink-2">
        <summary className="cursor-pointer">{t('settings.bookmarkManual')}</summary>
        <p className="mt-1">{t('settings.bookmarkManualHint')}</p>
        <div className="mt-1 flex gap-2">
          <input
            readOnly
            value={href}
            onFocus={(e) => e.target.select()}
            aria-label={t('settings.bookmarkName')}
            className="min-w-0 flex-1 rounded border border-line bg-surface-2 px-2 py-1 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(href).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
            className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2.5 py-1 text-sm"
          >
            <Copy size={13} />
            {copied ? t('settings.copied') : t('settings.copy')}
          </button>
        </div>
      </details>
    </div>
  );
}

const KIND_GROUPS: { title: string; kinds: AlertKind[] }[] = [
  { title: 'push.group.session', kinds: ['start', 'red', 'sc', 'vsc', 'green', 'chequered'] },
  { title: 'push.group.stewards', kinds: ['penalty', 'investigation'] },
  { title: 'push.group.cars', kinds: ['pit', 'retired', 'undercut'] },
];

/** Push notifications for live sessions on this device. */
function Notifications() {
  const { t } = useTranslation();
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const supported = pushSupported();
  const denied = supported && Notification.permission === 'denied';

  const run = async (action: () => Promise<void>, done?: string) => {
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
      if (done) setMessage(done);
    } catch (err) {
      setMessage(
        err instanceof PushPermissionError
          ? t('push.denied')
          : t('push.failed', { error: String((err as Error).message) }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('push.title')} id="notifications">
      <div className="flex flex-col gap-2 text-sm" data-testid="notifications">
        {!supported ? (
          <p className="text-ink-2">{t('push.needsHttps')}</p>
        ) : (
          <>
            {needsHomeScreen() ? <p className="text-s-warning">{t('push.homeScreen')}</p> : null}
            {denied ? <p className="text-s-warning">{t('push.denied')}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || denied}
                onClick={() => void run(s.pushEnabled ? disablePush : enablePush)}
                className={`rounded-md px-3 py-1 text-sm disabled:opacity-40 ${s.pushEnabled ? 'bg-surface-2' : 'bg-ink-1 text-page'}`}
                data-testid="push-toggle"
              >
                {s.pushEnabled ? t('push.disable') : t('push.enable')}
              </button>
              {s.pushEnabled ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void run(sendTest, t('push.testSent'))}
                  className="rounded-md bg-surface-2 px-3 py-1 text-sm"
                >
                  {t('push.test')}
                </button>
              ) : null}
              <span className="text-ink-3">{s.pushEnabled ? t('push.on') : t('push.off')}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {KIND_GROUPS.map((g) => (
                <fieldset key={g.title} className="flex flex-col gap-1">
                  <legend className="mb-1 text-xs font-semibold tracking-wide text-ink-3 uppercase">
                    {t(g.title)}
                  </legend>
                  {g.kinds.map((k) => (
                    <label key={k} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={s.pushKinds.includes(k)}
                        onChange={() =>
                          s.set({
                            pushKinds: s.pushKinds.includes(k)
                              ? s.pushKinds.filter((x) => x !== k)
                              : [...s.pushKinds, k],
                          })
                        }
                      />
                      {t(`push.kind.${k}`)}
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={s.pushFavoritesOnly}
                onChange={() => s.set({ pushFavoritesOnly: !s.pushFavoritesOnly })}
              />
              {s.favorites.length
                ? t('push.favoritesOnly', { drivers: s.favorites.join(', ') })
                : t('push.favoritesNone')}
            </label>
            <p className="text-ink-3">{t('push.delay', { s: (s.liveDelayMs / 1000).toFixed(1) })}</p>
            <fieldset className="flex flex-col gap-1" data-testid="reminders">
              <legend className="mb-1 text-xs font-semibold tracking-wide text-ink-3 uppercase">
                {t('push.reminders')}
              </legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {SCHEDULE_KINDS.map((k) => (
                  <label key={k} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={s.reminderKinds.includes(k)}
                      onChange={() =>
                        s.set({
                          reminderKinds: s.reminderKinds.includes(k)
                            ? s.reminderKinds.filter((x) => x !== k)
                            : [...s.reminderKinds, k],
                        })
                      }
                    />
                    {t(`push.sessionKind.${k}`)}
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-1.5">
                {t('push.reminderLead')}
                <select
                  value={s.reminderLeadMin}
                  onChange={(e) => s.set({ reminderLeadMin: Number(e.target.value) })}
                  className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5"
                >
                  {[5, 10, 15, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      {t('push.minutes', { n: m })}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          </>
        )}
        {message ? (
          <p role="status" className="text-ink-2" data-testid="push-message">
            {message}
          </p>
        ) : null}
      </div>
    </Section>
  );
}
