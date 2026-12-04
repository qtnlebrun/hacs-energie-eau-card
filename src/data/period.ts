/**
 * The period the card shows: today, or the one picked in the Energy date selector
 * placed on the same dashboard (read from the frontend's energy collection).
 */
import type { HomeAssistant } from '../types';
import { startOfDay } from './time';

export interface PeriodWindow {
  start: number; // ms
  /** End of the period (ms), undefined = up to now. */
  end?: number;
}

/** What the card needs from the frontend's energy collection (internal API, read defensively). */
export interface EnergyCollectionLike {
  start?: Date;
  end?: Date;
  subscribe?(cb: (data: unknown) => void): () => void;
}

const DAY = 86_400_000;

/** The time zone the dashboard uses for days: Home Assistant's, unless the user chose the browser's. */
export function dayTimeZone(hass?: HomeAssistant): string | undefined {
  return hass?.locale?.time_zone === 'local' ? undefined : hass?.config?.time_zone;
}

/** True when the period contains the present: instantaneous values make sense. */
export function isLive(w: PeriodWindow, now = Date.now()): boolean {
  return w.start <= now && (w.end === undefined || w.end > now);
}

/**
 * Finds the collection of the Energy date selector: the one named by
 * `collection_key`, else the dashboard's default one (`_energy_<dashboard>`, HA
 * 2025.x and later), else the former shared one (`_energy`).
 */
export function findEnergyCollection(hass: HomeAssistant, collectionKey?: string): EnergyCollectionLike | undefined {
  const conn = hass.connection as Record<string, unknown> | undefined;
  if (!conn) return undefined;
  const keys = collectionKey
    ? [`_${collectionKey}`]
    : [...(hass.panelUrl ? [`_energy_${hass.panelUrl}`] : []), '_energy'];
  for (const k of keys) {
    const c = conn[k] as EnergyCollectionLike | undefined;
    if (c && c.start instanceof Date && typeof c.subscribe === 'function') return c;
  }
  return undefined;
}

/** The selector's period, or undefined when it cannot be read. */
export function collectionWindow(c: EnergyCollectionLike | undefined): PeriodWindow | undefined {
  const start = c?.start?.getTime();
  if (start === undefined || !Number.isFinite(start)) return undefined;
  const end = c?.end?.getTime();
  return { start, end: end !== undefined && Number.isFinite(end) ? end : undefined };
}

export function todayWindow(hass?: HomeAssistant, now = Date.now()): PeriodWindow {
  return { start: startOfDay(now, dayTimeZone(hass)) };
}

export interface PeriodLabelStrings {
  today: string;
  yesterday: string;
}

/**
 * Header text: « Aujourd'hui », « Hier », « 3 déc. », « 1–7 déc. »,
 * « 28 nov. – 4 déc. », with the year when it is not the current one.
 */
export function periodLabel(
  w: PeriodWindow,
  lang: string,
  t: PeriodLabelStrings,
  timeZone?: string,
  now = Date.now(),
): string {
  const today = startOfDay(now, timeZone);
  // The selector ends periods at 23:59:59.999: step back 1 ms to stay on the last day.
  const lastDay = w.end === undefined ? startOfDay(now, timeZone) : startOfDay(Math.max(w.start, w.end - 1), timeZone);
  const firstDay = w.start;
  if (firstDay === lastDay || (w.end === undefined && firstDay === today)) {
    if (firstDay === today) return t.today;
    if (firstDay === startOfDay(today - DAY / 2, timeZone)) return t.yesterday;
  }
  const year = (ms: number) => new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(ms);
  const showYear = year(firstDay) !== year(now) || year(lastDay) !== year(now);
  const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, { ...opts, timeZone });
  const dayMonth: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', ...(showYear ? { year: 'numeric' } : {}) };
  if (firstDay === lastDay) return fmt(dayMonth).format(firstDay);
  const range = fmt(dayMonth) as Intl.DateTimeFormat & {
    formatRange?: (a: number, b: number) => string;
  };
  if (typeof range.formatRange === 'function') return range.formatRange(firstDay, lastDay);
  return `${fmt(dayMonth).format(firstDay)} – ${fmt(dayMonth).format(lastDay)}`;
}
