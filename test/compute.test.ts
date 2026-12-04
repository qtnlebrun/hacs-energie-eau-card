import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import { computePeriod, counterSeries, lowCarbonEnergy, mergeSeries, type StatRow } from '../src/data/compute';
import { HOUR, startOfDay } from '../src/data/time';
import { baseConfig, hassWith } from './fixtures';

const T0 = Date.UTC(2026, 0, 10, 0, 0); // period start
const h = (i: number) => T0 + i * HOUR;
/** Counter rows: baseline hour before the period, then one row per change. */
function counter(base: number, changes: number[]): StatRow[] {
  const rows: StatRow[] = [{ start: h(-1), end: h(0), change: 0.3, state: base }];
  let s = base;
  changes.forEach((c, i) => {
    s += c;
    rows.push({ start: h(i), end: h(i + 1), change: c, state: s });
  });
  return rows;
}
const means = (values: (number | null)[]): StatRow[] =>
  values.flatMap((m, i) => (m === null ? [] : [{ start: h(i), end: h(i + 1), mean: m }]));

describe('counterSeries', () => {
  it('sums the hours of the period and leaves out the baseline hour', () => {
    const s = counterSeries(counter(100, [1, 2, 0.5]), T0, 103.5);
    expect(s.hours.size).toBe(3);
    expect(s.total).toBeCloseTo(3.5);
    expect(s.tail).toBe(0);
  });

  it('adds the hour in progress from the current state', () => {
    const s = counterSeries(counter(100, [1, 2]), T0, 103.4);
    expect(s.tail).toBeCloseTo(0.4);
    expect(s.total).toBeCloseTo(3.4);
  });

  it('handles a counter that resets at midnight (daily water meter)', () => {
    // 340 L yesterday, reset at 00:00, 20 L and 15 L since.
    const rows: StatRow[] = [
      { start: h(-1), end: h(0), change: 10, state: 340 },
      { start: h(0), end: h(1), change: 20, state: 20 },
    ];
    expect(counterSeries(rows, T0, 35).total).toBeCloseTo(35);
    // Reset seen only in the current state: everything since is the current value.
    expect(counterSeries([{ start: h(-1), end: h(0), change: 5, state: 340 }], T0, 12).total).toBe(12);
  });

  it('just after midnight, uses the baseline only', () => {
    const s = counterSeries([{ start: h(-1), end: h(0), change: 1, state: 50 }], T0, 50.2);
    expect(s.hours.size).toBe(0);
    expect(s.total).toBeCloseTo(0.2);
  });

  it('returns null without statistics', () => {
    expect(counterSeries(undefined, T0, 10).total).toBeNull();
  });

  it('ignores an unavailable current state', () => {
    expect(counterSeries(counter(100, [1]), T0, null).total).toBe(1);
  });
});

describe('mergeSeries', () => {
  it('adds the Tempo indexes hour by hour', () => {
    const a = counterSeries(counter(10, [1, 0, 0]), T0, 11);
    const b = counterSeries(counter(20, [0, 2, 1]), T0, 23.5);
    const m = mergeSeries([a, b, counterSeries(undefined, T0, null)]);
    expect([...m.hours.values()]).toEqual([1, 2, 1]);
    expect(m.tail).toBeCloseTo(0.5);
    expect(m.total).toBeCloseTo(4.5);
  });
});

describe('lowCarbonEnergy', () => {
  it('weights each hour by its own fossil share', () => {
    const grid = counterSeries(counter(0, [2, 1]), T0, 3);
    // 2 kWh at 10 % fossil + 1 kWh at 40 % fossil = 1.8 + 0.6
    expect(lowCarbonEnergy(grid, means([10, 40]), 50).energy).toBeCloseTo(2.4);
  });

  it('counts the hour in progress with the current share', () => {
    const grid = counterSeries(counter(0, [1]), T0, 2);
    expect(lowCarbonEnergy(grid, means([20]), 50).energy).toBeCloseTo(0.8 + 0.5);
  });

  it('fills an hour without a share with the last known one, and reports it', () => {
    const grid = counterSeries(counter(0, [1, 1, 1]), T0, 3);
    const r = lowCarbonEnergy(grid, means([10, null, 30]), 90);
    expect(r.energy).toBeCloseTo(0.9 + 0.9 + 0.7);
    expect(r.estimatedHours).toBe(1);
  });

  it('uses the first known share for leading hours without one', () => {
    const grid = counterSeries(counter(0, [1, 1]), T0, 2);
    expect(lowCarbonEnergy(grid, means([null, 20]), 90).energy).toBeCloseTo(1.6);
  });

  it('is null without any share', () => {
    const grid = counterSeries(counter(0, [1]), T0, 1);
    expect(lowCarbonEnergy(grid, [], null).energy).toBeNull();
  });
});

describe('computePeriod', () => {
  it('builds the period values of the card', () => {
    const config = normalizeConfig(baseConfig);
    const hass = hassWith({
      'sensor.grid_energy_offpeak': ['13', 'kWh'],
      'sensor.grid_energy_peak': ['22', 'kWh'],
      'sensor.solar_energy': ['5500', 'Wh'],
      'sensor.fossil': ['10', '%'],
      'sensor.water_volume': ['0.12', 'm³'],
      'sensor.a_energy': ['2', 'kWh'],
    });
    const p = computePeriod(
      hass,
      config,
      {
        'sensor.grid_energy_offpeak': counter(10, [3]),
        'sensor.grid_energy_peak': counter(20, [0]),
        'sensor.solar_energy': counter(5, [0.5]),
        'sensor.fossil': means([20]),
        'sensor.water_volume': counter(100, [20]),
        'sensor.a_energy': counter(1, [1]),
      },
      T0,
    );
    expect(p.gridEnergy).toBeCloseTo(5); // 3 + tail 2 (peak index 20 → 22)
    expect(p.lowCarbonEnergy).toBeCloseTo(3 * 0.8 + 2 * 0.9);
    expect(p.solarEnergy).toBeCloseTo(0.5); // 5.5 kWh now, 5.5 at last statistic
    expect(p.waterVolume).toBeCloseTo(20); // 120 L now, 120 at last statistic
    expect(p.deviceEnergy[0]).toBeCloseTo(1);
    expect(p.deviceEnergy[1]).toBeNull();
  });
});

describe('startOfDay', () => {
  it('gives midnight in the Home Assistant time zone', () => {
    // 2026-07-01 08:30 in Paris (UTC+2) → midnight is 22:00 UTC the day before.
    expect(startOfDay(Date.UTC(2026, 6, 1, 6, 30), 'Europe/Paris')).toBe(Date.UTC(2026, 5, 30, 22));
    // Winter: UTC+1.
    expect(startOfDay(Date.UTC(2026, 11, 4, 8, 0), 'Europe/Paris')).toBe(Date.UTC(2026, 11, 3, 23));
  });

  it('handles the days of the clock change', () => {
    // 2026-03-29: midnight is still UTC+1, now is UTC+2.
    expect(startOfDay(Date.UTC(2026, 2, 29, 10), 'Europe/Paris')).toBe(Date.UTC(2026, 2, 28, 23));
    // 2026-10-25: midnight is still UTC+2, now is UTC+1.
    expect(startOfDay(Date.UTC(2026, 9, 25, 10), 'Europe/Paris')).toBe(Date.UTC(2026, 9, 24, 22));
  });

  it('handles a time zone ahead of UTC late in the evening', () => {
    // 23:30 in Tokyo on 2026-05-10 is 14:30 UTC the same day.
    expect(startOfDay(Date.UTC(2026, 4, 10, 14, 30), 'Asia/Tokyo')).toBe(Date.UTC(2026, 4, 9, 15));
  });
});
