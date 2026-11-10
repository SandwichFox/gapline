// Webhooks: live session alerts and reminders posted to a Discord, Slack or Telegram chat, an ntfy
// topic or any URL that takes JSON. Anyone can add one; this browser keeps the key to manage it.

import { SCHEDULE_KINDS, WEBHOOK_FORMATS, type WebhookFormat, type WebhookView } from '@gapline/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ALERT_GROUPS } from '../../lib/data/push';
import { useSettings } from '../../lib/ui/settings';
import {
  createWebhook,
  deleteWebhook,
  listWebhooks,
  testWebhook,
  updateWebhook,
  type WebhookForm,
} from '../../lib/data/webhooks';
import { Button, CheckChips, Choice, Row, Rows, StatusLine, SwitchRow } from './controls';

const INPUT = 'w-full max-w-md rounded-md border border-line bg-surface-2 px-3 py-1.5 text-sm';

export function WebhookSettings() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['webhooks'], queryFn: listWebhooks, retry: false });
  const [editing, setEditing] = useState<WebhookView | 'new'>();
  const [message, setMessage] = useState<{ id?: string; text: string; ok: boolean }>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['webhooks'] });

  const act = async (id: string | undefined, action: () => Promise<unknown>, done?: string) => {
    setMessage(undefined);
    try {
      await action();
      if (done) setMessage({ id, text: done, ok: true });
    } catch (err) {
      setMessage({ id, text: t('push.failed', { error: (err as Error).message }), ok: false });
    }
    await refresh();
  };

  return (
    <div data-testid="webhooks">
      <h3 className="pt-8 pb-1 text-lg font-bold text-ink-1">{t('webhooks.title')}</h3>
      <p className="text-sm text-ink-3">{data?.admin ? t('webhooks.introAdmin') : t('webhooks.intro')}</p>
      <Rows>
        {error ? <Row label={t('push.failed', { error: (error as Error).message })} /> : null}
        {data?.webhooks.map((hook) =>
          editing !== 'new' && editing?.id === hook.id ? (
            <WebhookEditor
              key={hook.id}
              hook={hook}
              onCancel={() => setEditing(undefined)}
              onSave={async (form) => {
                await updateWebhook(hook.id, form);
                setEditing(undefined);
                setMessage({ id: hook.id, text: t('webhooks.saved'), ok: true });
                await refresh();
              }}
            />
          ) : (
            <Row
              key={hook.id}
              testId="webhook"
              label={
                <>
                  {hook.name}{' '}
                  <span className="text-sm font-normal text-ink-3">
                    · {t(`webhooks.format.${hook.format}`)}
                  </span>
                </>
              }
              hint={
                <>
                  <span className="block font-mono text-xs">
                    {hook.target}
                    {hook.chatId ? ` · ${hook.chatId}` : ''}
                  </span>
                  <span className="block">{summary(hook, t)}</span>
                  {message?.id === hook.id ? (
                    <span role="status" data-testid="webhook-message" className="block text-ink-2">
                      {message.text}
                    </span>
                  ) : hook.lastError && (!hook.lastOk || hook.lastError.at > hook.lastOk) ? (
                    <span className="block text-s-warning">
                      {t('webhooks.lastError', { error: hook.lastError.message })}
                    </span>
                  ) : null}
                </>
              }
            >
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void act(hook.id, () => testWebhook(hook.id), t('push.testSent'))}>
                  {t('push.test')}
                </Button>
                <Button onClick={() => setEditing(hook)}>{t('webhooks.edit')}</Button>
                <Button
                  onClick={() => {
                    if (window.confirm(t('webhooks.confirmDelete', { name: hook.name })))
                      void act(undefined, () => deleteWebhook(hook.id));
                  }}
                >
                  {t('webhooks.delete')}
                </Button>
              </div>
            </Row>
          ),
        )}
        {editing === 'new' ? (
          <WebhookEditor
            onCancel={() => setEditing(undefined)}
            onSave={async (form) => {
              const hook = await createWebhook(form);
              setEditing(undefined);
              setMessage({ id: hook.id, text: t('webhooks.added'), ok: true });
              await refresh();
            }}
          />
        ) : (
          <Row
            label={data?.webhooks.length ? t('webhooks.addAnother') : t('webhooks.none')}
            hint={
              message && !message.id ? (
                <span
                  role="status"
                  data-testid="webhook-message"
                  className={message.ok ? '' : 'text-s-warning'}
                >
                  {message.text}
                </span>
              ) : undefined
            }
          >
            <Button primary onClick={() => setEditing('new')} data-testid="webhook-add">
              {t('webhooks.add')}
            </Button>
          </Row>
        )}
      </Rows>
    </div>
  );
}

function summary(hook: WebhookView, t: (key: string, opts?: Record<string, unknown>) => string): string {
  const parts = [t('webhooks.kinds', { count: hook.prefs.kinds.length })];
  if (hook.prefs.drivers.length) parts.push(hook.prefs.drivers.join(', '));
  if (hook.prefs.delayMs) parts.push(t('webhooks.delayed', { s: (hook.prefs.delayMs / 1000).toFixed(1) }));
  if (hook.prefs.reminders?.kinds.length) parts.push(t('push.reminders'));
  if (hook.lastOk) parts.push(t('webhooks.lastOk', { time: new Date(hook.lastOk).toLocaleString() }));
  return parts.join(' · ');
}

function WebhookEditor({
  hook,
  onSave,
  onCancel,
}: {
  hook?: WebhookView;
  onSave: (form: WebhookForm) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [form, setForm] = useState<WebhookForm>(() => ({
    name: hook?.name ?? '',
    format: hook?.format ?? 'discord',
    target: '',
    chatId: hook?.chatId ?? '',
    prefs: hook?.prefs ?? {
      kinds: s.pushKinds,
      drivers: [],
      lang:
        s.language === 'de' || (s.language === 'auto' && navigator.language.startsWith('de')) ? 'de' : 'en',
      delayMs: Math.round(s.liveDelayMs),
      reminders: { kinds: [], leadMin: 15 },
    },
    results: hook?.results ?? true,
  }));
  const [drivers, setDrivers] = useState(form.prefs.drivers.join(', '));
  const set = (patch: Partial<WebhookForm>) => setForm((f) => ({ ...f, ...patch }));
  const setPrefs = (patch: Partial<WebhookForm['prefs']>) =>
    setForm((f) => ({ ...f, prefs: { ...f.prefs, ...patch } }));
  const reminders = form.prefs.reminders ?? { kinds: [], leadMin: 15 };
  // A new format needs its own target; an unchanged one may be left empty to keep it.
  const keepTarget = hook !== undefined && hook.format === form.format;
  const valid =
    form.name.trim() &&
    (form.target.trim() || keepTarget) &&
    (form.format !== 'telegram' || form.chatId?.trim());

  const save = async () => {
    setBusy(true);
    const codes = drivers
      .toUpperCase()
      .split(/[\s,;]+/)
      .filter((d) => /^[A-Z]{3}$/.test(d));
    setError(undefined);
    try {
      await onSave({ ...form, prefs: { ...form.prefs, drivers: [...new Set(codes)] } });
    } catch (err) {
      setError(t('push.failed', { error: (err as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 py-4" data-testid="webhook-editor">
      <label className="flex flex-col gap-1 text-sm font-semibold text-ink-1">
        {t('webhooks.name')}
        <input
          className={INPUT}
          value={form.name}
          maxLength={60}
          placeholder={t('webhooks.namePlaceholder')}
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-ink-1">{t('webhooks.service')}</span>
        <Choice<WebhookFormat>
          label={t('webhooks.service')}
          value={form.format}
          options={WEBHOOK_FORMATS.map((f) => [f, t(`webhooks.format.${f}`)] as const)}
          onChange={(format) => set({ format })}
        />
        <span className="text-sm text-ink-3">{t(`webhooks.help.${form.format}`)}</span>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold text-ink-1">
        {form.format === 'telegram' ? t('webhooks.botToken') : t('webhooks.url')}
        <input
          className={`${INPUT} font-mono`}
          type="password"
          autoComplete="off"
          value={form.target}
          placeholder={
            keepTarget
              ? t('webhooks.keepTarget', { target: hook.target })
              : t(`webhooks.placeholder.${form.format}`)
          }
          onChange={(e) => set({ target: e.target.value })}
        />
      </label>
      {form.format === 'telegram' ? (
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-1">
          {t('webhooks.chatId')}
          <input
            className={`${INPUT} font-mono`}
            value={form.chatId}
            placeholder="-1001234567890"
            onChange={(e) => set({ chatId: e.target.value })}
          />
        </label>
      ) : null}
      <div className="flex flex-col gap-3">
        <span className="text-sm font-semibold text-ink-1">{t('settings.pushWhat')}</span>
        {ALERT_GROUPS.map((g) => (
          <div key={g.title} className="flex flex-col gap-1.5">
            <div className="text-xs font-semibold tracking-wide text-ink-3 uppercase">{t(g.title)}</div>
            <CheckChips
              options={g.kinds.map((k) => [k, t(`push.kind.${k}`)] as const)}
              checked={form.prefs.kinds.filter((k) => g.kinds.includes(k))}
              onChange={(on) =>
                setPrefs({ kinds: [...form.prefs.kinds.filter((k) => !g.kinds.includes(k)), ...on] })
              }
            />
          </div>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold text-ink-1">
        {t('webhooks.drivers')}
        <input
          className={`${INPUT} uppercase`}
          value={drivers}
          placeholder={s.favorites.length ? s.favorites.join(', ') : 'NOR, PIA'}
          onChange={(e) => setDrivers(e.target.value)}
        />
        <span className="font-normal text-ink-3">{t('webhooks.driversHint')}</span>
      </label>
      <div className="flex flex-wrap items-end gap-6">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-ink-1">{t('webhooks.language')}</span>
          <Choice<'en' | 'de'>
            label={t('webhooks.language')}
            value={form.prefs.lang}
            options={[
              ['de', 'Deutsch'],
              ['en', 'English'],
            ]}
            onChange={(lang) => setPrefs({ lang })}
          />
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink-1">
          {t('webhooks.delay')}
          <input
            className="w-28 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-sm tabular"
            type="number"
            min={0}
            max={14400}
            step={0.1}
            value={form.prefs.delayMs / 1000}
            onChange={(e) => setPrefs({ delayMs: Math.max(0, Math.round(Number(e.target.value) * 1000)) })}
          />
        </label>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink-1">{t('push.reminders')}</span>
        <CheckChips
          options={SCHEDULE_KINDS.map((k) => [k, t(`push.sessionKind.${k}`)] as const)}
          checked={reminders.kinds}
          onChange={(kinds) => setPrefs({ reminders: { ...reminders, kinds } })}
        />
        <label className="flex items-center gap-2 text-sm text-ink-2">
          {t('push.reminderLead')}
          <select
            value={reminders.leadMin}
            onChange={(e) => setPrefs({ reminders: { ...reminders, leadMin: Number(e.target.value) } })}
            className="pill-select rounded-full px-3 py-1 text-sm"
          >
            {[5, 10, 15, 30, 60].map((m) => (
              <option key={m} value={m}>
                {t('push.minutes', { n: m })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Rows>
        <SwitchRow
          label={t('webhooks.results')}
          checked={form.results}
          onChange={(results) => set({ results })}
        />
      </Rows>
      <div className="flex gap-2">
        <Button primary disabled={busy || !valid} onClick={() => void save()} data-testid="webhook-save">
          {t('webhooks.save')}
        </Button>
        <Button onClick={onCancel}>{t('webhooks.cancel')}</Button>
      </div>
      {error ? (
        <p role="alert" data-testid="webhook-error" className="text-sm text-s-warning">
          {error}
        </p>
      ) : null}
      {!hook ? <StatusLine>{t('webhooks.keyNote')}</StatusLine> : null}
    </div>
  );
}
