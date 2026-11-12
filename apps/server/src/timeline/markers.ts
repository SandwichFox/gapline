import {
  asList,
  chapters,
  excitement,
  keyMoments,
  parseUtc,
  sessionMessages,
  type F1State,
  type Markers,
} from '@gapline/core';

/** Markers for a whole session, from its final state. */
export function computeMarkers(head: F1State): Markers {
  const d = head.derived;
  const laps = new Map<number, number>();
  for (const s of asList(head.topics.SessionData?.Series)) {
    const t = parseUtc(s?.Utc);
    if (s?.Lap !== undefined && t !== undefined) laps.set(s.Lap, t);
  }
  for (const l of d.lapStarts) if (!laps.has(l.lap)) laps.set(l.lap, l.t);

  const notes: Markers['notes'] = [];
  for (const { m } of sessionMessages(head)) {
    const t = parseUtc(m.Utc);
    const text = m.Message ?? '';
    if (t === undefined) continue;
    const up = text.toUpperCase();
    if (m.Flag === 'RED') notes.push({ t, kind: 'red', text });
    else if (m.Flag === 'CHEQUERED') notes.push({ t, kind: 'chequered', text });
    else if (/\b(VSC|VIRTUAL SAFETY CAR) DEPLOYED\b/.test(up)) notes.push({ t, kind: 'vsc', text });
    else if (/\bSAFETY CAR DEPLOYED\b/.test(up)) notes.push({ t, kind: 'sc', text });
    else if (/\bPENALTY\b/.test(up) && !/NO FURTHER|NO PENALTY/.test(up))
      notes.push({ t, kind: 'penalty', text });
  }

  const lapList = [...laps.entries()].map(([lap, t]) => ({ lap, t })).sort((a, b) => a.lap - b.lap);
  const trackStatus = d.trackStatusLog.map(({ t, status }) => ({ t, status }));
  const moments = keyMoments(head);
  const end = Math.max(head.t, lapList.at(-1)?.t ?? 0);
  const start = d.sessionStatusLog[0]?.t ?? lapList[0]?.t ?? end;
  return {
    laps: lapList,
    trackStatus,
    sessionStatus: d.sessionStatusLog,
    notes: notes.sort((a, b) => a.t - b.t),
    moments,
    excitement: excitement(head, moments, lapList, { start, end }),
    chapters: chapters(head, moments, { laps: lapList, trackStatus, sessionStatus: d.sessionStatusLog }),
  };
}
