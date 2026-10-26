// Notification texts in English and German.

import type { Alert, AlertKind } from '@f1dash/core';

type Lang = 'en' | 'de';
type Text = (d: Alert['data']) => { title: string; body: string };

const TEXTS: Record<Lang, Record<AlertKind, Text>> = {
  en: {
    red: () => ({ title: 'Red flag', body: 'The session is stopped.' }),
    sc: () => ({ title: 'Safety car', body: 'Safety car deployed: a cheap pit stop for many.' }),
    vsc: () => ({ title: 'Virtual safety car', body: 'VSC deployed.' }),
    green: () => ({ title: 'Green flag', body: 'Racing resumes.' }),
    start: (d) => ({ title: `${d.session} started`, body: 'The session is under way.' }),
    chequered: (d) => ({ title: 'Chequered flag', body: `${d.session} is over.` }),
    penalty: (d) => ({
      title: `Penalty for ${d.tla}`,
      body: `${d.penalty}${d.reason ? ` – ${d.reason}` : ''}`,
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
    start: (d) => ({ title: `${d.session} gestartet`, body: 'Die Session läuft.' }),
    chequered: (d) => ({ title: 'Zielflagge', body: `${d.session} ist vorbei.` }),
    penalty: (d) => ({
      title: `Strafe für ${d.tla}`,
      body: `${d.penalty}${d.reason ? ` – ${d.reason}` : ''}`,
    }),
    investigation: (d) => ({ title: `Untersuchung: ${d.cars}`, body: String(d.message) }),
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
    ? { title: 'F1 Dash', body: 'Benachrichtigungen funktionieren.' }
    : { title: 'F1 Dash', body: 'Notifications are working.' };
}
