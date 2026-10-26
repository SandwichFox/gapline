// Shown in game mode until the game sends a session: the game's telemetry settings that point it at
// this server, and whether anything arrives yet.

import { Gamepad2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useGameStatus } from '../lib/game';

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
        </>
      ) : null}
    </section>
  );
}
