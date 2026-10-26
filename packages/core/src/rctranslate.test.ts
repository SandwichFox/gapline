import { describe, expect, it } from 'vitest';
import { translateRc, translateRcReason } from './rctranslate';

// Messages as race control sent them at the 2026 United States Grand Prix and in 2019.
const CASES: [string, string][] = [
  [
    'WAVED BLUE FLAG FOR CAR 11 (PER) TIMED AT 15:43:02',
    'Blaue Flagge geschwenkt für Auto 11 (PER) um 15:43:02',
  ],
  ['DOUBLE YELLOW IN TRACK SECTOR 6', 'Doppelt Gelb in Streckenabschnitt 6'],
  ['CLEAR IN TRACK SECTOR 12', 'Freigabe in Streckenabschnitt 12'],
  ['TRACK SURFACE SLIPPERY IN TRACK SECTOR 3', 'Rutschige Fahrbahn in Streckenabschnitt 3'],
  ['MARSHALS ON TRACK AT TURN 20', 'Streckenposten auf der Strecke in Kurve 20'],
  [
    'CAR 6 (HAD) TIME 1:39.874 DELETED - TRACK LIMITS AT TURN 9 LAP 12 15:45:42',
    'Auto 6 (HAD): Zeit 1:39.874 gestrichen – Track Limits in Kurve 9, Runde 12, 15:45:42',
  ],
  [
    'CAR 81 (PIA) TIME 1:33.101 DELETED - TRACK LIMITS AT TURN 19 (NEXT LAP)',
    'Auto 81 (PIA): Zeit 1:33.101 gestrichen – Track Limits in Kurve 19 (nächste Runde)',
  ],
  [
    'CAR 44 (HAM) LAP DELETED - TRACK LIMITS AT TURN 6 LAP 7 14:03:22 (PIT)',
    'Auto 44 (HAM): Runde gestrichen – Track Limits in Kurve 6, Runde 7, 14:03:22 (Box)',
  ],
  [
    'FIA STEWARDS: TURN 1 INCIDENT INVOLVING CARS 63 (RUS) AND 16 (LEC) UNDER INVESTIGATION - FORCING ANOTHER DRIVER OFF THE TRACK (15:12:09)',
    'FIA-Kommissare: Vorfall in Kurve 1 mit Autos 63 (RUS) und 16 (LEC) wird untersucht – Anderen Fahrer von der Strecke gedrängt (15:12:09)',
  ],
  [
    'FIA STEWARDS: Q1 INCIDENT INVOLVING CARS 31 (OCO), 81 (PIA), 63 (RUS), 12 (ANT) AND 43 (COL) NO FURTHER ACTION - FAILING TO FOLLOW RACE DIRECTORS INSTRUCTIONS - MAXIMUM DELTA TIME',
    'FIA-Kommissare: Vorfall in Q1 mit Autos 31 (OCO), 81 (PIA), 63 (RUS), 12 (ANT) und 43 (COL) bleibt ohne Folgen – Anweisungen des Rennleiters nicht befolgt – Maximale Delta-Zeit',
  ],
  [
    'INCIDENT INVOLVING CARS 41 (LIN) AND 55 (SAI) NOTED (14:51:30)',
    'Vorfall mit Autos 41 (LIN) und 55 (SAI) notiert (14:51:30)',
  ],
  [
    'FIA STEWARDS: INCIDENT INVOLVING CARS 41 (LIN) AND 55 (SAI) REVIEWED NO FURTHER INVESTIGATION (14:58:02)',
    'FIA-Kommissare: Vorfall mit Autos 41 (LIN) und 55 (SAI) wurde geprüft, keine weitere Untersuchung (14:58:02)',
  ],
  [
    'FIA STEWARDS: 5 SECOND TIME PENALTY FOR CAR 63 (RUS) - LEAVING THE TRACK AND GAINING AN ADVANTAGE (15:31:40)',
    'FIA-Kommissare: 5-Sekunden-Zeitstrafe für Auto 63 (RUS) – Strecke verlassen und Vorteil verschafft (15:31:40)',
  ],
  [
    'FIA STEWARDS: PENALTY SERVED - 10 SECOND TIME PENALTY FOR CAR 87 (BEA) - CAUSING A COLLISION (15:58:11)',
    'FIA-Kommissare: Strafe abgesessen – 10-Sekunden-Zeitstrafe für Auto 87 (BEA) – Verursachen einer Kollision (15:58:11)',
  ],
  [
    'FIA STEWARDS: DRIVE THROUGH PENALTY FOR CAR 1 (NOR) - SPEEDING IN THE PIT LANE',
    'FIA-Kommissare: Durchfahrtsstrafe für Auto 1 (NOR) – Zu schnell in der Boxengasse',
  ],
  [
    'BLACK AND WHITE FLAG FOR CAR 3 (VER) - DRIVING UNNECESSARILY SLOWLY',
    'Schwarz-weiße Flagge für Auto 3 (VER) – Unnötig langsames Fahren',
  ],
  ['FIRST CAR TO TAKE THE FLAG - CAR 63 (RUS)', 'Erstes Auto mit Zielflagge: Auto 63 (RUS)'],
  ['CAR 55 (SAI) STOPPED AT PIT ENTRY', 'Auto 55 (SAI) steht an der Boxeneinfahrt'],
  [
    'CAR 26 (KVY) OFF TRACK AND CONTINUED AT TURN 7',
    'Auto 26 (KVY) war neben der Strecke, weiter in Kurve 7',
  ],
  ['RISK OF RAIN FOR THE F1 RACE IS 10%', 'Regenrisiko für das F1-Rennen: 10 %'],
  ['RISK OF RAIN FOR F1 FREE PRACTICE 2 IS 0%', 'Regenrisiko für das F1-Training 2: 0 %'],
  ['OVERTAKE ENABLED', 'Overtake-Modus freigegeben'],
  ['GREEN LIGHT - PIT EXIT OPEN', 'Grünes Licht – Boxenausfahrt offen'],
  ['VSC ENDING', 'VSC endet'],
  ['CHEQUERED FLAG', 'Zielflagge'],
];

describe('translateRc', () => {
  it.each(CASES)('%s', (en, de) => expect(translateRc(en)).toBe(de));

  it('leaves unknown messages and unknown places in English', () => {
    expect(translateRc('PINK HEAD PADDING MATERIAL MUST BE USED')).toBeUndefined();
    expect(translateRc('HAIRPIN INCIDENT INVOLVING CAR 1 (NOR) NOTED')).toBeUndefined();
  });

  it('keeps unknown reasons in English inside a translated sentence', () => {
    expect(translateRcReason('CAUSING A COLLISION - SOMETHING NEW')).toBe(
      'Verursachen einer Kollision – SOMETHING NEW',
    );
  });
});
