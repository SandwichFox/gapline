// What a stop costs each car right now compared with a stop under green flags: under a safety car
// or VSC the field slows down, so the same stop loses less time and usually fewer places.

import { predictRejoin, type WheelCar } from './rejoin';

export interface StopCost {
  num: string;
  /** Position before the stop among cars on track. */
  position: number;
  /** Position after a stop now, with the current pit loss. */
  nowPosition: number;
  /** Position after a stop with the green-flag pit loss. */
  greenPosition: number;
  nowLossMs: number;
  greenLossMs: number;
  /** Places a stop now saves compared with a green-flag stop. */
  placesSaved: number;
  /** Time a stop now saves compared with a green-flag stop (ms). */
  savingMs: number;
}

/**
 * Stop costs for every car on track. `extraMs` adds car-specific time to its stop, e.g. an open
 * time penalty that is served at the stop.
 */
export function stopCosts(opts: {
  cars: WheelCar[];
  lapMs: number;
  nowLossMs: number;
  greenLossMs: number;
  extraMs?: (num: string) => number;
}): StopCost[] {
  const { cars, lapMs, nowLossMs, greenLossMs, extraMs } = opts;
  const out: StopCost[] = [];
  for (const car of cars) {
    if (car.inPit) continue;
    const extra = extraMs?.(car.num) ?? 0;
    const now = predictRejoin(cars, car.num, nowLossMs + extra, lapMs);
    const green = predictRejoin(cars, car.num, greenLossMs + extra, lapMs);
    if (!now || !green) continue;
    const position = cars.filter((c) => !c.inPit && c.num !== car.num && c.gapMs < car.gapMs).length + 1;
    out.push({
      num: car.num,
      position,
      nowPosition: now.position,
      greenPosition: green.position,
      nowLossMs: nowLossMs + extra,
      greenLossMs: greenLossMs + extra,
      placesSaved: green.position - now.position,
      savingMs: greenLossMs - nowLossMs,
    });
  }
  return out.sort((a, b) => b.placesSaved - a.placesSaved || a.position - b.position);
}
