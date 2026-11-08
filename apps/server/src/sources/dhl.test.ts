import { describe, expect, it } from 'vitest';
import { parseAwardPage, parseEvent } from './dhl';

const section = (id: string, element: number) =>
  `<section class="sec f1-award-element" id="${id}" data-url="/api/f1-award-element-data/${element}" data-type="pit_stop" data-statistic="event_info" data-visible="x">`;
const option = (element: number, event: number) =>
  `<input type="radio" id="f1-award-form-${element}_${event}" name="f1-award-form-${element}" value="${event}" />`;

describe('DHL award pages', () => {
  it('finds each season’s race-by-race element and its events', () => {
    const html = [
      section('element_event', 7588),
      option(7588, 1086),
      option(7588, 1087),
      `<section id="element_overview" data-url="/api/f1-award-element-data/7589" data-type="pit_stop" data-statistic="season_overview">`,
      section('element_event2024', 7591),
      option(7591, 1016),
      option(7591, 1016),
      `<section id="element_lap" data-url="/api/f1-award-element-data/9" data-type="fastest_lap" data-statistic="event_info">`,
    ].join('\n');
    expect(parseAwardPage(html)).toEqual([
      { element: 7588, year: undefined, events: [1086, 1087] },
      { element: 7591, year: 2024, events: [1016] },
    ]);
  });

  it('reads an event’s stops, day and video', () => {
    const row = (team: string, driver: string, time: string, lap: string) =>
      `<tr><td><strong>1</strong></td><td>${team}</td><td>${driver}</td><td>${time}</td><td>${lap}</td><td><strong>25</strong></td></tr>`;
    const event = parseEvent({
      data: {
        chart: [
          { lastName: 'Albon', duration: 2.11, startTime: { date: '2026-11-01 14:29:31.000000' } },
          { lastName: 'Lawson', duration: 2.2, irregular: true },
        ],
      },
      htmlList: {
        header: '<h1 class="headline"> FORMULA 1 GRAN PREMIO DE LA CIUDAD DE MÉXICO 2026 </h1>',
        table: `<table><tr><th>Pos.</th><th>Team</th><th>Driver</th><th>Time (sec)</th><th>Lap</th><th>Points</th></tr>
          ${row('Racing Bulls', 'Lawson', '2.20', '42')}
          ${row('Williams', 'Albon', '2.11', '18')}
          ${row('Audi', 'Hulkenberg', '14.03', '')}
          ${row('Haas', 'Bearman', '', '9')}</table>`,
        video: `<video-js data-poster-desktop="https://images.inmotion.dhl/p.jpg"><source type="video/mp4" data-src-desktop="https://media.inmotion.dhl/v_1080p.mp4"/><source data-src-mobile="https://media.inmotion.dhl/m.mp4"/></video-js>`,
      },
    });
    expect(event).toEqual({
      date: '2026-11-01',
      title: 'FORMULA 1 GRAN PREMIO DE LA CIUDAD DE MÉXICO 2026',
      stops: [
        { team: 'Williams', lastName: 'Albon', time: 2.11, lap: 18 },
        { team: 'Racing Bulls', lastName: 'Lawson', time: 2.2, lap: 42, irregular: true },
        { team: 'Audi', lastName: 'Hulkenberg', time: 14.03 },
      ],
      video: { url: 'https://media.inmotion.dhl/v_1080p.mp4', poster: 'https://images.inmotion.dhl/p.jpg' },
    });
  });

  it('has nothing for an event not run yet', () => {
    expect(
      parseEvent({ data: { chart: [] }, htmlList: { table: '<table><tr><th>Pos.</th></tr></table>' } }),
    ).toEqual({
      title: '',
      stops: [],
    });
  });
});
