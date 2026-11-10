// Shown in game mode until the game sends a session: the game's telemetry settings that point it at
// this server, whether anything arrives yet, and the relay for a server the game can't reach.

import { Download, Gamepad2, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readAdmin, storeAdmin } from '../../lib/data/admin';
import { useGameStatus, type GameStatus } from '../../lib/data/game';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Addresses the game can send to: this server's own, and the one this page was opened with. */
export function gameAddresses(page: string, server: string[] = []): { address: string; hint: string }[] {
  const out: { address: string; hint: string }[] = [{ address: '127.0.0.1', hint: 'samePc' }];
  if (IPV4.test(page) && page !== '127.0.0.1') out.push({ address: page, hint: 'thisPage' });
  for (const a of server) if (!out.some((o) => o.address === a)) out.push({ address: a, hint: 'network' });
  return out;
}

export function GameSetup() {
  const { t } = useTranslation();
  const status = useGameStatus(true).data;
  const addresses = gameAddresses(location.hostname, status?.addresses);
  const state = !status?.enabled
    ? 'off'
    : status.wrongFormat
      ? 'format'
      : status.receiving
        ? 'receiving'
        : 'waiting';

  return (
    <section
      data-testid="game-setup"
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-xl border border-line bg-surface-1 p-5"
    >
      <header className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-surface-2">
          <Gamepad2 size={20} />
        </span>
        <div>
          <h2 className="text-base font-semibold">{t('game.setup.title')}</h2>
          <p className="text-sm text-ink-2">{t('game.setup.intro')}</p>
        </div>
      </header>

      <p
        role="status"
        data-testid="game-receiving"
        data-state={state}
        className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm"
      >
        <span
          className={`size-2.5 shrink-0 rounded-full ${state === 'receiving' ? 'animate-pulse' : ''}`}
          style={{
            background:
              state === 'receiving'
                ? 'var(--t-green)'
                : state === 'format' || state === 'off'
                  ? 'var(--s-critical)'
                  : 'var(--ink-3)',
          }}
        />
        {state === 'off'
          ? t('game.setup.off')
          : state === 'format'
            ? t('game.setup.wrongFormat', { format: status?.wrongFormat })
            : state === 'receiving'
              ? t('game.setup.receiving', { rate: status?.packetsPerSecond ?? 0 })
              : t('game.setup.waiting', { port: status?.port ?? 20777 })}
      </p>
      {status?.error ? <p className="text-sm text-s-critical">{status.error}</p> : null}

      {state !== 'off' ? (
        <>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t('game.setup.inGame')}</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-2">{t('game.setup.udp')}</dt>
              <dd className="font-medium">{t('game.setup.on')}</dd>
              <dt className="text-ink-2">{t('game.setup.broadcast')}</dt>
              <dd className="font-medium">{t('game.setup.offValue')}</dd>
              <dt className="text-ink-2">{t('game.setup.ip')}</dt>
              <dd className="flex flex-col gap-0.5" data-testid="game-addresses">
                {addresses.map((a) => (
                  <span key={a.address}>
                    <code className="font-mono font-medium">{a.address}</code>{' '}
                    <span className="text-xs text-ink-3">{t(`game.setup.hint.${a.hint}`)}</span>
                  </span>
                ))}
              </dd>
              <dt className="text-ink-2">{t('game.setup.port')}</dt>
              <dd>
                <code className="font-mono font-medium">{status?.port ?? 20777}</code>
              </dd>
              <dt className="text-ink-2">{t('game.setup.rate')}</dt>
              <dd className="font-medium">{t('game.setup.rateValue')}</dd>
              <dt className="text-ink-2">{t('game.setup.format')}</dt>
              <dd className="font-medium">2025</dd>
            </dl>
          </div>
          <p className="text-sm text-ink-2">{t('game.setup.then')}</p>
          <p className="text-xs text-ink-3">{t('game.setup.note')}</p>
          <Relay status={status} />
        </>
      ) : null}
    </section>
  );
}

/**
 * For a server the game can't send to (elsewhere on the internet, a container without the UDP
 * port): a script for the game PC that passes the game's packets on over the web connection.
 */
function Relay({ status }: { status?: GameStatus }) {
  const { t } = useTranslation();
  const [admin, setAdmin] = useState(() => readAdmin().value);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);

  const post = async (path: string) => {
    storeAdmin(admin, readAdmin().remember);
    const res = await fetch(path, { method: 'POST', headers: { authorization: `Bearer ${admin}` } });
    if (res.status === 401) throw new Error(t('game.relay.wrongAdmin'));
    if (!res.ok)
      throw new Error(
        ((await res.json().catch(() => ({}))) as { error?: string }).error ?? String(res.status),
      );
    return res;
  };
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMessage(undefined);
    try {
      setMessage({ text: await fn() });
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };
  const download = () =>
    run(async () => {
      const blob = await (await post('/api/game/relay-script')).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gapline-relay.ps1';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return t('game.relay.downloaded');
    });
  const rotate = () =>
    run(async () => {
      await post('/api/game/relay-key');
      return t('game.relay.rotated');
    });

  return (
    <details
      data-testid="game-relay"
      className="rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-sm"
      open={Boolean(status?.relays)}
    >
      <summary className="cursor-pointer font-semibold">{t('game.relay.title')}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <p className="text-ink-2">{t('game.relay.intro')}</p>
        {status?.relays ? (
          <p data-testid="relay-connected" className="font-medium text-t-green">
            {t('game.relay.connected', { count: status.relays })}
          </p>
        ) : null}
        {status?.relay !== 'on' ? (
          <p className="text-ink-3">{t('game.relay.off')}</p>
        ) : (
          <>
            <ol className="list-decimal space-y-1 pl-5 text-ink-2">
              <li>{t('game.relay.step1')}</li>
              <li>{t('game.relay.step2')}</li>
              <li>{t('game.relay.step3')}</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5">
                <KeyRound size={14} className="text-ink-3" />
                <input
                  type="password"
                  value={admin}
                  onChange={(e) => setAdmin(e.target.value)}
                  placeholder={t('settings.adminToken')}
                  aria-label={t('settings.adminToken')}
                  className="w-44 rounded-md border border-line bg-surface-1 px-2 py-1 text-sm"
                />
              </label>
              <button
                type="button"
                disabled={!admin || busy}
                onClick={download}
                data-testid="relay-download"
                className="inline-flex items-center gap-1.5 rounded-md bg-ink-1 px-3 py-1 text-sm font-medium text-page disabled:opacity-50"
              >
                <Download size={14} />
                {t('game.relay.download')}
              </button>
              <button
                type="button"
                disabled={!admin || busy}
                onClick={rotate}
                className="rounded-md px-2 py-1 text-xs text-ink-2 hover:bg-surface-2 disabled:opacity-50"
                title={t('game.relay.rotateTitle')}
              >
                {t('game.relay.rotate')}
              </button>
            </div>
            {message ? (
              <p role="status" className={message.error ? 'text-s-critical' : 'text-ink-2'}>
                {message.text}
              </p>
            ) : null}
            <p className="text-xs text-ink-3">{t('game.relay.note')}</p>
          </>
        )}
      </div>
    </details>
  );
}
