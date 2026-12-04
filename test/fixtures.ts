import type { HomeAssistant } from '../src/types';

export const baseConfig = {
  type: 'custom:energie-eau-card',
  grid: { power: 'sensor.grid_power', energy: ['sensor.grid_energy_offpeak', 'sensor.grid_energy_peak'] },
  solar: { power: 'sensor.solar_power', energy: 'sensor.solar_energy' },
  low_carbon: { fossil_percentage: 'sensor.fossil' },
  water: { flow: 'sensor.water_flow', volume: 'sensor.water_volume' },
  devices: [
    { name: 'A', power: 'sensor.a_power', energy: 'sensor.a_energy' },
    { name: 'B', power: 'sensor.b_power', energy: 'sensor.b_energy' },
    { name: 'C', power: 'sensor.c_power', energy: 'sensor.c_energy' },
    { name: 'D', power: 'sensor.d_power', energy: 'sensor.d_energy' },
    { name: 'E', power: 'sensor.e_power', energy: 'sensor.e_energy' },
  ],
};

export function hassWith(values: Record<string, [string, string?]>): HomeAssistant {
  const states: HomeAssistant['states'] = {};
  for (const [id, [state, unit]] of Object.entries(values)) {
    states[id] = { entity_id: id, state, attributes: unit ? { unit_of_measurement: unit } : {} };
  }
  return { language: 'fr', states };
}

export const sampleHass = () =>
  hassWith({
    'sensor.grid_power': ['1000', 'W'],
    'sensor.solar_power': ['0.5', 'kW'],
    'sensor.fossil': ['20', '%'],
    'sensor.water_flow': ['6', 'L/min'],
    'sensor.water_volume': ['150', 'L'],
    'sensor.a_power': ['100', 'W'],
    'sensor.b_power': ['700', 'W'],
    'sensor.c_power': ['50', 'W'],
    'sensor.d_power': ['300', 'W'],
    'sensor.e_power': ['unavailable'],
  });
