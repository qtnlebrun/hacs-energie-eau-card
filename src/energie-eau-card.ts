import { LitElement, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import { normalizeConfig, watchedEntities, type EnergieEauCardConfig, type NormalizedConfig } from './config';
import { formatEnergy, formatFlow, formatPercent, formatPower, formatVolume } from './format';
import { dotDuration, WATER_FLOW_MAX } from './animation';
import { arc, CARD_HEIGHT, computeLayout, RING_GAP, RING_STEP, ringLengths, type Layout } from './layout';
import { locale, strings } from './localize';
import { computePeriod, statisticIds, type StatsResult } from './data/compute';
import { fetchStatistics } from './data/statistics';
import { hourStart, startOfDay } from './data/time';
import { buildModel, type MixKind, type ViewModel } from './model';
import { styles } from './styles';
import './editor/editor';
import { getStubConfig } from './editor/stub';
import type { HomeAssistant, LovelaceGridOptions } from './types';

export const CARD_TYPE = 'energie-eau-card';
const VERSION = '0.1.0';
const REFRESH_MS = 5 * 60_000;

const ICONS = {
  solar: 'mdi:solar-power-variant',
  grid: 'mdi:transmission-tower',
  water: 'mdi:water',
  home: 'mdi:home',
  device: 'mdi:power-plug',
  others: 'mdi:dots-horizontal',
};

const MIX_COLOR: Record<MixKind, string> = {
  solar: 'var(--eec-solar)',
  low_carbon: 'var(--eec-low-carbon)',
  fossil: 'var(--eec-grid)',
};

/** Rings drawn around the grid circle: low-carbon share, then tariffs. */
const gridRings = (vm: ViewModel) =>
  ((vm.grid.lowCarbonShare ?? 0) > 0 ? 1 : 0) + (vm.grid.tariffs?.length ? 1 : 0);

export class EnergieEauCard extends LitElement {
  static styles = styles;

  private _hass?: HomeAssistant;
  @state() private _config?: NormalizedConfig;
  @state() private _width = 0;
  @state() private _height = CARD_HEIGHT;
  private _watched: string[] = [];
  private _resize?: ResizeObserver;
  @state() private _stats?: StatsResult;
  private _statsStart = 0; // period start the statistics belong to
  private _fetchedHour = 0; // hour of the last fetch
  private _fetching = false;
  private _timer?: ReturnType<typeof setInterval>;

  set hass(hass: HomeAssistant) {
    const old = this._hass;
    this._hass = hass;
    if (!old || this._watched.some((id) => old.states[id] !== hass.states[id])) {
      this.requestUpdate('hass', old);
    }
    this._maybeRefresh();
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  setConfig(config: EnergieEauCardConfig): void {
    this._config = normalizeConfig(config);
    this._watched = watchedEntities(this._config);
    this._stats = undefined;
    this._fetchedHour = 0;
    this._maybeRefresh();
  }

  getCardSize(): number {
    return 8; // Masonry view: 1 unit = 50 px
  }

  static getConfigElement(): HTMLElement {
    return document.createElement('energie-eau-card-editor');
  }

  static getStubConfig(hass: HomeAssistant) {
    return getStubConfig(hass);
  }

  getGridOptions(): LovelaceGridOptions {
    return { rows: 6, min_rows: 6, max_rows: 6, columns: 12, min_columns: 9 };
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== 'undefined') {
      this._resize = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect && (Math.round(rect.width) !== this._width || Math.round(rect.height) !== this._height)) {
          this._width = Math.round(rect.width);
          this._height = Math.max(CARD_HEIGHT, Math.round(rect.height)) || CARD_HEIGHT;
        }
      });
      this._resize.observe(this);
    }
    this._timer = setInterval(() => this._refresh(), REFRESH_MS);
    this._maybeRefresh();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._resize = undefined;
    if (this._timer) clearInterval(this._timer);
    this._timer = undefined;
  }

  private _periodStart(now = Date.now()): number {
    const h = this._hass;
    const tz = h?.locale?.time_zone === 'local' ? undefined : h?.config?.time_zone;
    return startOfDay(now, tz);
  }

  /** Fetches on first data, at each new hour and at midnight; the timer covers the rest. */
  private _maybeRefresh(): void {
    if (!this.isConnected || !this._hass || !this._config) return;
    const now = Date.now();
    if (!this._stats || hourStart(now) !== this._fetchedHour || this._periodStart(now) !== this._statsStart) {
      void this._refresh();
    }
  }

  private async _refresh(): Promise<void> {
    const hass = this._hass;
    const config = this._config;
    if (!hass || !config || this._fetching || !this.isConnected) return;
    this._fetching = true;
    const now = Date.now();
    const start = this._periodStart(now);
    this._fetchedHour = hourStart(now);
    try {
      const stats = await fetchStatistics(hass, statisticIds(config), start);
      if (config === this._config) {
        this._stats = stats;
        this._statsStart = start;
      }
    } catch (err) {
      console.warn('energie-eau-card: statistics unavailable', err);
    } finally {
      this._fetching = false;
    }
  }

  protected firstUpdated(_changed: PropertyValues): void {
    if (!this._width) this._width = this.clientWidth || 500;
  }

  private _moreInfo(entityId?: string): void {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  protected render(): TemplateResult | typeof nothing {
    if (!this._config || !this._hass) return nothing;
    const t = strings(this._hass);
    const lang = locale(this._hass);
    const period = this._stats
      ? computePeriod(this._hass, this._config, this._stats, this._statsStart)
      : undefined;
    const vm = buildModel(this._hass, this._config, period);
    const L = computeLayout(this._width || 500, this._height, {
      gridRings: gridRings(vm),
      homeRings: vm.home.mix.length ? 1 : 0,
    });

    return html`
      <ha-card>
        <div class="canvas ${L.narrow ? 'narrow' : ''}">
          ${this._renderFlows(vm, L)}
          <div class="header">
            ${this._config.title ? html`<span class="title">${this._config.title}</span> · ` : nothing}${t.today}
          </div>
          ${this._renderNodes(vm, L, lang, t)}
        </div>
      </ha-card>
    `;
  }

  private _renderFlows(vm: ViewModel, L: Layout): TemplateResult {
    const animate = this._config?.animation !== false;
    const maxPower = Math.max(
      1,
      vm.grid.power ?? 0,
      vm.solar?.power ?? 0,
      ...vm.devices.map((d) => d.power ?? 0),
    );
    const flow = (d: string, color: string, value: number | null, dashed = false, max = maxPower) => {
      const active = value !== null && value > 0;
      const dur = animate ? dotDuration(value, max) : 0;
      return svg`<path class="flow ${active ? 'active' : 'idle'} ${dashed ? 'dashed' : ''}" d=${d}
        style=${active ? `stroke:${color}` : ''}></path>${
        dur
          ? svg`<circle class="dot" r="3.5" fill=${color}>
              <animateMotion dur="${dur}s" repeatCount="indefinite" calcMode="linear" path=${d}></animateMotion>
            </circle>`
          : nothing
      }`;
    };
    const ring = (
      cx: number,
      cy: number,
      radius: number,
      parts: { color: string; start: number; share: number }[],
      track: boolean,
    ) => svg`
      ${track ? svg`<circle cx=${cx} cy=${cy} r=${radius} fill="none" stroke="var(--eec-idle)" stroke-width="4"></circle>` : nothing}
      ${parts.map((p) => {
        const a = arc(radius, p.start, p.share);
        return svg`<circle cx=${cx} cy=${cy} r=${radius} fill="none" stroke=${p.color} stroke-width="4"
          stroke-dasharray=${a.dasharray} stroke-dashoffset=${a.dashoffset}
          transform="rotate(-90 ${cx} ${cy})"></circle>`;
      })}`;
    const RR = L.R + RING_GAP;
    const hasLow = (vm.grid.lowCarbonShare ?? 0) > 0;
    const tariffParts = vm.grid.tariffs ?? [];
    let tariffRing: unknown = nothing;
    if (tariffParts.length) {
      const radius = RR + (hasLow ? RING_STEP : 0);
      const C = 2 * Math.PI * radius;
      const lengths = ringLengths(tariffParts.map((p) => p.share), C);
      let at = 0;
      tariffRing = ring(
        L.grid.x,
        L.grid.y,
        radius,
        tariffParts.map((p, i) => {
          const part = { color: p.color, start: at / C, share: lengths[i] / C };
          at += lengths[i];
          return part;
        }),
        false,
      );
    }
    let start = 0;
    const homeParts = vm.home.mix.map((m) => {
      const p = { color: MIX_COLOR[m.kind], start, share: m.share };
      start += m.share;
      return p;
    });
    const low = vm.grid.lowCarbonShare;

    return html`<svg class="flows" viewBox="0 0 ${L.width} ${L.height}" aria-hidden="true">
      ${vm.solar ? flow(L.paths.solar, 'var(--eec-solar)', vm.solar.power) : nothing}
      ${flow(L.paths.grid, 'var(--eec-grid)', vm.grid.power)}
      ${flow(L.paths.water, 'var(--eec-water)', vm.water.flow, false, WATER_FLOW_MAX)}
      ${vm.devices.map((d, i) => flow(L.paths.devices[i], 'var(--eec-device)', d.power, d.other))}
      ${low !== null && low > 0
        ? ring(L.grid.x, L.grid.y, RR, [{ color: 'var(--eec-low-carbon)', start: 0, share: low }], true)
        : nothing}
      ${tariffRing}
      ${homeParts.length ? ring(L.home.x, L.home.y, RR, homeParts, false) : nothing}
    </svg>`;
  }

  private _renderNodes(vm: ViewModel, L: Layout, lang: string, t: ReturnType<typeof strings>) {
    const node = (
      p: { x: number; y: number },
      color: string,
      icon: string,
      big: string,
      small: string,
      label: string,
      entity?: string,
      rings = 0,
      tooltip = label,
    ) => html`
      <div class="label" style="left:${p.x}px;top:${p.y - L.R - 34 - Math.max(0, rings - 1) * RING_STEP}px">${label}</div>
      <button
        class="node"
        style="left:${p.x}px;top:${p.y}px;width:${L.R * 2}px;height:${L.R * 2}px;--c:${color}"
        title=${tooltip}
        @click=${() => this._moreInfo(entity)}
      >
        <ha-icon .icon=${icon}></ha-icon><b>${big}</b><small>${small}</small>
      </button>
    `;

    const g = vm.grid;
    const lowLine =
      g.lowCarbonShare === null
        ? nothing
        : html`<div
            class="low-carbon"
            style="left:${L.grid.x}px;top:${L.grid.y + L.R + 12 + Math.max(0, gridRings(vm) - 1) * RING_STEP}px"
            title=${g.lowCarbonEstimatedHours ? t.estimated_hours.replace('{n}', String(g.lowCarbonEstimatedHours)) : ''}
          >
            ${t.of_which}
            ${g.lowCarbonEnergy !== null ? formatEnergy(lang, g.lowCarbonEnergy) : formatPower(lang, g.lowCarbonPower)}<br />${t.low_carbon}
            (${formatPercent(lang, g.lowCarbonShare)})${g.lowCarbonEstimatedHours ? '*' : ''}
          </div>`;

    const mix = vm.home.mix.length
      ? html`<div class="mix" style="left:${L.home.x}px;top:${L.home.y + L.R + 12}px">
          ${vm.home.mix.map(
            (m) => html`<span style="color:${MIX_COLOR[m.kind]}" title=${t[`mix_${m.kind}`]}>${formatPercent(lang, m.share)}</span>`,
          )}
        </div>`
      : nothing;

    const devices = vm.devices.map((d, i) => {
      const p = L.devices[i];
      const name = d.other ? t.others : d.name;
      const detail = `${formatPower(lang, d.power)} · ${formatEnergy(lang, d.energy)}`;
      return html`
        <button
          class="node small ${d.other ? 'dashed' : ''}"
          style="left:${p.x}px;top:${p.y}px;width:${L.r * 2}px;height:${L.r * 2}px;--c:var(--eec-device)"
          title=${d.other ? t.others_hint : name}
          @click=${() => this._moreInfo(d.entity)}
        >
          <ha-icon .icon=${d.other ? ICONS.others : d.icon || ICONS.device}></ha-icon>
        </button>
        <div class="dname" style="left:${p.x + L.r + 10}px;top:${p.y}px;max-width:${L.labelMax}px" title=${d.other ? t.others_hint : name}>
          ${name}<span>${detail}</span>
        </div>
      `;
    });

    return html`
      ${vm.solar
        ? node(L.solar, 'var(--eec-solar)', ICONS.solar, formatPower(lang, vm.solar.power), formatEnergy(lang, vm.solar.energy), t.solar, vm.solar.entity)
        : nothing}
      ${node(
        L.grid,
        'var(--eec-grid)',
        ICONS.grid,
        formatPower(lang, g.power),
        formatEnergy(lang, g.energy),
        t.grid,
        g.entity,
        gridRings(vm),
        g.tariffs?.length
          ? [t.grid, ...g.tariffs.map((x) => `${x.name} : ${formatEnergy(lang, x.energy)} (${formatPercent(lang, x.share)})`)].join('\n')
          : t.grid,
      )}
      ${lowLine}
      ${node(L.water, 'var(--eec-water)', ICONS.water, formatFlow(lang, vm.water.flow), formatVolume(lang, vm.water.volume, vm.water.unit), t.water, vm.water.entity)}
      ${node(L.home, 'var(--eec-home)', ICONS.home, formatPower(lang, vm.home.power), formatEnergy(lang, vm.home.energy), t.home, g.entity)}
      ${mix} ${devices}
    `;
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, EnergieEauCard);
}

declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
  }
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: 'Carte Énergie & Eau',
    description: "Flux d'énergie (réseau, solaire, part bas carbone), eau et principaux appareils.",
    preview: true,
    documentationURL: 'https://github.com/qtnlebrun/hacs-energie-eau-card',
  });
}

console.info(`%c ENERGIE-EAU-CARD %c v${VERSION} `, 'background:#0f9d58;color:#fff;font-weight:600', '');
