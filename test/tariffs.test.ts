import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import { computeLayout, flowRadius, ringLengths } from '../src/layout';
import { buildModel } from '../src/model';
import { TEMPO_COLORS, tariffStyles, tempoKey } from '../src/tariffs';
import { baseConfig, sampleHass } from './fixtures';

describe('tempoKey', () => {
  it.each([
    ['sensor.index_hc_bleu', 'hc_bleu'],
    ['sensor.index_hp_rouge', 'hp_rouge'],
    ['sensor.compteur_heures_creuses_blanc', 'hc_blanc'],
    ['sensor.energy_hpjw', 'hp_blanc'],
    ['sensor.tic_bbrhcjr', 'hc_rouge'],
    ['sensor.meter_energyhc', 'hc_bleu'], // historic HC/HP index = blue days
    ['sensor.meter_energyhp', 'hp_bleu'],
    ['sensor.grid_offpeak_white', 'hc_blanc'],
    ['sensor.grid_peak_red', 'hp_rouge'],
  ])('%s → %s', (id, key) => {
    expect(tempoKey(id)).toBe(key);
  });

  it('returns null without HC or HP', () => {
    expect(tempoKey('sensor.grid_energy_total')).toBeNull();
  });
});

describe('tariffStyles', () => {
  it('uses explicit names and colours, then the preset, then a palette', () => {
    const states = { 'sensor.x': { entity_id: 'sensor.x', state: '1', attributes: { friendly_name: 'Compteur X' } } };
    const out = tariffStyles(
      [{ entity: 'sensor.index_hc_rouge' }, { entity: 'sensor.index_hp_bleu', name: 'Jour', color: '#123456' }, { entity: 'sensor.x' }],
      'tempo',
      states,
    );
    expect(out[0]).toEqual({ name: 'HC Rouge', color: TEMPO_COLORS.hc_rouge });
    expect(out[1]).toEqual({ name: 'Jour', color: '#123456' });
    expect(out[2].name).toBe('Compteur X');
  });
});

describe('ringLengths', () => {
  it('keeps proportions and fills the circle', () => {
    const l = ringLengths([0.75, 0.25], 100);
    expect(l[0]).toBeCloseTo(75);
    expect(l[1]).toBeCloseTo(25);
  });

  it('gives a tiny share a minimum length, taken from the others', () => {
    const l = ringLengths([0.98, 0.01, 0.01], 300, 6);
    expect(l[1]).toBe(6);
    expect(l[2]).toBe(6);
    expect(l.reduce((a, b) => a + b, 0)).toBeCloseTo(300);
  });
});

describe('flows never cross a ring', () => {
  it('starts and ends flows outside the outermost ring', () => {
    const R = 40;
    expect(flowRadius(R, 1)).toBe(R + 6 + 2 + 4);
    expect(flowRadius(R, 2)).toBe(R + 12 + 2 + 4);
    const L = computeLayout(720, 376, { gridRings: 2, homeRings: 1 });
    const start = Number(/^M([\d.]+)/.exec(L.paths.grid)![1]);
    const end = Number(/H([\d.]+)$/.exec(L.paths.grid)![1]);
    expect(start - L.grid.x).toBeCloseTo(flowRadius(L.R, 2));
    expect(L.home.x - end).toBeCloseTo(flowRadius(L.R, 1));
    // the solar flow reaches the house exactly on the clearance circle
    const m = /H([\d.]+)$/.exec(L.paths.solar)!;
    const dx = L.home.x - Number(m[1]);
    const dy = L.R * 0.34;
    expect(Math.hypot(dx, dy)).toBeCloseTo(flowRadius(L.R, 1));
  });
});

describe('tariff ring in the model', () => {
  const config = normalizeConfig({ ...baseConfig, tariffs: { preset: 'tempo' } });
  const period = {
    gridEnergy: 20,
    gridIndexEnergy: [15, 0],
    lowCarbonEnergy: 16,
    solarEnergy: 0,
    waterVolume: 0,
    deviceEnergy: [null, null, null, null, null],
  };

  it('splits the grid by index, zero parts left out', () => {
    const vm = buildModel(sampleHass(), config, period);
    expect(vm.grid.tariffs).toHaveLength(1);
    expect(vm.grid.tariffs![0]).toMatchObject({ name: 'HC Bleu', energy: 15, share: 1 });
  });

  it('has no ring without a tariffs block', () => {
    expect(buildModel(sampleHass(), normalizeConfig(baseConfig), period).grid.tariffs).toBeUndefined();
  });

  it('accepts indexes given as objects', () => {
    const c = normalizeConfig({
      ...baseConfig,
      grid: { power: 'sensor.p', energy: [{ entity: 'sensor.a', name: 'Nuit', color: '#000' }, 'sensor.b'] },
    });
    expect(c.grid.energyList).toEqual(['sensor.a', 'sensor.b']);
    expect(c.grid.indexes[0]).toEqual({ entity: 'sensor.a', name: 'Nuit', color: '#000' });
  });
});

describe('card height', () => {
  it('adds one device slot per extra row, the main columns staying in place', async () => {
    const { deviceSlots } = await import('../src/layout');
    expect(deviceSlots(376)).toBe(4);
    expect(deviceSlots(374)).toBe(4);
    expect(deviceSlots(440)).toBe(5);
    expect(deviceSlots(376 + 6 * 64)).toBe(10);
    expect(deviceSlots(2000)).toBe(10);
    const a = computeLayout(720, 376);
    const b = computeLayout(720, 568);
    expect(b.devices).toHaveLength(7);
    expect([b.solar, b.grid, b.water, b.home]).toEqual([a.solar, a.grid, a.water, a.home]);
    expect(b.devices[0].y).toBe(a.devices[0].y);
    expect(b.devices[6].y).toBe(568 - 56);
  });
});

describe('pie layout', () => {
  it('keeps the donut and legend inside the card, with more rows when taller', async () => {
    const { computeLayout, pieLayout } = await import('../src/layout');
    for (const w of [380, 500, 640]) {
      const P = pieLayout(computeLayout(w, 376));
      const outer = P.radius + P.thickness / 2;
      expect(P.cx + outer).toBeLessThanOrEqual(w);
      expect(P.legend.x + P.legend.width).toBeLessThanOrEqual(w);
      expect(P.legend.y + P.legend.rows * P.legend.step).toBeLessThanOrEqual(376);
    }
    expect(pieLayout(computeLayout(500, 568)).legend.rows).toBeGreaterThan(pieLayout(computeLayout(500, 376)).legend.rows);
    // Fewer devices than rows: centred, still inside the card.
    const full = pieLayout(computeLayout(500, 568));
    const few = pieLayout(computeLayout(500, 568), 3);
    expect(few.cy).toBeGreaterThan(full.cy);
    expect(few.legend.y + 3 * few.legend.step).toBeLessThanOrEqual(568);
  });
});
