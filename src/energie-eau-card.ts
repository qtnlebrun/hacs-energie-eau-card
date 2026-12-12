import { LitElement, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { state } from 'lit/decorators.js';
import { withDevices } from './devices';
import { normalizeConfig, watchedEntities, type EnergieEauCardConfig, type NormalizedConfig } from './config';
import { formatEnergy, formatFlow, formatPercent, formatPower, formatVolume } from './format';
import { dotDuration, WATER_FLOW_MAX } from './animation';
import {
  arc,
  CARD_HEIGHT,
  computeLayout,
  deviceSlots,
  MAX_ROWS,
  MIN_ROWS,
  pieLayout,
  pieSpoke,
  RING_GAP,
  RING_STEP,
  ringLengths,
  type Layout,
  type PieLayout,
} from './layout';
import { locale, strings } from './localize';
import { computePeriod, statisticIds, type StatsResult } from './data/compute';
import { fetchStatistics } from './data/statistics';
import { hourStart } from './data/time';
import {
  collectionWindow,
  dayTimeZone,
  findEnergyCollection,
  isLive,
  periodLabel,
  todayWindow,
  type EnergyCollectionLike,
  type PeriodWindow,
} from './data/period';
import { buildModel, type MixKind, type ViewModel } from './model';
import { styles } from './styles';
import './editor/editor';
import { getStubConfig, type EnergyPrefs } from './editor/stub';
import { deviceColors } from './colors';
import type { HomeAssistant, LovelaceGridOptions } from './types';

export const CARD_TYPE = 'energie-eau-card';
const VERSION = '1.5.0';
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

/** Same colour as in Home Assistant's Energy cards when known; « Autres » in grey. */
const deviceColor = (d: { other?: boolean; color?: string }) =>
  d.other ? 'var(--eec-others)' : (d.color ?? 'var(--eec-device)');

type DeviceView = ViewModel['devices'][number];

/** Slices of the devices pie: each device's share of the value shown first, as a part of the circle. */
function pieSlices(vm: ViewModel, P: PieLayout) {
  const usePower = vm.powerFirst || (vm.live && !vm.devices.some((d) => (d.energy ?? 0) > 0));
  const value = (d: DeviceView) => Math.max(0, (usePower ? d.power : d.energy) ?? 0);
  const total = vm.devices.reduce((a, d) => a + value(d), 0);
  const C = 2 * Math.PI * P.radius;
  // « Autres » always keeps a segment, at least the smallest one, even when it is (nearly) zero.
  const shares = vm.devices.map((d) => (total > 0 ? value(d) / total : 0) || (d.other && total > 0 ? 1e-6 : 0));
  const lengths = ringLengths(shares, C, 4);
  let at = 0;
  const slices = vm.devices.map((d, i) => {
    const slice = { device: d, start: at / C, share: lengths[i] / C };
    at += lengths[i];
    return slice;
  });
  return { slices, total, value };
}

/** Rings drawn around the grid circle: low-carbon share, then tariffs. */
const gridRings = (vm: ViewModel) =>
  ((vm.grid.lowCarbonShare ?? 0) > 0 ? 1 : 0) + (vm.grid.tariffs?.length ? 1 : 0);

export class EnergieEauCard extends LitElement {
  static styles = styles;

  private _hass?: HomeAssistant;
  @state() private _config?: NormalizedConfig;
  /** The configuration with the devices shown (from the Energy dashboard with devices_source: energy). */
  private _effective?: NormalizedConfig;
  @state() private _width = 0;
  @state() private _height = CARD_HEIGHT;
  private _watched: string[] = [];
  private _resize?: ResizeObserver;
  private _observed?: Element;
  @state() private _stats?: StatsResult;
  private _statsWindow?: PeriodWindow; // period the statistics belong to
  private _fetchedHour = 0; // hour of the last fetch
  private _fetching = false;
  /** Energy preferences, for the devices' colours; asked again each hour. */
  @state() private _prefs?: EnergyPrefs;
  private _prefsHour = 0;
  private _timer?: ReturnType<typeof setInterval>;
  /** Energy date selector followed (period: auto), and its period. */
  private _collection?: EnergyCollectionLike;
  private _unsubCollection?: () => void;
  @state() private _selection?: PeriodWindow;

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
    this._effective = withDevices(this._config, this._prefs);
    this._watched = watchedEntities(this._effective);
    this._stats = undefined;
    this._fetchedHour = 0;
    this._detachCollection();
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
    // 12 columns recommended; each row above 6 shows one more device.
    return { rows: MIN_ROWS, min_rows: MIN_ROWS, max_rows: MAX_ROWS, columns: 12, min_columns: 9 };
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== 'undefined') {
      // Measures the drawing area itself (inside the card's border), so the flows and
      // rings drawn in the SVG line up with the circles placed in pixels.
      this._resize = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect && (Math.round(rect.width) !== this._width || Math.round(rect.height) !== this._height)) {
          this._width = Math.round(rect.width);
          this._height = Math.round(rect.height) || CARD_HEIGHT;
        }
      });
      this._observed = undefined;
      this._observeCanvas();
    }
    this._timer = setInterval(() => {
      // A past period does not change: no need to ask again.
      if (!this._statsWindow || isLive(this._statsWindow)) void this._refresh();
    }, REFRESH_MS);
    this._maybeRefresh();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resize?.disconnect();
    this._resize = undefined;
    if (this._timer) clearInterval(this._timer);
    this._timer = undefined;
    this._detachCollection();
  }

  /**
   * period: auto follows the Energy date selector of the dashboard. The selector
   * may be created after this card, so it is looked up again on each update
   * until found.
   */
  private _attachCollection(): void {
    if (this._collection || !this._hass || this._config?.period !== 'auto') return;
    const c = findEnergyCollection(this._hass, this._config.collection_key);
    if (!c?.subscribe) return;
    this._collection = c;
    this._selection = collectionWindow(c);
    try {
      this._unsubCollection = c.subscribe(() => {
        const w = collectionWindow(c);
        if (w?.start !== this._selection?.start || w?.end !== this._selection?.end) {
          this._selection = w;
          this._maybeRefresh();
        }
      });
    } catch (err) {
      console.warn('energie-eau-card: energy date selector unavailable', err);
    }
  }

  private _detachCollection(): void {
    this._unsubCollection?.();
    this._unsubCollection = undefined;
    this._collection = undefined;
    this._selection = undefined;
  }

  /** The period shown: the selector's when followed, else today. */
  private _window(now = Date.now()): PeriodWindow {
    return this._selection ?? todayWindow(this._hass, now);
  }

  /** Fetches on first data, when the period changes and at each new hour while it is live. */
  private _maybeRefresh(): void {
    if (!this.isConnected || !this._hass || !this._config) return;
    this._attachCollection();
    const now = Date.now();
    const w = this._window(now);
    const prev = this._statsWindow;
    const changed = !prev || prev.start !== w.start || prev.end !== w.end;
    if (!this._stats || changed || (isLive(w, now) && hourStart(now) !== this._fetchedHour)) {
      void this._refresh();
    }
  }

  private async _refresh(): Promise<void> {
    const hass = this._hass;
    const config = this._config;
    if (!hass || !config || this._fetching || !this.isConnected) return;
    this._fetching = true;
    const now = Date.now();
    const w = this._window(now);
    this._fetchedHour = hourStart(now);
    if (this._prefsHour !== hourStart(now)) {
      this._prefsHour = hourStart(now);
      const prefs = Promise.resolve(hass.callWS?.<EnergyPrefs>({ type: 'energy/get_prefs' }))
        .then((p) => this._setPrefs(p ?? undefined))
        .catch(() => undefined); // no Energy dashboard: default colours, no devices to follow
      // The devices come from the Energy dashboard: know them before asking for their statistics.
      if (config.devices_source === 'energy' && !this._prefs) await prefs;
    }
    const effective = this._effective ?? config;
    try {
      const stats = await fetchStatistics(hass, statisticIds(effective), w.start, isLive(w, now) ? undefined : w.end);
      if (config === this._config) {
        this._stats = stats;
        this._statsWindow = w;
      }
    } catch (err) {
      console.warn('energie-eau-card: statistics unavailable', err);
    } finally {
      this._fetching = false;
    }
    // The period or the devices changed while the request was running: fetch again.
    const cur = this._window();
    const devicesChanged = this._effective && statisticIds(this._effective).join() !== statisticIds(effective).join();
    if (config === this._config && (cur.start !== w.start || cur.end !== w.end || devicesChanged)) void this._refresh();
  }

  /** New Energy preferences: colours, and the devices shown with devices_source: energy. */
  private _setPrefs(prefs?: EnergyPrefs): void {
    this._prefs = prefs;
    if (!this._config) return;
    const before = this._effective;
    this._effective = withDevices(this._config, prefs);
    this._watched = watchedEntities(this._effective);
    if (before && before !== this._effective && statisticIds(before).join() !== statisticIds(this._effective).join()) {
      void this._refresh(); // a device was added or removed in the Energy dashboard
    }
  }

  protected firstUpdated(_changed: PropertyValues): void {
    if (!this._width) this._width = this.clientWidth || 500;
  }

  protected updated(_changed: PropertyValues): void {
    this._observeCanvas();
  }

  private _observeCanvas(): void {
    const canvas = this.renderRoot?.querySelector('.canvas');
    if (!this._resize || !canvas || canvas === this._observed) return;
    if (this._observed) this._resize.unobserve(this._observed);
    this._resize.observe(canvas);
    this._observed = canvas;
  }

  /**
   * Click on the house: home_tap_action, else more-info of the grid power. Actions other
   * than more-info and none go to Home Assistant's own handler (hass-action), so they
   * behave as in the core cards (navigate, url, perform-action…).
   */
  private _homeTap(entity: string): void {
    const a = this._config?.home_tap_action;
    if (!a || a.action === 'more-info') return this._moreInfo(a?.entity ?? entity);
    if (a.action === 'none') return;
    this.dispatchEvent(
      new CustomEvent('hass-action', {
        detail: { config: { entity, tap_action: a }, action: 'tap' },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** Devices as a donut of their shares (the value shown first), with a legend below. */
  private _renderPie(
    vm: ViewModel,
    P: PieLayout,
    lang: string,
    t: ReturnType<typeof strings>,
    order: (instant: string, total: string) => [string, string],
  ) {
    const { slices: parts, total, value } = pieSlices(vm, P);
    const outer = P.radius + P.thickness / 2;
    const size = outer * 2;
    const name = (d: ViewModel['devices'][number]) => (d.other ? t.others : d.name);
    const pct = (d: ViewModel['devices'][number]) => (total > 0 ? formatPercent(lang, value(d) / total) : '');
    const info = (d: ViewModel['devices'][number]) =>
      [d.other ? t.others_hint.replace('{n}', String(vm.devices.length - 1)) : name(d), order(formatPower(lang, d.power), formatEnergy(lang, d.energy)).filter(Boolean).join(' · '), pct(d)]
        .filter(Boolean)
        .join('\n');
    const slices = parts.map(({ device: d, start, share }) => {
      if (!share) return nothing;
      const a = arc(P.radius, start, share, vm.devices.length > 1 ? 2 : 0);
      return svg`<circle class="slice" cx=${outer} cy=${outer} r=${P.radius} fill="none" stroke=${deviceColor(d)}
        stroke-width=${P.thickness} stroke-dasharray=${a.dasharray} stroke-dashoffset=${a.dashoffset}
        transform="rotate(-90 ${outer} ${outer})" @click=${() => this._moreInfo(d.entity)}><title>${info(d)}</title></circle>`;
    });
    const rows = vm.devices.map((d, i) => {
      const [first] = order(formatPower(lang, d.power), formatEnergy(lang, d.energy));
      return html`<button
        class="legend-row"
        style="left:${P.legend.x}px;top:${P.legend.y + i * P.legend.step}px;width:${P.legend.width}px;height:${P.legend.step}px"
        title=${info(d)}
        @click=${() => this._moreInfo(d.entity)}
      >
        <i class=${d.other ? 'dashed' : ''} style="--c:${deviceColor(d)}"></i><span class="lname">${name(d)}</span><span class="lval">${first}</span>
      </button>`;
    });
    return html`
      <svg class="pie" width=${size} height=${size} viewBox="0 0 ${size} ${size}"
        style="left:${P.cx - outer}px;top:${P.cy - outer}px;width:${size}px;height:${size}px" role="img" aria-label=${vm.devices.map((d) => `${name(d)} ${pct(d)}`).join(', ')}>
        <circle cx=${outer} cy=${outer} r=${P.radius} fill="none" stroke="var(--eec-idle)" stroke-width=${P.thickness}></circle>
        ${slices}
      </svg>
      ${rows}
    `;
  }

  private _moreInfo(entityId?: string): void {
    if (!entityId) return;
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  protected render(): TemplateResult | typeof nothing {
    if (!this._config || !this._hass) return nothing;
    const t = strings(this._hass);
    const lang = locale(this._hass);
    const w = this._window();
    const live = isLive(w);
    const sw = this._statsWindow;
    // Statistics of another period are not shown (the new ones are on their way).
    const fresh = this._stats && sw && sw.start === w.start && sw.end === w.end;
    const config = this._effective ?? this._config;
    const period = fresh ? computePeriod(this._hass, config, this._stats!, w.start, live) : undefined;
    const pie = config.devices_display === 'pie';
    // The pie's legend has a row per device shown: as many as fit under the donut.
    const slots = pie
      ? pieLayout(computeLayout(this._width || 500, this._height)).legend.rows
      : deviceSlots(this._height);
    const vm = buildModel(this._hass, config, period, live, slots - 1, deviceColors(config.devices, this._prefs));
    const L = computeLayout(this._width || 500, this._height, {
      gridRings: gridRings(vm),
      homeRings: vm.home.mix.length ? 1 : 0,
      centre: pie,
    });
    const P = pie ? pieLayout(L, vm.devices.length) : undefined;

    return html`
      <ha-card>
        <div class="canvas ${L.narrow ? 'narrow' : ''}">
          ${this._renderFlows(vm, L, P)}
          <div class="header">
            ${this._config.title ? html`<span class="title">${this._config.title}</span> · ` : nothing}${periodLabel(
              w,
              lang,
              t,
              dayTimeZone(this._hass),
            )}
          </div>
          ${this._renderNodes(vm, L, lang, t, P)}
        </div>
      </ha-card>
    `;
  }

  private _renderFlows(vm: ViewModel, L: Layout, P?: PieLayout): TemplateResult {
    // Out of the present: flows coloured where there was consumption, no dots.
    const animate = this._config?.animation !== false && vm.live;
    const v = (power: number | null, energy: number | null) => (vm.live ? power : energy);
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

    // Drawn at 1:1 scale (no viewBox stretching), in the same pixels as the circles.
    return html`<svg
      class="flows"
      width=${L.width}
      height=${L.height}
      viewBox="0 0 ${L.width} ${L.height}"
      style="width:${L.width}px;height:${L.height}px"
      aria-hidden="true"
    >
      ${vm.solar ? flow(L.paths.solar, 'var(--eec-solar)', v(vm.solar.power, vm.solar.energy)) : nothing}
      ${flow(L.paths.grid, 'var(--eec-grid)', v(vm.grid.power, vm.grid.energy))}
      ${flow(L.paths.water, 'var(--eec-water)', v(vm.water.flow, vm.water.volume), false, WATER_FLOW_MAX)}
      ${P
        ? svg`${flow(P.path, 'var(--eec-home)', v(vm.home.power, vm.home.energy))}
            ${pieSlices(vm, P).slices.map(({ device: d, start, share }) =>
              share ? flow(pieSpoke(P, start, share), deviceColor(d), v(d.power, d.energy), d.other) : nothing,
            )}
            <circle class="hub" cx=${P.cx} cy=${P.cy} r="4"></circle>`
        : vm.devices.map((d, i) => flow(L.paths.devices[i], deviceColor(d), v(d.power, d.energy), d.other))}
      ${low !== null && low > 0
        ? ring(L.grid.x, L.grid.y, RR, [{ color: 'var(--eec-low-carbon)', start: 0, share: low }], true)
        : nothing}
      ${tariffRing}
      ${homeParts.length ? ring(L.home.x, L.home.y, RR, homeParts, false) : nothing}
    </svg>`;
  }

  private _renderNodes(vm: ViewModel, L: Layout, lang: string, t: ReturnType<typeof strings>, P?: PieLayout) {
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
      onTap: (() => void) | null = () => this._moreInfo(entity),
    ) => html`
      <div class="label" style="left:${p.x}px;top:${p.y - L.R - 34 - Math.max(0, rings - 1) * RING_STEP}px">${label}</div>
      <button
        class="node ${onTap ? '' : 'static'}"
        style="left:${p.x}px;top:${p.y}px;width:${L.R * 2}px;height:${L.R * 2}px;--c:${color}"
        title=${tooltip}
        tabindex=${onTap ? 0 : -1}
        @click=${() => onTap?.()}
      >
        <ha-icon .icon=${icon}></ha-icon><b>${big}</b>${small ? html`<small>${small}</small>` : nothing}
      </button>
    `;

    // The value shown large follows the devices' order: power when they are ranked
    // by power (live period only), else the period's energy, power below it.
    // Out of the present the circles show the period's energy alone.
    const order = (instant: string, total: string): [string, string] =>
      !vm.live ? [total, ''] : vm.powerFirst ? [instant, total] : [total, instant];
    const pe = (power: number | null, energy: number | null): [string, string] =>
      order(formatPower(lang, power), formatEnergy(lang, energy));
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

    const devices = P ? this._renderPie(vm, P, lang, t, order) : vm.devices.map((d, i) => {
      const p = L.devices[i];
      const name = d.other ? t.others : d.name;
      const detail = order(formatPower(lang, d.power), formatEnergy(lang, d.energy)).filter(Boolean).join(' · ');
      return html`
        <button
          class="node small ${d.other ? 'dashed' : ''}"
          style="left:${p.x}px;top:${p.y}px;width:${L.r * 2}px;height:${L.r * 2}px;--c:${deviceColor(d)}"
          title=${d.other ? t.others_hint.replace('{n}', String(vm.devices.length - 1)) : name}
          @click=${() => this._moreInfo(d.entity)}
        >
          <ha-icon .icon=${d.other ? ICONS.others : d.icon || ICONS.device}></ha-icon>
        </button>
        <div class="dname" style="left:${p.x + L.r + 10}px;top:${p.y}px;max-width:${L.labelMax}px" title=${d.other ? t.others_hint.replace('{n}', String(vm.devices.length - 1)) : name}>
          ${name}<span>${detail}</span>
        </div>
      `;
    });

    return html`
      ${vm.solar
        ? node(L.solar, 'var(--eec-solar)', ICONS.solar, ...pe(vm.solar.power, vm.solar.energy), t.solar, vm.solar.entity)
        : nothing}
      ${node(
        L.grid,
        'var(--eec-grid)',
        ICONS.grid,
        ...pe(g.power, g.energy),
        t.grid,
        g.entity,
        gridRings(vm),
        g.tariffs?.length
          ? [t.grid, ...g.tariffs.map((x) => `${x.name} : ${formatEnergy(lang, x.energy)} (${formatPercent(lang, x.share)})`)].join('\n')
          : t.grid,
      )}
      ${lowLine}
      ${node(
        L.water,
        'var(--eec-water)',
        ICONS.water,
        ...order(formatFlow(lang, vm.water.flow), formatVolume(lang, vm.water.volume, vm.water.unit)),
        t.water,
        vm.water.entity,
      )}
      ${node(
        L.home,
        'var(--eec-home)',
        ICONS.home,
        ...pe(vm.home.power, vm.home.energy),
        t.home,
        g.entity,
        0,
        t.home,
        this._config?.home_tap_action?.action === 'none' ? null : () => this._homeTap(g.entity),
      )}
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
