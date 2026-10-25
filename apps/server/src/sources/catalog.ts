// The replay catalog: every session of a season, merged across sources, grouped by meeting.

import {
  sessionKind,
  type CatalogEntry,
  type CatalogMeeting,
  type CatalogResponse,
  type Fidelity,
  type SessionMeta,
  type SourceName,
} from '@f1dash/core';
import type { Logger } from '../log';
import type { SessionStore, StoredSession } from '../timeline/store';
import type { F1Archive } from './f1-archive';
import { jolpicaSessionId, raceStart, type Jolpica, type JolpicaRace } from './jolpica';
import { OpenF1LockedError, openf1Meta, type OpenF1 } from './openf1';

const FIDELITY_RANK: Record<Fidelity, number> = { laps: 0, timing: 1, full: 2 };

/** Seasons with lap-by-lap data on Jolpica. */
export const FIRST_LAPS_YEAR = 1996;
/** First season on OpenF1. */
export const FIRST_OPENF1_YEAR = 2023;

export class Catalog {
  constructor(
    private readonly store: SessionStore,
    private readonly openf1: OpenF1,
    private readonly jolpica: Jolpica,
    private readonly archive: F1Archive,
    private readonly log: Logger,
  ) {}

  async year(year: number): Promise<CatalogResponse> {
    const now = Date.now();
    const sources: CatalogResponse['sources'] = {
      openf1: 'unavailable',
      jolpica: 'ok',
      archive: 'unavailable',
    };
    const entries = new Map<string, CatalogEntry>();
    const add = (meta: SessionMeta, source: SourceName, fidelity: Fidelity, prepared = false) => {
      const prev = entries.get(meta.id);
      const ended = meta.end
        ? Date.parse(meta.end) < now
        : meta.start
          ? Date.parse(meta.start) + 3 * 3600_000 < now
          : false;
      const entry: CatalogEntry = prev
        ? {
            ...meta,
            ...prev,
            sources: [...new Set([...prev.sources, source])],
            fidelity: FIDELITY_RANK[fidelity] > FIDELITY_RANK[prev.fidelity] ? fidelity : prev.fidelity,
            prepared: prev.prepared || prepared,
          }
        : { ...meta, sources: [source], fidelity, prepared, replayable: false };
      entry.replayable = entry.prepared || source === 'recording' || prev?.replayable || ended;
      entries.set(meta.id, entry);
    };

    // Stored sessions first: they are what is replayable right now.
    const stored = (await this.store.list()).filter((s) => s.meta.year === year);
    for (const s of stored) {
      for (const [source, info] of Object.entries(s.sources) as [
        SourceName,
        StoredSession['sources'][SourceName],
      ][]) {
        if (!info) continue;
        const fidelity: Fidelity =
          source === 'jolpica' ? 'laps' : info.telemetry || source === 'openf1' ? 'full' : 'timing';
        add(s.meta, source, fidelity, true);
      }
    }

    const meetingInfo = new Map<number, { name: string; official?: string }>();
    if (year >= FIRST_OPENF1_YEAR) {
      try {
        const [sessions, meetings] = await Promise.all([
          this.openf1.sessions(year),
          this.openf1.meetings(year),
        ]);
        for (const m of meetings)
          meetingInfo.set(m.meeting_key, { name: m.meeting_name, official: m.meeting_official_name });
        const byKey = new Map(meetings.map((m) => [m.meeting_key, m]));
        for (const s of sessions) {
          if (s.is_cancelled) continue;
          add(openf1Meta(s, byKey.get(s.meeting_key)), 'openf1', 'full');
        }
        sources.openf1 = 'ok';
      } catch (err) {
        sources.openf1 = err instanceof OpenF1LockedError ? 'locked' : 'error';
        if (!(err instanceof OpenF1LockedError)) this.log.warn({ err: String(err) }, 'OpenF1 catalog failed');
      }
    }

    try {
      if (await this.archive.probe()) {
        sources.archive = 'ok';
        for (const m of await this.archive.meetings(year)) {
          for (const s of m.Sessions) {
            add(
              {
                id: String(s.Key),
                key: s.Key,
                year,
                meetingKey: m.Key,
                meetingName: m.Name,
                officialName: m.OfficialName,
                sessionName: s.Name,
                sessionType: s.Type,
                kind: sessionKind(s.Type, s.Name),
                circuitKey: m.Circuit?.Key,
                circuitName: m.Circuit?.ShortName,
                country: m.Country?.Name,
                countryCode: m.Country?.Code,
                location: m.Location,
                start: s.StartDate,
                end: s.EndDate,
                gmtOffset: s.GmtOffset,
                path: s.Path,
              },
              'f1-archive',
              'full',
            );
          }
        }
      }
    } catch (err) {
      sources.archive = 'error';
      this.log.warn({ err: String(err) }, 'F1 archive catalog failed');
    }

    let races: JolpicaRace[] = [];
    try {
      races = await this.jolpica.schedule(year);
    } catch (err) {
      sources.jolpica = 'error';
      this.log.warn({ err: String(err) }, 'Jolpica schedule failed');
    }

    // Group by meeting.
    const meetings = new Map<string, CatalogMeeting>();
    for (const e of entries.values()) {
      const key = e.meetingKey !== undefined ? `m${e.meetingKey}` : e.id;
      const m = meetings.get(key) ?? {
        key,
        year,
        name: (e.meetingKey !== undefined && meetingInfo.get(e.meetingKey)?.name) || e.meetingName,
        officialName: e.officialName,
        country: e.country,
        countryCode: e.countryCode,
        location: e.location,
        circuit: e.circuitName,
        start: e.start,
        sessions: [],
      };
      m.sessions.push(e);
      if (e.start && (!m.start || e.start < m.start)) m.start = e.start;
      meetings.set(key, m);
    }

    // Attach Jolpica rounds; races without a full-data session become lap-by-lap sessions.
    for (const race of races) {
      const t = raceStart(race);
      const round = Number(race.round);
      const match = [...meetings.values()].find((m) =>
        m.sessions.some(
          (s) => s.kind === 'race' && s.start && Math.abs(Date.parse(s.start) - t) < 36 * 3600_000,
        ),
      );
      if (match) {
        match.round = round;
        continue;
      }
      const id = jolpicaSessionId(year, round);
      const lapsAvailable = year >= FIRST_LAPS_YEAR && t + 6 * 3600_000 < now;
      const meeting: CatalogMeeting = {
        key: id,
        year,
        round,
        name: race.raceName,
        country: race.Circuit.Location.country,
        location: race.Circuit.Location.locality,
        circuit: race.Circuit.circuitName,
        start: new Date(t).toISOString(),
        sessions: [],
      };
      const prepared = entries.get(id);
      meeting.sessions.push(
        prepared ?? {
          id,
          year,
          round,
          meetingName: race.raceName,
          sessionName: 'Race',
          sessionType: 'Race',
          kind: 'race',
          circuitName: race.Circuit.circuitName,
          country: race.Circuit.Location.country,
          location: race.Circuit.Location.locality,
          start: new Date(t).toISOString(),
          sources: lapsAvailable ? ['jolpica'] : [],
          fidelity: 'laps',
          prepared: false,
          replayable: lapsAvailable,
        },
      );
      meetings.delete(id);
      meetings.set(`r${round}`, meeting);
    }

    const list = [...meetings.values()];
    for (const m of list) m.sessions.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
    list.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
    // Pre-season testing has no round; it keeps its date order.
    return { year, meetings: list, sources };
  }
}
