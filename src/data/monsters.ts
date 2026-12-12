import rawMonsters from './monstersRaw.json';
import { DistrictId, MonsterTemplate } from '../types/game';

interface RawMonsterRow {
  id: string;
  name: string;
  tribe: string;
  rank: string;
  isBoss: boolean;
  level: number;
  hp: number;
  mp: number;
  patk: number;
  pdef: number;
  matk: number;
  mdef: number;
  spd: number;
  eva: number;
  crit: number;
  block: number;
  skillName: string;
  drops: string;
}

const OFFICIAL_PNG_PREFIXES = new Set([
  'boss_demon_fengyuan',
  'boss_demon_qingshui',
  'boss_demon_wuri',
  'boss_demon_xinshe',
  'mob_architect',
  'mob_crane_op',
  'mob_fire_fitter',
  'mob_formwork_master',
  'mob_hoa_chair',
  'mob_hvac_tech',
  'mob_inspector',
  'mob_leak_slime',
  'mob_mason_worker',
  'mob_mep_apprentice',
  'mob_mep_consultant',
  'mob_mep_master',
  'mob_purchaser',
  'mob_qc_engineer',
  'mob_rebar_worker',
  'mob_rogue_wire',
  'mob_rust_flange',
  'mob_safety_officer',
  'mob_sales_agent',
  'mob_site_director',
  'mob_sub_director',
  'mob_water_hammer_golem',
  'mob_welder',
]);

function resolveMonsterIcon(id: string, name: string, isBoss: boolean): string {
  const prefix = id.replace(/_b\d+$/, '');
  if (OFFICIAL_PNG_PREFIXES.has(prefix)) {
    return `/assets/monsters/${prefix}.png`;
  }
  if (id === 'boss_owner_tw_999' || name.includes('大帝')) {
    return '/assets/monsters/boss_owner_emperor.png';
  }
  if (isBoss) {
    if (name.includes('小姐') || name.includes('女爵') || name.includes('姊') || name.includes('老闆娘')) {
      return '/assets/monsters/boss_owner_lady.png';
    }
    if (name.includes('廠長') || name.includes('師傅') || name.includes('場長')) {
      return '/assets/monsters/boss_owner_factory.png';
    }
    if (name.includes('主委') || name.includes('會長') || name.includes('老爺') || name.includes('理事長')) {
      return '/assets/monsters/boss_owner_committee.png';
    }
    if (name.includes('主任') || name.includes('總監') || name.includes('館長') || name.includes('副總')) {
      return '/assets/monsters/boss_owner_director.png';
    }
    return '/assets/monsters/boss_owner_ceo.png';
  }
  return '/assets/monsters/mob_site_director.png';
}

function guessDistrict(id: string, name: string): DistrictId {
  if (id.includes('qs') || id.includes('qingshui') || name.includes('清水') || name.includes('海線')) return 'qingshui';
  if (id.includes('fy') || id.includes('fengyuan') || name.includes('豐原')) return 'fengyuan';
  if (id.includes('xs') || id.includes('xinshe') || name.includes('新社')) return 'xinshe';
  return 'wuri';
}

function inferArchetype(r: RawMonsterRow): MonsterTemplate['archetype'] {
  if (r.block >= 15 || r.pdef >= r.patk * 0.9) return 'tank';
  if (r.matk > r.patk * 1.15) return 'mag';
  if (r.mdef > r.pdef * 1.15) return 'support';
  return 'phys';
}

/** 完整匯入《怪物與首領一覽.xlsx》448 隻真實工地怪物與業主／大魔王（全部對應官方 PNG／Q版立繪） */
export const MONSTERS: MonsterTemplate[] = (rawMonsters as RawMonsterRow[]).map((row) => {
  const dropList = row.drops
    ? row.drops
        .split(/[、,，]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return {
    id: row.id,
    name: row.name,
    icon: resolveMonsterIcon(row.id, row.name, row.isBoss),
    district: guessDistrict(row.id, row.name),
    tribe: row.tribe,
    rank: row.rank,
    minLevel: row.level,
    maxLevel: row.level,
    isElite: row.rank === '菁英',
    isBoss: row.isBoss,
    isDemonKing: row.name.includes('大魔王') || row.id.startsWith('boss_demon_'),
    archetype: inferArchetype(row),
    fixedStats: {
      hp: Math.max(30, row.hp),
      mp: Math.max(30, row.mp),
      rageMax: 100,
      patk: Math.max(6, row.patk),
      pdef: Math.max(4, row.pdef),
      matk: Math.max(6, row.matk),
      mdef: Math.max(4, row.mdef),
      spd: Math.max(4, row.spd),
      eva: row.eva,
    },
    critRate: row.crit / 100,
    blockRate: row.block / 100,
    traitDesc: `${row.tribe}・${row.rank}（專屬招式：${row.skillName}）`,
    signatureSkillName: row.skillName || '工地突襲',
    dropEquipNames: dropList,
  };
});

export const MONSTERS_BY_ID: Record<string, MonsterTemplate> = MONSTERS.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<string, MonsterTemplate>
);

export function getMonsterById(id: string): MonsterTemplate {
  return MONSTERS_BY_ID[id] ?? MONSTERS[0];
}
