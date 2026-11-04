import { describe, expect, it } from 'vitest';
import { csvCell, lapsCsv, toCsv, traceCsv } from './csv';

describe('csvCell', () => {
  it('quotes what needs it and leaves the rest alone', () => {
    expect(csvCell('Red Bull Racing')).toBe('Red Bull Racing');
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('Grand Prix de Mónaco')).toBe('Grand Prix de Mónaco');
  });

  it('writes numbers, flags and gaps', () => {
    expect(csvCell(-1.5)).toBe('-1.5');
    expect(csvCell(NaN)).toBe('');
    expect(csvCell(true)).toBe('1');
    expect(csvCell(false)).toBe('0');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(null)).toBe('');
  });

  it('keeps feed text from becoming a formula', () => {
    for (const text of ['=SUM(A1)', '+1', '-2+3', '@cmd', '\tx', '\rx'])
      expect(csvCell(text).replace(/"/g, '')).toBe(`'${text}`);
    // Numbers are numbers, however they start.
    expect(csvCell(-0.25)).toBe('-0.25');
  });
});

describe('toCsv', () => {
  it('joins rows with CRLF and ends with one', () => {
    expect(toCsv(['a', 'b'], [[1, 'x,y'], [2]])).toBe('a,b\r\n1,"x,y"\r\n2\r\n');
  });
});

describe('lapsCsv', () => {
  const drivers = [
    { num: '4', tla: 'NOR', name: 'Lando Norris', team: 'McLaren', color: 'FF8000', position: 1 },
    { num: '1', tla: 'VER', name: 'Max Verstappen', team: 'Red Bull Racing', color: '3671C6', position: 2 },
  ];
  const laps = {
    '1': [
      { lap: 1, t: 90_000, time: 91_234, sectors: [30_000, undefined, 31_000], position: 2, pitIn: true },
    ],
    '4': [
      {
        lap: 2,
        t: 180_000,
        time: 89_876,
        sectors: [29_500, 30_100, 30_276],
        position: 1,
        interval: '',
        compound: 'SOFT',
        tyreAge: 2,
      },
      { lap: 1, t: 90_000, time: 90_001, sectors: [], position: 1, gapToLeader: '', trackStatus: '4' },
    ],
    '81': [{ lap: 1, t: 1, sectors: [] }],
  };
  const lines = lapsCsv({ drivers, laps }).split('\r\n');

  it('has a header and one row per lap, in classification order and lap order', () => {
    expect(lines[0]).toBe(
      'driver,number,name,team,lap,lap_time_s,sector1_s,sector2_s,sector3_s,position,gap_to_leader,interval,compound,tyre_age,pit_in,pit_out,track_status',
    );
    expect(lines.slice(1, 5)).toEqual([
      'NOR,4,Lando Norris,McLaren,1,90.001,,,,1,,,,,,,4',
      'NOR,4,Lando Norris,McLaren,2,89.876,29.500,30.100,30.276,1,,,SOFT,2,,,',
      'VER,1,Max Verstappen,Red Bull Racing,1,91.234,30.000,,31.000,2,,,,,1,,',
      ',81,,,1,,,,,,,,,,,,',
    ]);
    expect(lines[5]).toBe('');
  });
});

describe('traceCsv', () => {
  it('writes the samples of a lap', () => {
    const csv = traceCsv('VER', 12, {
      points: [
        {
          t: 0,
          d: 0,
          speed: 301.6,
          throttle: 100,
          brake: 0,
          gear: 8,
          rpm: 11_804.2,
          drs: 12,
          x: -120,
          y: 4050,
          z: 31,
        },
        { t: 250, d: 21.84, speed: 305, throttle: 99.6, brake: 0, gear: 8, rpm: 11_900, drs: 12 },
      ],
    });
    expect(csv.split('\r\n')).toEqual([
      'driver,lap,time_s,distance_m,speed_kmh,throttle_pct,brake,gear,rpm,drs,x,y,z',
      'VER,12,0.000,0,302,100,0,8,11804,12,-120,4050,31',
      'VER,12,0.250,21.8,305,100,0,8,11900,12,,,',
      '',
    ]);
  });
});
