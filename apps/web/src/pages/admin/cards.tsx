// The admin page's four cards: status, storage, webhooks and maintenance.

import type { AdminStorage, StoredSessionView, WebhookView } from '@gapline/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { readAdmin, tokenCountdown } from '../../lib/data/admin';
import {
  adminSettings,
  adminStorage,
  clearCaches,
  f1tvSignIn,
  f1tvSignInNow,
  reconnectLive,
  setF1tvToken,
} from '../../lib/data/admin-api';
import { deleteSession, useServerStatus } from '../../lib/data/api';
import { formatBytes, formatDate } from '../../lib/ui/format';
import { deleteWebhook, listWebhooks, testWebhook } from '../../lib/data/webhooks';
import { HeroTile } from '../../components/ui/Hero';
import { Button, Row, Rows, StatusLine } from '../settings/controls';

/** A card in the settings' style: a heading and its rows. */
export function AdminCard({
  title,
  testId,
  children,
}: {
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className="rounded-panel border border-line bg-surface-1 px-5 pb-2 md:px-8"
    >
      <h2 className="section-title pt-6 pb-2 !text-2xl">{title}</h2>
      {children}
    </section>
  );
}

type T = (key: string, opts?: Record<string, unknown>) => string;

const when = (ms: number | string | undefined) => formatDate(ms, { dateStyle: 'medium', timeStyle: 'short' });

/** The time now, again every `ms`. */
function useNow(ms = 30_000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function StatusCard() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  if (!data) return null;
  const live = data.live;
  const build = [
    data.build.version ? `v${data.build.version}` : null,
    data.build.branch,
    data.build.commit ? data.build.commit.slice(0, 7) : null,
  ].filter(Boolean);
  return (
    <AdminCard title={t('admin.status')} testId="admin-status">
      <Rows>
        <Row label={t('admin.liveSource')} hint={<code>{data.liveSource}</code>}>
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
        </Row>
        <TokenRow />
        <Row label={t('admin.archive')}>
          <StatusLine ok={data.archive === true} warn={data.archive === false}>
            {data.archive ? t('admin.yes') : t('admin.no')}
          </StatusLine>
        </Row>
        <Row label={t('admin.game')}>
          <StatusLine ok={data.game?.receiving}>
            {!data.game
              ? t('admin.gameOff')
              : data.game.receiving
                ? t('admin.gameReceiving')
                : t('admin.gameIdle')}
          </StatusLine>
        </Row>
        <Row label={t('settings.build')}>
          <span
            data-testid="admin-build"
            title={data.build.commit ?? undefined}
            className="font-mono text-sm"
          >
            {build.length > 0 ? build.join(' · ') : t('settings.buildUnknown')}
          </span>
        </Row>
        <Row label={t('admin.config')} hint={t('admin.configHint')} wide>
          <ServerSettings />
        </Row>
      </Rows>
    </AdminCard>
  );
}

/** The server's state at a glance, on the admin page's header: live source, token, archive, F1 25. */
export function StatusTiles() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  const now = useNow();
  if (!data) return null;
  const left = data.token?.present ? tokenCountdown(data.token.expiresAt, now) : undefined;
  const dot = (ok: boolean | undefined) => (
    <span
      aria-hidden
      className={`mr-1.5 inline-block size-2 rounded-full ${ok ? 'bg-white' : 'border border-white/70'}`}
    />
  );
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="admin-tiles">
      <HeroTile label={t('admin.liveSource')}>
        {dot(data.live?.connected)}
        {data.liveSource}
      </HeroTile>
      <HeroTile label={t('settings.token')}>
        {dot(Boolean(left && left.level !== 'expired'))}
        {!data.token?.present
          ? t('admin.no')
          : !left || left.level === 'expired'
            ? t('admin.tokenExpired')
            : left.days
              ? t('admin.daysHours', { d: left.days, h: left.hours })
              : t('admin.hoursMinutes', { h: left.hours, m: left.minutes })}
      </HeroTile>
      <HeroTile label={t('admin.archive')}>
        {dot(data.archive === true)}
        {data.archive ? t('admin.yes') : t('admin.no')}
      </HeroTile>
      <HeroTile label={t('admin.game')}>
        {dot(data.game?.receiving)}
        {!data.game
          ? t('admin.gameOff')
          : data.game.receiving
            ? t('admin.gameReceiving')
            : t('admin.gameIdle')}
      </HeroTile>
    </div>
  );
}

/** The F1 TV token's time left, counting down, and a field to paste a new one. */
function TokenRow() {
  const { t } = useTranslation();
  const { data } = useServerStatus();
  const queryClient = useQueryClient();
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<{ text: string; ok: boolean }>();
  const status = data?.token;
  const left = status?.present ? tokenCountdown(status.expiresAt, now) : undefined;
  const text = !status?.present
    ? t('admin.tokenNone')
    : !left || left.level === 'expired'
      ? t('admin.tokenExpired')
      : t('admin.tokenLeft', {
          left: left.days
            ? t('admin.daysHours', { d: left.days, h: left.hours })
            : t('admin.hoursMinutes', { h: left.hours, m: left.minutes }),
          until: when(status.expiresAt),
        });
  const save = async () => {
    setMessage(undefined);
    try {
      await setF1tvToken(value);
      setValue('');
      setEditing(false);
      setMessage({ text: t('settings.tokenSaved'), ok: true });
      await queryClient.invalidateQueries({ queryKey: ['status'] });
    } catch (err) {
      setMessage({ text: (err as Error).message, ok: false });
    }
  };
  return (
    <Row label={t('settings.token')} wide testId="admin-token">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <StatusLine
            ok={left?.level === 'ok'}
            warn={left?.level === 'soon'}
            bad={status?.present && (!left || left.level === 'expired')}
          >
            <span data-testid="admin-token-left" data-level={left?.level ?? 'none'}>
              {text}
            </span>
          </StatusLine>
          {!editing ? <Button onClick={() => setEditing(true)}>{t('admin.tokenReplace')}</Button> : null}
        </div>
        <SignInLine />
        {editing ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <textarea
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={t('settings.tokenPlaceholder')}
              aria-label={t('settings.tokenPlaceholder')}
              rows={2}
              className="rounded-md border border-line bg-surface-2 px-3 py-2 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" primary disabled={!value}>
                {t('settings.tokenSave')}
              </Button>
              <Button onClick={() => setEditing(false)}>{t('webhooks.cancel')}</Button>
              <Link to="/settings#f1tv-token" className="self-center text-sm text-ink-2 hover:underline">
                {t('admin.tokenOtherWays')}
              </Link>
            </div>
          </form>
        ) : null}
        {message ? (
          <p role="status" className={`text-sm ${message.ok ? 'text-ink-2' : 'text-s-critical'}`}>
            {message.text}
          </p>
        ) : null}
      </div>
    </Row>
  );
}

/** The server's own sign-in with F1TV_EMAIL and F1TV_PASSWORD: how the last one went, and one now. */
function SignInLine() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['admin-sign-in'], queryFn: f1tvSignIn, refetchInterval: 60_000 });
  const [busy, setBusy] = useState(false);
  if (!data) return null;
  if (!data.enabled) return <p className="text-sm text-ink-3">{t('admin.signInOff')}</p>;
  const now = async () => {
    setBusy(true);
    try {
      queryClient.setQueryData(['admin-sign-in'], await f1tvSignInNow());
      await queryClient.invalidateQueries({ queryKey: ['status'] });
    } finally {
      setBusy(false);
    }
  };
  const last =
    data.last && data.lastAt ? t(`admin.signIn_${data.last}`, { time: when(data.lastAt) }) : undefined;
  const next =
    data.nextAt !== undefined ? t('admin.signInNext', { time: when(Math.max(data.nextAt, Date.now())) }) : '';
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="admin-sign-in">
      <StatusLine
        ok={data.last === 'ok'}
        warn={data.last === 'blocked' || data.last === 'failed'}
        bad={data.last === 'rejected'}
      >
        <span>{[last ?? t('admin.signInOn'), next].filter(Boolean).join(' · ')}</span>
      </StatusLine>
      <Button onClick={() => void now()} disabled={busy || data.running}>
        {busy || data.running ? t('admin.signInRunning') : t('admin.signInNow')}
      </Button>
    </div>
  );
}

/** The server's settings from its environment, read-only. */
function ServerSettings() {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: ['admin-settings'], queryFn: adminSettings, staleTime: Infinity });
  return (
    <details className="text-sm" data-testid="admin-config">
      <summary className="cursor-pointer text-ink-2">{t('admin.configShow')}</summary>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
        {data?.settings.map((s) => (
          <div key={s.key} className="contents">
            <dt className="font-mono text-xs text-ink-3">{s.key}</dt>
            <dd className="font-mono text-xs break-all text-ink-1">
              {s.secret ? (s.set ? t('admin.secretSet') : t('admin.secretUnset')) : s.value}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

const PART_COLOURS: Record<AdminStorage['parts'][number]['name'], string> = {
  sessions: 'var(--accent)',
  cache: 'var(--s-warning)',
  game: 'var(--s-good)',
  models: 'var(--s-serious)',
  other: 'var(--ink-3)',
};

export function StorageCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['admin-storage'], queryFn: adminStorage, staleTime: 0 });
  const [message, setMessage] = useState<string>();
  // The bar is the room Gapline has: what it uses plus what is free on the disk.
  const room = data ? data.used + (data.disk?.free ?? 0) : 0;
  const remove = async (s: StoredSessionView) => {
    if (!window.confirm(t('analysis.deleteConfirm', { name: `${s.meetingName} · ${s.sessionName}` }))) return;
    setMessage(undefined);
    try {
      await deleteSession(s.id, readAdmin().value);
      setMessage(t('admin.deleted', { name: `${s.meetingName} · ${s.sessionName}` }));
      void queryClient.invalidateQueries({ queryKey: ['catalog'] });
      queryClient.removeQueries({ queryKey: ['analysis', s.id] });
    } catch (err) {
      setMessage(t('analysis.deleteFailed', { message: (err as Error).message }));
    }
    await queryClient.invalidateQueries({ queryKey: ['admin-storage'] });
  };
  return (
    <AdminCard title={t('admin.storage')} testId="admin-storage">
      <Rows>
        {error ? <Row label={t('common.error', { message: (error as Error).message })} /> : null}
        {data ? (
          <div className="flex flex-col gap-2 py-4">
            <div className="text-sm text-ink-2">
              {t('admin.storageUsed', { used: formatBytes(data.used) })} <code>{data.dataDir}</code>
              {data.disk ? ` · ${t('admin.storageFree', { free: formatBytes(data.disk.free) })}` : null}
            </div>
            <div
              className="flex h-3 w-full overflow-hidden rounded-full bg-surface-3"
              role="img"
              aria-label={t('admin.storageUsed', { used: formatBytes(data.used) })}
              data-testid="admin-storage-bar"
            >
              {data.parts.map((p) =>
                p.bytes > 0 && room > 0 ? (
                  <div
                    key={p.name}
                    title={`${t(`admin.part.${p.name}`)}: ${formatBytes(p.bytes)}`}
                    style={{
                      width: `${Math.max(0.5, (p.bytes / room) * 100)}%`,
                      background: PART_COLOURS[p.name],
                    }}
                  />
                ) : null,
              )}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
              {data.parts.map((p) => (
                <li key={p.name} className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full" style={{ background: PART_COLOURS[p.name] }} />
                  {t(`admin.part.${p.name}`)} {formatBytes(p.bytes)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {data ? (
          <div className="py-4">
            {message ? (
              <p role="status" data-testid="admin-storage-message" className="mb-2 text-sm text-ink-2">
                {message}
              </p>
            ) : null}
            {data.sessions.length ? (
              <div className="overflow-x-auto">
                <table className="f1-table w-full text-sm" data-testid="admin-sessions">
                  <thead>
                    <tr className="text-left">
                      <th className="pr-3">{t('admin.date')}</th>
                      <th className="pr-3">{t('admin.session')}</th>
                      <th className="pr-3">{t('admin.type')}</th>
                      <th className="pr-3 text-right">{t('admin.size')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.sessions.map((s) => (
                      <tr key={s.id} className="hover:bg-surface-2/60" data-testid="admin-session">
                        <td className="py-1.5 pr-3 whitespace-nowrap tabular">
                          {formatDate(s.start ?? s.updatedAt) || '–'}
                        </td>
                        <td className="py-1.5 pr-3">
                          <div className="font-semibold text-ink-1">{s.meetingName}</div>
                          <div className="text-xs text-ink-3">{s.sessionName}</div>
                        </td>
                        <td className="py-1.5 pr-3 text-ink-2">
                          {s.sources.includes('recording') ? t('admin.recorded') : t('admin.downloaded')}
                        </td>
                        <td className="py-1.5 pr-3 text-right whitespace-nowrap tabular">
                          {formatBytes(s.bytes)}
                        </td>
                        <td className="py-1.5 text-right">
                          <button
                            type="button"
                            disabled={s.recording}
                            title={s.recording ? t('admin.recordingNow') : t('analysis.deleteSession')}
                            aria-label={`${t('analysis.deleteSession')}: ${s.meetingName} · ${s.sessionName}`}
                            onClick={() => void remove(s)}
                            className="inline-flex items-center rounded-full p-1.5 text-s-critical enabled:hover:bg-s-critical enabled:hover:text-page disabled:opacity-40"
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-ink-3">{t('admin.noSessions')}</p>
            )}
          </div>
        ) : null}
      </Rows>
    </AdminCard>
  );
}

function lastStatus(hook: WebhookView, t: T): { text: string; ok?: boolean; bad?: boolean } {
  if (hook.lastError && (!hook.lastOk || hook.lastError.at > hook.lastOk))
    return {
      text: t('admin.hookFailed', { time: when(hook.lastError.at), error: hook.lastError.message }),
      bad: true,
    };
  if (hook.lastOk) return { text: t('admin.hookOk', { time: when(hook.lastOk) }), ok: true };
  return { text: t('admin.hookNever') };
}

export function WebhooksCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['webhooks'], queryFn: listWebhooks, retry: false });
  const [message, setMessage] = useState<{ id: string; text: string; ok: boolean }>();
  const act = async (id: string, action: () => Promise<unknown>, done: string) => {
    setMessage(undefined);
    try {
      await action();
      setMessage({ id, text: done, ok: true });
    } catch (err) {
      setMessage({ id, text: t('push.failed', { error: (err as Error).message }), ok: false });
    }
    await queryClient.invalidateQueries({ queryKey: ['webhooks'] });
  };
  return (
    <AdminCard title={t('webhooks.title')} testId="admin-webhooks">
      <Rows>
        {error ? <Row label={t('push.failed', { error: (error as Error).message })} /> : null}
        {data?.webhooks.map((hook) => {
          const last = lastStatus(hook, t);
          return (
            <Row
              key={hook.id}
              testId="admin-webhook"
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
                  <span className="mt-1 block">
                    <StatusLine ok={last.ok} bad={last.bad}>
                      {last.text}
                    </StatusLine>
                  </span>
                  {message?.id === hook.id ? (
                    <span
                      role="status"
                      data-testid="admin-webhook-message"
                      className={`block ${message.ok ? 'text-ink-2' : 'text-s-critical'}`}
                    >
                      {message.text}
                    </span>
                  ) : null}
                </>
              }
            >
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void act(hook.id, () => testWebhook(hook.id), t('push.testSent'))}>
                  {t('push.test')}
                </Button>
                <Button
                  onClick={() => {
                    if (window.confirm(t('webhooks.confirmDelete', { name: hook.name })))
                      void act(hook.id, () => deleteWebhook(hook.id), t('admin.deletedHook'));
                  }}
                >
                  {t('webhooks.delete')}
                </Button>
              </div>
            </Row>
          );
        })}
        {data && !data.webhooks.length ? (
          <Row label={t('webhooks.none')}>
            <Link to="/settings#notifications" className="text-sm text-accent hover:underline">
              {t('admin.addWebhook')}
            </Link>
          </Row>
        ) : null}
      </Rows>
    </AdminCard>
  );
}

export function MaintenanceCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: status } = useServerStatus();
  const [message, setMessage] = useState<{ id: string; text: string; ok: boolean }>();
  const run = async (id: string, confirm: string, action: () => Promise<string>) => {
    if (!window.confirm(confirm)) return;
    setMessage(undefined);
    try {
      setMessage({ id, text: await action(), ok: true });
    } catch (err) {
      setMessage({ id, text: t('common.error', { message: (err as Error).message }), ok: false });
    }
  };
  const note = (id: string) =>
    message?.id === id ? (
      <span
        role="status"
        data-testid={`admin-${id}-message`}
        className={`mt-1 block ${message.ok ? 'text-ink-2' : 'text-s-critical'}`}
      >
        {message.text}
      </span>
    ) : null;
  const f1Live = status?.liveSource === 'f1' && status.live !== null;
  return (
    <AdminCard title={t('admin.maintenance')} testId="admin-maintenance">
      <Rows>
        <Row
          label={t('admin.clearCaches')}
          hint={
            <>
              {t('admin.clearCachesHint')}
              {note('caches')}
            </>
          }
        >
          <Button
            onClick={() =>
              void run('caches', t('admin.clearCachesConfirm'), async () => {
                const { freed } = await clearCaches();
                void queryClient.invalidateQueries({ queryKey: ['admin-storage'] });
                return t('admin.cachesCleared', { freed: formatBytes(freed) });
              })
            }
          >
            {t('admin.clearCachesButton')}
          </Button>
        </Row>
        <Row
          label={t('admin.reconnect')}
          hint={
            <>
              {f1Live ? t('admin.reconnectHint') : t('admin.reconnectUnavailable')}
              {note('reconnect')}
            </>
          }
        >
          <Button
            disabled={!f1Live}
            onClick={() =>
              void run('reconnect', t('admin.reconnectConfirm'), async () => {
                await reconnectLive();
                setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['status'] }), 3000);
                return t('admin.reconnecting');
              })
            }
          >
            {t('admin.reconnectButton')}
          </Button>
        </Row>
      </Rows>
    </AdminCard>
  );
}
