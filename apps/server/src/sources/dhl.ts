// DHL's Fastest Pit Stop Award (inmotion.dhl): the time every car stood in the box, race by race
// from 2018, in hundredths, and a video of each race's fastest stop. The award pages load their
// figures from a JSON endpoint per page element; the pages themselves say which element holds
// which season and which events it has.

import { RateLimiter, type DiskCache } from '../cache/disk-cache';
import { httpFetch, HttpError } from '../http';

export const DHL = 'https://inmotion.dhl';
/** The current season's page, and the overview with the earlier seasons. */
const PAGES = ['/en/formula-1/fastest-pit-stop-award', '/en/formula-1/fastest-pit-stop-award/overview'];

export interface DhlSeason {
  /** The page element whose data endpoint answers for this season's events. */
  element: number;
  events: number[];
}

export interface DhlStop {
  /** As DHL writes it, without accents. */
  team: string;
  lastName: string;
  /** Seconds standing in the box. */
  time: number;
  /** Missing before 2019. */
  lap?: number;
  /** Something went wrong at the stop, as DHL marks it. */
  irregular?: true;
}

export interface DhlEvent {
  /** The race day (UTC), from the stops' start times; missing for an event not yet run. */
  date?: string;
  title: string;
  /** Quickest first. */
  stops: DhlStop[];
  /** The race's fastest stop. */
  video?: { url: string; poster?: string };
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/**
 * The race-by-race elements on an award page: their element number, the season when the element
 * names it (`element_event2024`), and the events offered for it.
 */
export function parseAwardPage(html: string): { element: number; year?: number; events: number[] }[] {
  const out: { element: number; year?: number; events: number[] }[] = [];
  for (const [tag] of html.matchAll(/<section\b[^>]*>/g)) {
    if (attr(tag, 'data-statistic') !== 'event_info' || attr(tag, 'data-type') !== 'pit_stop') continue;
    const element = Number(/f1-award-element-data\/(\d+)/.exec(attr(tag, 'data-url') ?? '')?.[1]);
    if (!element) continue;
    const year = Number(/^element_event(\d{4})$/.exec(attr(tag, 'id') ?? '')?.[1]) || undefined;
    const events = [
      ...new Set(
        [...html.matchAll(new RegExp(`f1-award-form-${element}_(\\d+)`, 'g'))].map((m) => Number(m[1])),
      ),
    ];
    out.push({ element, year, events });
  }
  return out;
}

interface RawEvent {
  data?: {
    chart?: { lastName?: string; duration?: number; startTime?: { date?: string }; irregular?: boolean }[];
  };
  htmlList?: { table?: string; video?: string; header?: string };
}

/** One event's answer: the stops from its table, the day from its chart, the video. */
export function parseEvent(raw: RawEvent): DhlEvent {
  const table = raw.htmlList?.table ?? '';
  const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) =>
    [...m[1]!.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => decode(c[1]!)),
  );
  const head = (rows.shift() ?? []).map((h) => h.toLowerCase());
  const col = (name: string) => head.findIndex((h) => h.startsWith(name));
  const [team, driver, time, lap] = ['team', 'driver', 'time', 'lap'].map(col);
  const chart = Array.isArray(raw.data?.chart) ? raw.data.chart : [];
  const irregular = new Set(chart.filter((c) => c.irregular).map((c) => `${c.lastName}:${c.duration}`));
  const stops: DhlStop[] = [];
  for (const r of rows) {
    const t = Number(r[time!]);
    const name = r[driver!];
    if (!name || !Number.isFinite(t) || t <= 0) continue;
    const l = Number(r[lap!]);
    stops.push({
      team: r[team!] ?? '',
      lastName: name,
      time: t,
      ...(l > 0 ? { lap: l } : {}),
      ...(irregular.has(`${name}:${t}`) ? { irregular: true as const } : {}),
    });
  }
  stops.sort((a, b) => a.time - b.time);
  const date = chart.find((c) => c.startTime?.date)?.startTime?.date?.slice(0, 10);
  const video = raw.htmlList?.video ?? '';
  const url = /data-src-desktop="(https:[^"]+\.mp4)"/.exec(video)?.[1];
  const poster = /data-poster-desktop="(https:[^"]+)"/.exec(video)?.[1];
  return {
    ...(date ? { date } : {}),
    title: decode(raw.htmlList?.header ?? ''),
    stops,
    ...(url ? { video: { url, ...(poster ? { poster } : {}) } } : {}),
  };
}

export class Dhl {
  private readonly limiter = new RateLimiter(300);

  constructor(private readonly cache: DiskCache) {}

  private async get(path: string): Promise<string> {
    const url = `${DHL}${path}`;
    const res = await this.limiter.run(() => httpFetch(url));
    if (!res.ok) throw new HttpError(res.status, url, (await res.text().catch(() => '')).slice(0, 200));
    return res.text();
  }

  private parsed(element: number, event: number | undefined, maxAgeMs: number): Promise<DhlEvent> {
    const q = event === undefined ? '' : `?event=${event}`;
    return this.cache.wrap(`dhl:event:${element}:${event ?? ''}`, maxAgeMs, async () =>
      parseEvent(JSON.parse(await this.get(`/api/f1-award-element-data/${element}${q}`)) as RawEvent),
    );
  }

  /** Which element holds each season, from the award pages; a day old at most. */
  seasons(): Promise<Record<number, DhlSeason>> {
    return this.cache.wrap('dhl:seasons', 86400_000, async () => {
      const out: Record<number, DhlSeason> = {};
      for (const page of PAGES) {
        for (const el of parseAwardPage(await this.get(page))) {
          // An element without a year in its name is the page's own season: the title of its
          // first event says which.
          const first = el.events[0];
          const title =
            el.year || first === undefined ? '' : (await this.parsed(el.element, first, 86400_000)).title;
          const year = el.year ?? Number(/\b(20\d\d)\b/.exec(title)?.[1]);
          if (year && !out[year] && el.events.length) out[year] = { element: el.element, events: el.events };
        }
      }
      return out;
    });
  }

  /** A season's events; those not run yet come without a date or stops. */
  async season(year: number, maxAgeMs: (e: DhlEvent) => number): Promise<DhlEvent[]> {
    const s = (await this.seasons())[year];
    if (!s) return [];
    return Promise.all(
      s.events.map(async (id) => {
        const e = await this.parsed(s.element, id, 30 * 86400_000);
        const age = maxAgeMs(e);
        return age < 30 * 86400_000 ? this.parsed(s.element, id, age) : e;
      }),
    );
  }
}
