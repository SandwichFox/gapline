// Shown in game mode until the game sends a session, in the look of the start and admin pages: a
// red header with how things stand (the game, its UDP port, the relay), then the two ways in: the
// game's telemetry settings straight to this server, and the relay script for a server the game
// can't reach. When the port looks closed, the relay comes first and is recommended.

import { ArrowDown, Download, Gamepad2, KeyRound, Router, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { readAdmin, storeAdmin } from '../../lib/data/admin';
import { RELAY_ADVISED, udpPort, useGameStatus, type GameStatus, type UdpPort } from '../../lib/data/game';
import { Button } from '../../pages/settings/controls';
import { Hero, HeroBadge, HeroTile } from '../ui/Hero';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Addresses the game can send to: this server's own, and the one this page was opened with. */
export function gameAddresses(page: string, server: string[] = []): { address: string; hint: string }[] {
  const out: { address: string; hint: string }[] = [{ address: '127.0.0.1', hint: 'samePc' }];
  if (IPV4.test(page) && page !== '127.0.0.1') out.push({ address: page, hint: 'thisPage' });
  for (const a of server) if (!out.some((o) => o.address === a)) out.push({ address: a, hint: 'network' });
  return out;
}

/** Ticks every few seconds, so the page can tell how long it has been waiting. */
function useWaited(since: number | undefined): number {
  const opened = useRef(Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  return now - Math.max(opened.current, since ?? 0);
}

export function GameSetup() {
  const { t } = useTranslation();
  const status = useGameStatus(true).data;
  const waited = useWaited(status?.listeningSince);
  const port = status?.port ?? 20777;
  const reach = udpPort(status, location.hostname, waited);
  const advised = RELAY_ADVISED.includes(reach);
  const state = !status?.enabled
    ? 'off'
    : status.wrongFormat
      ? 'format'
      : status.receiving
        ? 'receiving'
        : 'waiting';
  const relayRef = useRef<HTMLElement>(null);

  const direct = <DirectCard key="direct" status={status} port={port} reach={reach} />;
  const relay = <RelayCard key="relay" status={status} recommended={advised} sectionRef={relayRef} />;

  return (
    <div data-testid="game-setup" className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <Hero
        as="h2"
        eyebrow={
          <>
            <HeroBadge>F1 25</HeroBadge>
            <span>{t('game.setup.eyebrow')}</span>
          </>
        }
        title={<span className="uppercase">{t('game.setup.title')}</span>}
        subtitle={t('game.setup.intro')}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <HeroTile label={t('game.setup.tile.game')}>
            <span role="status" data-testid="game-receiving" data-state={state}>
              <Dot on={state === 'receiving'} pulse={state === 'receiving'} />
              {state === 'off'
                ? t('game.setup.state.off')
                : state === 'format'
                  ? t('game.setup.state.format', { format: status?.wrongFormat })
                  : state === 'receiving'
                    ? t('game.setup.state.receiving', { rate: status?.packetsPerSecond ?? 0 })
                    : t('game.setup.state.waiting')}
            </span>
          </HeroTile>
          <HeroTile label={t('game.setup.tile.port', { port })}>
            <span data-testid="game-port" data-state={reach}>
              <Dot on={reach === 'open'} />
              {t(`game.port.${reach}`)}
            </span>
          </HeroTile>
          <HeroTile label={t('game.setup.tile.relay')}>
            <span data-testid="game-relay-state">
              <Dot on={Boolean(status?.relays)} />
              {status?.relays
                ? t('game.relay.connected', { count: status.relays })
                : status?.relay === 'on'
                  ? t('game.setup.relayReady')
                  : t('game.setup.relayOff')}
            </span>
          </HeroTile>
          <HeroTile label={t('game.setup.tile.rate')}>
            {status?.receiving ? `${status.packetsPerSecond ?? 0}/s` : '–'}
          </HeroTile>
        </div>
      </Hero>

      {state === 'off' ? (
        <p className="rounded-panel border border-line bg-surface-1 px-5 py-4 text-sm text-ink-2">
          {t('game.setup.off')}
        </p>
      ) : (
        <>
          {advised ? (
            <PortAdvice
              status={status}
              reach={reach}
              port={port}
              waited={waited}
              onRelay={() => relayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
          ) : null}
          <div className="grid items-start gap-6 lg:grid-cols-2">
            {reach === 'disabled' ? relay : advised ? [relay, direct] : [direct, relay]}
          </div>
        </>
      )}
    </div>
  );
}

function Dot({ on, pulse }: { on: boolean; pulse?: boolean }) {
  return (
    <span
      aria-hidden
      className={`mr-1.5 inline-block size-2 rounded-full ${on ? 'bg-white' : 'border border-white/70'} ${pulse ? 'animate-pulse' : ''}`}
    />
  );
}

/** Why the game probably can't reach the port, and the way round it: the relay. */
function PortAdvice({
  status,
  reach,
  port,
  waited,
  onRelay,
}: {
  status?: GameStatus;
  reach: UdpPort;
  port: number;
  waited: number;
  onRelay: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section
      role="alert"
      data-testid="port-advice"
      data-state={reach}
      className="flex flex-col gap-3 rounded-panel border border-s-warning/60 bg-surface-1 p-5 md:flex-row md:items-center md:gap-5 md:p-6"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-s-warning/15 text-s-warning">
        <TriangleAlert size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="panel-title">{t(`game.advice.${reach}.title`, { port })}</h3>
        <p className="mt-1 text-sm text-ink-2">
          {t(`game.advice.${reach}.text`, {
            port,
            host: location.hostname,
            minutes: Math.max(1, Math.round(waited / 60_000)),
            error: status?.error ?? '',
          })}
        </p>
        {reach === 'quiet' && status?.container ? (
          <p className="mt-1 text-sm text-ink-2">{t('game.advice.container', { port })}</p>
        ) : null}
        {status?.relay !== 'on' ? (
          <p className="mt-1 text-sm font-semibold text-ink-1">{t('game.relay.off')}</p>
        ) : null}
      </div>
      <Button primary onClick={onRelay} data-testid="port-advice-relay" className="self-start md:self-center">
        <ArrowDown size={14} />
        {t('game.advice.useRelay')}
      </Button>
    </section>
  );
}

/** One of the two ways in, as a card: a small label, the title, a "recommended" badge. */
function OptionCard({
  label,
  title,
  icon,
  recommended,
  testId,
  sectionRef,
  children,
}: {
  label: string;
  title: string;
  icon: ReactNode;
  recommended?: boolean;
  testId: string;
  sectionRef?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section
      ref={sectionRef}
      aria-label={title}
      data-testid={testId}
      data-recommended={recommended ? '' : undefined}
      className={`flex scroll-mt-24 flex-col gap-4 rounded-panel border bg-surface-1 p-5 md:p-6 ${recommended ? 'border-accent ring-1 ring-accent' : 'border-line'}`}
    >
      <header className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-1">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-wide text-[0.6875rem] font-semibold tracking-wide text-ink-3 uppercase">
            {label}
          </div>
          <h3 className="section-title mt-1 !text-xl md:!text-2xl">{title}</h3>
        </div>
        {recommended ? (
          <span
            data-testid="recommended"
            className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-white"
          >
            {t('game.setup.recommended')}
          </span>
        ) : null}
      </header>
      {children}
    </section>
  );
}

/** The game's telemetry settings that point it at this server. */
function DirectCard({ status, port, reach }: { status?: GameStatus; port: number; reach: UdpPort }) {
  const { t } = useTranslation();
  const addresses = gameAddresses(location.hostname, status?.addresses);
  const rows: [string, ReactNode][] = [
    [t('game.setup.udp'), t('game.setup.on')],
    [t('game.setup.broadcast'), t('game.setup.offValue')],
    [
      t('game.setup.ip'),
      <span className="flex flex-col items-end gap-1" data-testid="game-addresses">
        {addresses.map((a) => (
          <span key={a.address} className="text-right">
            <code className="font-mono font-semibold text-ink-1">{a.address}</code>
            <span className="block text-xs text-ink-3">{t(`game.setup.hint.${a.hint}`)}</span>
          </span>
        ))}
      </span>,
    ],
    [t('game.setup.port'), <code className="font-mono font-semibold text-ink-1">{port}</code>],
    [t('game.setup.rate'), t('game.setup.rateValue')],
    [t('game.setup.format'), '2025'],
  ];
  return (
    <OptionCard
      label={t('game.setup.directLabel')}
      title={t('game.setup.directTitle')}
      icon={<Gamepad2 size={20} />}
      recommended={reach === 'open'}
      testId="game-direct"
    >
      <p className="text-sm text-ink-2">{t('game.setup.inGame')}</p>
      <dl className="divide-y divide-line border-y border-line text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-4 py-2.5">
            <dt className="text-ink-2">{k}</dt>
            <dd className="text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-ink-2">{t('game.setup.then')}</p>
      <p className="text-xs text-ink-3">{t('game.setup.note')}</p>
    </OptionCard>
  );
}

/**
 * For a server the game can't send to (elsewhere on the internet, a container without the UDP
 * port): a script for the game PC that passes the game's packets on over the web connection.
 */
function RelayCard({
  status,
  recommended,
  sectionRef,
}: {
  status?: GameStatus;
  recommended: boolean;
  sectionRef: Ref<HTMLElement>;
}) {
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
    <OptionCard
      label={t('game.relay.label')}
      title={t('game.relay.title')}
      icon={<Router size={20} />}
      recommended={recommended}
      testId="game-relay"
      sectionRef={sectionRef}
    >
      <p className="text-sm text-ink-2">{t('game.relay.intro')}</p>
      {status?.relays ? (
        <p data-testid="relay-connected" className="text-sm font-semibold text-s-good">
          {t('game.relay.connected', { count: status.relays })}
        </p>
      ) : null}
      {status?.relay !== 'on' ? (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink-2">{t('game.relay.off')}</p>
      ) : (
        <>
          <ol className="flex flex-col gap-3 text-sm">
            {(['step1', 'step2', 'step3'] as const).map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink-1 font-display text-xs font-extrabold text-page">
                  {i + 1}
                </span>
                <span className="pt-0.5 text-ink-2">{t(`game.relay.${step}`)}</span>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-3 rounded-lg bg-surface-2 p-3">
            <label className="flex items-center gap-2 rounded-md border border-line bg-surface-1 px-2.5 py-1.5">
              <KeyRound size={14} className="shrink-0 text-ink-3" />
              <input
                type="password"
                value={admin}
                onChange={(e) => setAdmin(e.target.value)}
                placeholder={t('settings.adminToken')}
                aria-label={t('settings.adminToken')}
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button primary disabled={!admin || busy} onClick={download} data-testid="relay-download">
                <Download size={14} />
                {t('game.relay.download')}
              </Button>
              <Button disabled={!admin || busy} onClick={rotate} title={t('game.relay.rotateTitle')}>
                {t('game.relay.rotate')}
              </Button>
            </div>
            {message ? (
              <p role="status" className={`text-sm ${message.error ? 'text-s-critical' : 'text-ink-2'}`}>
                {message.text}
              </p>
            ) : null}
          </div>
          <p className="text-xs text-ink-3">{t('game.relay.note')}</p>
        </>
      )}
    </OptionCard>
  );
}
