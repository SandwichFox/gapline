// Conversion of SignalR hub payloads into timeline events.

import { inflateRawSync } from 'node:zlib';
import { carDataToBatch, isTopicName, parseUtc, positionToBatch, type FeedEvent } from '@gapline/core';

/** `.z` topics carry base64 of raw-deflated JSON. */
export function decodeZ(data: unknown): unknown {
  if (typeof data !== 'string') return data;
  return JSON.parse(inflateRawSync(Buffer.from(data, 'base64')).toString('utf8'));
}

export function feedToEvents(topic: string, data: unknown, t: number, full = false): FeedEvent[] {
  if (topic === 'CarData.z' || topic === 'CarData') {
    const batch = carDataToBatch(topic === 'CarData.z' ? decodeZ(data) : data);
    return Object.keys(batch).length ? [{ t, topic: 'TelemetryCar', data: batch }] : [];
  }
  if (topic === 'Position.z' || topic === 'Position') {
    const batch = positionToBatch(topic === 'Position.z' ? decodeZ(data) : data);
    return Object.keys(batch).length ? [{ t, topic: 'TelemetryPos', data: batch }] : [];
  }
  if (!isTopicName(topic)) return [];
  return [full ? { t, topic, data, full: true } : { t, topic, data }];
}

/** The Subscribe completion is the full state of every subscribed topic. */
export function subscribeResultToEvents(result: unknown, fallbackT: number): FeedEvent[] {
  if (!result || typeof result !== 'object') return [];
  const topics = result as Record<string, unknown>;
  const t = parseUtc((topics.Heartbeat as { Utc?: string } | undefined)?.Utc) ?? fallbackT;
  const events: FeedEvent[] = [];
  // SessionInfo first so consumers can identify the session before anything else.
  const order = Object.keys(topics).sort((a, b) => Number(b === 'SessionInfo') - Number(a === 'SessionInfo'));
  for (const topic of order) events.push(...feedToEvents(topic, topics[topic], t, true));
  return events;
}
