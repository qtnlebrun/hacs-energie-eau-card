import { en } from './translations/en';
import { fr } from './translations/fr';
import type { HomeAssistant } from './types';

export type Strings = typeof fr;
const TABLE: Record<string, Strings> = { fr, en };

export function strings(hass?: HomeAssistant): Strings {
  const lang = (hass?.locale?.language ?? hass?.language ?? 'fr').slice(0, 2);
  return TABLE[lang] ?? en;
}

export function locale(hass?: HomeAssistant): string {
  return hass?.locale?.language ?? hass?.language ?? 'fr';
}
