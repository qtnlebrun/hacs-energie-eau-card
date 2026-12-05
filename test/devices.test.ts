import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import { energyDevices, withDevices } from '../src/devices';
import { baseConfig } from './fixtures';

// Fictional Energy preferences.
const prefs = {
  device_consumption: [
    { stat_consumption: 'sensor.boiler_energy', stat_rate: 'sensor.boiler_power', name: 'Boiler ' },
    { stat_consumption: 'sensor.tv_energy' },
    { stat_rate: 'sensor.pump_power', name: 'Pump' },
    { stat_consumption: null, stat_rate: null, name: 'Empty' },
  ],
};

describe('energyDevices', () => {
  it('maps the Energy dashboard devices, in its order', () => {
    expect(energyDevices(prefs)).toEqual([
      { name: 'Boiler', power: 'sensor.boiler_power', energy: 'sensor.boiler_energy' },
      { energy: 'sensor.tv_energy' },
      { name: 'Pump', power: 'sensor.pump_power' },
    ]);
    expect(energyDevices(undefined)).toEqual([]);
  });

  it('applies overrides matched by energy, else power sensor', () => {
    const out = energyDevices(prefs, [
      { energy: 'sensor.tv_energy', name: 'Télé', icon: 'mdi:television' },
      { power: 'sensor.pump_power', color: '#123456' },
      { energy: 'sensor.gone_energy', name: 'Not in Energy' },
    ]);
    expect(out[1]).toEqual({ name: 'Télé', icon: 'mdi:television', energy: 'sensor.tv_energy' });
    expect(out[2]).toEqual({ name: 'Pump', color: '#123456', power: 'sensor.pump_power' });
    expect(out).toHaveLength(3);
  });
});

describe('withDevices', () => {
  it('keeps the list as is with devices_source: list', () => {
    const c = normalizeConfig(baseConfig);
    expect(withDevices(c, prefs)).toBe(c);
  });

  it('takes the Energy devices with devices_source: energy', () => {
    const { devices: _d, ...noDevices } = baseConfig;
    const c = withDevices(normalizeConfig(noDevices), prefs);
    expect(c.devices.map((d) => d.name ?? d.energy)).toEqual(['Boiler', 'sensor.tv_energy', 'Pump']);
  });
});
