import { describe, expect, it } from 'vitest';
import { ConfigError, normalizeConfig, watchedEntities } from '../src/config';
import { baseConfig } from './fixtures';

const without = (key: string) => {
  const c: Record<string, unknown> = structuredClone(baseConfig);
  delete c[key];
  return c;
};

describe('normalizeConfig', () => {
  it('applies defaults', () => {
    const c = normalizeConfig(baseConfig);
    expect(c.period).toBe('auto');
    expect(c.devices_sort).toBe('energy');
    expect(c.animation).toBe(true);
    expect(c.grid.energyList).toHaveLength(2);
  });

  it('accepts a single grid energy entity', () => {
    const c = normalizeConfig({ ...baseConfig, grid: { power: 'sensor.p', energy: 'sensor.e' } });
    expect(c.grid.energyList).toEqual(['sensor.e']);
  });

  it.each(['grid', 'low_carbon', 'water'])('rejects a config without %s', (key) => {
    expect(() => normalizeConfig(without(key))).toThrow(ConfigError);
  });

  it('follows the Energy dashboard devices without a devices list, else uses the list', () => {
    expect(normalizeConfig(without('devices')).devices_source).toBe('energy');
    expect(normalizeConfig(without('devices')).devices).toEqual([]);
    expect(normalizeConfig(baseConfig).devices_source).toBe('list');
    expect(normalizeConfig({ ...baseConfig, devices_source: 'energy' }).devices).toHaveLength(5);
    expect(() => normalizeConfig({ ...baseConfig, devices: [] })).toThrow(/devices_source/);
    expect(() => normalizeConfig({ ...baseConfig, devices_source: 'auto' })).toThrow(ConfigError);
  });

  it('makes solar optional', () => {
    expect(normalizeConfig(without('solar')).solar).toBeUndefined();
  });

  it('rejects a device with no entity', () => {
    expect(() => normalizeConfig({ ...baseConfig, devices: [{ name: 'X' }] })).toThrow(/devices\[0\]/);
  });

  it('rejects bad option values', () => {
    expect(() => normalizeConfig({ ...baseConfig, devices_sort: 'name' })).toThrow(ConfigError);
    expect(() => normalizeConfig({ ...baseConfig, period: 'week' })).toThrow(ConfigError);
    expect(() => normalizeConfig({ ...baseConfig, water: { ...baseConfig.water, unit: 'gal' } })).toThrow(ConfigError);
  });

  it('lists every watched entity once', () => {
    const ids = watchedEntities(normalizeConfig(baseConfig));
    expect(ids).toContain('sensor.e_energy');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('home_tap_action', () => {
  it('accepts Home Assistant actions and checks what they need', () => {
    expect(normalizeConfig({ ...baseConfig, home_tap_action: { action: 'none' } }).home_tap_action).toEqual({ action: 'none' });
    expect(normalizeConfig(baseConfig).home_tap_action).toBeUndefined();
    expect(() => normalizeConfig({ ...baseConfig, home_tap_action: { action: 'navigate' } })).toThrow(/navigation_path/);
    expect(() => normalizeConfig({ ...baseConfig, home_tap_action: 'none' })).toThrow(ConfigError);
  });
});

describe('devices_display', () => {
  it('defaults to bubbles and accepts pie only', () => {
    expect(normalizeConfig(baseConfig).devices_display).toBe('bubbles');
    expect(normalizeConfig({ ...baseConfig, devices_display: 'pie' }).devices_display).toBe('pie');
    expect(() => normalizeConfig({ ...baseConfig, devices_display: 'bars' })).toThrow(ConfigError);
  });
});
