// What a webhook posts: one notification in each service's own format.

import type { AlertKind, WebhookFormat } from '@gapline/core';

export interface ResultLine {
  position: number;
  tla: string;
  name: string;
  team: string;
  /** Gap to the leader, or the best lap in qualifying and practice. */
  time?: string;
}

/** One notification, before it is put into a service's format. */
export interface WebhookMessage {
  kind: AlertKind | 'reminder' | 'test';
  title: string;
  body: string;
  tag: string;
  /** "Mexico City Grand Prix · Race". */
  session?: string;
  /** Three-letter codes of the cars it concerns. */
  cars: string[];
  data: Record<string, string | number>;
  /** Sidebar colour (Discord), as 0xRRGGBB. */
  color: number;
  /** The top ten, at the chequered flag. */
  results?: ResultLine[];
  /** Back to the dashboard. */
  url?: string;
  sentAt: string;
}

export interface WebhookRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

const COLORS: Partial<Record<WebhookMessage['kind'], number>> = {
  red: 0xe10600,
  sc: 0xffd100,
  vsc: 0xffd100,
  green: 0x00a651,
  rain: 0x3b82f6,
  chequered: 0xf5f5f0,
  investigation: 0xff8700,
  penalty: 0xff8700,
};
const DEFAULT_COLOR = 0xe10600;

/** The colour for a notification: the flag's, or the team's of the car it concerns. */
export function messageColor(kind: WebhookMessage['kind'], teamColour?: string): number {
  const flag = COLORS[kind];
  if (flag !== undefined) return flag;
  if (teamColour && /^[0-9a-f]{6}$/i.test(teamColour)) return parseInt(teamColour, 16);
  return DEFAULT_COLOR;
}

const NTFY_TAGS: Partial<Record<WebhookMessage['kind'], string>> = {
  red: 'red_circle',
  sc: 'warning',
  vsc: 'warning',
  green: 'green_circle',
  rain: 'cloud_with_rain',
  start: 'racing_car',
  chequered: 'checkered_flag',
  penalty: 'stopwatch',
  investigation: 'mag',
  pit: 'wrench',
  retired: 'x',
  undercut: 'chart_with_upwards_trend',
  reminder: 'alarm_clock',
};

const resultText = (r: ResultLine) =>
  `${r.position}. ${r.tla} ${r.name} (${r.team})${r.time ? ` ${r.time}` : ''}`;

const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mrkdwn = html; // Slack escapes the same three characters.

const json = (body: unknown) => JSON.stringify(body);
const JSON_HEADERS = { 'content-type': 'application/json' };

/** The HTTP request that posts `msg` to a webhook. */
export function formatRequest(
  format: WebhookFormat,
  target: string,
  msg: WebhookMessage,
  chatId?: string,
): WebhookRequest {
  const lines = msg.results?.map(resultText) ?? [];
  switch (format) {
    case 'discord':
      return {
        url: target,
        headers: JSON_HEADERS,
        body: json({
          username: 'Gapline',
          // Never ping anyone, whatever a race control message says.
          allowed_mentions: { parse: [] },
          embeds: [
            {
              title: msg.title.slice(0, 256),
              description: msg.body.slice(0, 2000),
              color: msg.color,
              url: msg.url,
              timestamp: msg.sentAt,
              footer: msg.session ? { text: msg.session } : undefined,
              fields: lines.length ? [{ name: 'Top 10', value: lines.join('\n').slice(0, 1024) }] : undefined,
            },
          ],
        }),
      };
    case 'slack':
      return {
        url: target,
        headers: JSON_HEADERS,
        body: json({
          text: `${msg.title}: ${msg.body}`,
          blocks: [
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: [`*${mrkdwn(msg.title)}*`, mrkdwn(msg.body), ...lines.map(mrkdwn)].join('\n'),
              },
            },
            ...(msg.session
              ? [{ type: 'context', elements: [{ type: 'mrkdwn', text: mrkdwn(msg.session) }] }]
              : []),
          ],
        }),
      };
    case 'telegram':
      return {
        url: `https://api.telegram.org/bot${target}/sendMessage`,
        headers: JSON_HEADERS,
        body: json({
          chat_id: chatId,
          text: [`<b>${html(msg.title)}</b>`, html(msg.body), ...lines.map(html)].join('\n'),
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
        }),
      };
    case 'ntfy': {
      // JSON publishing: POST to the server with the topic in the body.
      const url = new URL(target);
      const parts = url.pathname.split('/').filter(Boolean);
      const topic = parts.pop()!;
      url.pathname = `/${parts.join('/')}`;
      const tag = NTFY_TAGS[msg.kind];
      return {
        url: url.toString(),
        headers: JSON_HEADERS,
        body: json({
          topic,
          title: msg.title,
          message: [msg.body, ...lines].join('\n'),
          tags: tag ? [tag] : undefined,
          priority: msg.kind === 'red' ? 5 : msg.kind === 'sc' || msg.kind === 'chequered' ? 4 : 3,
          click: msg.url,
        }),
      };
    }
    case 'json':
      return { url: target, headers: JSON_HEADERS, body: json(msg) };
  }
}
