/** Card configuration: types, defaults and validation (used by setConfig). */

/**
 * auto: follows the Energy date selector of the dashboard when there is one, else today.
 * today: always today. energy_date_selection is the former name of auto.
 */
export type Period = 'auto' | 'today';
export type DevicesSort = 'energy' | 'power';
export type WaterUnit = 'L' | 'm3';
/** energy: the devices of the Energy dashboard, read again each hour; list: the `devices` list. */
export type DevicesSource = 'energy' | 'list';
/** bubbles: one circle per device; pie: a donut of the devices' shares with its legend. */
export type DevicesDisplay = 'bubbles' | 'pie';

export interface DeviceConfig {
  name?: string;
  icon?: string;
  /** CSS colour; by default the device's colour in the Energy dashboard. */
  color?: string;
  power?: string;
  energy?: string;
}

/** Home Assistant action config (same keys as tap_action in the core cards). */
export interface ActionConfig {
  action: string;
  navigation_path?: string;
  url_path?: string;
  entity?: string;
  [key: string]: unknown;
}

export interface GridIndexConfig {
  entity: string;
  name?: string;
  color?: string;
}

export type TariffPreset = 'tempo' | 'none';

export interface EnergieEauCardConfig {
  type: string;
  title?: string;
  period?: Period | 'energy_date_selection';
  /** Key of the Energy date selector to follow (its own collection_key), YAML only. */
  collection_key?: string;
  animation?: boolean;
  devices_sort?: DevicesSort;
  /** Default: list when `devices` is given, else energy. */
  devices_source?: DevicesSource;
  devices_display?: DevicesDisplay;
  /** What a click on the house does: more-info (default), none, navigate, url… */
  home_tap_action?: ActionConfig;
  grid: {
    power: string;
    energy: string | GridIndexConfig | (string | GridIndexConfig)[];
  };
  /** Present = draw the tariff ring around the grid circle. */
  tariffs?: {
    preset?: TariffPreset;
  };
  solar?: {
    power?: string;
    energy?: string;
  };
  low_carbon: {
    fossil_percentage: string;
    co2_intensity?: string;
  };
  water: {
    flow: string;
    volume: string;
    unit?: WaterUnit;
  };
  /** With devices_source: list, the devices shown; with energy, optional overrides (name, icon, colour). */
  devices?: DeviceConfig[];
}

/** Normalised configuration: defaults applied, lists always arrays. */
export interface NormalizedConfig extends EnergieEauCardConfig {
  period: Period;
  animation: boolean;
  devices_sort: DevicesSort;
  devices_source: DevicesSource;
  devices_display: DevicesDisplay;
  devices: DeviceConfig[];
  grid: {
    power: string;
    energy: EnergieEauCardConfig['grid']['energy'];
    energyList: string[];
    indexes: GridIndexConfig[];
  };
  tariffs?: { preset: TariffPreset };
}

export class ConfigError extends Error {}

const isEntityId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(v);

function requireEntity(value: unknown, path: string): string {
  if (!isEntityId(value)) {
    throw new ConfigError(`« ${path} » est requis et doit être un identifiant d'entité (ex. sensor.xxx).`);
  }
  return value;
}

function optionalEntity(value: unknown, path: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return requireEntity(value, path);
}

function requireBlock(config: Record<string, unknown>, key: string): Record<string, unknown> {
  const block = config[key];
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    throw new ConfigError(`Le bloc « ${key} » est requis.`);
  }
  return block as Record<string, unknown>;
}

export function normalizeConfig(input: unknown): NormalizedConfig {
  if (!input || typeof input !== 'object') throw new ConfigError('Configuration invalide.');
  const config = input as Record<string, unknown>;

  const grid = requireBlock(config, 'grid');
  const gridPower = requireEntity(grid.power, 'grid.power');
  const rawEnergy = grid.energy;
  const indexes: GridIndexConfig[] = (Array.isArray(rawEnergy) ? rawEnergy : [rawEnergy]).map((e, i) => {
    const path = Array.isArray(rawEnergy) ? `grid.energy[${i}]` : 'grid.energy';
    if (e && typeof e === 'object') {
      const o = e as Record<string, unknown>;
      return {
        entity: requireEntity(o.entity, `${path}.entity`),
        name: typeof o.name === 'string' && o.name.trim() ? o.name : undefined,
        color: typeof o.color === 'string' && o.color.trim() ? o.color : undefined,
      };
    }
    return { entity: requireEntity(e, path) };
  });
  const energyList = indexes.map((x) => x.entity);
  if (energyList.length === 0) throw new ConfigError('« grid.energy » doit contenir au moins une entité.');

  const lowCarbon = requireBlock(config, 'low_carbon');
  const water = requireBlock(config, 'water');

  let solar: EnergieEauCardConfig['solar'];
  if (config.solar !== undefined && config.solar !== null) {
    if (typeof config.solar !== 'object' || Array.isArray(config.solar)) {
      throw new ConfigError('Le bloc « solar » doit contenir power et/ou energy.');
    }
    const s = config.solar as Record<string, unknown>;
    solar = { power: optionalEntity(s.power, 'solar.power'), energy: optionalEntity(s.energy, 'solar.energy') };
    if (!solar.power && !solar.energy) solar = undefined;
  }

  const rawSource = config.devices_source ?? (config.devices === undefined || config.devices === null ? 'energy' : 'list');
  if (rawSource !== 'energy' && rawSource !== 'list') {
    throw new ConfigError('« devices_source » doit valoir energy ou list.');
  }
  const source: DevicesSource = rawSource;
  const rawDevices = config.devices ?? [];
  if (!Array.isArray(rawDevices)) {
    throw new ConfigError('« devices » doit être une liste d’appareils.');
  }
  const devices: DeviceConfig[] = rawDevices.map((d, i) => {
    if (!d || typeof d !== 'object') throw new ConfigError(`devices[${i}] doit être un objet.`);
    const dev = d as Record<string, unknown>;
    const out: DeviceConfig = {
      name: typeof dev.name === 'string' ? dev.name : undefined,
      icon: typeof dev.icon === 'string' ? dev.icon : undefined,
      color: typeof dev.color === 'string' && dev.color.trim() ? dev.color.trim() : undefined,
      power: optionalEntity(dev.power, `devices[${i}].power`),
      energy: optionalEntity(dev.energy, `devices[${i}].energy`),
    };
    if (!out.power && !out.energy) {
      throw new ConfigError(`devices[${i}] doit avoir au moins « power » ou « energy ».`);
    }
    return out;
  });
  if (source === 'list' && devices.length === 0) {
    throw new ConfigError('La liste « devices » doit contenir au moins un appareil (ou devices_source: energy).');
  }

  const rawPeriod = config.period ?? 'auto';
  if (rawPeriod !== 'auto' && rawPeriod !== 'today' && rawPeriod !== 'energy_date_selection') {
    throw new ConfigError('« period » doit valoir auto ou today.');
  }
  const period: Period = rawPeriod === 'today' ? 'today' : 'auto';
  const collectionKey = config.collection_key;
  if (collectionKey !== undefined && (typeof collectionKey !== 'string' || !collectionKey.startsWith('energy_'))) {
    throw new ConfigError('« collection_key » doit commencer par energy_ (comme celle du sélecteur de dates).');
  }
  const sort = config.devices_sort ?? 'energy';
  if (sort !== 'energy' && sort !== 'power') {
    throw new ConfigError('« devices_sort » doit valoir energy ou power.');
  }
  let tariffs: NormalizedConfig['tariffs'];
  if (config.tariffs !== undefined && config.tariffs !== null) {
    const t = (typeof config.tariffs === 'object' ? config.tariffs : {}) as Record<string, unknown>;
    const preset = t.preset ?? 'none';
    if (preset !== 'tempo' && preset !== 'none') throw new ConfigError('« tariffs.preset » doit valoir tempo ou none.');
    tariffs = { preset };
  }

  const display = config.devices_display ?? 'bubbles';
  if (display !== 'bubbles' && display !== 'pie') {
    throw new ConfigError('« devices_display » doit valoir bubbles ou pie.');
  }

  let homeTap: ActionConfig | undefined;
  if (config.home_tap_action !== undefined && config.home_tap_action !== null) {
    const a = config.home_tap_action as Record<string, unknown>;
    if (typeof a !== 'object' || Array.isArray(a) || typeof a.action !== 'string' || !a.action) {
      throw new ConfigError('« home_tap_action » doit contenir « action » (more-info, none, navigate…).');
    }
    if (a.action === 'navigate' && (typeof a.navigation_path !== 'string' || !a.navigation_path.trim())) {
      throw new ConfigError('« home_tap_action » : navigate demande « navigation_path » (ex. /lovelace/energie).');
    }
    if (a.action === 'url' && (typeof a.url_path !== 'string' || !a.url_path.trim())) {
      throw new ConfigError('« home_tap_action » : url demande « url_path ».');
    }
    homeTap = a as ActionConfig;
  }

  const unit = water.unit;
  if (unit !== undefined && unit !== 'L' && unit !== 'm3') {
    throw new ConfigError('« water.unit » doit valoir L ou m3.');
  }

  return {
    type: String(config.type ?? 'custom:energie-eau-card'),
    title: typeof config.title === 'string' && config.title.trim() ? config.title : undefined,
    period,
    ...(collectionKey ? { collection_key: collectionKey } : {}),
    animation: config.animation !== false,
    devices_sort: sort,
    devices_source: source,
    devices_display: display,
    ...(homeTap ? { home_tap_action: homeTap } : {}),
    grid: { power: gridPower, energy: rawEnergy as EnergieEauCardConfig['grid']['energy'], energyList, indexes },
    tariffs,
    solar,
    low_carbon: {
      fossil_percentage: requireEntity(lowCarbon.fossil_percentage, 'low_carbon.fossil_percentage'),
      co2_intensity: optionalEntity(lowCarbon.co2_intensity, 'low_carbon.co2_intensity'),
    },
    water: {
      flow: requireEntity(water.flow, 'water.flow'),
      volume: requireEntity(water.volume, 'water.volume'),
      unit,
    },
    devices,
  };
}

/** Every entity the card reads, used to skip re-renders when unrelated states change. */
export function watchedEntities(c: NormalizedConfig): string[] {
  const ids = [
    c.grid.power,
    ...c.grid.energyList,
    c.solar?.power,
    c.solar?.energy,
    c.low_carbon.fossil_percentage,
    c.low_carbon.co2_intensity,
    c.water.flow,
    c.water.volume,
    ...c.devices.flatMap((d) => [d.power, d.energy]),
  ];
  return [...new Set(ids.filter((x): x is string => !!x))];
}
