/** Reading entity states and converting them to the card's base units (W, kWh, L, L/min). */
import type { HassEntity, HomeAssistant } from './types';

const POWER: Record<string, number> = { mw: 1e6, kw: 1000, w: 1 };
const ENERGY: Record<string, number> = { gwh: 1e6, mwh: 1000, kwh: 1, wh: 0.001 };
const VOLUME: Record<string, number> = { 'm³': 1000, m3: 1000, l: 1, ml: 0.001, gal: 3.78541, 'ft³': 28.3168 };
const FLOW: Record<string, number> = { 'l/min': 1, 'l/h': 1 / 60, 'm³/h': 1000 / 60, 'm3/h': 1000 / 60, 'l/s': 60, 'gal/min': 3.78541 };

export function numericState(entity: HassEntity | undefined): number | null {
  if (!entity) return null;
  const n = Number.parseFloat(entity.state);
  return Number.isFinite(n) ? n : null;
}

function scaled(entity: HassEntity | undefined, table: Record<string, number>): number | null {
  const n = numericState(entity);
  if (n === null) return null;
  const unit = String(entity?.attributes.unit_of_measurement ?? '').trim().toLowerCase();
  return n * (table[unit] ?? 1);
}

export const toWatts = (e?: HassEntity) => scaled(e, POWER);
export const toKWh = (e?: HassEntity) => scaled(e, ENERGY);
export const toLitres = (e?: HassEntity) => scaled(e, VOLUME);
export const toLitresPerMin = (e?: HassEntity) => scaled(e, FLOW);

export const stateOf = (hass: HomeAssistant, id?: string) => (id ? hass.states[id] : undefined);

/** Sum that stays null only when every term is null. */
export function sumOrNull(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
}
