import rawEquipments from './mepEquipmentsRaw.json';
import { ClassId, ConsumableDef, EquipmentInstance, EquipSlot, EquipTemplate, Rarity, StatBonus } from '../types/game';

export const SLOT_LABELS: Record<EquipSlot, string> = {
  weapon: '武器',
  head: '頭部',
  body: '身體',
  gloves: '手套',
  feet: '腳',
};

export const RARITY_META: Record<
  Rarity,
  { label: string; mult: number; textClass: string; borderClass: string; bgClass: string; affixCount: number }
> = {
  common: {
    label: '普通・白',
    mult: 1.0,
    textClass: 'text-slate-200',
    borderClass: 'border-slate-500/60',
    bgClass: 'bg-slate-800/80',
    affixCount: 0,
  },
  uncommon: {
    label: '優良・綠',
    mult: 1.15,
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/70',
    bgClass: 'bg-emerald-950/60',
    affixCount: 1,
  },
  rare: {
    label: '精良・藍',
    mult: 1.32,
    textClass: 'text-sky-300',
    borderClass: 'border-sky-500/70',
    bgClass: 'bg-sky-950/60',
    affixCount: 1,
  },
  super_rare: {
    label: '稀有・青金',
    mult: 1.52,
    textClass: 'text-cyan-300',
    borderClass: 'border-cyan-400/80',
    bgClass: 'bg-cyan-950/60',
    affixCount: 2,
  },
  epic: {
    label: '史詩・紫',
    mult: 1.75,
    textClass: 'text-purple-300',
    borderClass: 'border-purple-500/80',
    bgClass: 'bg-purple-950/60',
    affixCount: 2,
  },
  legendary: {
    label: '傳說・橘金',
    mult: 2.1,
    textClass: 'text-amber-300',
    borderClass: 'border-amber-400/90',
    bgClass: 'bg-amber-950/60',
    affixCount: 3,
  },
};

interface RawEquipRow {
  id: string;
  name: string;
  series: string;
  slot: string;
  rarity: string;
  reqLevel: number;
  class1: string;
  class2: string;
  hp: number;
  mp: number;
  patk: number;
  pdef: number;
  matk: number;
  mdef: number;
  spd: number;
  desc: string;
  iconKey: string;
  iconFile?: string;
}

const SLOT_MAP: Record<string, EquipSlot> = {
  武器: 'weapon',
  頭部: 'head',
  身體: 'body',
  手套: 'gloves',
  腳: 'feet',
};

const CLASS_MAP: Record<string, ClassId> = {
  工務: 'engineer',
  業務: 'sales',
  司機: 'driver',
  行政助理: 'assistant',
};

const RARITY_MAP: Record<string, Rarity> = {
  普通: 'common',
  優良: 'uncommon',
  精良: 'rare',
  稀有: 'super_rare',
  史詩: 'epic',
  傳說: 'legendary',
};

function getDropSiteHintByLevel(reqLevel: number): string {
  if (reqLevel <= 15) return '台中初階工地 (Lv.1~15)';
  if (reqLevel <= 55) return '台中中階工地 (Lv.20~55)';
  if (reqLevel <= 110) return '台中進階商辦／豪宅工地 (Lv.65~110)';
  if (reqLevel <= 300) return '第二章中部工業區 (Lv.150~300)';
  if (reqLevel <= 550) return '第三章北部科技園區 (Lv.330~550)';
  if (reqLevel <= 800) return '第四章南部晶圓／海港 (Lv.600~800)';
  return '第五章東部離島終局秘境 (Lv.800~999)';
}

/** 完整匯入 72 系列 × 18 階 = 1,296 件機電裝備（12 系列純手持武器 ＋ 60 系列頭／身／手套／腳真實防具） */
export const EQUIPMENT_TEMPLATES: EquipTemplate[] = (rawEquipments as RawEquipRow[]).map((row) => {
  const slot = SLOT_MAP[row.slot] ?? 'body';
  const c1 = CLASS_MAP[row.class1] ?? 'engineer';
  const c2 = CLASS_MAP[row.class2] ?? 'sales';
  const defaultRarity = RARITY_MAP[row.rarity] ?? 'common';

  const baseBonus: StatBonus = {};
  if (row.hp > 0) baseBonus.hp = row.hp;
  if (row.mp > 0) baseBonus.mp = row.mp;
  if (row.patk > 0) baseBonus.patk = row.patk;
  if (row.pdef > 0) baseBonus.pdef = row.pdef;
  if (row.matk > 0) baseBonus.matk = row.matk;
  if (row.mdef > 0) baseBonus.mdef = row.mdef;
  if (row.spd > 0) baseBonus.spd = row.spd;
  // 腳部與高機動裝備附帶迴避率加成，延續九大能力值設計
  if (slot === 'feet' && row.spd > 0) {
    baseBonus.eva = Math.min(12, Math.max(1, Math.round(1 + row.reqLevel / 80)));
  }

  return {
    id: row.id,
    name: row.name,
    series: row.series,
    slot,
    icon: row.iconFile ? `/assets/equipments/${row.iconFile}` : `/assets/equipments/${row.iconKey}.png`,
    allowedClasses: [c1, c2],
    reqLevel: row.reqLevel,
    defaultRarity,
    baseBonus,
    description: row.desc,
    dropSiteHint: getDropSiteHintByLevel(row.reqLevel),
  };
});

export interface EquipmentSeriesInfo {
  iconKey: string;
  seriesName: string;
  slot: EquipSlot;
  icon: string;
  allowedClasses: [ClassId, ClassId];
  description: string;
  tiers: EquipTemplate[];
}

/** 60 種機電裝備系列索引（供圖鑑瀏覽使用） */
export const EQUIPMENT_SERIES: EquipmentSeriesInfo[] = (() => {
  const map = new Map<string, EquipmentSeriesInfo>();
  for (const eq of EQUIPMENT_TEMPLATES) {
    const iconKey = eq.id.replace(/_t\d+$/, '');
    const existing = map.get(iconKey);
    if (existing) {
      existing.tiers.push(eq);
    } else {
      map.set(iconKey, {
        iconKey,
        seriesName: eq.series ?? eq.name,
        slot: eq.slot,
        icon: eq.icon,
        allowedClasses: eq.allowedClasses,
        description: eq.description ?? '',
        tiers: [eq],
      });
    }
  }
  return Array.from(map.values());
})();

/** 相容舊版 v0.1 存檔 (EQ-H01 ~ EQ-F09) 對應至新的真實 60 張 PNG 圖示 */
const LEGACY_ID_TO_PNG: Record<string, string> = {
  'EQ-H01': '/assets/equipments/eq_insulated_helmet.png',
  'EQ-H02': '/assets/equipments/eq_laser_meter.png',
  'EQ-H03': '/assets/equipments/eq_gantt_disc.png',
  'EQ-H04': '/assets/equipments/eq_laser_level.png',
  'EQ-H05': '/assets/equipments/eq_invoice_scroll.png',
  'EQ-H06': '/assets/equipments/eq_firestop_putty.png',
  'EQ-H07': '/assets/equipments/eq_multimeter.png',
  'EQ-H08': '/assets/equipments/eq_thermal_cam.png',
  'EQ-H09': '/assets/equipments/eq_quick_union.png',
  'EQ-B01': '/assets/equipments/eq_xlpe_cable.png',
  'EQ-B02': '/assets/equipments/eq_reflective_vest.png',
  'EQ-B03': '/assets/equipments/eq_temp_sensor.png',
  'EQ-B04': '/assets/equipments/eq_prv_assembly.png',
  'EQ-B05': '/assets/equipments/eq_constant_level_valve.png',
  'EQ-B06': '/assets/equipments/eq_water_hammer_arrestor.png',
  'EQ-B07': '/assets/equipments/eq_xlpe_cable.png',
  'EQ-B08': '/assets/equipments/eq_plc_controller.png',
  'EQ-B09': '/assets/equipments/eq_prv_assembly.png',
  'EQ-G01': '/assets/equipments/eq_screwdriver.png',
  'EQ-G02': '/assets/equipments/eq_cut_proof_gloves.png',
  'EQ-G03': '/assets/equipments/eq_wire_stripper.png',
  'EQ-G04': '/assets/equipments/eq_fire_wire.png',
  'EQ-G05': '/assets/equipments/eq_torque_wrench.png',
  'EQ-G06': '/assets/equipments/eq_quote_calc.png',
  'EQ-G07': '/assets/equipments/eq_hydraulic_crimper.png',
  'EQ-G08': '/assets/equipments/eq_torque_wrench.png',
  'EQ-G09': '/assets/equipments/eq_impact_driver.png',
  'EQ-F01': '/assets/equipments/eq_cable_tester.png',
  'EQ-F02': '/assets/equipments/eq_steel_toe_boots.png',
  'EQ-F03': '/assets/equipments/eq_rubber_joint.png',
  'EQ-F04': '/assets/equipments/eq_qa_tablet.png',
  'EQ-F05': '/assets/equipments/eq_pallet_shield.png',
  'EQ-F06': '/assets/equipments/eq_anchor_bolt.png',
  'EQ-F07': '/assets/equipments/eq_biz_card_case.png',
  'EQ-F08': '/assets/equipments/eq_relief_valve.png',
  'EQ-F09': '/assets/equipments/eq_timer_relay.png',
};

/** 取得裝備對應的官方 Q版 PNG 圖示（自動相容舊存檔） */
export function getEquipIcon(item: Pick<EquipmentInstance, 'icon' | 'templateId' | 'slot'>): string {
  if (item.icon && item.icon.startsWith('/assets/equipments/')) return item.icon;
  if (LEGACY_ID_TO_PNG[item.templateId]) return LEGACY_ID_TO_PNG[item.templateId];
  const tpl = EQUIPMENT_TEMPLATES.find((t) => t.id === item.templateId);
  if (tpl) return tpl.icon;
  const fallback: Record<EquipSlot, string> = {
    weapon: '/assets/equipments/wp_screwdriver.png',
    head: '/assets/equipments/eq_insulated_helmet.png',
    body: '/assets/equipments/eq_reflective_vest.png',
    gloves: '/assets/equipments/eq_cut_proof_gloves.png',
    feet: '/assets/equipments/eq_steel_toe_boots.png',
  };
  return fallback[item.slot];
}

export const CONSUMABLES: Record<string, ConsumableDef> = {
  'ITEM-ELEM-01': {
    id: 'ITEM-ELEM-01',
    name: '三相相序轉換晶石（隨機）',
    desc: '將指定角色目前的屬性，隨機重新轉換為另外 6 種屬性之一。',
    sourceHint: '菁英怪、工地業主掉落或商店購買',
    price: 800,
  },
  'ITEM-ELEM-02': {
    id: 'ITEM-ELEM-02',
    name: '精密改管屬性指定券（自選）',
    desc: '自由指定將角色變換為 水／火／風／土／光／暗／無 任一屬性！',
    sourceHint: '高階業主稀有掉落或商店購買',
    price: 2500,
  },
  'ITEM-BAG-01': {
    id: 'ITEM-BAG-01',
    name: '大型工具箱擴充袋',
    desc: '永久擴充機電背包上限 +10 格，再也不怕裝備塞爆。',
    sourceHint: '工地通關獎勵或銀幣商店',
    price: 1200,
  },
};
