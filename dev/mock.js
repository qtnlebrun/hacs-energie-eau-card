// Fictional entities and values, only for viewing the card outside Home Assistant.
export const config = {
  type: 'custom:energie-eau-card',
  grid: {
    power: 'sensor.grid_power',
    energy: ['sensor.grid_energy_offpeak', 'sensor.grid_energy_peak'],
  },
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
