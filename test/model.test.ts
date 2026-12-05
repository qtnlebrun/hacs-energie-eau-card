import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import { buildMix, buildModel, topDevices } from '../src/model';
import { toKWh, toLitres, toLitresPerMin, toWatts } from '../src/units';
import { baseConfig, sampleHass } from './fixtures';

const e = (state: string, unit: string) => ({ entity_id: 'sensor.x', state, attributes: { unit_of_measurement: unit } });

describe('units', () => {
  it('converts to base units', () => {
    expect(toWatts(e('1.5', 'kW'))).toBe(1500);
    expect(toKWh(e('2500', 'Wh'))).toBe(2.5);
    expect(toLitres(e('0.2', 'm³'))).toBe(200);
    expect(toLitresPerMin(e('0.6', 'm³/h'))).toBeCloseTo(10);
    expect(toWatts(e('unavailable', 'W'))).toBeNull();
  });
});

describe('buildMix', () => {
  it('sorts parts from largest to smallest and drops zero parts', () => {
    const mix = buildMix(0, 800, 1000);
    expect(mix.map((m) => m.kind)).toEqual(['low_carbon', 'fossil']);
    expect(mix[0].share).toBeCloseTo(0.8);
  });

  it('returns nothing when there is no energy', () => {
    expect(buildMix(0, 0, 0)).toEqual([]);
  });
});

describe('buildModel (instant values)', () => {
  const vm = buildModel(sampleHass(), normalizeConfig(baseConfig));

  it('reads grid, solar, water and house', () => {
    expect(vm.grid.power).toBe(1000);
    expect(vm.solar?.power).toBe(500);
    expect(vm.home.power).toBe(1500);
    expect(vm.water.flow).toBe(6);
    expect(vm.grid.lowCarbonShare).toBeCloseTo(0.8);
    expect(vm.grid.lowCarbonPower).toBeCloseTo(800);
  });

  it('splits the house by power until period energy is known', () => {
    expect(vm.home.mixBasis).toBe('power');
    expect(vm.home.mix.map((m) => m.kind)).toEqual(['low_carbon', 'solar', 'fossil']);
  });

  it('keeps the top 3 devices then « Autres » = house − top 3', () => {
    expect(vm.devices.map((d) => d.name)).toEqual(['B', 'D', 'A', '']);
    expect(vm.devices[3].other).toBe(true);
    expect(vm.devices[3].power).toBe(1500 - 700 - 300 - 100);
  });

  it('uses period energy for sorting when it is known', () => {
    const withEnergy = buildModel(sampleHass(), normalizeConfig(baseConfig), {
      gridEnergy: 10,
      lowCarbonEnergy: 9,
      solarEnergy: 2,
      waterVolume: 100,
      deviceEnergy: [5, 1, 3, 0.5, 2],
    });
    expect(withEnergy.devices.map((d) => d.name)).toEqual(['A', 'C', 'E', '']);
    expect(withEnergy.devices[3].energy).toBeCloseTo(12 - 10);
    expect(withEnergy.home.mixBasis).toBe('energy');
    expect(withEnergy.grid.lowCarbonShare).toBeCloseTo(0.9);
  });
});

describe('topDevices', () => {
  it('bounds « Autres » at zero', () => {
    const out = topDevices([{ name: 'X', power: 900, energy: null }], 'power', 500, null);
    expect(out[1].power).toBe(0);
    expect(out[1].energy).toBeNull();
  });
});

describe('buildModel out of the present', () => {
  it('shows no instantaneous value and ranks devices by energy', () => {
    const config = normalizeConfig({ ...baseConfig, devices_sort: 'power' });
    const period = {
      gridEnergy: 10,
      lowCarbonEnergy: 8,
      solarEnergy: 2,
      waterVolume: 300,
      deviceEnergy: [5, 1, 3, 0.5, null],
    };
    const vm = buildModel(sampleHass(), config, period, false);
    expect(vm.live).toBe(false);
    expect(vm.grid.power).toBeNull();
    expect(vm.solar?.power).toBeNull();
    expect(vm.water.flow).toBeNull();
    expect(vm.grid.lowCarbonPower).toBeNull();
    expect(vm.devices.slice(0, 3).map((d) => d.name)).toEqual(['A', 'C', 'B']);
    expect(vm.devices.every((d) => d.power === null)).toBe(true);
    expect(vm.home.mixBasis).toBe('energy');
  });
});

describe('topDevices on a taller card', () => {
  it('shows more devices by name before « Autres »', () => {
    const vm = buildModel(sampleHass(), normalizeConfig({ ...baseConfig, devices_sort: 'power' }), undefined, true, 4);
    expect(vm.devices.map((d) => (d.other ? 'Autres' : d.name))).toEqual(['B', 'D', 'A', 'C', 'Autres']);
  });
});

describe('device icons', () => {
  it('takes the icon chosen in the entity settings when the card sets none', async () => {
    const { buildModel } = await import('../src/model');
    const { normalizeConfig } = await import('../src/config');
    const { baseConfig, sampleHass } = await import('./fixtures');
    const hass = { ...sampleHass(), entities: { 'sensor.b_power': { icon: 'mdi:fridge' } } };
    const vm = buildModel(hass, normalizeConfig(baseConfig), undefined, true, 5);
    expect(vm.devices.find((d) => d.name === 'B')?.icon).toBe('mdi:fridge');
  });
});
