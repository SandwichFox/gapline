// German translations of race control messages. Race control writes in a small, fixed set of
// phrasings, so templates cover nearly all of them; car numbers, lap times and clock times are kept.
// Messages no template knows stay in English (translateRc returns undefined).

const CARS = String.raw`CARS? \d+ \(\w+\)(?:(?:,| AND) \d+ \(\w+\))*`;
const CLOCK = String.raw`(?: \((\d{1,2}:\d{2}:\d{2})\))?`;

const REASONS: Record<string, string> = {
  'LEAVING THE TRACK AND GAINING AN ADVANTAGE': 'Strecke verlassen und Vorteil verschafft',
  'CAUSING A COLLISION': 'Verursachen einer Kollision',
  'FORCING ANOTHER DRIVER OFF THE TRACK': 'Anderen Fahrer von der Strecke gedrängt',
  'FAILING TO FOLLOW RACE DIRECTORS INSTRUCTIONS': 'Anweisungen des Rennleiters nicht befolgt',
  'FAILING TO FOLLOW RACE DIRECTOR INSTRUCTIONS': 'Anweisungen des Rennleiters nicht befolgt',
  'MAXIMUM DELTA TIME': 'Maximale Delta-Zeit',
  'TRACK LIMITS': 'Track Limits',
  'DRIVING UNNECESSARILY SLOWLY': 'Unnötig langsames Fahren',
  IMPEDING: 'Behindern',
  'ALLEGED IMPEDING': 'Mutmaßliches Behindern',
  'UNSAFE RELEASE': 'Unsichere Freigabe aus der Box',
  'SPEEDING IN THE PIT LANE': 'Zu schnell in der Boxengasse',
  'PIT LANE SPEEDING': 'Zu schnell in der Boxengasse',
  'PIT LANE INFRINGEMENT': 'Verstoß in der Boxengasse',
  'PIT ENTRY INFRINGEMENT': 'Verstoß an der Boxeneinfahrt',
  'PIT EXIT INFRINGEMENT': 'Verstoß an der Boxenausfahrt',
  'CROSSING THE LINE AT PIT EXIT': 'Linie an der Boxenausfahrt überfahren',
  'CROSSING THE PIT EXIT LINE': 'Linie an der Boxenausfahrt überfahren',
  'ERRATIC DRIVING': 'Unberechenbares Fahren',
  'MOVING UNDER BRAKING': 'Richtungswechsel beim Bremsen',
  'MORE THAN ONE CHANGE OF DIRECTION': 'Mehr als ein Richtungswechsel',
  'OVERTAKING UNDER SAFETY CAR': 'Überholen unter Safety-Car',
  'OVERTAKING UNDER VSC': 'Überholen unter VSC',
  'OVERTAKING UNDER YELLOW FLAGS': 'Überholen unter Gelb',
  'FAILING TO SLOW FOR YELLOW FLAGS': 'Unter Gelb nicht verlangsamt',
  'FAILING TO SLOW UNDER YELLOW FLAGS': 'Unter Gelb nicht verlangsamt',
  'FALSE START': 'Frühstart',
  'JUMP START': 'Frühstart',
  'SAFETY CAR INFRINGEMENT': 'Verstoß unter Safety-Car',
  'VSC INFRINGEMENT': 'Verstoß unter VSC',
  'RED FLAG INFRINGEMENT': 'Verstoß unter Roter Flagge',
  DAMAGE: 'Beschädigung',
  'UNSAFE CONDITION': 'Unsicherer Zustand',
  'TECHNICAL INFRINGEMENT': 'Technischer Verstoß',
};

/** The reason after a decision or incident, e.g. "CAUSING A COLLISION"; unknown parts stay English. */
export function translateRcReason(reason: string): string {
  return reason
    .split(' - ')
    .map((part) => REASONS[part.trim()] ?? part.trim())
    .join(' – ');
}

const cars = (s: string) =>
  s
    .replace(/^CARS /, 'Autos ')
    .replace(/^CAR /, 'Auto ')
    .replace(/ AND /g, ' und ');
const clock = (c: string | undefined) => (c ? ` (${c})` : '');
const because = (r: string | undefined) => (r ? ` – ${translateRcReason(r)}` : '');

const SECTOR_FLAGS: Record<string, string> = {
  'DOUBLE YELLOW': 'Doppelt Gelb',
  YELLOW: 'Gelb',
  CLEAR: 'Freigabe',
  GREEN: 'Grün',
};

const INCIDENT_STATE: Record<string, string> = {
  NOTED: 'notiert',
  'UNDER INVESTIGATION': 'wird untersucht',
  'WILL BE INVESTIGATED AFTER THE SESSION': 'wird nach der Session untersucht',
  'WILL BE INVESTIGATED AFTER THE RACE': 'wird nach dem Rennen untersucht',
  'REVIEWED NO FURTHER INVESTIGATION': 'wurde geprüft, keine weitere Untersuchung',
  'NO FURTHER INVESTIGATION': 'wird nicht weiter untersucht',
  'NO FURTHER ACTION': 'bleibt ohne Folgen',
};

/** Where an incident happened: "TURN 4 ", "Q2 ", "LAP 1 ", "PIT LANE ", or nothing. */
function where(loc: string): string | undefined {
  const l = loc.trim();
  if (!l) return '';
  let m = /^TURN (\d+)$/.exec(l);
  if (m) return ` in Kurve ${m[1]}`;
  m = /^(S?Q\d)$/.exec(l);
  if (m) return ` in ${m[1]}`;
  m = /^LAP (\d+)$/.exec(l);
  if (m) return ` in Runde ${m[1]}`;
  if (l === 'PIT LANE') return ' in der Boxengasse';
  if (l === 'PIT EXIT') return ' an der Boxenausfahrt';
  if (l === 'PIT ENTRY') return ' an der Boxeneinfahrt';
  if (l === 'START') return ' beim Start';
  return undefined;
}

const SESSIONS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^THIS SESSION$/, () => 'diese Session'],
  [/^THE F1 RACE$/, () => 'das F1-Rennen'],
  [/^(?:THE )?F1 SPRINT QUALIFYING$/, () => 'das F1-Sprint-Qualifying'],
  [/^(?:THE )?F1 SPRINT$/, () => 'den F1-Sprint'],
  [/^(?:THE )?F1 QUALIFYING$/, () => 'das F1-Qualifying'],
  [/^(?:THE )?F1 FREE PRACTICE (\d)$/, (m) => `das F1-Training ${m[1]}`],
];

type Rule = [RegExp, (m: RegExpExecArray) => string | undefined];

const RULES: Rule[] = [
  [
    /^WAVED BLUE FLAG FOR (CAR \d+ \(\w+\)) TIMED AT (\S+)$/,
    (m) => `Blaue Flagge geschwenkt für ${cars(m[1]!)} um ${m[2]}`,
  ],
  [/^BLUE FLAG FOR (CAR \d+ \(\w+\))$/, (m) => `Blaue Flagge für ${cars(m[1]!)}`],
  [
    /^(DOUBLE YELLOW|YELLOW|CLEAR|GREEN) IN TRACK SECTOR (\d+)$/,
    (m) => `${SECTOR_FLAGS[m[1]!]} in Streckenabschnitt ${m[2]}`,
  ],
  [
    /^TRACK SURFACE SLIPPERY IN TRACK SECTOR (\d+)$/,
    (m) => `Rutschige Fahrbahn in Streckenabschnitt ${m[1]}`,
  ],
  [/^MARSHALS ON TRACK AT TURN (\d+)$/, (m) => `Streckenposten auf der Strecke in Kurve ${m[1]}`],
  [
    new RegExp(
      String.raw`^(CAR \d+ \(\w+\)) (?:TIME (\S+)|LAP) DELETED - TRACK LIMITS AT TURN (\d+)(?: LAP (\d+) (\S+))?(?: \((NEXT LAP PIT|NEXT LAP|PIT)\))?$`,
    ),
    (m) => {
      const what = m[2] ? `Zeit ${m[2]} gestrichen` : 'Runde gestrichen';
      const lap = m[4] ? `, Runde ${m[4]}, ${m[5]}` : '';
      const note = { 'NEXT LAP PIT': ' (nächste Runde, Box)', 'NEXT LAP': ' (nächste Runde)', PIT: ' (Box)' }[
        m[6] ?? ''
      ];
      return `${cars(m[1]!)}: ${what} – Track Limits in Kurve ${m[3]}${lap}${note ?? ''}`;
    },
  ],
  [
    new RegExp(
      String.raw`^(FIA STEWARDS: )?(.*?)INCIDENT INVOLVING (${CARS}) (${Object.keys(INCIDENT_STATE).join('|')})(?: - (.+?))?${CLOCK}$`,
    ),
    (m) => {
      const loc = where(m[2]!);
      if (loc === undefined) return undefined;
      const who = m[1] ? 'FIA-Kommissare: ' : '';
      return `${who}Vorfall${loc} mit ${cars(m[3]!)} ${INCIDENT_STATE[m[4]!]}${because(m[5])}${clock(m[6])}`;
    },
  ],
  [
    new RegExp(
      String.raw`^(FIA STEWARDS: )?(PENALTY SERVED - )?(?:(\d+) SECOND (TIME|STOP AND GO|STOP\/GO) PENALTY|(DRIVE THROUGH) PENALTY) FOR (CAR \d+ \(\w+\))(?: - (.+?))?${CLOCK}$`,
    ),
    (m) => {
      const kind = m[5]
        ? 'Durchfahrtsstrafe'
        : m[4] === 'TIME'
          ? `${m[3]}-Sekunden-Zeitstrafe`
          : `${m[3]}-Sekunden-Stop-and-Go-Strafe`;
      const who = m[1] ? 'FIA-Kommissare: ' : '';
      const served = m[2] ? 'Strafe abgesessen – ' : '';
      return `${who}${served}${kind} für ${cars(m[6]!)}${because(m[7])}${clock(m[8])}`;
    },
  ],
  [
    new RegExp(String.raw`^(FIA STEWARDS: )?REPRIMAND FOR (CAR \d+ \(\w+\))(?: - (.+?))?${CLOCK}$`),
    (m) => `${m[1] ? 'FIA-Kommissare: ' : ''}Verwarnung für ${cars(m[2]!)}${because(m[3])}${clock(m[4])}`,
  ],
  [
    new RegExp(String.raw`^BLACK AND (WHITE|ORANGE) FLAG FOR (CAR \d+ \(\w+\))(?: - (.+?))?${CLOCK}$`),
    (m) =>
      `${m[1] === 'WHITE' ? 'Schwarz-weiße' : 'Schwarz-orange'} Flagge für ${cars(m[2]!)}${because(m[3])}${clock(m[4])}`,
  ],
  [/^FIRST CAR TO TAKE THE FLAG - (CAR \d+ \(\w+\))$/, (m) => `Erstes Auto mit Zielflagge: ${cars(m[1]!)}`],
  [/^(CAR \d+ \(\w+\)) STOPPED AT TURN (\d+)$/, (m) => `${cars(m[1]!)} steht in Kurve ${m[2]}`],
  [
    /^(CAR \d+ \(\w+\)) STOPPED AT PIT (ENTRY|EXIT)$/,
    (m) => `${cars(m[1]!)} steht an der Boxen${m[2] === 'ENTRY' ? 'einfahrt' : 'ausfahrt'}`,
  ],
  [/^(CAR \d+ \(\w+\)) STOPPED ON TRACK$/, (m) => `${cars(m[1]!)} steht auf der Strecke`],
  [
    /^(CAR \d+ \(\w+\)) (OFF TRACK|SPUN) AND CONTINUED AT TURN (\d+)$/,
    (m) =>
      `${cars(m[1]!)} ${m[2] === 'SPUN' ? 'hat sich gedreht' : 'war neben der Strecke'}, weiter in Kurve ${m[3]}`,
  ],
  [
    /^RISK OF RAIN FOR (.+) IS (\d+)%$/,
    (m) => {
      for (const [re, de] of SESSIONS) {
        const s = re.exec(m[1]!);
        if (s) return `Regenrisiko für ${de(s)}: ${m[2]} %`;
      }
      return undefined;
    },
  ],
];

const FIXED: Record<string, string> = {
  'SAFETY CAR DEPLOYED': 'Safety-Car draußen',
  'SAFETY CAR IN THIS LAP': 'Safety-Car kommt in dieser Runde herein',
  'SAFETY CAR ENDING': 'Safety-Car-Phase endet',
  'SAFETY CAR THROUGH THE PIT LANE': 'Safety-Car fährt durch die Boxengasse',
  'VSC DEPLOYED': 'VSC ausgerufen',
  'VSC ENDING': 'VSC endet',
  'VIRTUAL SAFETY CAR DEPLOYED': 'Virtuelles Safety-Car ausgerufen',
  'VIRTUAL SAFETY CAR ENDING': 'Virtuelles Safety-Car endet',
  'LAPPED CARS MAY NOW OVERTAKE': 'Überrundete Autos dürfen jetzt überholen',
  'LAPPED CARS WILL NOT BE ALLOWED TO OVERTAKE': 'Überrundete Autos dürfen nicht überholen',
  'DRS ENABLED': 'DRS freigegeben',
  'DRS DISABLED': 'DRS gesperrt',
  'OVERTAKE ENABLED': 'Overtake-Modus freigegeben',
  'OVERTAKE DISABLED': 'Overtake-Modus gesperrt',
  'PIT EXIT OPEN': 'Boxenausfahrt offen',
  'PIT EXIT CLOSED': 'Boxenausfahrt geschlossen',
  'PIT ENTRY CLOSED': 'Boxeneinfahrt geschlossen',
  'PIT ENTRY OPEN': 'Boxeneinfahrt offen',
  'GREEN LIGHT - PIT EXIT OPEN': 'Grünes Licht – Boxenausfahrt offen',
  'RED LIGHT - PIT EXIT CLOSED': 'Rotes Licht – Boxenausfahrt geschlossen',
  'RACE START': 'Rennstart',
  'CHEQUERED FLAG': 'Zielflagge',
  'TRACK CLEAR': 'Strecke frei',
  'RED FLAG': 'Rote Flagge',
  'SESSION SUSPENDED': 'Session unterbrochen',
  'SESSION WILL RESUME': 'Die Session wird fortgesetzt',
  'MEDICAL CAR DEPLOYED': 'Medical Car im Einsatz',
  'ALL PASS HOLDERS MAY ACCESS THE PIT LANE': 'Alle Pass-Inhaber dürfen in die Boxengasse',
  'DOUBLE YELLOW': 'Doppelt Gelb',
  YELLOW: 'Gelb',
};

/** German text of a race control message, or undefined when no template knows it. */
export function translateRc(message: string): string | undefined {
  const m = message.trim();
  const fixed = FIXED[m];
  if (fixed) return fixed;
  for (const [re, de] of RULES) {
    const match = re.exec(m);
    if (match) return de(match);
  }
  return undefined;
}
