/** Number formatting in the user's locale. */

const nf = (lang: string, v: number, digits: number) =>
  v.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits });

export const DASH = '—';

export function formatPower(lang: string, w: number | null): string {
  if (w === null) return DASH;
  const a = Math.abs(w);
  if (a >= 1000) return `${nf(lang, w / 1000, 1)} kW`;
  return `${nf(lang, w, a > 0 && a < 10 ? 1 : 0)} W`;
}

export function formatEnergy(lang: string, kwh: number | null): string {
  if (kwh === null) return DASH;
  return `${nf(lang, kwh, kwh !== 0 && Math.abs(kwh) < 10 ? 1 : 0)} kWh`;
}

export function formatVolume(lang: string, litres: number | null, unit: 'L' | 'm3'): string {
  if (litres === null) return DASH;
  return unit === 'm3' ? `${nf(lang, litres / 1000, 2)} m³` : `${nf(lang, litres, 0)} L`;
}

export function formatFlow(lang: string, lpm: number | null): string {
  if (lpm === null) return DASH;
  return `${nf(lang, lpm, lpm > 0 && lpm < 10 ? 1 : 0)} L/min`;
}

export function formatPercent(lang: string, share: number): string {
  return `${nf(lang, share * 100, 0)} %`;
}
