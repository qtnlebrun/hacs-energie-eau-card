/** Geometry of the card for a given width (pixels). Pure, so it can be unit-tested. */

export const CARD_HEIGHT = 376; // 6 rows × 56 px + 5 gaps × 8 px
/** One more row of a Sections view: 56 px + 8 px gap. */
export const ROW_STEP = 64;
export const MIN_ROWS = 6;
export const MAX_ROWS = 12;
/** Device circles at the default height: the top 3 and « Autres ». */
const BASE_SLOTS = 4;

/** Device circles that fit the height: 4 at 6 rows, one more for each extra row. */
export function deviceSlots(height: number): number {
  const extra = Math.round((height - CARD_HEIGHT) / ROW_STEP);
  return BASE_SLOTS + Math.min(MAX_ROWS - MIN_ROWS, Math.max(0, extra));
}

export interface Point {
  x: number;
  y: number;
}

export interface Layout {
  width: number;
  height: number;
  narrow: boolean;
  R: number; // main circle radius
  r: number; // device circle radius
  solar: Point;
  grid: Point;
  water: Point;
  home: Point;
  devices: Point[]; // one per slot, see deviceSlots()
  busX: number; // vertical line feeding the devices
  homeOut: number; // x where flows leave the house on its right
  labelMax: number; // max width of a device label
  paths: {
    solar: string;
    grid: string;
    water: string;
    devices: string[];
  };
}

/** Radius where each ring is drawn (stroke 4 px), from the circle's radius. */
export const RING_GAP = 6; // first ring at R + 6
export const RING_STEP = 6; // second ring at R + 12
/** Flows start or stop this far outside a circle's outermost ring. */
const FLOW_CLEARANCE = 4;
const RING_HALF_STROKE = 2;

/** Distance from a circle's centre where flows must stop, for a given number of rings. */
export function flowRadius(R: number, rings: number): number {
  if (rings <= 0) return R + FLOW_CLEARANCE;
  return R + RING_GAP + (rings - 1) * RING_STEP + RING_HALF_STROKE + FLOW_CLEARANCE;
}

export interface LayoutOptions {
  gridRings?: number; // rings around the grid circle (low-carbon, tariffs)
  homeRings?: number;
  /** Pie mode: the solar/grid and water/house columns move down to the middle of a taller card. */
  centre?: boolean;
}

export function computeLayout(width: number, height = CARD_HEIGHT, opts: LayoutOptions = {}): Layout {
  const W = Math.max(width, 280);
  const narrow = W < 520;
  const R = narrow ? 30 : 40;
  const r = narrow ? 18 : 26;
  const c1 = W * (narrow ? 0.15 : 0.17);
  const c2 = W * (narrow ? 0.43 : 0.45);
  const dx = W * (narrow ? 0.64 : 0.68);
  // The solar/grid and water/house columns keep their place from the top whatever
  // the height; a taller card only adds device circles on the right.
  const shift = opts.centre ? Math.max(0, height - CARD_HEIGHT) / 2 : 0;
  const ty = 112 + shift;
  const my = 282 + shift;
  const slots = deviceSlots(height);
  const firstY = 62;
  const lastY = Math.max(CARD_HEIGHT, height) - 56;
  const step = (lastY - firstY) / (slots - 1);
  const dys = Array.from({ length: slots }, (_, i) => firstY + i * step);
  const gOut = flowRadius(R, opts.gridRings ?? 1);
  const hOut = flowRadius(R, opts.homeRings ?? 1);
  const busX = (c2 + hOut + dx - r) / 2;

  // Solar: leaves the circle on its right, turns down with a rounded elbow,
  // enters the house on its left side, above the grid flow.
  const sx = c1 + R;
  const sy = ty;
  const ey = my - R * 0.34;
  const ex = c2 - Math.sqrt(hOut * hOut - (R * 0.34) ** 2);
  const X = Math.max(sx + 14, ex - 26);
  const k = Math.min(16, (X - sx) / 2, (ey - sy) / 2);
  const solarPath = `M${sx} ${sy}H${X - k}Q${X} ${sy} ${X} ${sy + k}V${ey - k}Q${X} ${ey} ${X + k} ${ey}H${ex}`;

  const devicePath = (y: number) => {
    const startX = c2 + hOut;
    const dir = y < my ? -1 : 1;
    const kk = Math.min(10, Math.abs(y - my) / 2);
    if (kk < 1) return `M${startX} ${my}H${dx - r}`;
    return `M${startX} ${my}H${busX - kk}Q${busX} ${my} ${busX} ${my + dir * kk}V${y - dir * kk}Q${busX} ${y} ${busX + kk} ${y}H${dx - r}`;
  };

  return {
    width: W,
    height,
    narrow,
    R,
    r,
    solar: { x: c1, y: ty },
    grid: { x: c1, y: my },
    water: { x: c2, y: ty },
    home: { x: c2, y: my },
    devices: dys.map((y) => ({ x: dx, y })),
    busX,
    homeOut: c2 + hOut,
    labelMax: Math.max(40, W - (dx + r + 10) - 8),
    paths: {
      solar: solarPath,
      grid: `M${c1 + gOut} ${my}H${c2 - hOut}`,
      water: `M${c2} ${ty + R + FLOW_CLEARANCE}V${my - hOut}`,
      devices: dys.map(devicePath),
    },
  };
}

/**
 * Lengths of a ring's arcs: proportional to the shares, but never shorter than
 * `minLen`, the others shrinking to make room. Sums to the circumference.
 */
export function ringLengths(shares: number[], circumference: number, minLen = 6): number[] {
  const total = shares.reduce((a, b) => a + b, 0);
  if (total <= 0) return shares.map(() => 0);
  const raw = shares.map((s) => (s / total) * circumference);
  const small = raw.map((l) => l > 0 && l < minLen);
  const fixed = small.filter(Boolean).length * minLen;
  const rest = raw.reduce((a, l, i) => a + (small[i] ? 0 : l), 0);
  const k = rest > 0 ? Math.max(0, circumference - fixed) / rest : 0;
  return raw.map((l, i) => (l <= 0 ? 0 : small[i] ? minLen : l * k));
}

/** Dash pattern for an arc of a ring: [visible length, gap], plus its offset. */
export function arc(radius: number, start: number, share: number, gap = 2) {
  const C = 2 * Math.PI * radius;
  const len = Math.max(0, C * share - (share < 1 ? gap : 0));
  return { dasharray: `${len} ${C}`, dashoffset: `${-C * start}` };
}

/** Where the devices pie and its legend go, in place of the device circles. */
export interface PieLayout {
  cx: number;
  cy: number;
  radius: number; // middle of the donut's stroke
  thickness: number;
  /** Flow from the house to the pie: right, up the bus, to the donut's centre. */
  path: string;
  legend: { x: number; y: number; width: number; step: number; rows: number };
}

export const PIE_ROW = 22;

/**
 * `count`: legend rows actually used. The spare height (a taller card, fewer devices
 * than rows) first enlarges the donut, then spaces the legend rows, and what is
 * left centres the whole vertically.
 */
export function pieLayout(L: Layout, count?: number): PieLayout {
  const left = L.busX + 14;
  const zone = Math.max(80, L.width - 10 - left);
  const top = 30; // under the header
  const avail = L.height - 8 - top;
  let outer = Math.max(30, Math.min(L.narrow ? 46 : 62, zone / 2 - 4));
  const fit = Math.max(2, Math.floor((avail - outer * 2 - 14) / PIE_ROW));
  const used = count === undefined ? fit : Math.min(fit, Math.max(1, count));
  let spare = avail - (outer * 2 + 14 + used * PIE_ROW);
  const grow = Math.max(0, Math.min(spare / 2, zone / 2 - 4 - outer, outer * 0.6));
  outer += grow;
  spare -= grow * 2;
  const step = Math.min(30, PIE_ROW + Math.max(0, spare) / used);
  spare -= (step - PIE_ROW) * used;
  const offset = Math.max(0, spare) / 2;
  const thickness = Math.round(Math.min(outer * 0.28, L.narrow ? 16 : 20));
  const radius = outer - thickness / 2;
  const cx = left + zone / 2;
  const cy = top + offset + outer;
  const startX = L.homeOut;
  const my = L.home.y;
  const k = Math.min(10, Math.abs(my - cy) / 2);
  const dir = cy < my ? -1 : 1;
  // Ends at the donut's centre, where a spoke leaves for each slice.
  const path =
    k < 1
      ? `M${startX} ${my}H${cx}`
      : `M${startX} ${my}H${L.busX - k}Q${L.busX} ${my} ${L.busX} ${my + dir * k}V${cy - dir * k}Q${L.busX} ${cy} ${L.busX + k} ${cy}H${cx}`;
  return { cx, cy, radius, thickness, path, legend: { x: left, y: cy + outer + 14, width: zone, step, rows: fit } };
}

/** Spoke from the donut's centre to the inner edge of a slice, at the slice's middle. */
export function pieSpoke(P: PieLayout, start: number, share: number): string {
  const angle = (start + share / 2) * 2 * Math.PI; // from the top, clockwise
  const inner = P.radius - P.thickness / 2 - 3;
  const x = P.cx + inner * Math.sin(angle);
  const y = P.cy - inner * Math.cos(angle);
  return `M${P.cx} ${P.cy}L${x.toFixed(1)} ${y.toFixed(1)}`;
}
