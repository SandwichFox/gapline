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
  error?: string;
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
