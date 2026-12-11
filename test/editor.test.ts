import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/config';
import { configToForm, formToConfig, mainSchema } from '../src/editor/editor';
import { editorLabels } from '../src/editor/labels';
import { stubFromPrefs } from '../src/editor/stub';
import { baseConfig, hassWith } from './fixtures';

// Fictional Energy preferences, in the shape Home Assistant returns.
const prefs = {
  grid_sources: [
    { stat_energy_from: 'sensor.index_hc_bleu', stat_rate: 'sensor.meter_power' },
    { stat_energy_from: 'sensor.index_hp_bleu' },
    { stat_energy_from: 'sensor.index_hc_blanc' },
    { stat_energy_from: 'sensor.index_hp_blanc' },
  ],
  solar_sources: [{ stat_energy_from: 'sensor.pv_energy', stat_rate: 'sensor.pv_power' }],
  water_sources: [{ stat_energy_from: 'sensor.water_today', stat_rate: 'sensor.water_flow' }],
  device_consumption: [
    { stat_consumption: 'sensor.boiler_energy', stat_rate: 'sensor.boiler_power', name: 'Boiler ' },
    { stat_consumption: 'sensor.tv_energy', name: 'TV' },
  ],
};
const hass = hassWith({ 'sensor.co2signal_fossil_fuel_percentage': ['14', '%'], 'sensor.other': ['3', '%'] });

describe('stubFromPrefs', () => {
  const stub = stubFromPrefs(prefs, hass);

  it('fills the card from the Energy preferences', () => {
    expect(stub.grid).toEqual({
      power: 'sensor.meter_power',
      energy: ['sensor.index_hc_bleu', 'sensor.index_hp_bleu', 'sensor.index_hc_blanc', 'sensor.index_hp_blanc'],
    });
    expect(stub.solar).toEqual({ power: 'sensor.pv_power', energy: 'sensor.pv_energy' });
    expect(stub.water).toEqual({ flow: 'sensor.water_flow', volume: 'sensor.water_today' });
    // The card follows the Energy dashboard's devices by itself.
    expect(stub.devices_source).toBe('energy');
    expect(stub.devices).toBeUndefined();
  });

  it('finds the fossil share among the states', () => {
    expect(stub.low_carbon.fossil_percentage).toBe('sensor.co2signal_fossil_fuel_percentage');
  });

  it('turns on the Tempo ring when white or red day meters are present', () => {
    expect(stub.tariffs).toEqual({ preset: 'tempo' });
    const plain = stubFromPrefs({ grid_sources: [{ stat_energy_from: 'sensor.grid_offpeak' }] }, hass);
    expect(plain.tariffs).toBeUndefined();
  });

  it('reads the format used before HA 2025', () => {
    const old = stubFromPrefs(
      {
        energy_sources: [
          { type: 'grid', flow_from: [{ stat_energy_from: 'sensor.a' }, { stat_energy_from: 'sensor.b' }], power: [{ stat_rate: 'sensor.p' }] },
          { type: 'solar', stat_energy_from: 'sensor.pv' },
        ],
      },
      hass,
    );
    expect(old.grid).toEqual({ power: 'sensor.p', energy: ['sensor.a', 'sensor.b'] });
    expect(old.solar).toEqual({ energy: 'sensor.pv' });
  });

  it('gives a config the card accepts', () => {
    expect(() => normalizeConfig({ type: 'custom:energie-eau-card', ...stub })).not.toThrow();
  });
});

describe('editor form', () => {
  const config = {
    ...baseConfig,
    grid: { power: 'sensor.p', energy: [{ entity: 'sensor.a', name: 'Nuit', color: '#000' }, 'sensor.b'] },
    tariffs: { preset: 'tempo' as const },
  };

  it('shows meters as a plain entity list and the tariff preset as a choice', () => {
    const form = configToForm(config as never);
    expect(form.grid).toEqual({ power: 'sensor.p', energy: ['sensor.a', 'sensor.b'] });
    expect(form.tariff_preset).toBe('tempo');
  });

  it('keeps name and colour of meters left in the list', () => {
    const out = formToConfig(config as never, { ...configToForm(config as never), grid: { power: 'sensor.p', energy: ['sensor.b', 'sensor.a', 'sensor.c'] } });
    expect(out.grid.energy).toEqual(['sensor.b', { entity: 'sensor.a', name: 'Nuit', color: '#000' }, 'sensor.c']);
  });

  it('removes the tariffs block when the ring is turned off, and empty options', () => {
    const out = formToConfig(config as never, { ...configToForm(config as never), tariff_preset: 'off', title: '', solar: {} });
    expect(out.tariffs).toBeUndefined();
    expect(out.title).toBeUndefined();
    expect(out.solar).toBeUndefined();
    expect(out.water.unit).toBeUndefined();
  });

  it('has a label for every field', () => {
    const L = editorLabels('fr');
    const names: string[] = [];
    const walk = (s: Record<string, unknown>[]) =>
      s.forEach((f) => (f.schema ? walk(f.schema as Record<string, unknown>[]) : names.push(String(f.name))));
    walk(mainSchema(L));
    for (const n of names) expect(L[n] ?? L.grid_energy, n).toBeDefined();
    expect(editorLabels('en').devices).toBe('Devices');
  });
});

describe('editor element', () => {
  it('adds, moves and removes devices, firing config-changed', async () => {
    const { EnergieEauCardEditor } = await import('../src/editor/editor');
    const el = new EnergieEauCardEditor();
    el.hass = hass;
    el.setConfig(baseConfig as never);
    document.body.appendChild(el);
    await el.updateComplete;
    const events: { devices: unknown[] }[] = [];
    el.addEventListener('config-changed', (e) => events.push((e as CustomEvent).detail.config));

    (el.shadowRoot!.querySelector('button.add') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(events[events.length - 1].devices).toHaveLength(6);

    const buttons = el.shadowRoot!.querySelectorAll('.device')[1].querySelectorAll('ha-icon-button');
    (buttons[0] as HTMLElement).click(); // move B up
    await el.updateComplete;
    expect((events[events.length - 1].devices[0] as { name: string }).name).toBe('B');

    (el.shadowRoot!.querySelectorAll('.device')[0].querySelectorAll('ha-icon-button')[2] as HTMLElement).click();
    await el.updateComplete;
    expect(events[events.length - 1].devices).toHaveLength(5);
    expect(el.shadowRoot!.querySelectorAll('ha-form')).toHaveLength(2 + 5);
    el.remove();
  });

  it('switches between the Energy dashboard devices and a list of its own', async () => {
    const { EnergieEauCardEditor } = await import('../src/editor/editor');
    const el = new EnergieEauCardEditor();
    el.hass = { ...hass, callWS: (async () => prefs) as never };
    const { devices: _d, ...noDevices } = baseConfig;
    el.setConfig({ ...noDevices, devices_source: 'energy' } as never);
    document.body.appendChild(el);
    await el.updateComplete;
    const events: Record<string, unknown>[] = [];
    el.addEventListener('config-changed', (e) => events.push((e as CustomEvent).detail.config));
    // Following: no move buttons, the add button customises a device.
    expect(el.shadowRoot!.querySelector('button.add')!.textContent).toContain('Personnaliser');
    const toggle = el.shadowRoot!.querySelectorAll('ha-form')[1];
    toggle.dispatchEvent(new CustomEvent('value-changed', { detail: { value: { devices_from_energy: false } } }));
    await new Promise((r) => setTimeout(r, 0));
    const off = events[events.length - 1];
    expect(off.devices_source).toBe('list');
    expect(off.devices).toEqual([
      { name: 'Boiler', power: 'sensor.boiler_power', energy: 'sensor.boiler_energy' },
      { name: 'TV', energy: 'sensor.tv_energy' },
    ]);
    el.remove();
  });
});

describe('card picker', () => {
  it('builds its default config from the Energy preferences', async () => {
    const { EnergieEauCard } = await import('../src/energie-eau-card');
    const h = { ...hass, callWS: (async () => prefs) as never };
    const stub = await EnergieEauCard.getStubConfig(h);
    expect(stub.devices_source).toBe('energy');
    expect(document.createElement('energie-eau-card-editor')).toBeInstanceOf(HTMLElement);
  });
});

describe('home tap action in the editor', () => {
  it('drops the key for the default action and keeps a navigate one', () => {
    const base = { ...baseConfig } as never;
    expect(formToConfig(base, { home_tap_action: { action: 'more-info' } }).home_tap_action).toEqual({ action: 'more-info' });
    expect('home_tap_action' in formToConfig(base, { home_tap_action: undefined })).toBe(false);
    const nav = { action: 'navigate', navigation_path: '/energy' };
    expect(formToConfig(base, { home_tap_action: nav }).home_tap_action).toEqual(nav);
  });
});
