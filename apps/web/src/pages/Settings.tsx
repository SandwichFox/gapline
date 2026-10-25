import { CheckCircle2, CircleAlert, CircleDashed, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError, useServerStatus } from '../lib/api';
import { formatDate } from '../lib/format';
import { PRESET_IDS, useLayout } from '../lib/layout';
import { DEFAULT_COLUMNS, useSettings, type ColumnId, type Settings as SettingsState } from '../lib/settings';

export function Settings() {
  const { t } = useTranslation();
  const s = useSettings();
  const layout = useLayout();
  const [fav, setFav] = useState('');

  const choice = <K extends keyof SettingsState>(key: K, options: [SettingsState[K], string][]) => (
    <div className="flex flex-wrap gap-1" role="radiogroup">
      {options.map(([value, label]) => (
        <button
          key={String(value)}
          type="button"
          role="radio"
          aria-checked={s[key] === value}
          onClick={() => s.set({ [key]: value } as Partial<SettingsState>)}
          className={`rounded-md px-2.5 py-1 text-sm ${s[key] === value ? 'bg-ink-1 text-page' : 'bg-surface-2 text-ink-2 hover:text-ink-1'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4" data-testid="settings">
      <h1 className="text-xl font-semibold">{t('settings.title')}</h1>

      <Section title={t('settings.appearance')}>
        <Field label={t('settings.theme')}>
          {choice('theme', [
            ['dark', t('settings.dark')],
            ['light', t('settings.light')],
            ['system', t('settings.system')],
          ])}
        </Field>
        <Field label={t('settings.language')}>
          {choice('language', [
            ['auto', t('settings.auto')],
            ['en', 'English'],
            ['de', 'Deutsch'],
          ])}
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

      <Sources />
      <TokenSection />

      <Section title={t('settings.about')}>
        <p className="text-sm text-ink-2">{t('settings.disclaimer')}</p>
        <p className="text-sm text-ink-3">{t('settings.credits')}</p>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface-1 p-4">
      <h2 className="mb-3 text-xs font-semibold tracking-wide text-ink-2 uppercase">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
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
  const [admin, setAdmin] = useState(() => sessionStorage.getItem('f1dash.admin') ?? '');
  const [token, setToken] = useState('');
  const [message, setMessage] = useState<string>();
  const status = data?.token;

  const send = async (method: 'POST' | 'DELETE') => {
    setMessage(undefined);
    sessionStorage.setItem('f1dash.admin', admin);
    try {
      await api('/api/admin/f1tv-token', {
        method,
        headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
        body: method === 'POST' ? JSON.stringify({ token }) : undefined,
      });
      setToken('');
      setMessage(method === 'POST' ? t('settings.tokenSaved') : t('settings.tokenRemoved'));
      void queryClient.invalidateQueries({ queryKey: ['status'] });
    } catch (err) {
      setMessage(
        err instanceof ApiError && err.status === 401
          ? t('settings.adminWrong')
          : String((err as Error).message),
      );
    }
  };

  return (
    <Section title={t('settings.token')}>
      <StatusLine ok={status?.valid} warn={status?.present && !status.valid}>
        {!status?.present
          ? t('settings.tokenNone')
          : status.valid
            ? t('settings.tokenValid', {
                product: status.product ?? 'F1 TV',
                until: status.expiresAt
                  ? formatDate(status.expiresAt, { dateStyle: 'medium', timeStyle: 'short' })
                  : '–',
              })
            : t('settings.tokenExpired')}
      </StatusLine>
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
            autoComplete="off"
            className="rounded border border-line bg-surface-2 px-2 py-1 text-sm"
          />
          <textarea
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={t('settings.tokenPlaceholder')}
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
          {message ? <p className="text-sm text-ink-2">{message}</p> : null}
        </form>
      ) : (
        <p className="text-sm text-ink-3">{t('settings.tokenEnv')}</p>
      )}
    </Section>
  );
}
