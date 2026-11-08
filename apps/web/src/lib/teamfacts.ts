// Facts about each team that no free data source offers, kept by hand: as formula1.com's team pages
// list them (checked November 2026). Only the current season is kept; earlier seasons show none, as
// team chiefs and chassis change.

export interface TeamFacts {
  fullName: string;
  base: string;
  chief: string;
  technicalChief: string;
  chassis: string;
  powerUnit: string;
  firstEntry: number;
  /** World championships, as formula1.com counts them. */
  titles: number;
}

/** By season, then Jolpica constructor id. */
const FACTS: Record<number, Record<string, TeamFacts>> = {
  2026: {
    mclaren: {
      fullName: 'McLaren Mastercard F1 Team',
      base: 'Woking, United Kingdom',
      chief: 'Andrea Stella',
      technicalChief: 'Peter Prodromou / Neil Houldey',
      chassis: 'MCL40',
      powerUnit: 'Mercedes',
      firstEntry: 1966,
      titles: 10,
    },
    ferrari: {
      fullName: 'Scuderia Ferrari HP',
      base: 'Maranello, Italy',
      chief: 'Frédéric Vasseur',
      technicalChief: 'Loic Serra / Enrico Gualtieri',
      chassis: 'SF-26',
      powerUnit: 'Ferrari',
      firstEntry: 1950,
      titles: 16,
    },
    mercedes: {
      fullName: 'Mercedes-AMG PETRONAS Formula One Team',
      base: 'Brackley, United Kingdom',
      chief: 'Toto Wolff',
      technicalChief: 'James Allison',
      chassis: 'W17',
      powerUnit: 'Mercedes',
      firstEntry: 1970,
      titles: 8,
    },
    red_bull: {
      fullName: 'Oracle Red Bull Racing',
      base: 'Milton Keynes, United Kingdom',
      chief: 'Laurent Mekies',
      technicalChief: 'Pierre Waché',
      chassis: 'RB22',
      powerUnit: 'Red Bull Ford',
      firstEntry: 1997,
      titles: 6,
    },
    aston_martin: {
      fullName: 'Aston Martin Aramco Formula One Team',
      base: 'Silverstone, United Kingdom',
      chief: 'Adrian Newey',
      technicalChief: 'Enrico Cardile',
      chassis: 'AMR26',
      powerUnit: 'Honda',
      firstEntry: 2018,
      titles: 0,
    },
    alpine: {
      fullName: 'BWT Alpine Formula One Team',
      base: 'Enstone, United Kingdom',
      chief: 'Flavio Briatore / Steve Nielsen',
      technicalChief: 'David Sanchez',
      chassis: 'A526',
      powerUnit: 'Mercedes',
      firstEntry: 1986,
      titles: 2,
    },
    williams: {
      fullName: 'Atlassian Williams F1 Team',
      base: 'Grove, United Kingdom',
      chief: 'James Vowles',
      technicalChief: 'Pat Fry',
      chassis: 'FW48',
      powerUnit: 'Mercedes',
      firstEntry: 1978,
      titles: 8,
    },
    rb: {
      fullName: 'Visa Cash App Racing Bulls Formula One Team',
      base: 'Faenza, Italy',
      chief: 'Alan Permane',
      technicalChief: 'Tim Goss',
      chassis: 'VCARB 03',
      powerUnit: 'Red Bull Ford',
      firstEntry: 1985,
      titles: 0,
    },
    haas: {
      fullName: 'TGR Haas F1 Team',
      base: 'Kannapolis, United States',
      chief: 'Ayao Komatsu',
      technicalChief: 'Andrea De Zordo',
      chassis: 'VF-26',
      powerUnit: 'Ferrari',
      firstEntry: 2016,
      titles: 0,
    },
    audi: {
      fullName: 'Audi Revolut F1 Team',
      base: 'Hinwil, Switzerland',
      chief: 'Mattia Binotto',
      technicalChief: 'James Key',
      chassis: 'R26',
      powerUnit: 'Audi',
      firstEntry: 2026,
      titles: 0,
    },
    cadillac: {
      fullName: 'Cadillac Formula 1 Team',
      base: 'Silverstone, United Kingdom',
      chief: 'Marcin Budkowski',
      technicalChief: 'Nick Chester',
      chassis: 'MAC-26',
      powerUnit: 'Ferrari',
      firstEntry: 2026,
      titles: 0,
    },
  },
};

export function teamFacts(id: string, year: number): TeamFacts | undefined {
  return FACTS[year]?.[id];
}
