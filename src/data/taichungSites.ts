import rawSites from './sitesRaw.json';
import { MONSTERS } from './monsters';
import { ConstructionSite, DistrictId, RegionGroupId } from '../types/game';

interface RawSiteRow {
  id: string;
  city: string;
  district: string;
  order: number;
  name: string;
  reqLevel: number;
  mobCount: number;
  isDemonSite: boolean;
  bossLabel: string;
}

function mapRegionGroup(city: string, district: string): { regionGroup: RegionGroupId; districtId: DistrictId } {
  if (district === '烏日區') return { regionGroup: 'wuri', districtId: 'wuri' };
  if (district === '清水區') return { regionGroup: 'qingshui', districtId: 'qingshui' };
  if (district === '豐原區') return { regionGroup: 'fengyuan', districtId: 'fengyuan' };
  if (district === '新社區') return { regionGroup: 'xinshe', districtId: 'xinshe' };
  if (city === '台中市') return { regionGroup: 'tc_metro', districtId: 'wuri' };
  if (city.includes('彰投')) return { regionGroup: 'central', districtId: 'fengyuan' };
  if (city.includes('桃北')) return { regionGroup: 'north', districtId: 'wuri' };
  if (city.includes('南台灣')) return { regionGroup: 'south', districtId: 'qingshui' };
  return { regionGroup: 'east', districtId: 'xinshe' };
}

const ALL_BOSSES = MONSTERS.filter((m) => m.isBoss);
const ALL_REGULAR_MOBS = MONSTERS.filter((m) => !m.isBoss);

function matchBossForSite(site: RawSiteRow): string {
  // 從 bossLabel（如「第 10 支（景點首領）・高鐵站務包商・林主任（業主）」）精準比對 Boss 名稱
  const parts = site.bossLabel.split('・');
  const bossCoreName = parts.slice(1).join('・').trim();
  const exact = ALL_BOSSES.find((b) => b.name === bossCoreName || site.bossLabel.includes(b.name));
  if (exact) return exact.id;

  // Fallback：依序或最近等級匹配
  const near = [...ALL_BOSSES].sort((a, b) => Math.abs(a.maxLevel - site.reqLevel) - Math.abs(b.maxLevel - site.reqLevel));
  return near[0]?.id ?? MONSTERS[0].id;
}

function pickMonsterPoolForLevel(reqLevel: number): string[] {
  // 挑選與景點建議等級最相近的一組真實工地怪物（涵蓋一般與菁英）
  const sorted = [...ALL_REGULAR_MOBS].sort(
    (a, b) => Math.abs(a.maxLevel - reqLevel) - Math.abs(b.maxLevel - reqLevel)
  );
  const topBand = sorted.slice(0, 10).map((m) => m.id);
  return topBand.length > 0 ? topBand : [MONSTERS[0].id];
}

/** 完整匯入《台灣景點與大魔王》57 座真實台灣景點與大魔王關卡（涵蓋台中四區 37 景點＋全台 20 遠征景點至 Lv.999） */
export const TAICHUNG_SITES: ConstructionSite[] = (rawSites as RawSiteRow[]).map((row) => {
  const { regionGroup, districtId } = mapRegionGroup(row.city, row.district);
  const bossId = matchBossForSite(row);
  const boss = ALL_BOSSES.find((b) => b.id === bossId);
  const isDemon = row.isDemonSite || row.bossLabel.includes('大魔王') || Boolean(boss?.isDemonKing);
  const tier: 1 | 2 | 3 = row.reqLevel >= 65 ? 3 : row.reqLevel >= 20 ? 2 : 1;

  // 依據景點總怪數換算為流暢的 3~5 層推進制（最終層鎮守業主／區域大魔王）
  const floors = isDemon ? 5 : row.mobCount >= 13 ? 4 : 3;
  const maxLv = Math.max(row.reqLevel, boss?.maxLevel ?? row.reqLevel);

  return {
    id: row.id,
    city: row.city,
    regionGroup,
    district: districtId,
    districtName: row.district,
    order: row.order,
    name: row.name,
    tier,
    minLevel: row.reqLevel,
    maxLevel: maxLv,
    floors,
    isDemonSite: isDemon,
    bossId,
    bossLabel: row.bossLabel,
    monsterPool: pickMonsterPoolForLevel(row.reqLevel),
    highlightReward: boss?.dropEquipNames?.length
      ? `掉落：${boss.dropEquipNames.slice(0, 2).join('、')}`
      : isDemon
        ? '區域大魔王高機率掉落高稀有度機電裝備與屬性晶石！'
        : '擊敗最深處業主必掉同階機電裝備與領悟法術',
  };
});

export function getSiteById(id: string): ConstructionSite {
  return TAICHUNG_SITES.find((s) => s.id === id) ?? TAICHUNG_SITES[0];
}

export function getDistrictSites(district: DistrictId): ConstructionSite[] {
  return TAICHUNG_SITES.filter((s) => s.regionGroup === district);
}

/** 檢查主角是否已打完自己出生地全部景點（包含區域大魔王），打完後才解鎖其餘 3 區與全台遠征 */
export function isBirthDistrictCleared(birthDistrict: DistrictId, clearedSites: string[]): boolean {
  const homeSites = getDistrictSites(birthDistrict);
  return homeSites.length > 0 && homeSites.every((s) => clearedSites.includes(s.id));
}

