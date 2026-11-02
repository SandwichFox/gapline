// Weather forecasts for a weekend's sessions, and the weather now at the live session's circuit.

import { FORECAST_HORIZON_DAYS, forecastAt, type RoundWeather, type ScheduleRound } from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { LiveSource } from '../live/live-service';
import type { Jolpica } from '../sources/jolpica';
import type { OpenMeteo } from '../sources/openmeteo';
import { scheduleRound } from '../sources/schedule';

const DAY = 86_400_000;

export interface WeatherDeps {
  jolpica: Jolpica;
  openMeteo: OpenMeteo;
  live?: LiveSource;
  now?: () => number;
}

/** Forecasts for the sessions within the horizon; `current` when the weekend is under way. */
export async function roundWeather(
  deps: WeatherDeps,
  year: number,
  round: ScheduleRound,
  withCurrent: boolean,
): Promise<RoundWeather> {
  const now = (deps.now ?? Date.now)();
  const due = (start: string) => {
    const t = Date.parse(start);
    return t > now - 3 * 3600_000 && t < now + FORECAST_HORIZON_DAYS * DAY;
  };
  const out: RoundWeather = { year, round: round.round, sessions: round.sessions };
  if (round.lat === undefined || round.lon === undefined) return out;
  if (!withCurrent && !round.sessions.some((s) => due(s.start))) return out;
  const forecast = await deps.openMeteo.forecast(round.lat, round.lon);
  return {
    ...out,
    sessions: round.sessions.map((s) =>
      due(s.start) ? { ...s, forecast: forecastAt(forecast.hours, Date.parse(s.start)) } : s,
    ),
    current: withCurrent ? forecast.current : undefined,
  };
}

export function registerWeather(app: FastifyInstance, deps: WeatherDeps): void {
  app.get<{ Params: { year: string; round: string } }>('/api/weather/:year/:round', async (req, reply) => {
    const year = Number(req.params.year);
    const n = Number(req.params.round);
    if (!Number.isInteger(year) || year < 1950 || year > 2100 || !Number.isInteger(n))
      return reply.code(400).send({ error: 'invalid round' });
    const race = (await deps.jolpica.schedule(year)).find((r) => Number(r.round) === n);
    if (!race) return reply.code(404).send({ error: 'unknown round' });
    reply.header('cache-control', 'public, max-age=900');
    return roundWeather(deps, year, scheduleRound(race), false);
  });

  // The weekend the live (or last) session belongs to: its sessions span a few days around it.
  app.get('/api/weather/live', async (_req, reply) => {
    const start = Date.parse(deps.live?.timeline?.meta?.start ?? '');
    if (!Number.isFinite(start)) return reply.code(404).send({ error: 'no live session' });
    const year = new Date(start).getUTCFullYear();
    const round = (await deps.jolpica.schedule(year))
      .map(scheduleRound)
      .find((r) => r.sessions.some((s) => Math.abs(Date.parse(s.start) - start) < 4 * DAY));
    if (!round) return reply.code(404).send({ error: 'no round for the live session' });
    const now = (deps.now ?? Date.now)();
    // Weather "now" only makes sense while the weekend is going on.
    const onNow = Math.abs(now - start) < 4 * DAY;
    return roundWeather(deps, year, round, onNow);
  });
}
