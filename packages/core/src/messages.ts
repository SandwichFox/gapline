// The messages a dashboard or an overlay may send over the WebSocket, as the schema the server
// checks them against. Apart from the rest of core (`@gapline/core/messages`), so that the web app,
// which only needs their type, doesn't ship zod.

import { z } from 'zod';
import { MAX_DELAY_MS } from './protocol/protocol';

/** The key that ties overlays to the dashboard they follow (see the server's ws/channels). */
export const OverlayChannel = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

export const ClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join-live'), delayMs: z.number().min(0).max(MAX_DELAY_MS).optional() }),
  /** The session the F1 25 game sends to this server (see the server's game/). */
  z.object({ type: z.literal('join-game'), delayMs: z.number().min(0).max(MAX_DELAY_MS).optional() }),
  z.object({
    type: z.literal('join-replay'),
    sessionId: z.string().min(1).max(64),
    t: z.number().optional(),
    speed: z.number().min(0.25).max(64).optional(),
    paused: z.boolean().optional(),
  }),
  z.object({ type: z.literal('play') }),
  z.object({ type: z.literal('pause') }),
  z.object({ type: z.literal('seek'), t: z.number() }),
  z.object({ type: z.literal('speed'), speed: z.number().min(0.25).max(64) }),
  z.object({ type: z.literal('delay'), delayMs: z.number().min(0).max(MAX_DELAY_MS) }),
  z.object({ type: z.literal('focus'), drivers: z.array(z.string().max(4)).max(30) }),
  /** A dashboard: overlays following this channel show what it plays. */
  z.object({ type: z.literal('publish'), channel: OverlayChannel }),
  /** An overlay: show what the dashboard publishing on this channel plays. */
  z.object({ type: z.literal('follow'), channel: OverlayChannel }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;
