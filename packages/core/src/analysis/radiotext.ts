// Tidying machine transcripts of team radio. Speech recognition writes sound descriptions,
// misspells drivers' names and mishears F1 terms; a general translation model drops sentences
// from longer input and translates racing jargon literally ("Rasse", "Kopieren Sie"). The rules
// come from listening to real radio (2026 United States Grand Prix).

import type { Driver } from '../state/types';

// Words of team names that are ordinary words too.
const GENERIC = new Set(['Racing', 'Bulls', 'Team', 'Scuderia']);

/** Names worth recognising in a session's radio: drivers' first and last names and team names. */
export function radioNames(drivers: Record<string, Driver> | undefined): string[] {
  const names = new Set<string>();
  const title = (w: string) => (w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w);
  for (const d of Object.values(drivers ?? {})) {
    const [first, ...rest] = (d.FullName ?? '').split(' ');
    for (const n of [d.FirstName ?? first, d.LastName ?? rest.join(' ')]) if (n) names.add(title(n));
    for (const w of (d.TeamName ?? '').split(' ')) if (w.length >= 4 && !GENERIC.has(w)) names.add(w);
  }
  return [...names];
}

/** A rough sound-alike key: the first letter, then the consonants with similar sounds merged. */
function skeleton(word: string): string {
  const s = word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/ck|q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/x/g, 'ks');
  const rest = s
    .slice(1)
    .replace(/[aeiouyhw]/g, '')
    .replace(/(.)\1+/g, '$1');
  return (s[0] ?? '') + rest;
}

function similarity(a: string, b: string): number {
  a = a.toLowerCase();
  b = b.toLowerCase();
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return 1 - d[b.length]! / Math.max(a.length, b.length, 1);
}

/**
 * The name a misheard word stands for: one that sounds alike and is spelled similarly
 * ("Gaussley" → Gasly), or a longer one that is a letter away ("Laddo" → Lando).
 */
export function matchName(word: string, names: readonly string[]): string | undefined {
  if (word.length < 4 || names.includes(word)) return undefined;
  const key = skeleton(word);
  let best: { name: string; sim: number } | undefined;
  for (const name of names) {
    if (name.includes(' ') || name[0]!.toLowerCase() !== word[0]!.toLowerCase()) continue;
    const sim = similarity(word, name);
    const alike = skeleton(name) === key ? sim >= 0.5 : word.length >= 5 && name.length >= 5 && sim >= 0.8;
    if (alike && (!best || sim > best.sim)) best = { name, sim };
  }
  return best?.name;
}

const keepCase = (to: string) => (m: string) => (/^[A-Z]/.test(m) ? to[0]!.toUpperCase() + to.slice(1) : to);

// Mishearings of F1 terms, fixed in the transcript.
const TERMS: [RegExp, string | ((m: string, ...g: string[]) => string)][] = [
  [/\bsafe(?:ty)? car[dt]?\b/gi, keepCase('safety car')],
  [/\bsafety cut\b/gi, keepCase('safety car')],
  [/\bp(\d{1,2})\b/g, 'P$1'],
  [/\bplant? (?:bees?|b'?s)\b/gi, 'Plan B'],
  [/\bstru(?:ck|t) (\d+)\b/gi, 'Strat $1'],
  [/\b(under|on|of|into|the) breaking\b/gi, '$1 braking'],
];

/**
 * Drops sound descriptions ("(engine revving)", "[BLANK_AUDIO]"), fixes F1 terms and names that
 * sound like a driver or team of the session. Returns '' when nothing was said.
 */
export function cleanTranscript(raw: string, names: readonly string[] = []): string {
  let s = raw
    .replace(/\([^)]*\)|\[[^\]]*\]|\*[^*]*\*|♪/g, ' ')
    .replace(/(^|\s)-\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[a-z]/i.test(s)) return '';
  for (const [re, to] of TERMS) s = s.replace(re, to as string);
  // Capitalised words: speech recognition capitalises the names it hears.
  s = s.replace(/\b[A-Z][a-z]+\b/g, (w) => matchName(w, names) ?? w);
  return s;
}

/** Sentences, to translate one at a time. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Racing jargon in plain English, so the translation model gets it right; terms German
// commentary uses as they are (Flatspot, Outlap, Boost) capitalised, so the model leaves them be.
const COMPOUND = 'soft|medium|hard|inter(?:mediate)?|wet';
const PLAIN: [RegExp, string | ((m: string, ...g: string[]) => string)][] = [
  [/\bcopy(?: that| mate)?\b(?=,|[.!]|$)/gi, keepCase('understood')],
  [/\bturn (\d+)\b/gi, 'corner $1'],
  // "the hards", "a soft one": tyres, not hardness ("die Härte") or softness.
  [
    new RegExp(`\\b(${COMPOUND}) (ones?)\\b`, 'gi'),
    (_m: string, c: string, one: string) => `${c.toLowerCase()} ${one.endsWith('s') ? 'tyres' : 'tyre'}`,
  ],
  [
    new RegExp(
      `\\b(the|a|an|on|new|used|fresh|old|another|of|scrubbed) (${COMPOUND})(s?)\\b(?! ?(?:tyres?|tires?|compound|set))`,
      'gi',
    ),
    (_m: string, pre: string, c: string, pl: string) => `${pre} ${c.toLowerCase()} ${pl ? 'tyres' : 'tyre'}`,
  ],
  // Boxing is a sport; a box call is a pit stop. "Box, box" the model keeps as it is.
  [/\bbox(?:,)? (this|next|the next) lap\b/gi, 'make a pit stop in $1 lap'],
  [/\bbox now\b/gi, 'make a pit stop now'],
  [
    /\b(should|need to|have to|going to|gonna|will|we'll|let's|want to) box\b(?!,? box)/gi,
    '$1 make a pit stop',
  ],
  [
    /\b(?:a |the )?(one|two|three)[- ]stop(?: strategy)?\b/gi,
    (_m: string, n: string) =>
      `a strategy with ${n.toLowerCase()} pit ${n.toLowerCase() === 'one' ? 'stop' : 'stops'}`,
  ],
  [/\b(\d+)[- ]?seconds?(?: time)? penalty\b/gi, '$1-second time penalty'],
  [/\bflat[- ]?spot(s?)(?:ted)?\b/gi, 'Flatspot$1'],
  // With an article the model keeps "Outlap" as it is; without one it guesses at a word.
  [
    /\b((?:the|an?|this|that|his|your|our|my) )?out[- ]?lap(?:ped)?\b/gi,
    (_m: string, article?: string) => `${article ?? 'the '}Outlap`,
  ],
  [/\bin-?lap\b/gi, 'Inlap'],
  [/\bboost\b/gi, 'Boost'],
  [/(^|[.!?,]\s*)(push)\b/gi, (_m: string, pre: string, w: string) => pre + keepCase('full attack')(w)],
  [/\bstrat(?: mode)? (\d+)\b/gi, 'Strat mode $1'],
];

// Radio is between people who say "du" to each other: led in by "Mate", the model says it too.
// Not where a sentence already calls someone by name ("George, …"): the model would drop the name.
const LEAD = 'Mate, ';
const MATE = /\b(?:mate|pal|buddy|man|friend)\b/i;
const CALLS_SOMEONE =
  /^(?!(?:Okay|Ok|OK|Yeah|Yes|No|Well|So|Right|Alright|Copy|Hey|Ah|Oh|Mate|Guys|Good|Nice|Great)\b)[A-Z][\w']*,/;

/** The sentence as the translation model should see it. */
export function forTranslation(sentence: string): string {
  let s = sentence;
  for (const [re, to] of PLAIN) s = s.replace(re, to as string);
  return CALLS_SOMEONE.test(sentence) ? s : LEAD + s;
}

/**
 * A sentence back from the translation model (`en`: what went in), without the lead-in, which the
 * model may also put at the end ("Gut gemacht, Kumpel"), or a dialogue dash.
 */
export function fromTranslation(de: string, en = ''): string {
  let s = de.replace(/^\s*-\s*/, '').replace(/^(?:Kumpel|Mate|Mann|Freund|Kamerad)\b\s*,?\s*/, '');
  if (!MATE.test(en.replace(LEAD, ''))) s = s.replace(/,? (?:Kumpel|Mate)\b(?=[,.!?]|$)/g, '');
  s = s.replace(/^\s*-\s*/, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Literal translations of F1 terms, fixed in the German.
const DE_TERMS: [RegExp, string | ((m: string, ...g: string[]) => string)][] = [
  [/\b[Vv]irtuelle[ns]? Sicherheits(?:karte|wagen|auto|fahrzeug)[ens]*\b/g, 'Virtuelles Safety Car'],
  [/\bSicherheits(?:karte|wagen|auto|fahrzeug)[ens]*\b/g, 'Safety Car'],
  [/\bum in (?:die )?Rente zu (?:gehen|ziehen)\b/g, 'um aufzugeben'],
  [/\bin (?:die )?Rente (?:zu )?gehen\b/g, 'aufgeben'],
  [/\bzum Ruhestand\b/g, 'zum Aufgeben'],
  [/\bin den Ruhestand (?:bringen|gehen)\b/g, 'abstellen'],
  [/\bRassen?\b/g, 'Rennen'],
  [/\bSchoß\b/g, 'Runde'],
  [/\bEcke (\d+)/g, 'Kurve $1'],
  [/\bEcken (\d+)/g, 'Kurven $1'],
  [/\b[Vv]ordere[nrms]? Flügel(?:aktualisierung|anpassung|einstellung)?/g, 'Frontflügel'],
  [/\b(Flügel)(?:aktualisierung|anpassung)\b/g, '$1verstellung'],
  [/\beine Boxenstopp\b/g, 'einen Boxenstopp'],
  [/\b(?:Gleis|Spur)begrenzung(?:en)?\b/g, 'Track Limits'],
  [/\b([Dd])ie Lücke\b/g, (_m, d: string) => `${d}er Abstand`],
  [/\bLücke\b/g, 'Abstand'],
  [/\bUnterschnitt\b/g, 'Undercut'],
  [/\bÜberschnitt\b/g, 'Overcut'],
  [/\bÜberholen[ -]Modus\b/g, 'Overtake-Modus'],
  [/\bKopieren Sie(?: das| den Kumpel)?\b/g, 'Verstanden'],
  [/\b([Ww])eiter schieben\b/g, '$1eiter pushen'],
  [/\bVoller Angriff\b/g, 'Volle Attacke'],
  [/\bvoller Angriff\b/g, 'volle Attacke'],
];

/** Fixes F1 terms a general translation model translates literally. */
export function fixTranslation(de: string): string {
  let s = de;
  for (const [re, to] of DE_TERMS) s = s.replace(re, to as string);
  return s;
}
