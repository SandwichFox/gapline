// Recent telemetry per driver, kept outside React state (it updates several times per second).
// Components read it on animation frames or subscribe to `version` for coarser updates.

import type { CarBatch, CarSample, PosBatch, PosSample } from '@gapline/core';

const CAR_KEEP_MS = 90_000;
const POS_KEEP_MS = 20_000;

export class TelemetryBuffer {
  readonly car = new Map<string, CarSample[]>();
  readonly pos = new Map<string, PosSample[]>();
  version = 0;

  clear(): void {
    this.car.clear();
    this.pos.clear();
    this.version++;
  }

  add(car?: CarBatch, pos?: PosBatch): void {
    if (car) append(this.car, car, CAR_KEEP_MS);
    if (pos) append(this.pos, pos, POS_KEEP_MS);
    this.version++;
  }

  latestCar(num: string): CarSample | undefined {
    const s = this.car.get(num);
    return s?.[s.length - 1];
  }
}

function append<T extends [number, ...number[]]>(
  map: Map<string, T[]>,
  batch: Record<string, T[]>,
  keepMs: number,
) {
  for (const [drv, samples] of Object.entries(batch)) {
    if (!samples.length) continue;
    let list = map.get(drv);
    if (!list) map.set(drv, (list = []));
    for (const s of samples) {
      const last = list[list.length - 1];
      if (!last || s[0] > last[0]) list.push(s);
    }
    const cutoff = list[list.length - 1]![0] - keepMs;
    let drop = 0;
    while (drop < list.length && list[drop]![0] < cutoff) drop++;
    if (drop > 0) list.splice(0, drop);
  }
}
