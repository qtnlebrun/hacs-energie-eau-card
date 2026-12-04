import type { fr } from './fr';

export const en: typeof fr = {
  name: 'Energy & Water card',
  description: 'Energy flows (grid, solar, low-carbon share), water and top devices.',
  today: 'Today',
  yesterday: 'Yesterday',
  solar: 'Solar',
  grid: 'Grid',
  water: 'Water',
  home: 'Home',
  others: 'Others',
  low_carbon: 'low-carbon',
  of_which: 'incl.',
  mix_solar: 'Solar',
  mix_low_carbon: 'Low-carbon grid',
  mix_fossil: 'Fossil grid',
  estimated_hours: '{n} h without a known fossil share, counted with the last value',
  others_hint: 'Home consumption minus the {n} devices shown (other devices and unmeasured use)',
};
