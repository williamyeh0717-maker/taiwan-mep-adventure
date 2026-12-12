import rawClasses from './classesRaw.json';
import { ClassDef, ClassId, DistrictId, RegionGroupId } from '../types/game';

interface RawClassRow {
  id: ClassId;
  name: string;
  roleTitle: string;
  city: string;
  district: string;
  hp: number;
  mp: number;
  patk: number;
  pdef: number;
  matk: number;
  mdef: number;
  spd: number;
  hpG: number;
  mpG: number;
  patkG: number;
  pdefG: number;
  matkG: number;
  mdefG: number;
  spdG: number;
  eva: number;
  crit: number;
  block: number;
  desc: string;
}

const DISTRICT_BY_CLASS: Record<ClassId, DistrictId> = {
  engineer: 'wuri',
  sales: 'qingshui',
  driver: 'fengyuan',
  assistant: 'xinshe',
};

const ACCENT_BY_CLASS: Record<ClassId, string> = {
  engineer: '#f59e0b',
  sales: '#38bdf8',
  driver: '#ef4444',
  assistant: '#c084fc',
};

const SPECIALTY_BY_CLASS: Record<ClassId, string> = {
  engineer: '先天 22% 高迴避 ＋ 18% 高暴擊 ＋ 行動後機率「再動一次」',
  sales: '元素法術高爆發連續打擊 ＋ 十字範圍元素轟炸',
  driver: '先天 24% 高格擋重甲鐵壁 ＋ 受擊額外 +5 怒氣快速開大',
  assistant: '光系十字治癒 ＋ 暗系橫排貫穿催繳 ＋ 光暗 +15% 專精',
};

/** 完整匯入《角色與技能法術.xlsx》四大職業官方數值與成長曲線 */
export const CLASSES: Record<ClassId, ClassDef> = (rawClasses as RawClassRow[]).reduce(
  (acc, row) => {
    const cid = row.id;
    acc[cid] = {
      id: cid,
      name: row.name,
      birthDistrict: DISTRICT_BY_CLASS[cid],
      birthDistrictName: `${row.city}${row.district}`,
      roleTitle: row.roleTitle,
      description: row.desc,
      accentColor: ACCENT_BY_CLASS[cid],
      base: {
        hp: row.hp,
        mp: row.mp,
        patk: row.patk,
        pdef: row.pdef,
        matk: row.matk,
        mdef: row.mdef,
        spd: row.spd,
        eva: row.eva,
      },
      growth: {
        hp: row.hpG,
        mp: row.mpG,
        patk: row.patkG,
        pdef: row.pdefG,
        matk: row.matkG,
        mdef: row.mdefG,
        spd: row.spdG,
      },
      baseCrit: row.crit / 100,
      baseBlock: row.block / 100,
      specialtyText: SPECIALTY_BY_CLASS[cid],
    };
    return acc;
  },
  {} as Record<ClassId, ClassDef>
);

export const CLASS_LIST: ClassDef[] = [
  CLASSES.engineer,
  CLASSES.sales,
  CLASSES.driver,
  CLASSES.assistant,
];

export const DISTRICTS: Record<
  DistrictId,
  {
    id: DistrictId;
    name: string;
    fullName: string;
    theme: string;
    homeClass: ClassId;
    mapImage: string;
    mapX: number;
    mapY: number;
  }
> = {
  wuri: {
    id: 'wuri',
    name: '烏日區',
    fullName: '台中・烏日區（高鐵特區）',
    theme: '高鐵台中站、D-One 第一大天地、聚奎居、烏日啤酒廠等 10 大地標',
    homeClass: 'engineer',
    mapImage: '/assets/maps/wuri.jpg',
    mapX: 38,
    mapY: 74,
  },
  qingshui: {
    id: 'qingshui',
    name: '清水區',
    fullName: '台中・清水區（海線港灣）',
    theme: '高美濕地、梧棲觀光漁港、海洋生態館、清水鬼洞等 8 大地標',
    homeClass: 'sales',
    mapImage: '/assets/maps/qingshui.jpg',
    mapX: 20,
    mapY: 44,
  },
  fengyuan: {
    id: 'fengyuan',
    name: '豐原區',
    fullName: '台中・豐原區（山城重工）',
    theme: '東豐綠廊、慈濟宮、廟東夜市、氣球博物館、公老坪等 9 大地標',
    homeClass: 'driver',
    mapImage: '/assets/maps/fengyuan.jpg',
    mapX: 54,
    mapY: 28,
  },
  xinshe: {
    id: 'xinshe',
    name: '新社區',
    fullName: '台中・新社區（花海山城）',
    theme: '薰衣草森林、新社花海、安妮公主花園、新社古堡、七分窯等 10 大地標',
    homeClass: 'assistant',
    mapImage: '/assets/maps/xinshe.jpg',
    mapX: 77,
    mapY: 50,
  },
};

export const REGION_GROUPS: {
  id: RegionGroupId;
  label: string;
  lvRange: string;
  subtitle: string;
  mapImage?: string;
}[] = [
  { id: 'wuri', label: '烏日區', lvRange: 'Lv.1~38', subtitle: '工務主場・10大地標', mapImage: '/assets/maps/wuri.jpg' },
  { id: 'qingshui', label: '清水區', lvRange: 'Lv.1~38', subtitle: '業務主場・8大地標', mapImage: '/assets/maps/qingshui.jpg' },
  { id: 'fengyuan', label: '豐原區', lvRange: 'Lv.1~38', subtitle: '司機主場・9大地標', mapImage: '/assets/maps/fengyuan.jpg' },
  { id: 'xinshe', label: '新社區', lvRange: 'Lv.1~38', subtitle: '助理主場・10大地標', mapImage: '/assets/maps/xinshe.jpg' },
  { id: 'tc_metro', label: '中科七期', lvRange: 'Lv.55~150', subtitle: '西屯七期・中科半導體' },
  { id: 'central', label: '彰投苗竹', lvRange: 'Lv.200~360', subtitle: '風電工業與護國神山' },
  { id: 'north', label: '桃北基', lvRange: 'Lv.420~610', subtitle: '航空城・信義金融帝國' },
  { id: 'south', label: '南台灣', lvRange: 'Lv.670~850', subtitle: '南科光電・亞灣重工' },
  { id: 'east', label: '花東終局', lvRange: 'Lv.890~999', subtitle: '終極甲方大帝 Lv.999' },
];
