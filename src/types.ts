/** Minimal Home Assistant types used by the card (no dependency on custom-card-helpers). */

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: {
    friendly_name?: string;
    unit_of_measurement?: string;
    device_class?: string;
    icon?: string;
    [key: string]: unknown;
  };
  last_changed?: string;
  last_updated?: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity | undefined>;
  language?: string;
  locale?: { language?: string; time_zone?: 'local' | 'server' | string };
  config?: { time_zone?: string };
  themes?: { darkMode?: boolean };
  callWS?<T>(msg: Record<string, unknown>): Promise<T>;
  /** WebSocket connection; the frontend keeps the Energy date selector's collection on it. */
  connection?: unknown;
  /** Entity registry entries the frontend keeps (icon chosen in the entity settings). */
  entities?: Record<string, { icon?: string | null } | undefined>;
  /** Path of the current dashboard (e.g. "lovelace"). */
  panelUrl?: string;
}

export interface LovelaceGridOptions {
  rows?: number;
  min_rows?: number;
  max_rows?: number;
  columns?: number;
  min_columns?: number;
  max_columns?: number;
}
