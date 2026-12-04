import { describe, expect, it } from 'vitest';
import '../src/energie-eau-card';
import type { EnergieEauCard } from '../src/energie-eau-card';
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

  it('takes 12 columns × 6 rows', async () => {
    const el = await mount();
    expect(el.getGridOptions()).toMatchObject({ rows: 6, min_rows: 6, max_rows: 6, columns: 12 });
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
