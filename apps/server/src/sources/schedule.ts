// The season's timetable from Jolpica, in the shape the API and the reminders use.

import type { ScheduleRound, ScheduleSession } from '@gapline/core';
import { CIRCUIT_TIME_ZONES, circuitOutline, circuitPath, geoCircuitAt } from '../geo/outline';
import type { UpcomingSession } from '../push/reminders';
import type { Jolpica, JolpicaRace, JolpicaSession } from './jolpica';

const at = (s?: JolpicaSession) => (s ? `${s.date}T${s.time ?? '12:00:00Z'}` : undefined);

export function scheduleRound(r: JolpicaRace): ScheduleRound {
  const sessions: ScheduleSession[] = [];
  const add = (name: string, kind: ScheduleSession['kind'], s?: JolpicaSession) => {
    const start = at(s);
    if (start) sessions.push({ name, kind, start });
  };
  add('Practice 1', 'practice', r.FirstPractice);
  add('Practice 2', 'practice', r.SecondPractice);
  add('Practice 3', 'practice', r.ThirdPractice);
  add('Sprint Qualifying', 'sprint-qualifying', r.SprintQualifying ?? r.SprintShootout);
  add('Sprint', 'sprint', r.Sprint);
  add('Qualifying', 'qualifying', r.Qualifying);
  add('Race', 'race', { date: r.date, time: r.time });
  sessions.sort((a, b) => a.start.localeCompare(b.start));
  const lat = Number(r.Circuit.Location.lat) || undefined;
  const lon = Number(r.Circuit.Location.long) || undefined;
  const geo = geoCircuitAt(lat, lon);
  return {
    round: Number(r.round),
    name: r.raceName,
    circuit: r.Circuit.circuitName,
    locality: r.Circuit.Location.locality,
    country: r.Circuit.Location.country,
    lat,
    lon,
    timeZone: geo ? CIRCUIT_TIME_ZONES[geo.id] : undefined,
    outline: geo ? circuitOutline(geo) : undefined,
    path: geo ? circuitPath(geo) : undefined,
    sessions,
  };
}

/** The sessions of this season (and next season's, late in the year) that haven't started. */
export async function upcomingSessions(jolpica: Jolpica, now = Date.now()): Promise<UpcomingSession[]> {
  const year = new Date(now).getUTCFullYear();
  const years = new Date(now).getUTCMonth() >= 10 ? [year, year + 1] : [year];
  const out: UpcomingSession[] = [];
  for (const y of years) {
    const races = await jolpica.schedule(y).catch((err: unknown) => {
      // Next season's calendar may not be published yet.
      if (y === year) throw err;
      return [];
    });
    for (const r of races.map(scheduleRound))
      for (const s of r.sessions)
        if (Date.parse(s.start) > now) out.push({ ...s, key: `${y}-${r.round}-${s.name}`, meeting: r.name });
  }
  return out;
}
