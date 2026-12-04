/**
 * Pure calculations over hourly long-term statistics (no I/O):
 * period totals of counters, hour-by-hour low-carbon energy, devices.
 */
import type { NormalizedConfig } from '../config';
import type { PeriodValues } from '../model';
import type { HomeAssistant } from '../types';
import { numericState, stateOf, toKWh, toLitres } from '../units';

/** One row of recorder/statistics_during_period, already in kWh / L. */
export interface StatRow {
  start: number; // ms
  end: number; // ms
  change?: number | null;
  state?: number | null;
  mean?: number | null;
}

export type StatsResult = Record<string, StatRow[] | undefined>;

export interface CounterSeries {
  /** Change per hour inside the period, keyed by the hour's start (ms). */
  hours: Map<number, number>;
  /** Consumption since the last statistic (the hour in progress, not yet compiled). */
  tail: number;
  total: number | null;
}

/**
 * Totals a counter over the period. `rows` may start one hour before the period:
 * that row only gives the baseline state. `current` is the counter's state now,
 * in the same unit. A current value below the last statistic means the counter
 * was reset (daily water meter), so everything since is the current value.
 */
export function counterSeries(rows: StatRow[] | undefined, periodStart: number, current: number | null): CounterSeries {
  const sorted = [...(rows ?? [])].sort((a, b) => a.start - b.start);
  const hours = new Map<number, number>();
  for (const r of sorted) {
    if (r.start >= periodStart && typeof r.change === 'number') {
      hours.set(r.start, (hours.get(r.start) ?? 0) + r.change);
    }
  }
  const last = [...sorted].reverse().find((r) => typeof r.state === 'number');
  let tail = 0;
  if (current !== null && last && typeof last.state === 'number') {
    const d = current - last.state;
    tail = d >= 0 ? d : Math.max(0, current);
  }
  if (sorted.length === 0) return { hours, tail: 0, total: null };
  let total = tail;
  hours.forEach((v) => (total += v));
  return { hours, tail, total };
}

/** Adds several counters hour by hour (the Tempo indexes of the grid). */
export function mergeSeries(series: CounterSeries[]): CounterSeries {
  const known = series.filter((s) => s.total !== null);
  const hours = new Map<number, number>();
  let tail = 0;
  for (const s of known) {
    s.hours.forEach((v, h) => hours.set(h, (hours.get(h) ?? 0) + v));
    tail += s.tail;
  }
  if (!known.length) return { hours, tail: 0, total: null };
  let total = tail;
  hours.forEach((v) => (total += v));
  return { hours, tail, total };
}

export interface LowCarbonResult {
  energy: number | null;
  /** Hours with grid use but no fossil share, counted with the last known share. */
  estimatedHours: number;
}

/**
 * E_low = Σ_h E_grid,h × (1 − f_h / 100), with f_h the mean fossil share of hour h.
 * An hour without a share uses the last known one; the hour in progress uses the
 * current share.
 */
export function lowCarbonEnergy(
  grid: CounterSeries,
  fossilRows: StatRow[] | undefined,
  fossilNow: number | null,
): LowCarbonResult {
  if (grid.total === null) return { energy: null, estimatedHours: 0 };
  const fossil = new Map<number, number>();
  for (const r of fossilRows ?? []) if (typeof r.mean === 'number') fossil.set(r.start, r.mean);
  const firstKnown = [...fossil.entries()].sort((a, b) => a[0] - b[0])[0]?.[1];

  let lastKnown: number | null = null;
  let energy = 0;
  let estimatedHours = 0;
  for (const h of [...grid.hours.keys()].sort((a, b) => a - b)) {
    const e = grid.hours.get(h)!;
    let f = fossil.get(h);
    if (f === undefined) {
      f = lastKnown ?? firstKnown ?? fossilNow ?? undefined;
      if (e > 0) estimatedHours++;
    } else {
      lastKnown = f;
    }
    if (f === undefined) return { energy: null, estimatedHours };
    energy += e * (1 - clampPct(f) / 100);
  }
  if (grid.tail > 0) {
    const f = fossilNow ?? lastKnown ?? firstKnown;
    if (f === undefined || f === null) return { energy: null, estimatedHours };
    energy += grid.tail * (1 - clampPct(f) / 100);
  }
  return { energy, estimatedHours };
}

const clampPct = (v: number) => Math.min(100, Math.max(0, v));

/** Every statistic id the card asks the recorder for. */
export function statisticIds(c: NormalizedConfig): string[] {
  const ids = [
    ...c.grid.energyList,
    c.solar?.energy,
    c.low_carbon.fossil_percentage,
    c.water.volume,
    ...c.devices.map((d) => d.energy),
  ];
  return [...new Set(ids.filter((x): x is string => !!x))];
}

/**
 * Turns the statistics and the current states into the period values the card shows.
 * `live` = the period contains the present: the hour in progress is added from the
 * current states. A past period uses the statistics alone.
 */
export function computePeriod(
  hass: HomeAssistant,
  config: NormalizedConfig,
  stats: StatsResult,
  periodStart: number,
  live = true,
): PeriodValues {
  const kwh = (id?: string) => (id && live ? toKWh(stateOf(hass, id)) : null);
  const counter = (id: string | undefined, current: number | null) =>
    id ? counterSeries(stats[id], periodStart, current) : null;

  const indexSeries = config.grid.energyList.map((id) => counterSeries(stats[id], periodStart, kwh(id)));
  const grid = mergeSeries(indexSeries);
  const low = lowCarbonEnergy(
    grid,
    stats[config.low_carbon.fossil_percentage],
    live ? numericState(stateOf(hass, config.low_carbon.fossil_percentage)) : null,
  );
  const solar = counter(config.solar?.energy, kwh(config.solar?.energy));
  const water = counter(config.water.volume, live ? toLitres(stateOf(hass, config.water.volume)) : null);

  return {
    gridEnergy: grid.total,
    gridIndexEnergy: indexSeries.map((x) => x.total),
    lowCarbonEnergy: low.energy,
    lowCarbonEstimatedHours: low.estimatedHours,
    solarEnergy: solar?.total ?? null,
    waterVolume: water?.total ?? null,
    deviceEnergy: config.devices.map((d) => counter(d.energy, kwh(d.energy))?.total ?? null),
  };
}
