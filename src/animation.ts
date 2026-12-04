/** Speed of the dots on the flows, as on the official Energy distribution card. */

export const SLOWEST_S = 6;
export const FASTEST_S = 0.5;
/** Water flow treated as "full speed" (L/min): a shower is about 8 to 12 L/min. */
export const WATER_FLOW_MAX = 20;

/**
 * Seconds for one dot to travel its path: 6 s for a tiny value, down to 0.5 s at
 * `max`, linear in between. 0 means no dot (nothing flows).
 */
export function dotDuration(value: number | null, max: number): number {
  if (value === null || !(value > 0) || !(max > 0)) return 0;
  const ratio = Math.min(1, value / max);
  const s = SLOWEST_S - (SLOWEST_S - FASTEST_S) * ratio;
  return Math.round(s * 10) / 10; // steady attribute, so small changes don't restart the dot
}
