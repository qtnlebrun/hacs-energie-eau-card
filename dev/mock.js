// Fictional entities and values, only for viewing the card outside Home Assistant.
export const config = {
  type: 'custom:energie-eau-card',
  grid: {
    power: 'sensor.grid_power',
    energy: ['sensor.index_hc_bleu', 'sensor.index_hp_bleu', 'sensor.index_hc_blanc',
      'sensor.index_hp_blanc', 'sensor.index_hc_rouge', 'sensor.index_hp_rouge'],
  },
  tariffs: { preset: 'tempo' },
  solar: { power: 'sensor.solar_power', energy: 'sensor.solar_energy' },
  low_carbon: { fossil_percentage: 'sensor.grid_fossil_fuel_percentage' },
  water: { flow: 'sensor.water_flow', volume: 'sensor.water_volume' },
  devices: [
    { name: 'Fridge', icon: 'mdi:fridge', power: 'sensor.fridge_power', energy: 'sensor.fridge_energy' },
    { name: 'Dishwasher', icon: 'mdi:dishwasher', power: 'sensor.dishwasher_power', energy: 'sensor.dishwasher_energy' },
    { name: 'Washing machine', icon: 'mdi:washing-machine', power: 'sensor.washer_power', energy: 'sensor.washer_energy' },
    { name: 'Water heater', icon: 'mdi:water-boiler', power: 'sensor.water_heater_power', energy: 'sensor.water_heater_energy' },
    { name: 'Heat pump', icon: 'mdi:heat-pump', power: 'sensor.heat_pump_power', energy: 'sensor.heat_pump_energy' },
    { name: 'EV charger', icon: 'mdi:ev-station', power: 'sensor.ev_charger_power', energy: 'sensor.ev_charger_energy' },
    { name: 'Office', icon: 'mdi:desk', power: 'sensor.office_power', energy: 'sensor.office_energy' },
    { name: 'Lights', icon: 'mdi:lightbulb-group', power: 'sensor.lights_power', energy: 'sensor.lights_energy' },
  ],
};

const W = (v, unit = 'W') => ({ state: String(v), attributes: { unit_of_measurement: unit, device_class: 'power' } });
const night = {
  'sensor.grid_power': W(650),
  'sensor.solar_power': W(0),
  'sensor.grid_fossil_fuel_percentage': { state: '15', attributes: { unit_of_measurement: '%' } },
  'sensor.water_flow': { state: '0', attributes: { unit_of_measurement: 'L/min' } },
  'sensor.water_volume': { state: '180', attributes: { unit_of_measurement: 'L' } },
  'sensor.fridge_power': W(110),
  'sensor.dishwasher_power': W(2),
  'sensor.washer_power': W(1),
  'sensor.water_heater_power': W(0),
  'sensor.heat_pump_power': W(4),
  'sensor.ev_charger_power': W(2),
  'sensor.office_power': W(90),
  'sensor.lights_power': W(40),
};
const withIds = (states) =>
  Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { entity_id: id, ...s }]));

const sunny = {
  ...night,
  'sensor.grid_power': W(6900),
  'sensor.solar_power': W(1.8, 'kW'),
  'sensor.water_flow': { state: '9', attributes: { unit_of_measurement: 'L/min' } },
  'sensor.ev_charger_power': W(7400),
  'sensor.heat_pump_power': W(1200),
};

const { solar, ...noSolarConfig } = config;

export const scenarios = {
  real: { hass: { language: 'fr', states: withIds(night) } },
  sunny: { hass: { language: 'fr', states: withIds(sunny) } },
  nosolar: { config: noSolarConfig, hass: { language: 'fr', states: withIds(night) } },
};

// Fictional hourly statistics since midnight, served as recorder/statistics_during_period would.
const HOUR = 3_600_000;
function fakeStats(states) {
  const t0 = new Date().setHours(0, 0, 0, 0);
  const hours = Math.floor((Date.now() - t0) / HOUR);
  const counter = (perHour, base = 1000) => {
    const rows = [{ start: t0 - HOUR, end: t0, change: 0, state: base }];
    let s = base;
    for (let i = 0; i < hours; i++) {
      s += perHour(i);
      rows.push({ start: t0 + i * HOUR, end: t0 + (i + 1) * HOUR, change: perHour(i), state: s });
    }
    return rows;
  };
  const night = (i) => (i < 7 ? 1 : 0.4);
  const out = {
    // Yesterday was blue, today is white: blue off-peak until 06:00, then white peak.
    'sensor.index_hc_bleu': counter((i) => (i < 6 ? night(i) : 0)),
    'sensor.index_hp_bleu': counter(() => 0),
    'sensor.index_hc_blanc': counter(() => 0),
    'sensor.index_hp_blanc': counter((i) => (i >= 6 ? 0.6 : 0)),
    'sensor.index_hc_rouge': counter(() => 0),
    'sensor.index_hp_rouge': counter(() => 0),
    'sensor.solar_energy': counter((i) => (i >= 9 && i < 17 ? 0.8 : 0)),
    'sensor.grid_fossil_fuel_percentage': Array.from({ length: hours }, (_, i) => ({
      start: t0 + i * HOUR, end: t0 + (i + 1) * HOUR, mean: 10 + (i % 8),
    })),
    'sensor.water_volume': counter((i) => (i === 7 ? 60 : i > 7 ? 5 : 0), 0),
    'sensor.ev_charger_energy': counter((i) => (i < 4 ? 2.5 : 0)),
    'sensor.water_heater_energy': counter((i) => (i >= 2 && i < 4 ? 1.1 : 0)),
    'sensor.heat_pump_energy': counter(() => 0.15),
    'sensor.fridge_energy': counter(() => 0.05),
    'sensor.office_energy': counter((i) => (i >= 8 ? 0.09 : 0.01)),
    'sensor.lights_energy': counter((i) => (i >= 18 || i < 1 ? 0.2 : 0.02)),
  };
  // Current counter states = last statistic (the hour in progress adds nothing here).
  for (const [id, rows] of Object.entries(out)) {
    const last = rows[rows.length - 1];
    if (last && 'state' in last) {
      states[id] = { entity_id: id, state: String(last.state), attributes: { unit_of_measurement: id.includes('water') ? 'L' : 'kWh' } };
    }
  }
  return out;
}

for (const s of Object.values(scenarios)) {
  const stats = fakeStats(s.hass.states);
  s.hass.callWS = async () => stats;
}
