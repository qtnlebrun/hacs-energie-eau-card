/**
 * Device colours shared with Home Assistant's own Energy cards (devices graph,
 * Sankey): a device takes the graph colour of its position in the Energy
 * preferences' device list, so the same device has the same colour everywhere.
 */
import type { EnergyPrefs } from './editor/stub';
import type { DeviceConfig } from './config';

/** Home Assistant's default palette (--color-1 … --color-54), used when the theme does not define it. */
const PALETTE = [
  '#4269d0', '#f4bd4a', '#ff725c', '#6cc5b0', '#a463f2', '#ff8ab7', '#9c6b4e', '#97bbf5', '#01ab63',
  '#094bad', '#c99000', '#d84f3e', '#49a28f', '#048732', '#d96895', '#8043ce', '#7599d1', '#7a4c31',
  '#6989f4', '#ffd444', '#ff957c', '#8fe9d3', '#62cc71', '#ffadda', '#c884ff', '#badeff', '#bf8b6d',
  '#927acc', '#97ee3f', '#bf3947', '#9f5b00', '#f48758', '#8caed6', '#f2b94f', '#eff26e', '#e43872',
  '#d9b100', '#9d7a00', '#698cff', '#00d27e', '#d06800', '#009f82', '#c49200', '#cbe8ff', '#fecddf',
  '#c27eb6', '#8cd2ce', '#c4b8d9', '#f883b0', '#a49100', '#f48800', '#27d0df', '#a04a9b', '#4269d0',
];

/** Same rule as the frontend's getGraphColorByIndex: --graph-color-N, else --color-N (1-based, cycling). */
export function graphColor(index: number): string {
  const n = (index % PALETTE.length) + 1;
  return `var(--graph-color-${index + 1}, var(--color-${n}, ${PALETTE[n - 1]}))`;
}

/**
 * Colour of each configured device: its own `color` when set, else the graph colour
 * of the matching Energy device (same energy statistic, else same power sensor),
 * else undefined (the card's default device colour).
 */
export function deviceColors(devices: DeviceConfig[], prefs?: EnergyPrefs): (string | undefined)[] {
  const list = prefs?.device_consumption ?? [];
  return devices.map((d) => {
    if (d.color) return d.color;
    let i = d.energy ? list.findIndex((p) => p.stat_consumption === d.energy) : -1;
    if (i < 0 && d.power) i = list.findIndex((p) => p.stat_rate === d.power);
    return i >= 0 ? graphColor(i) : undefined;
  });
}
