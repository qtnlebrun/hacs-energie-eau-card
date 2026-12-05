/**
 * Builds the view model the card draws, from hass.states (instant values) and,
 * once step 3 lands, from period statistics. Pure: no DOM, easy to test.
 */
import type { NormalizedConfig } from './config';
import type { HomeAssistant } from './types';
import { tariffStyles } from './tariffs';
import { numericState, stateOf, sumOrNull, toLitresPerMin, toWatts } from './units';

/** Values over the selected period, filled by the statistics module (step 3). */
export interface PeriodValues {
  gridEnergy: number | null; // kWh
  gridIndexEnergy?: (number | null)[]; // kWh per grid index, same order as config.grid.energy
  lowCarbonEnergy: number | null; // kWh
  lowCarbonEstimatedHours?: number; // hours counted with the last known fossil share
  solarEnergy: number | null; // kWh
  waterVolume: number | null; // L
  deviceEnergy: (number | null)[]; // kWh, same order as config.devices
}

export type MixKind = 'solar' | 'low_carbon' | 'fossil';

export interface MixPart {
  kind: MixKind;
  value: number;
  share: number; // 0..1
}

export interface DeviceView {
  name: string;
  icon?: string;
  /** CSS colour of the circle and its flow; undefined = the card's device colour. */
  color?: string;
  entity?: string; // clicked for more-info
  power: number | null;
  energy: number | null;
  other?: boolean;
}

export interface TariffPart {
  name: string;
  color: string;
  energy: number; // kWh over the period
  share: number; // 0..1 of the grid energy
}

export interface ViewModel {
  solar?: { power: number | null; energy: number | null; entity?: string };
  grid: {
    power: number | null;
    energy: number | null;
    entity: string;
    /** Low-carbon share of the grid, 0..1: over the period when known, else instantaneous. */
    lowCarbonShare: number | null;
    lowCarbonPower: number | null;
    lowCarbonEnergy: number | null;
    lowCarbonEstimatedHours: number;
    /** Tariff ring parts, in config order, zero parts left out; undefined when not configured. */
    tariffs?: TariffPart[];
  };
  water: { flow: number | null; volume: number | null; unit: 'L' | 'm3'; entity: string };
  home: { power: number | null; energy: number | null; mix: MixPart[]; mixBasis: 'energy' | 'power' };
  devices: DeviceView[];
  /** The period contains the present (instantaneous values shown). */
  live: boolean;
  /**
   * Which value is shown large: power when the devices are ranked by power over a
   * live period, else the period's energy (power, when live, comes second).
   */
  powerFirst: boolean;
}

/** Devices shown by name at the default height (then « Autres »). */
export const TOP_DEVICES = 3;

/**
 * `live` = the period contains the present. Otherwise no instantaneous value is
 * shown (power, flow, current fossil share) and devices are ranked by energy.
 */
export function buildModel(
  hass: HomeAssistant,
  config: NormalizedConfig,
  period?: PeriodValues,
  live = true,
  topCount = TOP_DEVICES,
  colors: (string | undefined)[] = [],
): ViewModel {
  const s = (id?: string) => stateOf(hass, id);
  const watts = (id?: string) => (id && live ? toWatts(s(id)) : null);

  const fossil = live ? numericState(s(config.low_carbon.fossil_percentage)) : null;
  const lowFactor = fossil === null ? null : clamp01(1 - fossil / 100);

  const gridPower = watts(config.grid.power);
  const gridEnergy = period?.gridEnergy ?? null;
  const lowCarbonEnergy = period?.lowCarbonEnergy ?? null;
  const lowCarbonPower = gridPower !== null && lowFactor !== null ? gridPower * lowFactor : null;
  const lowCarbonShare =
    gridEnergy !== null && lowCarbonEnergy !== null && gridEnergy > 0 ? clamp01(lowCarbonEnergy / gridEnergy) : lowFactor;

  const solar = config.solar
    ? {
        power: watts(config.solar.power),
        energy: period?.solarEnergy ?? null,
        entity: config.solar.power ?? config.solar.energy,
      }
    : undefined;

  const homePower = sumOrNull([gridPower, solar ? solar.power : null]);
  const homeEnergy = gridEnergy === null ? null : gridEnergy + (solar?.energy ?? 0);

  // House ring: by energy over the period when known, otherwise by instantaneous power.
  const byEnergy = gridEnergy !== null && lowCarbonEnergy !== null;
  const gridPart = byEnergy ? gridEnergy : gridPower;
  const lowPart = byEnergy ? lowCarbonEnergy : lowCarbonPower;
  const solarPart = (byEnergy ? solar?.energy : solar?.power) ?? 0;
  const mix = buildMix(solarPart, lowPart, gridPart);

  const unit = config.water.unit ?? (isCubic(s(config.water.volume)?.attributes.unit_of_measurement) ? 'm3' : 'L');
  const water = {
    flow: live ? toLitresPerMin(s(config.water.flow)) : null,
    volume: period?.waterVolume ?? null,
    unit: unit as 'L' | 'm3',
    entity: config.water.flow,
  };

  const all: DeviceView[] = config.devices.map((d, i) => {
    const entity = d.power ?? d.energy;
    const st = s(entity);
    return {
      name: d.name?.trim() || String(st?.attributes.friendly_name ?? entity ?? '?'),
      icon:
        d.icon ??
        (st?.attributes.icon as string | undefined) ??
        (entity ? hass.entities?.[entity]?.icon ?? undefined : undefined) ??
        (d.energy && d.energy !== entity ? hass.entities?.[d.energy]?.icon ?? undefined : undefined),
      color: colors[i],
      entity,
      power: watts(d.power),
      energy: period?.deviceEnergy[i] ?? null,
    };
  });
  const devices = topDevices(all, live ? config.devices_sort : 'energy', homePower, homeEnergy, topCount);

  return {
    solar,
    grid: {
      power: gridPower,
      energy: gridEnergy,
      entity: config.grid.power,
      lowCarbonShare,
      lowCarbonPower,
      lowCarbonEnergy,
      lowCarbonEstimatedHours: period?.lowCarbonEstimatedHours ?? 0,
      tariffs: config.tariffs ? buildTariffs(hass, config, period) : undefined,
    },
    water,
    home: { power: homePower, energy: homeEnergy, mix, mixBasis: byEnergy ? 'energy' : 'power' },
    devices,
    live,
    powerFirst: live && config.devices_sort === 'power',
  };
}

/** The three parts of the house ring, largest first, zero parts left out. */
export function buildMix(solar: number | null, lowCarbon: number | null, grid: number | null): MixPart[] {
  const g = Math.max(0, grid ?? 0);
  const low = Math.min(g, Math.max(0, lowCarbon ?? 0));
  const parts: [MixKind, number][] = [
    ['solar', Math.max(0, solar ?? 0)],
    ['low_carbon', lowCarbon === null ? 0 : low],
    ['fossil', lowCarbon === null ? 0 : g - low],
  ];
  const total = parts.reduce((a, [, v]) => a + v, 0);
  if (total <= 0) return [];
  return parts
    .filter(([, v]) => v > 0)
    .map(([kind, value]) => ({ kind, value, share: value / total }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Keeps the 3 largest consumers (by period energy, or by power when asked or
 * when energy is not known yet), then adds « Autres » = house − those 3.
 */
export function topDevices(
  all: DeviceView[],
  sort: 'energy' | 'power',
  homePower: number | null,
  homeEnergy: number | null,
  topCount = TOP_DEVICES,
): DeviceView[] {
  const useEnergy = sort === 'energy' && all.some((d) => d.energy !== null);
  const key = (d: DeviceView) => (useEnergy ? d.energy : d.power) ?? -1;
  const tie = (d: DeviceView) => (useEnergy ? d.power : d.energy) ?? -1;
  const sorted = all
    .map((d, i) => ({ d, i }))
    .sort((a, b) => key(b.d) - key(a.d) || tie(b.d) - tie(a.d) || a.i - b.i)
    .map((x) => x.d);
  const top = sorted.slice(0, topCount);
  if (all.length <= topCount && homePower === null && homeEnergy === null) return top;
  const rest = (total: number | null, pick: (d: DeviceView) => number | null) =>
    total === null ? null : Math.max(0, total - top.reduce((a, d) => a + (pick(d) ?? 0), 0));
  return [
    ...top,
    { name: '', other: true, power: rest(homePower, (d) => d.power), energy: rest(homeEnergy, (d) => d.energy) },
  ];
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const isCubic = (u: unknown) => typeof u === 'string' && /m³|m3/i.test(u);

/** Energy per tariff over the period, in config order; empty until statistics arrive. */
export function buildTariffs(hass: HomeAssistant, config: NormalizedConfig, period?: PeriodValues): TariffPart[] {
  const energies = period?.gridIndexEnergy;
  if (!config.tariffs || !energies) return [];
  const styles = tariffStyles(config.grid.indexes, config.tariffs.preset, hass.states);
  const total = energies.reduce<number>((a, v) => a + Math.max(0, v ?? 0), 0);
  if (total <= 0) return [];
  return styles
    .map((st, i) => ({ ...st, energy: Math.max(0, energies[i] ?? 0) }))
    .filter((t) => t.energy > 0)
    .map((t) => ({ ...t, share: t.energy / total }));
}
