// The F1 25 game mode: is the server hearing the game, its recorded sessions, and the player's car.

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { isGameSession, type GameProgressResponse, type SessionMeta } from '@gapline/core';
import { api } from './api';
import { PRESET_IDS, useLayout } from '../ui/layout';
import { useSettings } from '../ui/settings';
import { useSession } from '../session/store';
import { useUi } from '../ui/ui';

export interface GameStatus {
  enabled: boolean;
  /** The UDP port is meant to be open (off: only relays send). */
  udp?: boolean;
  port: number;
  listening?: boolean;
  receiving?: boolean;
  packetsPerSecond?: number;
  /** Packets of another game year or UDP format arrive. */
  wrongFormat?: number;
  /** Another game sends too; the server follows the first one. */
  otherGame?: boolean;
  session?: { id: string; name: string };
  /** The server's IPv4 addresses on the network. */
  addresses?: string[];
  /** Game PCs can send over the web connection with the relay script (needs ADMIN_TOKEN). */
  relay?: 'on' | 'off';
  /** Relays connected now. */
  relays?: number;
  /** The last packet over UDP (not from a relay): the port is reachable. */
  lastUdpAt?: number;
  /** When the server opened the UDP port. */
  listeningSince?: number;
  /** The server runs in a container, where the UDP port has to be published as well. */
  container?: boolean;
  error?: string;
}

/**
 * Whether the game can reach the server's UDP port, as far as the page can tell:
 * - `off`: game telemetry is off on the server
 * - `disabled`: the UDP port is switched off on the server; only relays send
 * - `closed`: the server could not open the port
 * - `open`: packets have come in over UDP
 * - `relay`: a relay sends instead (nothing over UDP)
 * - `remote`: this page came over the internet or a proxy, which UDP rarely gets through
 * - `quiet`: nothing has arrived for a while
 * - `waiting`: nothing yet, too early to say
 */
export type UdpPort = 'off' | 'disabled' | 'closed' | 'open' | 'relay' | 'remote' | 'quiet' | 'waiting';

/** How long to wait for the game's first packet before counting the port as possibly closed. */
export const QUIET_MS = 45_000;

/** The relay script is the better way in for these. */
export const RELAY_ADVISED: readonly UdpPort[] = ['disabled', 'closed', 'remote', 'quiet'];

const PRIVATE_V4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  // Carrier-grade NAT, used by VPNs such as Tailscale, which carry UDP.
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
];

/** The page's host is this machine or the local network (or a VPN), where UDP gets through. */
export function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return PRIVATE_V4.some((r) => r.test(h));
  if (h.includes(':')) return h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h);
  return (
    !h.includes('.') ||
    /\.(localhost|local|lan|home|internal|intranet|home\.arpa|fritz\.box|ts\.net)$/.test(h)
  );
}

/** Whether the game reaches the UDP port; `waitedMs` is how long the page has been waiting. */
export function udpPort(status: GameStatus | undefined, host: string, waitedMs: number): UdpPort {
  if (!status?.enabled) return 'off';
  if (status.udp === false) return 'disabled';
  if (status.error || status.listening === false) return 'closed';
  if (status.lastUdpAt) return 'open';
  if (status.relays) return 'relay';
  if (!isLocalHost(host)) return 'remote';
  return waitedMs >= QUIET_MS ? 'quiet' : 'waiting';
}

export interface GameSessionEntry extends SessionMeta {
  complete: boolean;
  live: boolean;
  from?: number;
  to?: number;
}

export function useGameStatus(poll = false) {
  return useQuery({
    queryKey: ['game-status'],
    queryFn: () => api<GameStatus>('/api/game/status'),
    refetchInterval: poll ? 2000 : 30_000,
  });
}

export function useGameSessions() {
  return useQuery({
    queryKey: ['game-sessions'],
    queryFn: () => api<GameSessionEntry[]>('/api/game/sessions'),
  });
}

/** The player's summaries of the recorded game sessions; asks again while the server still reads some. */
export function useGameProgress() {
  return useQuery({
    queryKey: ['game-progress'],
    queryFn: () => api<GameProgressResponse>('/api/game/progress'),
    refetchInterval: (q) => ((q.state.data?.pending ?? 0) > 0 ? 2000 : false),
  });
}

/** The session is from the F1 25 game (known from the join, before its first data). */
export function useIsGame(): boolean {
  return useSession((s) => Boolean(s.state.topics.SessionInfo?.Game) || isGameSession(s.session?.id ?? ''));
}

/** The racing number of the player's car, in game sessions. */
export function usePlayer(): string | undefined {
  return useSession((s) => {
    const drivers = s.state.topics.DriverList;
    if (!drivers || !s.state.topics.SessionInfo?.Game) return undefined;
    return Object.entries(drivers).find(([num, d]) => /^\d+$/.test(num) && d?.IsPlayer)?.[0];
  });
}

/** Selects the player's car once per game session, so its panels follow it from the start. */
export function usePlayerFocus(): void {
  const session = useSession((s) => s.session?.id);
  const player = usePlayer();
  const done = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!session || !player || done.current === session) return;
    done.current = session;
    useUi.getState().select(player);
  }, [session, player]);
}

/** Shows F1's live timing or the game on the live page. Built-in layouts follow: the game layout for the game, Race back. */
export function chooseLiveSource(next: 'f1' | 'game'): void {
  if (useSettings.getState().liveSource === next) return;
  useSettings.getState().set({ liveSource: next });
  const layout = useLayout.getState();
  const builtIn = (PRESET_IDS as string[]).includes(layout.preset);
  if (next === 'game' && builtIn) layout.applyPreset('game');
  if (next === 'f1' && layout.preset === 'game') layout.applyPreset('race');
}
