// Converts a raw capture of the SignalR feed ({"recv": ms, "msg": hubRecord} per line) into a
// stored recording, as if the server had recorded it live.
//   pnpm --filter @gapline/server import-capture <capture.ndjson> [dataDir]

import fs from 'node:fs';
import readline from 'node:readline';
import { metaFromSessionInfo, parseUtc, type FeedEvent, type SessionInfo } from '@gapline/core';
import type { HubRecord } from '../live/signalr';
import { feedToEvents, subscribeResultToEvents } from '../live/ingest';
import { SessionStore, writeEvents } from '../timeline/store';
import { Timeline } from '../timeline/timeline';

export async function importCapture(file: string, dataDir: string) {
  const events: FeedEvent[] = [];
  let info: SessionInfo | undefined;
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    const { recv, msg } = JSON.parse(line) as { recv: number; msg: HubRecord };
    if (msg.type === 3 && msg.result) {
      const snapshot = subscribeResultToEvents(msg.result, recv);
      info ??= snapshot.find((e) => e.topic === 'SessionInfo')?.data as SessionInfo | undefined;
      events.push(...snapshot);
    } else if (msg.type === 1 && msg.target === 'feed' && msg.arguments) {
      const [topic, data, ts] = msg.arguments as [string, unknown, string];
      events.push(...feedToEvents(topic, data, parseUtc(ts) ?? recv));
    }
  }
  const meta = info && metaFromSessionInfo(info);
  if (!meta) throw new Error('capture contains no SessionInfo');

  const tl = new Timeline();
  tl.appendAll(events);
  const statuses = tl.head.derived.sessionStatusLog.map((s) => s.status);
  const store = new SessionStore(dataDir);
  await writeEvents(store.eventsFile(meta.id, 'recording'), events);
  await store.updateSource(meta.id, meta, 'recording', {
    complete: false,
    from: tl.start,
    to: tl.end,
    updatedAt: Date.now(),
    events: events.length,
  });
  return { meta, events: events.length, statuses };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop()!)) {
  const [file, dataDir = 'data'] = process.argv.slice(2);
  if (!file) {
    console.error('usage: import-capture <capture.ndjson> [dataDir]');
    process.exit(1);
  }
  const result = await importCapture(file, dataDir);
  console.log(
    `imported ${result.events} events for ${result.meta.meetingName} ${result.meta.sessionName} (${result.meta.id})`,
  );
  console.log(`session statuses: ${result.statuses.join(' → ')}`);
}
