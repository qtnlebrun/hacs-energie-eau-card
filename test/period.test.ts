import { describe, expect, it } from 'vitest';
import { collectionWindow, findEnergyCollection, isLive, periodLabel, todayWindow } from '../src/data/period';
import { startOfDay } from '../src/data/time';
import type { HomeAssistant } from '../src/types';

const TZ = 'Europe/Paris';
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 4, 11, 0); // 4 Dec 2026, 12:00 in Paris
const today = startOfDay(NOW, TZ);
const t = { today: "Aujourd'hui", yesterday: 'Hier' };
const endOf = (dayStart: number) => dayStart + DAY - 1; // like the selector: 23:59:59.999
// Intl puts thin or narrow spaces around the range dash: compare with plain spaces.
const label = (start: number, end?: number) =>
  periodLabel({ start, end }, 'fr', t, TZ, NOW).replace(/[\u2009\u202f\u00a0]/g, ' ');

describe('period label', () => {
  it('names today and yesterday', () => {
    expect(label(today)).toBe("Aujourd'hui");
    expect(label(today, endOf(today))).toBe("Aujourd'hui");
    expect(label(today - DAY, endOf(today - DAY))).toBe('Hier');
  });

  it('shows a single day, a range in one month and across months', () => {
    expect(label(today - 3 * DAY, endOf(today - 3 * DAY))).toBe('1 déc.');
    expect(label(today - 3 * DAY, endOf(today + 3 * DAY))).toBe('1–7 déc.');
    expect(label(today - 6 * DAY, endOf(today))).toBe('28 nov. – 4 déc.');
  });

  it('adds the year when it is not the current one', () => {
    const lastYear = startOfDay(Date.UTC(2025, 11, 1, 12), TZ);
    expect(label(lastYear, endOf(lastYear + 6 * DAY))).toMatch(/2025/);
  });
});

describe('period window', () => {
  it('is live when it contains the present', () => {
    expect(isLive({ start: today }, NOW)).toBe(true);
    expect(isLive({ start: today, end: endOf(today) }, NOW)).toBe(true);
    expect(isLive({ start: today - DAY, end: endOf(today - DAY) }, NOW)).toBe(false);
    expect(isLive({ start: today + DAY }, NOW)).toBe(false);
  });

  it('starts today at midnight in the Home Assistant time zone', () => {
    const hass = { states: {}, config: { time_zone: TZ } } as HomeAssistant;
    expect(todayWindow(hass, NOW)).toEqual({ start: Date.UTC(2026, 11, 3, 23, 0) });
  });
});

describe('energy date selector lookup', () => {
  const collection = (start: Date, end?: Date) => ({ start, end, subscribe: () => () => undefined });

  it('finds the collection of the dashboard, then the former shared one', () => {
    const own = collection(new Date(today));
    const legacy = collection(new Date(today - DAY));
    const hass = { states: {}, panelUrl: 'maison', connection: { _energy_maison: own, _energy: legacy } } as HomeAssistant;
    expect(findEnergyCollection(hass)).toBe(own);
    expect(findEnergyCollection({ ...hass, panelUrl: 'autre' })).toBe(legacy);
  });

  it('uses collection_key when given', () => {
    const named = collection(new Date(today));
    const hass = { states: {}, panelUrl: 'maison', connection: { _energy_a: named } } as HomeAssistant;
    expect(findEnergyCollection(hass, 'energy_a')).toBe(named);
    expect(findEnergyCollection(hass, 'energy_b')).toBeUndefined();
  });

  it('ignores something that does not look like a collection', () => {
    const hass = { states: {}, panelUrl: 'maison', connection: { _energy_maison: { start: 'x' } } } as HomeAssistant;
    expect(findEnergyCollection(hass)).toBeUndefined();
  });

  it('reads the period', () => {
    expect(collectionWindow(collection(new Date(today), new Date(endOf(today))))).toEqual({ start: today, end: endOf(today) });
    expect(collectionWindow(collection(new Date(today)))).toEqual({ start: today, end: undefined });
    expect(collectionWindow(undefined)).toBeUndefined();
  });
});
