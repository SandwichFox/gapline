// Notification texts in English and German.

import { translateRc, translateRcReason, type Alert, type AlertKind } from '@gapline/core';

type Lang = 'en' | 'de';
type Text = (d: Alert['data']) => { title: string; body: string };

const PENALTY: Record<Lang, Record<string, string>> = {
  en: { driveThrough: 'Drive-through penalty', stopGo: 'Stop-and-go penalty' },
  de: { driveThrough: 'Durchfahrtsstrafe', stopGo: 'Stop-and-Go-Strafe' },
};
const penalty = (lang: Lang, p: Alert['data'][string] | undefined) => PENALTY[lang][String(p)] ?? String(p);

const TEXTS: Record<Lang, Record<AlertKind, Text>> = {
  en: {
    red: () => ({ title: 'Red flag', body: 'The session is stopped.' }),
    sc: () => ({ title: 'Safety car', body: 'Safety car deployed: a cheap pit stop for many.' }),
    vsc: () => ({ title: 'Virtual safety car', body: 'VSC deployed.' }),
    green: () => ({ title: 'Green flag', body: 'Racing resumes.' }),
    rain: () => ({ title: 'Rain', body: 'It has started to rain at the track.' }),
    start: (d) => ({ title: `${d.session} started`, body: 'The session is under way.' }),
    chequered: (d) => ({
      title: 'Chequered flag',
      body: d.top ? `${d.session}: ${d.top}.` : `${d.session} is over.`,
    }),
    penalty: (d) => ({
      title: `Penalty for ${d.tla}`,
      body: `${penalty('en', d.penalty)}${d.reason ? ` – ${d.reason}` : ''}`,
    }),
    investigation: (d) => ({ title: `Investigation: ${d.cars}`, body: String(d.message) }),
    pit: (d) => ({ title: `${d.tla} pits`, body: `Pit stop on lap ${d.lap}.` }),
    retired: (d) => ({ title: `${d.tla} is out`, body: 'Retired from the session.' }),
    undercut: (d) => ({
      title: `Undercut on for ${d.tla}`,
      body: `${d.gap} s behind ${d.rival}: a stop now gets ${d.tla} ahead by about ${d.margin} s.`,
    }),
  },
  de: {
    red: () => ({ title: 'Rote Flagge', body: 'Die Session ist unterbrochen.' }),
    sc: () => ({ title: 'Safety-Car', body: 'Safety-Car draußen: für viele ein günstiger Stopp.' }),
    vsc: () => ({ title: 'Virtuelles Safety-Car', body: 'VSC ausgerufen.' }),
    green: () => ({ title: 'Grüne Flagge', body: 'Es wird wieder gefahren.' }),
    rain: () => ({ title: 'Regen', body: 'An der Strecke hat es angefangen zu regnen.' }),
    start: (d) => ({ title: `${d.session} gestartet`, body: 'Die Session läuft.' }),
    chequered: (d) => ({
      title: 'Zielflagge',
      body: d.top ? `${d.session}: ${d.top}.` : `${d.session} ist vorbei.`,
    }),
    penalty: (d) => ({
      title: `Strafe für ${d.tla}`,
      body: `${penalty('de', d.penalty)}${d.reason ? ` – ${translateRcReason(String(d.reason))}` : ''}`,
    }),
    investigation: (d) => ({
      title: `Untersuchung: ${d.cars}`,
      body: translateRc(String(d.message)) ?? String(d.message),
    }),
    pit: (d) => ({ title: `${d.tla} an der Box`, body: `Boxenstopp in Runde ${d.lap}.` }),
    retired: (d) => ({ title: `${d.tla} ist raus`, body: 'Aus der Session ausgeschieden.' }),
    undercut: (d) => ({
      title: `Undercut möglich für ${d.tla}`,
      body: `${d.gap} s hinter ${d.rival}: Ein Stopp jetzt bringt ${d.tla} etwa ${d.margin} s nach vorn.`,
    }),
  },
};

export function alertText(alert: Alert, lang: Lang): { title: string; body: string } {
  return TEXTS[lang][alert.kind](alert.data);
}

export function testText(lang: Lang): { title: string; body: string } {
  return lang === 'de'
    ? { title: 'Gapline', body: 'Benachrichtigungen funktionieren.' }
    : { title: 'Gapline', body: 'Notifications are working.' };
}

const SESSION_DE: Record<string, string> = {
  'Practice 1': '1. Training',
  'Practice 2': '2. Training',
  'Practice 3': '3. Training',
  'Sprint Qualifying': 'Sprint-Qualifying',
  Sprint: 'Sprint',
  Qualifying: 'Qualifying',
  Race: 'Rennen',
};

/** "Qualifying in 15 min": a reminder before a session starts. */
export function reminderText(
  meeting: string,
  session: string,
  leadMin: number,
  lang: Lang,
): { title: string; body: string } {
  if (lang === 'de') {
    const name = SESSION_DE[session] ?? session;
    return {
      title: `${name} in ${leadMin} Min.`,
      body: `${meeting}: ${name} beginnt in ${leadMin} Minuten.`,
    };
  }
  return {
    title: `${session} in ${leadMin} min`,
    body: `${meeting}: ${session} starts in ${leadMin} minutes.`,
  };
}
