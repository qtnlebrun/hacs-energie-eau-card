/** Fetches hourly long-term statistics over the WebSocket API. */
import type { HomeAssistant } from '../types';
import type { StatRow, StatsResult } from './compute';
import { HOUR } from './time';

interface RawRow {
  start: number | string;
  end: number | string;
  change?: number | null;
  state?: number | null;
  mean?: number | null;
}

const ms = (v: number | string) => (typeof v === 'number' ? v : Date.parse(v));

/**
 * One call for every statistic: `change` and `state` for counters, `mean` for the
 * fossil share. It starts one hour before the period, so the counters' state at
 * the start of the period is known. Energies come back in kWh, volumes in L.
 */
export async function fetchStatistics(
  hass: HomeAssistant,
  statisticIds: string[],
  periodStart: number,
  periodEnd?: number,
): Promise<StatsResult> {
  if (!hass.callWS || statisticIds.length === 0) return {};
  const raw = await hass.callWS<Record<string, RawRow[]>>({
    type: 'recorder/statistics_during_period',
    start_time: new Date(periodStart - HOUR).toISOString(),
    ...(periodEnd ? { end_time: new Date(periodEnd).toISOString() } : {}),
    statistic_ids: statisticIds,
    period: 'hour',
    types: ['change', 'state', 'mean'],
    units: { energy: 'kWh', volume: 'L' },
  });
  const out: StatsResult = {};
  for (const [id, rows] of Object.entries(raw ?? {})) {
    out[id] = (rows ?? []).map(
      (r): StatRow => ({ start: ms(r.start), end: ms(r.end), change: r.change, state: r.state, mean: r.mean }),
    );
  }
  return out;
}
