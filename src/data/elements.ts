import { ElementDef, ElementId } from '../types/game';

export const ELEMENTS: Record<ElementId, ElementDef> = {
  water: {
    id: 'water',
    name: '水屬性',
    shortName: '水',
    colorClass: 'text-sky-300',
    bgClass: 'bg-sky-500/20',
    borderClass: 'border-sky-400/50',
    hex: '#38bdf8',
  },
  fire: {
    id: 'fire',
    name: '火屬性',
    shortName: '火',
    colorClass: 'text-orange-300',
    bgClass: 'bg-orange-500/20',
    borderClass: 'border-orange-400/50',
    hex: '#fb923c',
  },
  earth: {
    id: 'earth',
    name: '土屬性',
    shortName: '土',
    colorClass: 'text-amber-300',
    bgClass: 'bg-amber-600/25',
    borderClass: 'border-amber-400/50',
    hex: '#d97706',
  },
  wind: {
    id: 'wind',
    name: '風屬性',
    shortName: '風',
    colorClass: 'text-emerald-300',
    bgClass: 'bg-emerald-500/20',
    borderClass: 'border-emerald-400/50',
    hex: '#34d399',
  },
  light: {
    id: 'light',
    name: '光屬性',
    shortName: '光',
    colorClass: 'text-yellow-200',
    bgClass: 'bg-yellow-400/20',
    borderClass: 'border-yellow-300/60',
    hex: '#fde047',
  },
  dark: {
    id: 'dark',
    name: '暗屬性',
    shortName: '暗',
    colorClass: 'text-purple-300',
    bgClass: 'bg-purple-500/25',
    borderClass: 'border-purple-400/60',
    hex: '#c084fc',
  },
  neutral: {
    id: 'neutral',
    name: '無屬性',
    shortName: '無',
    colorClass: 'text-slate-300',
    bgClass: 'bg-slate-500/20',
    borderClass: 'border-slate-400/40',
    hex: '#94a3b8',
  },
};

export const ALL_ELEMENT_IDS: ElementId[] = ['water', 'fire', 'earth', 'wind', 'light', 'dark', 'neutral'];

export function randomElement(exclude?: ElementId): ElementId {
  const pool = exclude ? ALL_ELEMENT_IDS.filter((e) => e !== exclude) : ALL_ELEMENT_IDS;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * 七大屬性相剋規則：
 * 水 -> 火 -> 土 -> 風 -> 水 (剋制 1.30 / 被剋 0.80)
 * 光 <-> 暗 (互剋 1.35)
 * 無屬性或同屬性：1.00
 */
export function getElementMultiplier(attacker: ElementId, defender: ElementId): number {
  if (attacker === 'neutral' || defender === 'neutral' || attacker === defender) {
    return 1.0;
  }
  if ((attacker === 'light' && defender === 'dark') || (attacker === 'dark' && defender === 'light')) {
    return 1.35;
  }
  const wins: Record<string, string> = {
    water: 'fire',
    fire: 'earth',
    earth: 'wind',
    wind: 'water',
  };
  if (wins[attacker] === defender) return 1.3;
  if (wins[defender] === attacker) return 0.8;
  return 1.0;
}
