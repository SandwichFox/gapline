// The admin page's F1 25 card: game telemetry on or off, the UDP port (open or closed, and its
// number) and relays over the web connection, changed while the server runs. What is set here is
// kept on the server and takes precedence over its environment until it is reset.

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adminGame, resetAdminGame, setAdminGame, type AdminGame } from '../../lib/data/admin-api';
import { Button, Row, Rows, StatusLine, SwitchRow } from '../settings/controls';
import { AdminCard } from './cards';

export function GameCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['admin-game'], queryFn: adminGame, refetchInterval: 3000 });
  const [port, setPort] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const savedPort = data?.settings.port;
  useEffect(() => {
    if (savedPort !== undefined) setPort(String(savedPort));
  }, [savedPort]);

  const apply = async (fn: () => Promise<AdminGame>, done?: string) => {
    setBusy(true);
    setMessage(undefined);
    try {
      queryClient.setQueryData(['admin-game'], await fn());
      void queryClient.invalidateQueries({ queryKey: ['status'] });
      void queryClient.invalidateQueries({ queryKey: ['game-status'] });
      if (done) setMessage({ text: done });
    } catch (err) {
      setMessage({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  if (error) return null;
  if (!data) return null;
  const { settings, status, defaults } = data;
  const portNumber = Number(port);
  const portValid = Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535;

  const udpState = !settings.enabled
    ? { text: t('admin.gameCard.stateOff') }
    : !settings.udp
      ? { text: t('admin.gameCard.udpClosed') }
      : status.error
        ? { text: t('admin.gameCard.udpError', { error: status.error }), bad: true }
        : status.listening
          ? {
              text: status.lastUdpAt
                ? t('admin.gameCard.udpReceiving', { port: status.port })
                : t('admin.gameCard.udpListening', { port: status.port }),
              ok: true,
            }
          : { text: t('admin.gameCard.udpOpening') };

  return (
    <AdminCard title={t('admin.gameCard.title')} testId="admin-game">
      <Rows>
        <SwitchRow
          label={t('admin.gameCard.enabled')}
          hint={t('admin.gameCard.enabledHint')}
          checked={settings.enabled}
          disabled={busy}
          onChange={(enabled) => void apply(() => setAdminGame({ enabled }))}
        />
        <SwitchRow
          label={t('admin.gameCard.udp')}
          hint={t('admin.gameCard.udpHint')}
          checked={settings.enabled && settings.udp}
          disabled={busy || !settings.enabled}
          onChange={(udp) => void apply(() => setAdminGame({ udp }))}
        />
        <Row
          label={t('admin.gameCard.port')}
          hint={t('admin.gameCard.portHint')}
          wide
          testId="admin-game-port"
        >
          <div className="flex flex-col gap-2">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (portValid)
                  void apply(
                    () => setAdminGame({ port: portNumber }),
                    t('admin.gameCard.portSaved', { port: portNumber }),
                  );
              }}
            >
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(e.target.value)}
                aria-label={t('admin.gameCard.port')}
                disabled={busy || !settings.enabled || !settings.udp}
                className="w-32 rounded-md border border-line bg-surface-2 px-3 py-1.5 font-mono text-sm disabled:opacity-50"
              />
              <Button
                type="submit"
                disabled={
                  busy || !portValid || portNumber === settings.port || !settings.enabled || !settings.udp
                }
              >
                {t('admin.gameCard.portSave')}
              </Button>
            </form>
            <div data-testid="admin-game-udp-state">
              <StatusLine ok={udpState.ok} bad={udpState.bad}>
                {udpState.text}
              </StatusLine>
            </div>
          </div>
        </Row>
        <SwitchRow
          label={t('admin.gameCard.relay')}
          hint={data.relayAvailable ? t('admin.gameCard.relayHint') : t('game.relay.off')}
          checked={settings.enabled && settings.relay && data.relayAvailable}
          disabled={busy || !settings.enabled || !data.relayAvailable}
          onChange={(relay) => void apply(() => setAdminGame({ relay }))}
        />
        <Row
          label={t('admin.gameCard.source')}
          hint={
            data.custom
              ? t('admin.gameCard.sourceCustom')
              : t('admin.gameCard.sourceEnv', {
                  telemetry: defaults.enabled ? 'on' : 'off',
                  udp: defaults.udp ? 'on' : 'off',
                  port: defaults.port,
                })
          }
        >
          {data.custom ? (
            <Button
              disabled={busy}
              onClick={() => void apply(resetAdminGame, t('admin.gameCard.resetDone'))}
              data-testid="admin-game-reset"
            >
              {t('admin.gameCard.reset')}
            </Button>
          ) : null}
        </Row>
      </Rows>
      {message ? (
        <p role="status" className={`pb-4 text-sm ${message.error ? 'text-s-critical' : 'text-ink-2'}`}>
          {message.text}
        </p>
      ) : null}
    </AdminCard>
  );
}
