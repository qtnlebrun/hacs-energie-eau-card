/**
 * The devices the card shows: its own list, or the devices of the Energy dashboard
 * (devices_source: energy), so that a device added there appears without editing
 * the card. In that mode the card's `devices` entries only override the name, icon
 * or colour of the Energy device with the same energy (else power) sensor.
 */
import type { DeviceConfig, NormalizedConfig } from './config';
import type { EnergyPrefs } from './editor/stub';

export function energyDevices(prefs: EnergyPrefs | undefined, overrides: DeviceConfig[] = []): DeviceConfig[] {
  return (prefs?.device_consumption ?? [])
    .filter((p) => p.stat_consumption || p.stat_rate)
    .map((p) => {
      const energy = p.stat_consumption || undefined;
      const power = p.stat_rate || undefined;
      const o =
        (energy && overrides.find((d) => d.energy === energy)) || (power && overrides.find((d) => d.power === power)) || undefined;
      const name = o?.name?.trim() || p.name?.trim() || undefined;
      return {
        ...(name ? { name } : {}),
        ...(o?.icon ? { icon: o.icon } : {}),
        ...(o?.color ? { color: o.color } : {}),
        ...(power ? { power } : {}),
        ...(energy ? { energy } : {}),
      };
    });
}

/** The configuration with the devices to show. The same object in list mode. */
export function withDevices(config: NormalizedConfig, prefs?: EnergyPrefs): NormalizedConfig {
  if (config.devices_source !== 'energy') return config;
  return { ...config, devices: energyDevices(prefs, config.devices) };
}
