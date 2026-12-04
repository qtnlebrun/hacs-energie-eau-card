/** Names and colours of the grid's tariff indexes (HC/HP, Tempo days). */
import type { GridIndexConfig, TariffPreset } from './config';
import type { HassEntity } from './types';

export const TEMPO_COLORS = {
  hc_bleu: '#8db4ef',
  hp_bleu: '#1f5fbf',
  hc_blanc: '#c3c8d0',
  hp_blanc: '#7d848f',
  hc_rouge: '#ef9a9a',
  hp_rouge: '#c62f2f',
} as const;

const PALETTE = ['#488fc2', '#8dbcdf', '#f4b400', '#e67c73', '#7e57c2', '#26a69a', '#9e9e9e'];

export interface TariffStyle {
  name: string;
  color: string;
}

const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/);

/**
 * Reads HC/HP and the Tempo colour from the entity id and its name: hc / creuses /
 * offpeak, hp / pleines / peak, bleu / blanc / rouge (blue / white / red), and the
 * Linky codes HCJB, HPJW, BBRHCJR… A Tempo index with no colour word is a blue day,
 * as with the historic "HC" / "HP" indexes.
 */
export function tempoKey(text: string): keyof typeof TEMPO_COLORS | null {
  const w = words(text);
  const has = (...k: string[]) => w.some((x) => k.includes(x));
  const code = w.map((x) => /^(?:bbr)?h([cp])j([bwr])$/.exec(x)).find(Boolean);
  let period: 'hc' | 'hp' | null = code ? (`h${code[1]}` as 'hc' | 'hp') : null;
  let colour: 'bleu' | 'blanc' | 'rouge' | null = code ? ({ b: 'bleu', w: 'blanc', r: 'rouge' } as const)[code[2] as 'b' | 'w' | 'r'] : null;
  if (!period) {
    if (has('hc', 'creuse', 'creuses', 'offpeak') || w.some((x) => /^(energy)?hc$/.test(x) || x.endsWith('hc'))) period = 'hc';
    else if (has('hp', 'pleine', 'pleines', 'peak') || w.some((x) => x.endsWith('hp'))) period = 'hp';
  }
  if (!colour) {
    if (has('rouge', 'red')) colour = 'rouge';
    else if (has('blanc', 'white')) colour = 'blanc';
    else colour = 'bleu';
  }
  return period ? (`${period}_${colour}` as keyof typeof TEMPO_COLORS) : null;
}

const LABEL: Record<keyof typeof TEMPO_COLORS, string> = {
  hc_bleu: 'HC Bleu',
  hp_bleu: 'HP Bleu',
  hc_blanc: 'HC Blanc',
  hp_blanc: 'HP Blanc',
  hc_rouge: 'HC Rouge',
  hp_rouge: 'HP Rouge',
};

/** Name and colour of each index, in config order: explicit values first, then the preset. */
export function tariffStyles(
  indexes: GridIndexConfig[],
  preset: TariffPreset,
  states: Record<string, HassEntity | undefined>,
): TariffStyle[] {
  return indexes.map((ix, i) => {
    const friendly = String(states[ix.entity]?.attributes.friendly_name ?? '');
    const key = preset === 'tempo' ? tempoKey(`${ix.entity} ${friendly}`) : null;
    return {
      name: ix.name ?? (key ? LABEL[key] : friendly || ix.entity),
      color: ix.color ?? (key ? TEMPO_COLORS[key] : PALETTE[i % PALETTE.length]),
    };
  });
}
