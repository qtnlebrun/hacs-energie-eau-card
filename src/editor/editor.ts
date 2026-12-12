/**
 * Visual editor: Home Assistant's own <ha-form> for each block, plus a small list
 * editor for the devices (add, remove, reorder), which ha-form cannot do.
 */
import { mdiArrowDown, mdiArrowUp, mdiDelete, mdiPlus } from '@mdi/js';
import { LitElement, css, html, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { DeviceConfig, EnergieEauCardConfig, GridIndexConfig } from '../config';
import type { HomeAssistant } from '../types';
import { energyDevices } from '../devices';
import { editorLabels } from './labels';
import type { EnergyPrefs } from './stub';

type Schema = Record<string, unknown>;
type Cfg = EnergieEauCardConfig & Record<string, unknown>;

const entity = (name: string, filter: Record<string, unknown> = {}, required = false): Schema => ({
  name,
  required,
  selector: { entity: { domain: 'sensor', ...filter } },
});

export function mainSchema(L: Record<string, string>): Schema[] {
  const select = (name: string, options: [string, string][]): Schema => ({
    name,
    selector: { select: { mode: 'dropdown', options: options.map(([value, label]) => ({ value, label })) } },
  });
  return [
    {
      type: 'expandable',
      name: '',
      title: L.general,
      flatten: true,
      schema: [
        { name: 'title', selector: { text: {} } },
        {
          type: 'grid',
          name: '',
          schema: [
            select('period', [['auto', L.opt_auto], ['today', L.opt_today]]),
            select('devices_sort', [['energy', L.opt_sort_energy], ['power', L.opt_sort_power]]),
            select('devices_display', [['bubbles', L.opt_display_bubbles], ['pie', L.opt_display_pie]]),
          ],
        },
        { name: 'animation', selector: { boolean: {} } },
        {
          name: 'home_tap_action',
          selector: { ui_action: { actions: ['more-info', 'navigate', 'url', 'perform-action', 'none'], default_action: 'more-info' } },
        },
      ],
    },
    {
      type: 'expandable',
      name: 'grid',
      title: L.grid,
      schema: [
        entity('power', { device_class: 'power' }, true),
        { ...entity('energy', { device_class: 'energy' }, true), selector: { entity: { domain: 'sensor', device_class: 'energy', multiple: true } } },
      ],
    },
    {
      type: 'expandable',
      name: '',
      title: `${L.grid} · ${L.tariff_preset}`,
      flatten: true,
      schema: [select('tariff_preset', [['off', L.opt_preset_off], ['tempo', L.opt_preset_tempo], ['none', L.opt_preset_none]])],
    },
    {
      type: 'expandable',
      name: 'solar',
      title: L.solar,
      schema: [{ type: 'grid', name: '', schema: [entity('power', { device_class: 'power' }), entity('energy', { device_class: 'energy' })] }],
    },
    {
      type: 'expandable',
      name: 'low_carbon',
      title: L.low_carbon,
      schema: [entity('fossil_percentage', {}, true), entity('co2_intensity')],
    },
    {
      type: 'expandable',
      name: 'water',
      title: L.water,
      schema: [
        {
          type: 'grid',
          name: '',
          schema: [entity('flow', { device_class: 'volume_flow_rate' }, true), entity('volume', { device_class: ['water', 'volume'] }, true)],
        },
        select('unit', [['', L.opt_unit_auto], ['L', 'L'], ['m3', 'm³']]),
      ],
    },
  ];
}

const deviceSchema: Schema[] = [
  { type: 'grid', name: '', schema: [{ name: 'name', selector: { text: {} } }, { name: 'icon', selector: { icon: {} } }] },
  {
    type: 'grid',
    name: '',
    schema: [entity('power', { device_class: 'power' }), entity('energy', { device_class: 'energy' })],
  },
];

const ids = (energy: EnergieEauCardConfig['grid']['energy'] | undefined): string[] =>
  (Array.isArray(energy) ? energy : energy ? [energy] : []).map((e) => (typeof e === 'string' ? e : e.entity));

/** Form data → card config. Keeps name/colour of meters that stay in the list. */
export function formToConfig(old: Cfg, data: Record<string, unknown>): Cfg {
  const { tariff_preset, ...rest } = data as Record<string, unknown> & { tariff_preset?: string };
  const next = { ...old, ...rest } as Cfg;
  const grid = (rest.grid ?? old.grid ?? {}) as { power?: string; energy?: string[] };
  const previous = new Map(
    (Array.isArray(old.grid?.energy) ? old.grid.energy : old.grid?.energy ? [old.grid.energy] : [])
      .filter((e): e is GridIndexConfig => typeof e === 'object')
      .map((e) => [e.entity, e]),
  );
  next.grid = {
    ...(old.grid ?? {}),
    power: grid.power ?? '',
    energy: (grid.energy ?? []).map((id) => previous.get(id) ?? id),
  };
  if (tariff_preset === 'tempo' || tariff_preset === 'none') next.tariffs = { ...(old.tariffs ?? {}), preset: tariff_preset };
  else delete next.tariffs;
  if (!next.title) delete next.title;
  if (next.devices_display === 'bubbles') delete next.devices_display;
  // Default (more-info of the grid power) needs no key.
  const tap = next.home_tap_action as { action?: string } | undefined;
  if (!tap || !tap.action || tap.action === 'default') delete next.home_tap_action;
  if (next.water) {
    next.water = { ...next.water };
    if (!next.water.unit) delete next.water.unit;
  }
  if (next.solar && !next.solar.power && !next.solar.energy) delete next.solar;
  return next;
}

export function configToForm(c: Cfg): Record<string, unknown> {
  return {
    ...c,
    period: c.period === 'today' ? 'today' : 'auto',
    devices_sort: c.devices_sort ?? 'energy',
    devices_display: c.devices_display ?? 'bubbles',
    animation: c.animation !== false,
    grid: { power: c.grid?.power, energy: ids(c.grid?.energy) },
    tariff_preset: c.tariffs ? (c.tariffs.preset ?? 'none') : 'off',
    water: { ...c.water, unit: c.water?.unit ?? '' },
  };
}

export class EnergieEauCardEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;
  @state() private _config?: Cfg;

  setConfig(config: EnergieEauCardConfig): void {
    this._config = config as Cfg;
  }

  private _emit(config: Cfg): void {
    this._config = config;
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }));
  }

  private get _labels() {
    return editorLabels(this.hass?.locale?.language ?? this.hass?.language);
  }

  private _label = (s: Schema) => this._labels[`${s.name === 'energy' && this._inGrid(s) ? 'grid_energy' : s.name}`] ?? String(s.name);
  private _inGrid = (s: Schema) => !!(s.selector as { entity?: { multiple?: boolean } })?.entity?.multiple;
  private _helper = (s: Schema) => (s.name === 'tariff_preset' ? this._labels.tariff_help : s.name === 'home_tap_action' ? this._labels.home_tap_help : undefined);

  private _devices(): DeviceConfig[] {
    return this._config?.devices ?? [];
  }

  private _setDevices(devices: DeviceConfig[]): void {
    if (!this._config) return;
    // Following the Energy dashboard needs no list: leave the key out when it is empty.
    const { devices: _old, ...rest } = this._config;
    this._emit((this._fromEnergy() && devices.length === 0 ? rest : { ...rest, devices }) as Cfg);
  }

  /** Same default as the card: the Energy dashboard's devices when no list is given. */
  private _fromEnergy(): boolean {
    const c = this._config;
    return (c?.devices_source ?? (c?.devices ? 'list' : 'energy')) === 'energy';
  }

  private async _setFromEnergy(on: boolean): Promise<void> {
    if (!this._config || on === this._fromEnergy()) return;
    const next: Cfg = { ...this._config, devices_source: on ? 'energy' : 'list' };
    if (on) {
      if (!next.devices?.length) delete next.devices;
    } else if (!next.devices?.length) {
      // Back to a list of one's own: start from the devices followed until now.
      let prefs: EnergyPrefs | undefined;
      try {
        prefs = (await this.hass?.callWS?.<EnergyPrefs>({ type: 'energy/get_prefs' })) ?? undefined;
      } catch {
        prefs = undefined;
      }
      next.devices = energyDevices(prefs, this._config.devices);
    }
    this._emit(next);
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const L = this._labels;
    const devices = this._devices();
    const fromEnergy = this._fromEnergy();
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${configToForm(this._config)}
        .schema=${mainSchema(L)}
        .computeLabel=${this._label}
        .computeHelper=${this._helper}
        @value-changed=${(e: CustomEvent) => this._config && this._emit(formToConfig(this._config, e.detail.value))}
      ></ha-form>
      <div class="devices">
        <div class="head">${L.devices}</div>
        <div class="help">${L.devices_help}</div>
        <ha-form
          .hass=${this.hass}
          .data=${{ devices_from_energy: fromEnergy }}
          .schema=${[{ name: 'devices_from_energy', selector: { boolean: {} } }]}
          .computeLabel=${this._label}
          @value-changed=${(e: CustomEvent) => void this._setFromEnergy(!!(e.detail.value as { devices_from_energy?: boolean }).devices_from_energy)}
        ></ha-form>
        ${fromEnergy ? html`<div class="help">${L.overrides_help}</div>` : nothing}
        ${devices.map(
          (d, i) => html`
            <div class="device">
              <div class="row">
                <span class="dname">${d.name || d.power || d.energy || `${L.device} ${i + 1}`}</span>
                ${fromEnergy
                  ? nothing
                  : html`<ha-icon-button .label=${L.move_up} .path=${mdiArrowUp} ?disabled=${i === 0}
                        @click=${() => this._setDevices(move(devices, i, -1))}></ha-icon-button>
                      <ha-icon-button .label=${L.move_down} .path=${mdiArrowDown} ?disabled=${i === devices.length - 1}
                        @click=${() => this._setDevices(move(devices, i, 1))}></ha-icon-button>`}
                <ha-icon-button .label=${L.remove} .path=${mdiDelete}
                  @click=${() => this._setDevices(devices.filter((_, j) => j !== i))}></ha-icon-button>
              </div>
              <ha-form
                .hass=${this.hass}
                .data=${d}
                .schema=${deviceSchema}
                .computeLabel=${this._label}
                @value-changed=${(e: CustomEvent) =>
                  this._setDevices(devices.map((x, j) => (j === i ? clean(e.detail.value as DeviceConfig) : x)))}
              ></ha-form>
            </div>
          `,
        )}
        <button class="add" @click=${() => this._setDevices([...devices, {}])}>
          <svg viewBox="0 0 24 24"><path d=${mdiPlus}></path></svg>${fromEnergy ? L.add_override : L.add_device}
        </button>
      </div>
    `;
  }

  static styles = css`
    .devices {
      margin-top: 16px;
    }
    .head {
      font-weight: 500;
      font-size: 16px;
    }
    .help {
      color: var(--secondary-text-color);
      font-size: 13px;
      margin: 2px 0 8px;
    }
    .device {
      border: 1px solid var(--divider-color);
      border-radius: 12px;
      padding: 4px 12px 12px;
      margin-bottom: 8px;
    }
    .row {
      display: flex;
      align-items: center;
    }
    .dname {
      flex: 1;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .add {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: inherit;
      color: var(--primary-color);
      background: none;
      border: 1px solid var(--primary-color);
      border-radius: 18px;
      padding: 6px 14px;
      cursor: pointer;
    }
    .add svg {
      width: 18px;
      height: 18px;
      fill: currentColor;
    }
  `;
}

function move<T>(list: T[], i: number, delta: number): T[] {
  const out = [...list];
  const j = i + delta;
  if (j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

function clean(d: DeviceConfig): DeviceConfig {
  return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== '' && v !== undefined && v !== null)) as DeviceConfig;
}

if (!customElements.get('energie-eau-card-editor')) {
  customElements.define('energie-eau-card-editor', EnergieEauCardEditor);
}
