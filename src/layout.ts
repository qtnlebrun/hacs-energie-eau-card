/** Geometry of the card for a given width (pixels). Pure, so it can be unit-tested. */

export const CARD_HEIGHT = 376; // 6 rows × 56 px + 5 gaps × 8 px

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
  devices: Point[]; // 4 slots
  busX: number; // vertical line feeding the devices
  labelMax: number; // max width of a device label
  paths: {
    solar: string;
    grid: string;
    water: string;
    devices: string[];
  };
}

export function computeLayout(width: number, height = CARD_HEIGHT): Layout {
  const W = Math.max(width, 280);
  const narrow = W < 520;
  const R = narrow ? 30 : 40;
  const r = narrow ? 18 : 26;
  const c1 = W * 0.17;
  const c2 = W * (narrow ? 0.4 : 0.45);
  const dx = W * (narrow ? 0.6 : 0.68);
  const scaleY = height / CARD_HEIGHT;
  const ty = 112 * scaleY;
  const my = 282 * scaleY;
  const dys = [62, 148, 234, 320].map((y) => y * scaleY);
  const busX = (c2 + R + dx - r) / 2;

  // Solar: leaves the circle on its right, turns down with a rounded elbow,
  // enters the house on its left side, above the grid flow.
  const sx = c1 + R;
  const sy = ty;
  const ex = c2 - R * 0.94 - 8;
  const ey = my - R * 0.34;
  const X = Math.max(sx + 14, ex - 26);
  const k = Math.min(16, (X - sx) / 2, (ey - sy) / 2);
  const solarPath = `M${sx} ${sy}H${X - k}Q${X} ${sy} ${X} ${sy + k}V${ey - k}Q${X} ${ey} ${X + k} ${ey}H${ex}`;

  const devicePath = (y: number) => {
    const startX = c2 + R + 4;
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
    labelMax: Math.max(40, W - (dx + r + 10) - 8),
    paths: {
      solar: solarPath,
      grid: `M${c1 + R} ${my}H${c2 - R - 4}`,
      water: `M${c2} ${ty + R}V${my - R - 4}`,
      devices: dys.map(devicePath),
    },
  };
}

/** Dash pattern for an arc of a ring: [visible length, gap], plus its offset. */
export function arc(radius: number, start: number, share: number, gap = 2) {
  const C = 2 * Math.PI * radius;
  const len = Math.max(0, C * share - (share < 1 ? gap : 0));
  return { dasharray: `${len} ${C}`, dashoffset: `${-C * start}` };
}
