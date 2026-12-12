import { describe, expect, it } from 'vitest';
import '../src/energie-eau-card';
import type { EnergieEauCard } from '../src/energie-eau-card';
import type { HomeAssistant } from '../src/types';
import { baseConfig, sampleHass } from './fixtures';

async function mount(config: unknown = baseConfig) {
  const el = document.createElement('energie-eau-card') as EnergieEauCard;
  el.setConfig(config as never);
  el.hass = sampleHass();
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

describe('energie-eau-card', () => {
  it('registers itself and in the card picker', () => {
    expect(customElements.get('energie-eau-card')).toBeDefined();
    expect(window.customCards?.some((c) => c.type === 'energie-eau-card')).toBe(true);
  });

  it('takes 12 columns × 6 rows by default, up to 12 rows', async () => {
    const el = await mount();
    expect(el.getGridOptions()).toMatchObject({ rows: 6, min_rows: 6, max_rows: 12, columns: 12 });
  });

  it('rejects an incomplete config', () => {
    const el = document.createElement('energie-eau-card') as EnergieEauCard;
    expect(() => el.setConfig({ type: 'custom:energie-eau-card' } as never)).toThrow();
  });

  it('draws the main circles and 4 device slots', async () => {
    const el = await mount();
    const text = el.shadowRoot!.textContent!.replace(/\s+/g, ' ');
    for (const label of ['Solaire', 'Réseau', 'Eau', 'Maison', 'Autres']) expect(text).toContain(label);
    expect(el.shadowRoot!.querySelectorAll('.node.small')).toHaveLength(4);
    expect(el.shadowRoot!.querySelectorAll('.node.small.dashed')).toHaveLength(1);
  });

  it('hides the solar circle without a solar block', async () => {
    const { solar: _solar, ...noSolar } = baseConfig;
    const el = await mount(noSolar);
    expect(el.shadowRoot!.textContent).not.toContain('Solaire');
  });

  it('opens more-info on click', async () => {
    const el = await mount();
    let target = '';
    el.addEventListener('hass-more-info', (ev) => (target = (ev as CustomEvent).detail.entityId));
    (el.shadowRoot!.querySelector('button.node') as HTMLButtonElement).click();
    expect(target).toBe('sensor.solar_power');
  });
});

describe('energie-eau-card with statistics', () => {
  it('asks the recorder once and shows the period values', async () => {
    const hour = 3_600_000;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const t0 = start.getTime();
    const calls: Record<string, unknown>[] = [];
    const hass = sampleHass();
    hass.states['sensor.grid_energy_offpeak'] = { entity_id: 'sensor.grid_energy_offpeak', state: '12', attributes: { unit_of_measurement: 'kWh' } };
    hass.callWS = (async (msg: Record<string, unknown>) => {
      if (msg.type === 'energy/get_prefs') return {};
      calls.push(msg);
      return {
        'sensor.grid_energy_offpeak': [
          { start: t0 - hour, end: t0, change: 0, state: 10 },
          { start: t0, end: t0 + hour, change: 2, state: 12 },
        ],
        'sensor.fossil': [{ start: t0, end: t0 + hour, mean: 25 }],
      };
    }) as HomeAssistant['callWS'];

    const el = document.createElement('energie-eau-card') as EnergieEauCard;
    el.setConfig(baseConfig as never);
    el.hass = hass;
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ type: 'recorder/statistics_during_period', period: 'hour' });
    expect(calls[0].statistic_ids).toContain('sensor.fossil');
    const text = el.shadowRoot!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('2,0 kWh'); // grid over the period
    expect(text).toContain('dont 1,5 kWh'); // 2 kWh × (1 − 25 %)
    el.remove();
  });
});

describe('energie-eau-card animations', () => {
  it('puts a dot on each active flow, faster for more power', async () => {
    const el = await mount();
    const dots = [...el.shadowRoot!.querySelectorAll('circle.dot animateMotion')];
    // solar, grid, water, 3 devices with power, « Autres »
    expect(dots.length).toBe(7);
    const durs = dots.map((d) => Number.parseFloat(d.getAttribute('dur')!));
    expect(Math.min(...durs)).toBeGreaterThanOrEqual(0.5);
    expect(Math.max(...durs)).toBeLessThanOrEqual(6);
  });

  it('has no dot when animation is off', async () => {
    const el = await mount({ ...baseConfig, animation: false });
    expect(el.shadowRoot!.querySelectorAll('circle.dot')).toHaveLength(0);
    expect(el.shadowRoot!.querySelectorAll('path.flow.active').length).toBeGreaterThan(0);
  });
});

describe('energie-eau-card tariff ring', () => {
  it('draws one arc per tariff used, outside the low-carbon ring', async () => {
    const hour = 3_600_000;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const t0 = start.getTime();
    const hass = sampleHass();
    for (const [id, v] of [['sensor.grid_energy_offpeak', '13'], ['sensor.grid_energy_peak', '22']] as const) {
      hass.states[id] = { entity_id: id, state: v, attributes: { unit_of_measurement: 'kWh' } };
    }
    hass.callWS = (async () => ({
      'sensor.grid_energy_offpeak': [
        { start: t0 - hour, end: t0, change: 0, state: 10 },
        { start: t0, end: t0 + hour, change: 3, state: 13 },
      ],
      'sensor.grid_energy_peak': [
        { start: t0 - hour, end: t0, change: 0, state: 21 },
        { start: t0, end: t0 + hour, change: 1, state: 22 },
      ],
      'sensor.fossil': [{ start: t0, end: t0 + hour, mean: 20 }],
    })) as HomeAssistant['callWS'];
    const el = document.createElement('energie-eau-card') as EnergieEauCard;
    el.setConfig({ ...baseConfig, tariffs: { preset: 'tempo' } } as never);
    el.hass = hass;
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;

    const radii = [...el.shadowRoot!.querySelectorAll('svg.flows circle:not(.dot)')].map((c) => Number(c.getAttribute('r')));
    const R = Math.min(...radii) - 6; // innermost ring is at R + 6
    expect(radii.filter((r) => r === R + 6).length).toBeGreaterThan(0); // low-carbon / house
    expect(radii.filter((r) => r > R + 6)).toHaveLength(2); // HC Bleu + HP Bleu
    expect(el.shadowRoot!.querySelector('button.node[title*="HC Bleu"]')).not.toBeNull();
    el.remove();
  });
});

describe('energie-eau-card and the Energy date selector', () => {
  const DAY = 86_400_000;
  const hour = 3_600_000;

  function selector(start: number, end?: number) {
    const subs: ((d: unknown) => void)[] = [];
    const c = {
      start: new Date(start),
      end: end === undefined ? undefined : new Date(end),
      subscribe(cb: (d: unknown) => void) {
        subs.push(cb);
        return () => subs.splice(subs.indexOf(cb), 1);
      },
      setPeriod(s: number, e?: number) {
        c.start = new Date(s);
        c.end = e === undefined ? undefined : new Date(e);
        subs.forEach((cb) => cb({}));
      },
      subs,
    };
    return c;
  }

  async function mountWith(collection: ReturnType<typeof selector>, config: unknown = baseConfig) {
    const calls: Record<string, unknown>[] = [];
    const hass = sampleHass();
    hass.panelUrl = 'maison';
    hass.connection = { _energy_maison: collection };
    hass.callWS = (async (msg: Record<string, unknown>) => {
      if (msg.type === 'energy/get_prefs') return {};
      calls.push(msg);
      const t0 = Date.parse(msg.start_time as string) + hour;
      return {
        'sensor.grid_energy_offpeak': [
          { start: t0 - hour, end: t0, change: 0, state: 10 },
          { start: t0, end: t0 + hour, change: 4, state: 14 },
        ],
        'sensor.a_energy': [
          { start: t0 - hour, end: t0, change: 0, state: 0 },
          { start: t0, end: t0 + hour, change: 1, state: 1 },
        ],
        'sensor.fossil': [{ start: t0, end: t0 + hour, mean: 50 }],
      };
    }) as HomeAssistant['callWS'];
    const el = document.createElement('energie-eau-card') as EnergieEauCard;
    el.setConfig(config as never);
    el.hass = hass;
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    return { el, calls };
  }

  const text = (el: EnergieEauCard) => el.shadowRoot!.textContent!.replace(/\s+/g, ' ');
  const midnight = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  it('follows a past period: no instantaneous value, no dot, period in the header', async () => {
    const start = midnight() - 3 * DAY;
    const end = midnight() - 1;
    const { el, calls } = await mountWith(selector(start, end));
    expect(calls).toHaveLength(1);
    expect(Date.parse(calls[0].start_time as string)).toBe(start - hour);
    expect(Date.parse(calls[0].end_time as string)).toBe(end);
    const s = text(el);
    expect(s).not.toContain("Aujourd'hui");
    expect(s).not.toMatch(/\d W|kW\b|L\/min/);
    expect(s).toContain('4,0 kWh'); // grid over the period
    expect(s).toContain('dont 2,0 kWh');
    expect(el.shadowRoot!.querySelectorAll('circle.dot')).toHaveLength(0);
    expect(el.shadowRoot!.querySelectorAll('path.flow.active').length).toBeGreaterThan(0);
    el.remove();
  });

  it('shows instantaneous values again when the selector comes back to today', async () => {
    const sel = selector(midnight() - DAY, midnight() - 1);
    const { el, calls } = await mountWith(sel);
    expect(text(el)).toContain('Hier');
    sel.setPeriod(midnight(), midnight() + DAY - 1);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    expect(calls).toHaveLength(2);
    expect(calls[1].end_time).toBeUndefined();
    expect(text(el)).toContain("Aujourd'hui");
    expect(text(el)).toContain('1,0 kW'); // grid power
    expect(el.shadowRoot!.querySelectorAll('circle.dot').length).toBeGreaterThan(0);
    el.remove();
    expect(sel.subs).toHaveLength(0);
  });

  it('stays on today with period: today', async () => {
    const sel = selector(midnight() - 3 * DAY, midnight() - 1);
    const { el, calls } = await mountWith(sel, { ...baseConfig, period: 'today' });
    expect(text(el)).toContain("Aujourd'hui");
    expect(calls[0].end_time).toBeUndefined();
    expect(sel.subs).toHaveLength(0);
    el.remove();
  });
});

describe('energie-eau-card device colours', () => {
  it('colours each device like the Energy dashboard', async () => {
    const hass = sampleHass();
    hass.callWS = (async (msg: Record<string, unknown>) =>
      msg.type === 'energy/get_prefs'
        ? { device_consumption: [{ stat_consumption: 'sensor.d_energy' }, { stat_consumption: 'sensor.b_energy' }] }
        : {}) as HomeAssistant['callWS'];
    const el = document.createElement('energie-eau-card') as EnergieEauCard;
    el.setConfig(baseConfig as never);
    el.hass = hass;
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    const styles = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.node.small')].map((n) => n.getAttribute('style') ?? '');
    // power order: B (700 W), D (300 W), A (100 W), then « Autres »
    expect(styles[0]).toContain('--graph-color-2');
    expect(styles[1]).toContain('--graph-color-1');
    expect(styles[2]).toContain('var(--eec-device)');
    expect(styles[3]).toContain('var(--eec-others)');
    el.remove();
  });
});

describe('energie-eau-card value order', () => {
  const big = (el: EnergieEauCard) => [...el.shadowRoot!.querySelectorAll('button.node:not(.small) b')].map((b) => b.textContent);
  const details = (el: EnergieEauCard) => [...el.shadowRoot!.querySelectorAll('.dname span')].map((s) => s.textContent);

  it('puts power first when devices are ranked by power', async () => {
    const el = await mount({ ...baseConfig, devices_sort: 'power' });
    expect(big(el)).toContain('1,0 kW'); // grid power
    expect(details(el)[0]).toMatch(/^700 W · /);
    el.remove();
  });

  it('puts the period energy first when ranked by energy (default), power below', async () => {
    const el = await mount();
    expect(big(el)).not.toContain('1,0 kW');
    const smalls = [...el.shadowRoot!.querySelectorAll('button.node:not(.small) small')].map((s) => s.textContent);
    expect(smalls).toContain('1,0 kW');
    expect(smalls).toContain('6,0 L/min');
    expect(details(el)[0]).toMatch(/ · \d/);
    expect(details(el)[0]).toMatch(/W$/);
    el.remove();
  });
});

describe('energie-eau-card following the Energy dashboard devices', () => {
  it('shows the Energy devices and asks for their statistics, then follows a new one', async () => {
    const { devices: _d, ...noDevices } = baseConfig;
    let list = [{ stat_consumption: 'sensor.b_energy', stat_rate: 'sensor.b_power', name: 'Bee' }];
    const asked: string[][] = [];
    const hass = sampleHass();
    hass.callWS = (async (msg: Record<string, unknown>) => {
      if (msg.type === 'energy/get_prefs') return { device_consumption: list };
      asked.push(msg.statistic_ids as string[]);
      return {};
    }) as HomeAssistant['callWS'];
    const el = document.createElement('energie-eau-card') as EnergieEauCard;
    el.setConfig(noDevices as never);
    el.hass = hass;
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    expect(asked[0]).toContain('sensor.b_energy');
    expect(el.shadowRoot!.textContent).toContain('Bee');
    expect(el.shadowRoot!.querySelectorAll('.node.small')).toHaveLength(2); // Bee + « Autres »

    // A device added in the Energy dashboard shows up at the next reading of the preferences.
    list = [...list, { stat_consumption: 'sensor.d_energy', stat_rate: 'sensor.d_power', name: 'Dee' }];
    (el as unknown as { _prefsHour: number })._prefsHour = 0;
    (el as unknown as { _fetchedHour: number })._fetchedHour = 0;
    el.hass = { ...hass };
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).toContain('Dee');
    expect(asked[asked.length - 1]).toContain('sensor.d_energy');
    el.remove();
  });
});

describe('energie-eau-card tap on the house', () => {
  const homeButton = (el: EnergieEauCard) =>
    [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.node')].find((b) => b.title === 'Maison')!;

  it('opens the grid power details by default', async () => {
    const el = await mount();
    let target = '';
    el.addEventListener('hass-more-info', (ev) => (target = (ev as CustomEvent).detail.entityId));
    homeButton(el).click();
    expect(target).toBe('sensor.grid_power');
  });

  it('does nothing with action: none', async () => {
    const el = await mount({ ...baseConfig, home_tap_action: { action: 'none' } });
    const events: string[] = [];
    for (const n of ['hass-more-info', 'hass-action']) el.addEventListener(n, () => events.push(n));
    homeButton(el).click();
    expect(events).toEqual([]);
    expect(homeButton(el).classList.contains('static')).toBe(true);
  });

  it('hands navigate to Home Assistant', async () => {
    const tap = { action: 'navigate', navigation_path: '/lovelace/energy' };
    const el = await mount({ ...baseConfig, home_tap_action: tap });
    let detail: { config: { tap_action: unknown }; action: string } | undefined;
    el.addEventListener('hass-action', (ev) => (detail = (ev as CustomEvent).detail));
    homeButton(el).click();
    expect(detail).toEqual({ config: { entity: 'sensor.grid_power', tap_action: tap }, action: 'tap' });
  });
});

describe('energie-eau-card devices as a pie chart', () => {
  it('draws a slice and a legend row per device shown, « Autres » last', async () => {
    const el = await mount({ ...baseConfig, devices_display: 'pie' });
    const rows = [...el.shadowRoot!.querySelectorAll('.legend-row')].map((r) => r.querySelector('.lname')!.textContent);
    expect(el.shadowRoot!.querySelectorAll('.node.small')).toHaveLength(0);
    expect(el.shadowRoot!.querySelector('svg.pie')).not.toBeNull();
    expect(rows.length).toBeGreaterThan(4); // more than the 3 + « Autres » of the bubbles
    expect(rows[rows.length - 1]).toBe('Autres');
    expect(el.shadowRoot!.querySelectorAll('svg.pie .slice').length).toBeGreaterThan(0);
    // « Autres » has its own segment, and each slice its spoke from the centre.
    const slices = [...el.shadowRoot!.querySelectorAll('svg.pie .slice')];
    expect(slices[slices.length - 1].getAttribute('stroke')).toBe('var(--eec-others)');
    expect(el.shadowRoot!.querySelector('svg.flows .hub')).not.toBeNull();
  });

  it('opens a device from its legend row', async () => {
    const el = await mount({ ...baseConfig, devices_display: 'pie' });
    let target = '';
    el.addEventListener('hass-more-info', (ev) => (target = (ev as CustomEvent).detail.entityId));
    (el.shadowRoot!.querySelector('.legend-row') as HTMLButtonElement).click();
    expect(target).toMatch(/^sensor\.[a-e]_power$/);
  });
});
