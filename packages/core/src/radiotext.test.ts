import { describe, expect, it } from 'vitest';
import {
  cleanTranscript,
  fixTranslation,
  forTranslation,
  matchName,
  radioNames,
  splitSentences,
} from './radiotext';

// Recognised and translated radio from the 2026 United States Grand Prix.

const NAMES = radioNames({
  '1': { FirstName: 'Lando', LastName: 'Norris', TeamName: 'McLaren' },
  '10': { FullName: 'Pierre GASLY', TeamName: 'Alpine' },
  '43': { FirstName: 'Franco', LastName: 'Colapinto', TeamName: 'Alpine' },
  '63': { FirstName: 'George', LastName: 'Russell', TeamName: 'Mercedes' },
  '55': { FirstName: 'Carlos', LastName: 'Sainz', TeamName: 'Williams' },
  '30': { FirstName: 'Liam', LastName: 'Lawson', TeamName: 'Racing Bulls' },
});

describe('radiotext', () => {
  it('collects the names of a session', () => {
    expect(NAMES).toEqual(
      expect.arrayContaining(['Lando', 'Norris', 'Pierre', 'Gasly', 'McLaren', 'Alpine']),
    );
    expect(NAMES).not.toContain('Racing');
  });

  it('recognises misheard names, but not ordinary words', () => {
    expect(matchName('Gaussley', NAMES)).toBe('Gasly');
    expect(matchName('Laddo', NAMES)).toBe('Lando');
    expect(matchName('Russel', NAMES)).toBe('Russell');
    for (const w of ['Nice', 'Great', 'Perfect', 'Should', 'Seems', 'Thank', 'Sorry', 'Rating'])
      expect(matchName(w, NAMES), w).toBeUndefined();
  });

  it('drops sound descriptions and fixes F1 terms and names', () => {
    expect(cleanTranscript('(clippers buzzing)')).toBe('');
    expect(cleanTranscript('[Music]')).toBe('');
    expect(
      cleanTranscript("Okay, I'll let the second time hand will be put the collision with Gaussley.", NAMES),
    ).toBe("Okay, I'll let the second time hand will be put the collision with Gasly.");
    expect(cleanTranscript('- Hey Franco, we need to box the car to retire.', NAMES)).toBe(
      'Hey Franco, we need to box the car to retire.',
    );
    expect(cleanTranscript("OK, Laddo, so the situation is we're currently p2.", NAMES)).toBe(
      "OK, Lando, so the situation is we're currently P2.",
    );
    expect(cleanTranscript('They switch to safety card if it does go.')).toBe(
      'They switch to safety car if it does go.',
    );
    expect(cleanTranscript('If there was a safe car, we would still take the medium.')).toBe(
      'If there was a safety car, we would still take the medium.',
    );
    expect(cleanTranscript('Struck 3, Struck 3. Press boost.')).toBe('Strat 3, Strat 3. Press boost.');
    expect(cleanTranscript('could be plant bees? plant bees doable?')).toBe(
      'could be Plan B? Plan B doable?',
    );
    expect(cleanTranscript('We see some issues with the edge of breaking.')).toBe(
      'We see some issues with the edge of braking.',
    );
    // "Breaking up" is about the radio.
    expect(cleanTranscript("You're breaking up.")).toBe("You're breaking up.");
  });

  it('translates sentence by sentence, in plain English', () => {
    expect(splitSentences('Copy mate, copy mate. Stay out, stay out!  Okay?')).toEqual([
      'Copy mate, copy mate.',
      'Stay out, stay out!',
      'Okay?',
    ]);
    expect(forTranslation('Copy mate, copy mate.')).toBe('Understood, understood.');
    expect(forTranslation('Copy that.')).toBe('Understood.');
    expect(forTranslation('I think that match passed into turn 12.')).toBe(
      'I think that match passed into corner 12.',
    );
    expect(forTranslation('Our best chance is just make the one-stop work.')).toBe(
      'Our best chance is just make the one-stop strategy work.',
    );
    expect(forTranslation('Push now, push.')).toBe('Full attack now, full attack.');
    expect(forTranslation('Strat 3, strat 3.')).toBe('Strat mode 3, Strat mode 3.');
    // Copying something else stays.
    expect(forTranslation('Can you copy the setup?')).toBe('Can you copy the setup?');
  });

  it('fixes literal translations of F1 terms', () => {
    expect(fixTranslation('Perfekt ausgeführte Rasse.')).toBe('Perfekt ausgeführte Rennen.');
    expect(fixTranslation('Wenn es einen Sicherheitswagen gäbe')).toBe('Wenn es einen Safety Car gäbe');
    expect(fixTranslation('Virtuelle Sicherheitsautos eingesetzt.')).toBe(
      'Virtuelles Safety Car eingesetzt.',
    );
    expect(fixTranslation('Gleisbegrenzungen bei Ecke 6')).toBe('Track Limits bei Kurve 6');
    expect(fixTranslation('Die Lücke zu Verstappen ist 1,5 Sekunden, die Lücke geht runter.')).toBe(
      'Der Abstand zu Verstappen ist 1,5 Sekunden, der Abstand geht runter.',
    );
    expect(fixTranslation('Wir müssen das Auto boxen, um in Rente zu gehen.')).toBe(
      'Wir müssen das Auto boxen, um aufzugeben.',
    );
    expect(fixTranslation('Kopieren Sie den Kumpel. Unterschnitt funktioniert.')).toBe(
      'Verstanden. Undercut funktioniert.',
    );
  });
});
