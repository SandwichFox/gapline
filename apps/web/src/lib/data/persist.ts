// Season data kept in the browser between visits: the start page, standings and calendar show
// what they showed last time at once, and refresh it behind that as usual (the data comes back
// with its age, so anything older than its query's staleTime is fetched again straight away).
// Only slow-changing season data is kept, never the live session or the server's status.

import { dehydrate, hydrate, type Query, type QueryClient } from '@tanstack/react-query';

const KEY = 'gapline:queries';
/** Kept data older than this is dropped rather than shown. */
export const MAX_AGE_MS = 3 * 86400_000;
/** Above this the oldest queries are left out (localStorage holds about 5 MB per site). */
const MAX_CHARS = 1_500_000;

/** The queries worth keeping: season data that changes once a race weekend at most. */
const KEPT = new Set(['schedule', 'season', 'standings', 'pitstops', 'headshots', 'catalog', 'results']);

export const keepQuery = (q: Pick<Query, 'queryKey' | 'state'>): boolean =>
  q.state.status === 'success' && KEPT.has(String(q.queryKey[0]));

interface Stored {
  /** The build that wrote it: another build's data may not fit its pages. */
  build: string;
  at: number;
  state: ReturnType<typeof dehydrate>;
}

/** What to store: the kept queries, newest first, cut to fit. */
export function serialise(client: QueryClient, build: string, now = Date.now()): string {
  const state = dehydrate(client, { shouldDehydrateQuery: keepQuery });
  state.queries.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  let out = JSON.stringify({ build, at: now, state } satisfies Stored);
  while (out.length > MAX_CHARS && state.queries.length) {
    state.queries.pop();
    out = JSON.stringify({ build, at: now, state } satisfies Stored);
  }
  return out;
}

/** Puts stored queries back that are this build's and recent enough. */
export function restore(client: QueryClient, raw: string | null, build: string, now = Date.now()): void {
  if (!raw) return;
  let stored: Stored;
  try {
    stored = JSON.parse(raw) as Stored;
  } catch {
    return;
  }
  if (stored?.build !== build || !Array.isArray(stored.state?.queries)) return;
  const queries = stored.state.queries.filter(
    (q) => KEPT.has(String(q.queryKey[0])) && now - q.state.dataUpdatedAt < MAX_AGE_MS,
  );
  hydrate(client, { mutations: [], queries });
}

/** Restores the kept queries now and stores them again whenever they change (a second later). */
export function persistQueries(client: QueryClient, build: string): void {
  let storage: Storage;
  try {
    storage = window.localStorage;
    restore(client, storage.getItem(KEY), build);
  } catch {
    // Private windows and blocked site data: nothing kept, the app works as before.
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success' || !keepQuery(event.query)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        storage.setItem(KEY, serialise(client, build));
      } catch {
        // Full or blocked: try again with the next change.
      }
    }, 1000);
  });
}
