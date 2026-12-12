import { EQUIPMENT_TEMPLATES, RARITY_META } from '../data/equipments';
import { getMonsterById } from '../data/monsters';
import { SPELLS } from '../data/skills';
import {
  BattleReport,
  ConstructionSite,
  ConsumableId,
  EquipmentInstance,
  EquipTemplate,
  LootBundle,
  Rarity,
  SpellDef,
  StatBonus,
} from '../types/game';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const AFFIX_POOL: { key: keyof StatBonus; label: string; minBase: number; perLevel: number }[] = [
  { key: 'hp', label: '血量', minBase: 16, perLevel: 3.2 },
  { key: 'mp', label: '魔力', minBase: 8, perLevel: 1.6 },
  { key: 'patk', label: '物攻', minBase: 3, perLevel: 0.85 },
  { key: 'pdef', label: '物防', minBase: 3, perLevel: 0.75 },
  { key: 'matk', label: '魔攻', minBase: 3, perLevel: 0.85 },
  { key: 'mdef', label: '魔防', minBase: 3, perLevel: 0.75 },
  { key: 'spd', label: '速度', minBase: 2, perLevel: 0.3 },
  { key: 'eva', label: '迴避率', minBase: 1, perLevel: 0.05 },
];

const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'super_rare', 'epic', 'legendary'];

function upgradeRarityForDrop(baseRarity: Rarity, siteTier: 1 | 2 | 3, isBoss: boolean): Rarity {
  const baseIdx = RARITY_ORDER.indexOf(baseRarity);
  const r = Math.random();
  let boost = 0;
  if (isBoss) {
    if (siteTier === 3) boost = r < 0.3 ? 3 : r < 0.75 ? 2 : 1;
    else if (siteTier === 2) boost = r < 0.25 ? 2 : 1;
    else boost = r < 0.45 ? 2 : 1;
  } else {
    if (r < 0.14) boost = 1;
  }
  return RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, baseIdx + boost)];
}

export function instantiateEquipment(template: EquipTemplate, overrideRarity?: Rarity): EquipmentInstance {
  const rarity = overrideRarity ?? template.defaultRarity;
  const baseMult = RARITY_META[template.defaultRarity].mult;
  const targetMult = RARITY_META[rarity].mult;
  const ratio = Math.max(1.0, targetMult / baseMult);

  const stats: StatBonus = {};
  (Object.keys(template.baseBonus) as (keyof StatBonus)[]).forEach((k) => {
    const v = template.baseBonus[k];
    if (v !== undefined) {
      stats[k] = k === 'eva' ? Number((v * Math.min(1.4, ratio)).toFixed(1)) : Math.max(1, Math.round(v * ratio));
    }
  });

  // 依稀有度附加額外隨機詞綴
  const affixCount = RARITY_META[rarity].affixCount;
  const affixLabels: string[] = [];
  const shuffled = [...AFFIX_POOL].sort(() => Math.random() - 0.5);
  for (let i = 0; i < affixCount; i++) {
    const af = shuffled[i];
    const addVal =
      af.key === 'eva'
        ? Math.max(1, Math.round(af.minBase + template.reqLevel * af.perLevel))
        : Math.max(2, Math.round((af.minBase + template.reqLevel * af.perLevel) * (0.85 + Math.random() * 0.35)));
    stats[af.key] = (stats[af.key] ?? 0) + addVal;
    affixLabels.push(`${af.label} +${addVal}${af.key === 'eva' ? '%' : ''}`);
  }

  return {
    uid: uid('eq'),
    templateId: template.id,
    name: template.name,
    series: template.series,
    slot: template.slot,
    icon: template.icon,
    allowedClasses: template.allowedClasses,
    reqLevel: template.reqLevel,
    rarity,
    enhanceLevel: 0,
    enhancePity: 0,
    stats,
    description: template.description,
    affixDesc: affixLabels.length > 0 ? affixLabels.join('、') : template.specialNote,
    locked: false,
  };
}

/** 根據通關樓層與工地，從 1,080 件《機電裝備一覽》資料庫中抽出對應等級裝備 */
export function generateBattleLoot(params: {
  site: ConstructionSite;
  report: BattleReport;
  alreadyLearnedSpells: string[];
}): LootBundle {
  const { site, report, alreadyLearnedSpells } = params;
  const floorRatio = site.floors <= 1 ? 1 : (report.floor - 1) / (site.floors - 1);
  const effectiveLvl = Math.max(1, Math.round(site.minLevel + (site.maxLevel - site.minLevel) * floorRatio));

  const expBase = Math.floor(45 * Math.pow(effectiveLvl, 1.38) + 85 * effectiveLvl);
  const expGained = report.isBossFloor ? Math.floor(expBase * 2.4) : expBase;
  const silverGained = Math.floor((60 + effectiveLvl * 28) * (report.isBossFloor ? 2.5 : 1));

  // 優先依照《怪物與首領一覽.xlsx》中該怪物的精準掉落清單配對 1,080 件機電裝備！
  const namedDrops = report.initialEnemies
    .flatMap((e) => (e.monsterId ? getMonsterById(e.monsterId).dropEquipNames ?? [] : []))
    .filter(Boolean);
  const exactMatchedTemplates = namedDrops
    .map((n) => EQUIPMENT_TEMPLATES.find((t) => t.name === n))
    .filter((t): t is EquipTemplate => Boolean(t));

  const bandMax = Math.max(10, site.maxLevel + 15);
  const bandMin = Math.max(1, site.minLevel - 15);
  const eligible = EQUIPMENT_TEMPLATES.filter((t) => t.reqLevel >= bandMin && t.reqLevel <= bandMax);
  const pool =
    exactMatchedTemplates.length > 0
      ? exactMatchedTemplates
      : eligible.length > 0
        ? eligible
        : EQUIPMENT_TEMPLATES.filter((t) => t.reqLevel === 1);

  const equipments: EquipmentInstance[] = [];
  const dropCount = report.isBossFloor ? 2 : Math.random() < 0.78 ? 1 : 0;
  for (let i = 0; i < dropCount; i++) {
    const tpl = pool[Math.floor(Math.random() * pool.length)];
    const rarity = upgradeRarityForDrop(tpl.defaultRarity, site.tier, report.isBossFloor && i === 0);
    equipments.push(instantiateEquipment(tpl, rarity));
  }

  // 法術隨機掉落／領悟
  let learnedSpell: SpellDef | undefined;
  const spellChance = report.isBossFloor ? 0.45 : 0.14;
  if (Math.random() < spellChance) {
    const enemySpellIds = report.initialEnemies
      .map((e) => (e.monsterId ? getMonsterById(e.monsterId).dropSpellId : undefined))
      .filter((id): id is string => Boolean(id));

    const maxTier = site.tier === 1 ? 2 : site.tier === 2 ? 3 : 4;
    // 優先掉落該怪物關聯法術書（允許重複取得法術書給其他同職業夥伴學習！）
    const preferredSpells = SPELLS.filter((s) => enemySpellIds.includes(s.id));
    const tierSpells = SPELLS.filter((s) => s.tier <= maxTier);
    const unlearnedPreferred = preferredSpells.filter((s) => !alreadyLearnedSpells.includes(s.id));
    const unlearnedTier = tierSpells.filter((s) => !alreadyLearnedSpells.includes(s.id));

    if (unlearnedPreferred.length > 0) {
      learnedSpell = unlearnedPreferred[Math.floor(Math.random() * unlearnedPreferred.length)];
    } else if (unlearnedTier.length > 0) {
      learnedSpell = unlearnedTier[Math.floor(Math.random() * unlearnedTier.length)];
    } else if (tierSpells.length > 0) {
      learnedSpell = tierSpells[Math.floor(Math.random() * tierSpells.length)];
    }
  }

  // 稀有消耗品（屬性轉換石等）
  const consumables: { id: ConsumableId; qty: number }[] = [];
  if (report.isBossFloor && Math.random() < 0.4) {
    consumables.push({ id: 'ITEM-ELEM-01', qty: 1 });
  }
  if (report.isBossFloor && site.tier >= 2 && Math.random() < 0.25) {
    consumables.push({ id: 'ITEM-ELEM-02', qty: 1 });
  }

  return {
    expGained,
    silverGained,
    equipments,
    learnedSpell,
    consumables,
    newlyUnlockedUltimates: [],
    newlyUnlockedSkills: [],
    bossDefeatedId: report.isBossFloor ? site.bossId : undefined,
  };
}
