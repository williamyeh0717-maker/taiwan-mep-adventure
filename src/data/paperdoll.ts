import { CharacterUnit, ClassId, ElementId, EquipmentInstance, EquipSlot, Rarity } from '../types/game';

export type PaperDollTier = 'white' | 'green' | 'blue' | 'purple' | 'gold';

export interface EquippedSlotVisual {
  rarity: Rarity;
  enhanceLevel?: number;
  templateId?: string;
  icon?: string;
  name?: string;
}

export type PaperDollEquips = Partial<Record<EquipSlot, EquippedSlotVisual>>;

export interface TierPalette {
  tier: PaperDollTier;
  label: string;
  main: string;
  light: string;
  dark: string;
  accent: string;
  trim: string;
  glow: string;
  isHighTier: boolean;
}

/** 5 視覺階級配色表（白／綠／藍／紫／橘金，採粗黑漫畫描邊 Q版風格） */
export const TIER_PALETTES: Record<PaperDollTier, TierPalette> = {
  white: {
    tier: 'white',
    label: '白裝・新手',
    main: '#e2e8f0',
    light: '#f8fafc',
    dark: '#94a3b8',
    accent: '#f59e0b',
    trim: '#cbd5e1',
    glow: 'rgba(226, 232, 240, 0.35)',
    isHighTier: false,
  },
  green: {
    tier: 'green',
    label: '綠裝・優良',
    main: '#22c55e',
    light: '#86efac',
    dark: '#15803d',
    accent: '#fde047',
    trim: '#bbf7d0',
    glow: 'rgba(34, 197, 94, 0.55)',
    isHighTier: false,
  },
  blue: {
    tier: 'blue',
    label: '藍裝・精良',
    main: '#0284c7',
    light: '#7dd3fc',
    dark: '#075985',
    accent: '#38bdf8',
    trim: '#e0f2fe',
    glow: 'rgba(56, 189, 248, 0.65)',
    isHighTier: false,
  },
  purple: {
    tier: 'purple',
    label: '紫裝・史詩',
    main: '#9333ea',
    light: '#d8b4fe',
    dark: '#581c87',
    accent: '#f472b6',
    trim: '#f3e8ff',
    glow: 'rgba(168, 85, 247, 0.78)',
    isHighTier: true,
  },
  gold: {
    tier: 'gold',
    label: '橘金・傳說',
    main: '#f59e0b',
    light: '#fef08a',
    dark: '#b45309',
    accent: '#fb923c',
    trim: '#fffbeb',
    glow: 'rgba(251, 191, 36, 0.92)',
    isHighTier: true,
  },
};

/** 6 種遊戲稀有度無痛映射至 5 視覺階級（super_rare 青金複用藍裝＋程式青金調色！） */
export function mapRarityToVisualTier(rarity: Rarity): { tier: PaperDollTier; isCyanGold: boolean } {
  switch (rarity) {
    case 'common':
      return { tier: 'white', isCyanGold: false };
    case 'uncommon':
      return { tier: 'green', isCyanGold: false };
    case 'rare':
      return { tier: 'blue', isCyanGold: false };
    case 'super_rare':
      return { tier: 'blue', isCyanGold: true };
    case 'epic':
      return { tier: 'purple', isCyanGold: false };
    case 'legendary':
      return { tier: 'gold', isCyanGold: false };
  }
}

export const ELEMENT_AURA_HEX: Record<ElementId, { main: string; soft: string; glow: string }> = {
  water: { main: '#38bdf8', soft: 'rgba(56, 189, 248, 0.25)', glow: 'rgba(56, 189, 248, 0.75)' },
  fire: { main: '#f97316', soft: 'rgba(249, 115, 22, 0.25)', glow: 'rgba(249, 115, 22, 0.78)' },
  wind: { main: '#2dd4bf', soft: 'rgba(45, 212, 191, 0.24)', glow: 'rgba(45, 212, 191, 0.72)' },
  earth: { main: '#eab308', soft: 'rgba(234, 179, 8, 0.24)', glow: 'rgba(234, 179, 8, 0.72)' },
  light: { main: '#fde047', soft: 'rgba(253, 224, 71, 0.26)', glow: 'rgba(253, 224, 71, 0.85)' },
  dark: { main: '#a855f7', soft: 'rgba(168, 85, 247, 0.26)', glow: 'rgba(168, 85, 247, 0.82)' },
  neutral: { main: '#94a3b8', soft: 'rgba(148, 163, 184, 0.18)', glow: 'rgba(226, 232, 240, 0.55)' },
};

/** 依角色穿戴狀態與背包清單，組裝紙娃娃視覺資料 */
export function buildPaperDollEquips(unit: CharacterUnit, bag: EquipmentInstance[]): PaperDollEquips {
  const out: PaperDollEquips = {};
  const slots: EquipSlot[] = ['weapon', 'head', 'body', 'gloves', 'feet'];
  for (const slot of slots) {
    const uid = unit.equips[slot];
    if (!uid) continue;
    const item = bag.find((b) => b.uid === uid);
    if (!item) continue;
    out[slot] = {
      rarity: item.rarity,
      enhanceLevel: item.enhanceLevel ?? 0,
      templateId: item.templateId,
      icon: item.icon,
      name: item.name,
    };
  }
  return out;
}

/** 根據裝備 templateId 取得透明去背版手持武器 PNG（12 把高畫質 Q版武器即插即顯！） */
export function getTransparentWeaponSprite(visual?: EquippedSlotVisual): string {
  const rawKey = visual?.templateId ? visual.templateId.replace(/_t\d+$/, '') : '';
  const knownWeapons = new Set([
    'wp_screwdriver',
    'wp_electrical_tape',
    'wp_pipe_wrench',
    'wp_impact_driver',
    'wp_voltage_pen',
    'wp_wire_stripper',
    'wp_torque_wrench',
    'wp_water_gun',
    'wp_tape_measure',
    'wp_barcode_scanner',
    'wp_laser_pointer',
    'wp_company_seal',
  ]);
  if (knownWeapons.has(rawKey)) {
    return `/assets/paperdoll/weapons/${rawKey}.png`;
  }
  return '/assets/paperdoll/weapons/wp_screwdriver.png';
}

/**
 * 讀取 public/assets/paperdoll/manifest.json（記錄 Phase 2 已放入的自訂 AI 透明部位 PNG）
 * 無需額外改碼：用 scripts/extract-paperdoll-layer.mjs 產出 PNG 後自動生效，且 Phase 1 零 404 請求！
 */
export type PaperDollManifest = Record<ClassId, string[]>;

const EMPTY_MANIFEST: PaperDollManifest = {
  driver: [],
  engineer: [],
  sales: [],
  assistant: [],
};

let cachedManifest: PaperDollManifest | null = null;
let manifestPromise: Promise<PaperDollManifest> | null = null;

export function getCachedPaperDollManifest(): PaperDollManifest {
  return cachedManifest ?? EMPTY_MANIFEST;
}

export function loadPaperDollManifest(): Promise<PaperDollManifest> {
  if (cachedManifest) return Promise.resolve(cachedManifest);
  if (!manifestPromise) {
    manifestPromise = fetch('/assets/paperdoll/manifest.json')
      .then((res) => (res.ok ? res.json() : EMPTY_MANIFEST))
      .then((json: Partial<PaperDollManifest>) => {
        cachedManifest = {
          driver: Array.isArray(json.driver) ? json.driver : [],
          engineer: Array.isArray(json.engineer) ? json.engineer : [],
          sales: Array.isArray(json.sales) ? json.sales : [],
          assistant: Array.isArray(json.assistant) ? json.assistant : [],
        };
        return cachedManifest;
      })
      .catch(() => {
        cachedManifest = EMPTY_MANIFEST;
        return EMPTY_MANIFEST;
      });
  }
  return manifestPromise;
}
