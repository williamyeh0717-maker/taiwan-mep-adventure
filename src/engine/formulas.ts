import { CLASSES } from '../data/classes';
import { RARITY_META } from '../data/equipments';
import { getFormationById } from '../data/formations';
import { CharacterUnit, ClassId, EquipmentInstance, MonsterTemplate, StatBonus, Stats9 } from '../types/game';

export const MAX_LEVEL = 999;
export const MAX_ENHANCE_LEVEL = 15;

/** 計算裝備加上強化等級 (+0 ~ +15) 後的實際有效屬性 */
export function getEffectiveEquipStats(item: EquipmentInstance, overrideEnhanceLevel?: number): StatBonus {
  const lvl = overrideEnhanceLevel ?? item.enhanceLevel ?? 0;
  if (lvl <= 0) return { ...item.stats };

  const mult = 1 + lvl * 0.12; // 每強化 +1 提升 12% 屬性（+10 達 2.2倍、+15 達 2.8倍）
  const out: StatBonus = {};
  (Object.keys(item.stats) as (keyof StatBonus)[]).forEach((k) => {
    const base = item.stats[k];
    if (base === undefined || base === 0) return;
    if (k === 'eva') {
      out.eva = Number((base + Math.floor(lvl / 2) * 0.5).toFixed(1));
    } else {
      out[k] = Math.max(base + lvl, Math.round(base * mult));
    }
  });
  return out;
}

/** 依各職業定位計算裝備綜合評分（考量強化等級 +0~+15，供一鍵最佳化裝備與背包推薦排序使用） */
export function scoreEquipForClass(item: EquipmentInstance, classId: ClassId): number {
  const eff = getEffectiveEquipStats(item);
  const hp = eff.hp ?? 0;
  const mp = eff.mp ?? 0;
  const patk = eff.patk ?? 0;
  const pdef = eff.pdef ?? 0;
  const matk = eff.matk ?? 0;
  const mdef = eff.mdef ?? 0;
  const spd = eff.spd ?? 0;
  const eva = eff.eva ?? 0;

  switch (classId) {
    case 'engineer':
      // 工務：高速物理連擊＋迴避
      return patk * 3.1 + spd * 2.8 + eva * 14 + hp * 0.35 + pdef * 1.1 + mdef * 0.9 + matk * 0.8 + mp * 0.4;
    case 'driver':
      // 司機：前排坦傷重擊＋格擋防禦
      return patk * 2.7 + pdef * 2.5 + hp * 0.65 + mdef * 1.5 + spd * 1.2 + eva * 6 + matk * 0.4 + mp * 0.25;
    case 'sales':
      // 業務：元素魔攻爆發＋速度法術連打
      return matk * 3.3 + mp * 1.1 + spd * 2.3 + mdef * 1.2 + hp * 0.35 + pdef * 0.9 + patk * 0.5 + eva * 8;
    case 'assistant':
      // 行政助理：高魔攻治癒光暗＋魔防續航
      return matk * 2.9 + mp * 1.4 + mdef * 2.3 + hp * 0.5 + pdef * 1.2 + spd * 1.9 + eva * 8 + patk * 0.35;
  }
}

/** 計算裝備強化一次所需銀幣 */
export function getEnhanceCost(item: EquipmentInstance): number {
  const cur = item.enhanceLevel ?? 0;
  const rarityMult = RARITY_META[item.rarity]?.mult ?? 1.0;
  return Math.floor((65 + item.reqLevel * 16) * Math.pow(1.26, cur) * rarityMult);
}

/** 計算裝備強化成功率（0~100 整數百分比，+0~+5 必成 100%，失敗不降級且累加保底） */
export function getEnhanceSuccessRate(item: EquipmentInstance): number {
  const cur = item.enhanceLevel ?? 0;
  const pity = item.enhancePity ?? 0;
  let baseRate = 100;
  if (cur >= 12) baseRate = 45;
  else if (cur >= 9) baseRate = 60;
  else if (cur >= 5) baseRate = 80 - (cur - 5) * 5;
  return Math.min(100, baseRate + pity);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/** 升級所需經驗值公式：floor(50 * L^1.8 + 100 * L) */
export function expToNextLevel(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return Math.floor(50 * Math.pow(level, 1.8) + 100 * level);
}

/** 平滑冪次成長公式：floor(Base + Growth * (L - 1)^1.15) */
export function calcPowerStat(base: number, growth: number, level: number): number {
  return Math.floor(base + growth * Math.pow(Math.max(0, level - 1), 1.15));
}

/** 速度線性成長公式：floor(Base + Growth * (L - 1)) */
export function calcLinearSpeed(base: number, growth: number, level: number): number {
  return Math.floor(base + growth * Math.max(0, level - 1));
}

/** 計算角色 9 大基礎能力值（裸裝） */
export function calcBaseStats(unit: CharacterUnit): Stats9 {
  const cls = CLASSES[unit.classId];
  return {
    hp: calcPowerStat(cls.base.hp, cls.growth.hp, unit.level),
    mp: calcPowerStat(cls.base.mp, cls.growth.mp, unit.level),
    rageMax: 100,
    patk: calcPowerStat(cls.base.patk, cls.growth.patk, unit.level),
    pdef: calcPowerStat(cls.base.pdef, cls.growth.pdef, unit.level),
    matk: calcPowerStat(cls.base.matk, cls.growth.matk, unit.level),
    mdef: calcPowerStat(cls.base.mdef, cls.growth.mdef, unit.level),
    spd: calcLinearSpeed(cls.base.spd, cls.growth.spd, unit.level),
    eva: cls.base.eva,
  };
}

/** 彙總角色穿戴裝備的能力加成 */
export function calcEquipBonus(unit: CharacterUnit, bag: EquipmentInstance[]): Required<StatBonus> {
  const bonus: Required<StatBonus> = {
    hp: 0,
    mp: 0,
    patk: 0,
    pdef: 0,
    matk: 0,
    mdef: 0,
    spd: 0,
    eva: 0,
  };
  for (const uid of Object.values(unit.equips)) {
    if (!uid) continue;
    const item = bag.find((b) => b.uid === uid);
    if (!item) continue;
    const eff = getEffectiveEquipStats(item);
    bonus.hp += eff.hp ?? 0;
    bonus.mp += eff.mp ?? 0;
    bonus.patk += eff.patk ?? 0;
    bonus.pdef += eff.pdef ?? 0;
    bonus.matk += eff.matk ?? 0;
    bonus.mdef += eff.mdef ?? 0;
    bonus.spd += eff.spd ?? 0;
    bonus.eva += eff.eva ?? 0;
  }
  return bonus;
}

/** 計算角色完整面板（含職業被動技能 + 裝備 + 可選陣型加成） */
export function calcUnitFullStats(
  unit: CharacterUnit,
  bag: EquipmentInstance[],
  formationId?: string,
  col?: 0 | 1 | 2
): { base: Stats9; equipBonus: Required<StatBonus>; total: Stats9 } {
  const base = calcBaseStats(unit);
  const equipBonus = calcEquipBonus(unit, bag);

  let hp = base.hp + equipBonus.hp;
  let mp = base.mp + equipBonus.mp;
  let patk = base.patk + equipBonus.patk;
  let pdef = base.pdef + equipBonus.pdef;
  let matk = base.matk + equipBonus.matk;
  let mdef = base.mdef + equipBonus.mdef;
  let spd = base.spd + equipBonus.spd;
  let eva = base.eva + equipBonus.eva;

  // 套用已解鎖職業被動技能
  const skills = new Set(unit.unlockedClassSkills);
  if (skills.has('SK-E1')) {
    eva += 5;
    spd = Math.floor(spd * 1.08);
  }
  if (skills.has('SK-E5')) {
    eva += 4;
    spd = Math.floor(spd * 1.1);
  }
  if (skills.has('SK-S4')) {
    matk = Math.floor(matk * 1.1);
  }
  if (skills.has('SK-D1')) {
    hp = Math.floor(hp * 1.1);
    pdef = Math.floor(pdef * 1.12);
  }
  if (skills.has('SK-D4')) {
    patk += Math.floor(pdef * 0.12);
  }
  if (skills.has('SK-A6')) {
    mdef = Math.floor(mdef * 1.12);
  }

  // 若帶入陣型，套用陣型面板光環
  if (formationId) {
    const f = getFormationById(formationId);
    if (f.hpMult) hp = Math.floor(hp * f.hpMult);
    if (f.patkMult) patk = Math.floor(patk * f.patkMult);
    if (f.matkMult) matk = Math.floor(matk * f.matkMult);
    if (f.spdMult) spd = Math.floor(spd * f.spdMult);
    if (f.evaBonus) eva += f.evaBonus;
    if (f.frontDefMult && col === 0) {
      pdef = Math.floor(pdef * f.frontDefMult);
      mdef = Math.floor(mdef * f.frontDefMult);
    }
  }

  return {
    base,
    equipBonus,
    total: {
      hp,
      mp,
      rageMax: 100,
      patk,
      pdef,
      matk,
      mdef,
      spd,
      eva: clamp(Number(eva.toFixed(1)), 2, 65),
    },
  };
}

/** 計算怪物 / 菁英 / 業主 Boss 的 9 大能力值（優先使用《怪物與首領一覽.xlsx》官方精準數值） */
export function calcMonsterStats(monster: MonsterTemplate, level: number): Stats9 {
  if (monster.fixedStats) {
    // 若關卡波次等級與怪物原生等級一致（或非常接近），直接使用官方數值
    const ratio = monster.maxLevel > 0 ? clamp(level / monster.maxLevel, 0.75, 1.35) : 1;
    if (Math.abs(ratio - 1) < 0.08) {
      return { ...monster.fixedStats };
    }
    return {
      hp: Math.max(30, Math.round(monster.fixedStats.hp * ratio)),
      mp: Math.max(30, Math.round(monster.fixedStats.mp * ratio)),
      rageMax: 100,
      patk: Math.max(6, Math.round(monster.fixedStats.patk * ratio)),
      pdef: Math.max(4, Math.round(monster.fixedStats.pdef * ratio)),
      matk: Math.max(6, Math.round(monster.fixedStats.matk * ratio)),
      mdef: Math.max(4, Math.round(monster.fixedStats.mdef * ratio)),
      spd: Math.max(4, Math.round(monster.fixedStats.spd * Math.sqrt(ratio))),
      eva: monster.fixedStats.eva,
    };
  }

  // Fallback 計算
  const stdHp = calcPowerStat(140, 26, level);
  const stdMp = calcPowerStat(80, 10, level);
  const stdAtk = calcPowerStat(21, 5.2, level);
  const stdDef = calcPowerStat(15, 3.6, level);
  const stdSpd = calcLinearSpeed(13, 1.5, level);

  let hpMult = 0.85;
  let patkMult = 0.82;
  let pdefMult = 0.8;
  let matkMult = 0.82;
  let mdefMult = 0.8;
  let spdMult = 0.92;
  let eva = 5;

  if (monster.archetype === 'phys') {
    patkMult = 0.96;
    matkMult = 0.55;
    spdMult = 1.02;
    eva = 8;
  } else if (monster.archetype === 'mag') {
    patkMult = 0.55;
    matkMult = 0.98;
    mdefMult = 0.95;
    eva = 6;
  } else if (monster.archetype === 'tank') {
    hpMult = 1.15;
    pdefMult = 1.15;
    mdefMult = 0.72;
    spdMult = 0.75;
    eva = 3;
  } else {
    matkMult = 0.86;
    mdefMult = 1.05;
    eva = 6;
  }

  if (monster.isElite) {
    hpMult *= 2.2;
    patkMult *= 1.15;
    matkMult *= 1.15;
  } else if (monster.isBoss) {
    hpMult *= 4.6;
    patkMult *= 1.32;
    matkMult *= 1.32;
    pdefMult *= 1.15;
    mdefMult *= 1.15;
    eva = 8;
  }

  return {
    hp: Math.max(45, Math.floor(stdHp * hpMult)),
    mp: Math.max(40, Math.floor(stdMp)),
    rageMax: 100,
    patk: Math.max(8, Math.floor(stdAtk * patkMult)),
    pdef: Math.max(5, Math.floor(stdDef * pdefMult)),
    matk: Math.max(8, Math.floor(stdAtk * matkMult)),
    mdef: Math.max(5, Math.floor(stdDef * mdefMult)),
    spd: Math.max(5, Math.floor(stdSpd * spdMult)),
    eva,
  };
}

/** 實戰迴避率公式：clamp(EVA_panel + 0.15 * (SPD_def - SPD_atk)/(SPD_def + SPD_atk), 0.02, 0.65) */
export function calcCombatDodgeChance(defenderEvaPct: number, defenderSpd: number, attackerSpd: number): number {
  const spdDiff = (defenderSpd - attackerSpd) / Math.max(1, defenderSpd + attackerSpd);
  return clamp(defenderEvaPct / 100 + 0.15 * spdDiff, 0.02, 0.65);
}

/** 除式物理／魔法傷害公式 */
export function calcDamage(params: {
  atk: number;
  def: number;
  skillMult: number;
  elemMult: number;
  formMult: number;
  isCrit: boolean;
  ignoreDefRatio?: number;
}): number {
  const effectiveDef = params.def * (1 - (params.ignoreDefRatio ?? 0));
  const baseDmg = params.atk * (params.atk / Math.max(1, params.atk + 1.2 * effectiveDef));
  const critMult = params.isCrit ? 1.5 : 1.0;
  const rand = 0.95 + Math.random() * 0.1;
  return Math.max(1, Math.floor(baseDmg * params.skillMult * params.elemMult * params.formMult * critMult * rand));
}

/** 治療補血公式 */
export function calcHeal(params: {
  matk: number;
  skillFlat: number;
  skillMult: number;
  formMult: number;
  isCrit: boolean;
}): number {
  const critMult = params.isCrit ? 1.5 : 1.0;
  const rand = 0.95 + Math.random() * 0.1;
  return Math.max(
    10,
    Math.floor((params.matk * 1.35 + params.skillFlat) * params.skillMult * params.formMult * critMult * rand)
  );
}

/** 工務重複行動（再動）機率 */
export function calcExtraTurnChance(engineerSpd: number, targetSpd: number, bonus = 0): number {
  const spdDiff = (engineerSpd - targetSpd) / Math.max(1, engineerSpd + targetSpd);
  return clamp(0.12 + bonus + 0.18 * spdDiff, 0.1, 0.45);
}

/** 計算隊伍綜合戰力（供排行榜與介面顯示） */
export function calcUnitPower(stats: Stats9): number {
  return Math.floor(
    stats.hp * 0.45 +
      stats.mp * 0.3 +
      stats.patk * 3.2 +
      stats.matk * 3.2 +
      stats.pdef * 2.2 +
      stats.mdef * 2.2 +
      stats.spd * 2.5 +
      stats.eva * 12
  );
}
