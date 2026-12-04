/**
 * Default configuration when the card is added from the card picker: read from the
 * Energy dashboard preferences of the Home Assistant it runs in (nothing is stored
 * in the card itself).
 */
import type { DeviceConfig, EnergieEauCardConfig } from '../config';
import { tempoKey } from '../tariffs';
import type { HomeAssistant } from '../types';

interface StatRate {
  stat_rate?: string | null;
}
interface GridSource extends StatRate {
  stat_energy_from?: string | null;
  // Format used before HA 2025: one grid source holding lists.
  flow_from?: { stat_energy_from?: string | null }[];
  power?: StatRate[];
}
export interface EnergyPrefs {
  energy_sources?: Array<{ type: string } & GridSource & { stat_energy_from?: string | null }>;
  grid_sources?: GridSource[];
  solar_sources?: Array<StatRate & { stat_energy_from?: string | null }>;
  water_sources?: Array<StatRate & { stat_energy_from?: string | null }>;
  device_consumption?: Array<StatRate & { stat_consumption?: string | null; name?: string | null }>;
}

const clean = <T>(xs: (T | null | undefined)[]) => xs.filter((x): x is T => !!x);

/** Pure mapping from the Energy preferences (and the states, for what they lack) to a card config. */
export function stubFromPrefs(prefs: EnergyPrefs, hass: HomeAssistant): Omit<EnergieEauCardConfig, 'type'> {
  // Accept the current shape (grid_sources…) and the older one (energy_sources with a type).
  const legacy = prefs.energy_sources ?? [];
  const gridSources: GridSource[] = prefs.grid_sources ?? legacy.filter((s) => s.type === 'grid');
  const solarSources = prefs.solar_sources ?? legacy.filter((s) => s.type === 'solar');
  const waterSources = prefs.water_sources ?? legacy.filter((s) => s.type === 'water');

  const energy = clean(
    gridSources.flatMap((g) => [g.stat_energy_from, ...(g.flow_from ?? []).map((f) => f.stat_energy_from)]),
  );
  const power =
    clean(gridSources.flatMap((g) => [g.stat_rate, ...(g.power ?? []).map((p) => p.stat_rate)]))[0] ??
    guess(hass, (id, a) => a.device_class === 'power' && /grid|reseau|linky|compteur|meter/.test(id)) ??
    '';

  const solar = solarSources[0];
  const water = waterSources[0];
  const devices: DeviceConfig[] = (prefs.device_consumption ?? []).map((d) => ({
    ...(d.name ? { name: d.name.trim() } : {}),
    ...(d.stat_rate ? { power: d.stat_rate } : {}),
    ...(d.stat_consumption ? { energy: d.stat_consumption } : {}),
  }));

  const isTempo = energy.some((id) => {
    const k = tempoKey(`${id} ${hass.states[id]?.attributes.friendly_name ?? ''}`);
    return !!k && !k.endsWith('bleu');
  });

  return {
    grid: { power, energy },
    ...(isTempo ? { tariffs: { preset: 'tempo' as const } } : {}),
    ...(solar && (solar.stat_rate || solar.stat_energy_from)
      ? {
          solar: {
            ...(solar.stat_rate ? { power: solar.stat_rate } : {}),
            ...(solar.stat_energy_from ? { energy: solar.stat_energy_from } : {}),
          },
        }
      : {}),
    low_carbon: {
      fossil_percentage:
        guess(hass, (id, a) => a.unit_of_measurement === '%' && /fossil/.test(`${id} ${a.friendly_name ?? ''}`.toLowerCase())) ?? '',
    },
    water: {
      flow: water?.stat_rate ?? guess(hass, (_id, a) => a.device_class === 'volume_flow_rate') ?? '',
      volume: water?.stat_energy_from ?? guess(hass, (_id, a) => a.device_class === 'water') ?? '',
    },
    devices,
  };
}

function guess(
  hass: HomeAssistant,
  test: (id: string, attrs: Record<string, unknown> & { device_class?: string; unit_of_measurement?: string; friendly_name?: string }) => boolean,
): string | undefined {
  return Object.values(hass.states).find((s) => s && s.entity_id.startsWith('sensor.') && test(s.entity_id, s.attributes))
    ?.entity_id;
}

export async function getStubConfig(hass: HomeAssistant): Promise<Omit<EnergieEauCardConfig, 'type'>> {
  let prefs: EnergyPrefs = {};
  try {
    prefs = (await hass.callWS?.<EnergyPrefs>({ type: 'energy/get_prefs' })) ?? {};
  } catch {
    // No Energy dashboard configured: fall back to guesses from the states.
  }
  return stubFromPrefs(prefs, hass);
}
