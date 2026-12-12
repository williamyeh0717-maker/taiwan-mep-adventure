export type ClassId = 'engineer' | 'sales' | 'driver' | 'assistant';

export type ElementId = 'water' | 'fire' | 'wind' | 'earth' | 'light' | 'dark' | 'neutral';

export type DistrictId = 'wuri' | 'qingshui' | 'fengyuan' | 'xinshe';

export type RegionGroupId = DistrictId | 'tc_metro' | 'central' | 'north' | 'south' | 'east';

export type EquipSlot = 'weapon' | 'head' | 'body' | 'gloves' | 'feet';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'super_rare' | 'epic' | 'legendary';

export type SkillCategory = 'spell' | 'class_skill' | 'ultimate';

export type TargetScope =
  | 'enemy_single'
  | 'enemy_row'
  | 'enemy_col'
  | 'enemy_cross'
  | 'enemy_x'
  | 'enemy_2x2'
  | 'enemy_all'
  | 'ally_single_low_hp'
  | 'ally_row'
  | 'ally_col'
  | 'ally_cross'
  | 'ally_all'
  | 'self';

export interface Stats9 {
  hp: number;
  mp: number;
  rageMax: number; // Fixed 100
  patk: number;
  pdef: number;
  matk: number;
  mdef: number;
  spd: number;
  eva: number; // Percentage 0..100 (e.g., 18 = 18%)
}

export interface StatBonus {
  hp?: number;
  mp?: number;
  patk?: number;
  pdef?: number;
  matk?: number;
  mdef?: number;
  spd?: number;
  eva?: number; // Percentage points, e.g., 4 = +4%
}

export interface ClassDef {
  id: ClassId;
  name: string;
  birthDistrict: DistrictId;
  birthDistrictName: string;
  roleTitle: string;
  description: string;
  accentColor: string;
  base: Omit<Stats9, 'rageMax'>;
  growth: Omit<Stats9, 'rageMax' | 'eva'>;
  baseCrit: number; // 0.18 = 18%
  baseBlock: number; // 0.05 = 5%
  specialtyText: string;
}

export interface SignatureMoveDef {
  id: string;
  classId: ClassId;
  kind: 'skill' | 'spell';
  name: string;
  scope: TargetScope;
  scopeLabel: string;
  mpCost: number;
  hits: number;
  multiplier: number; // e.g. 1.64
  isPhysical: boolean;
  isHeal: boolean;
  element: ElementId;
  desc: string;
}

export interface ElementDef {
  id: ElementId;
  name: string;
  shortName: string;
  colorClass: string;
  bgClass: string;
  borderClass: string;
  hex: string;
}

export interface FormationDef {
  id: string;
  name: string;
  referenceName: string;
  unlockLevel: number;
  auraDesc: string;
  specialDesc: string;
  patkMult?: number;
  matkMult?: number;
  frontDefMult?: number;
  midRowDmgMult?: number;
  midRowCritBonus?: number;
  spdMult?: number;
  evaBonus?: number;
  hpMult?: number;
  healMult?: number;
}

export interface SpellDef {
  id: string;
  element: ElementId;
  tier: 1 | 2 | 3 | 4;
  tierLabel: string;
  name: string;
  mpCost: number;
  scope: TargetScope;
  multiplier: number; // e.g. 1.35
  allowedClasses: ClassId[];
  statImpactDesc: string;
  isHeal?: boolean;
  isBuff?: boolean;
  buffType?: 'rage_mp' | 'team_spd_atk';
  ignoreDefRatio?: number;
  cannotMiss?: boolean;
  effectDesc: string;
  cutsceneDesc: string;
}

export interface SpellBookInstance {
  uid: string;
  spellId: string;
}

export interface ClassSkillDef {
  id: string;
  classId: ClassId;
  name: string;
  type: 'passive' | 'active';
  mpCost?: number;
  multiplier?: number;
  scope?: TargetScope;
  milestoneKey: MilestoneKey;
  milestoneTarget: number;
  milestoneDesc: string;
  effectDesc: string;
  cutsceneDesc: string;
}

export interface UltimateDef {
  id: string;
  classId: ClassId;
  unlockLevel: number;
  name: string;
  scope: TargetScope;
  scopeLabel?: string;
  element?: ElementId;
  multiplier: number;
  isPhysical: boolean;
  isHealAlso?: boolean;
  hits: number;
  unlockBossId?: string;
  unlockBossName?: string;
  unlockCondDesc: string;
  effectDesc: string;
  cutsceneLine: string;
  cutsceneVideo?: string;
}

export type MilestoneKey =
  | 'totalDodges'
  | 'wuriClears'
  | 'extraTurns'
  | 'flawlessDodgeWins'
  | 'bossesDefeated'
  | 'spellMultiHits'
  | 'elementalSpellsCast'
  | 'maxSingleBattleMagDmg'
  | 'districtsClearedCount'
  | 'learnedSpellsCount'
  | 'procurementKills'
  | 'totalDamageTaken'
  | 'fengyuanClears'
  | 'frontRowWins'
  | 'equipsWornCount'
  | 'noAllyDeathWins'
  | 'ultimatesCast'
  | 'totalHealed'
  | 'lightDarkSpellsCast'
  | 'xinsheClears'
  | 'darkSpellKills'
  | 'totalMpSpent'
  | 'allySaves';

export interface EquipTemplate {
  id: string;
  name: string;
  series?: string;
  slot: EquipSlot;
  icon: string;
  allowedClasses: [ClassId, ClassId];
  reqLevel: number;
  defaultRarity: Rarity;
  baseBonus: StatBonus;
  description?: string;
  specialNote?: string;
  dropSiteHint: string;
}

export interface EquipmentInstance {
  uid: string;
  templateId: string;
  name: string;
  series?: string;
  slot: EquipSlot;
  icon?: string;
  allowedClasses: [ClassId, ClassId];
  reqLevel: number;
  rarity: Rarity;
  enhanceLevel?: number; // 0..15
  enhancePity?: number; // 0..100 bonus %
  stats: StatBonus;
  description?: string;
  affixDesc?: string;
  locked: boolean;
  equippedBy?: string; // CharacterUnit.id
}

export type ConsumableId = 'ITEM-ELEM-01' | 'ITEM-ELEM-02' | 'ITEM-BAG-01';

export interface ConsumableDef {
  id: ConsumableId;
  name: string;
  desc: string;
  sourceHint: string;
  price: number;
}

export interface MonsterTemplate {
  id: string;
  name: string;
  icon: string;
  district: DistrictId;
  tribe: string;
  rank: string;
  minLevel: number;
  maxLevel: number;
  isElite?: boolean;
  isBoss?: boolean;
  isDemonKing?: boolean;
  archetype: 'phys' | 'mag' | 'tank' | 'support';
  fixedStats?: Stats9;
  critRate?: number;
  blockRate?: number;
  traitDesc: string;
  signatureSkillName: string;
  dropEquipNames?: string[];
  dropSpellId?: string;
  unlockUltimateClass?: ClassId;
  unlockUltimateLevel?: number;
}

export interface ConstructionSite {
  id: string;
  city: string;
  regionGroup: RegionGroupId;
  district: DistrictId;
  districtName: string;
  order: number;
  name: string;
  tier: 1 | 2 | 3;
  minLevel: number;
  maxLevel: number;
  floors: number;
  isDemonSite?: boolean;
  bossId: string;
  bossLabel?: string;
  monsterPool: string[];
  highlightReward: string;
  recruitNpcId?: string;
}

export interface NpcTemplate {
  id: string;
  name: string;
  classId: ClassId;
  district: DistrictId;
  recruitSiteId?: string;
  recruitMinLevel?: number;
  recruitCost: number;
  recruitDesc: string;
  bio: string;
}

export interface CharacterUnit {
  id: string; // 'hero' or NPC id
  isHero: boolean;
  name: string;
  classId: ClassId;
  birthDistrict: DistrictId;
  level: number;
  exp: number;
  element: ElementId;
  equips: Partial<Record<EquipSlot, string>>; // slot -> EquipmentInstance.uid
  learnedSpells: string[]; // SpellDef.id learned specifically by this character
  unlockedUltimates: string[];
  unlockedClassSkills: string[];
}

export interface GridPlacement {
  unitId: string;
  row: 0 | 1 | 2; // 0=top, 1=mid, 2=bot
  col: 0 | 1 | 2; // 0=front (closest to enemy), 1=mid, 2=back
}

// --- Battle Engine Report Types (Shared Frontend/Backend Contract) ---

export interface BattleCombatantSnapshot {
  battleId: string; // e.g. 'ally-0' or 'enemy-2'
  unitId: string;
  side: 'ally' | 'enemy';
  name: string;
  classId?: ClassId;
  monsterId?: string;
  isBoss?: boolean;
  isElite?: boolean;
  level: number;
  element: ElementId;
  row: 0 | 1 | 2;
  col: 0 | 1 | 2; // 0 = front, 1 = mid, 2 = back
  maxHp: number;
  hp: number;
  maxMp: number;
  mp: number;
  rage: number;
  stunned?: boolean;
  defending?: boolean;
  paperDollEquips?: Partial<
    Record<
      EquipSlot,
      {
        rarity: Rarity;
        enhanceLevel?: number;
        templateId?: string;
        icon?: string;
        name?: string;
      }
    >
  >;
  stats: Stats9;
}

export interface BattleHitDetail {
  targetBattleId: string;
  damage: number;
  heal: number;
  isMiss: boolean;
  isCrit: boolean;
  isBlocked?: boolean;
  isDefended?: boolean;
  inflictedStun?: boolean;
  targetStunnedAfter?: boolean;
  elementFactor: number; // 1.3, 1.35, 0.8, 1.0
  targetHpAfter: number;
  targetRageAfter: number;
  killed: boolean;
  counterDamage?: number;
  attackerHpAfterCounter?: number;
}

export interface BattleActionEvent {
  seq: number;
  round: number;
  actorBattleId: string;
  actorName: string;
  actorSide: 'ally' | 'enemy';
  actionType: 'basic' | 'spell' | 'class_skill' | 'ultimate' | 'defend';
  skillName: string;
  skillElement?: ElementId;
  cutsceneTier: 'none' | 'spell' | 'skill' | 'ultimate';
  cutsceneText?: string;
  cutsceneVideo?: string;
  isStunSkip?: boolean;
  isExtraTurn?: boolean;
  isMultiHitBonus?: boolean;
  actorDefendingAfter?: boolean;
  actorMpAfter: number;
  actorRageAfter: number;
  hits: BattleHitDetail[];
  logText: string;
}

export interface BattleReport {
  siteId: string;
  siteName: string;
  floor: number;
  totalFloors: number;
  isBossFloor: boolean;
  formationId: string;
  formationName: string;
  initialAllies: BattleCombatantSnapshot[];
  initialEnemies: BattleCombatantSnapshot[];
  events: BattleActionEvent[];
  victory: boolean;
  roundsPlayed: number;
  statsSummary: {
    allyDodges: number;
    allyExtraTurns: number;
    allyMultiHits: number;
    allySpellsCast: number;
    allyElementalSpellsCast: number;
    allyLightDarkSpellsCast: number;
    allyDarkKills: number;
    allyUltimatesCast: number;
    allyTotalHealed: number;
    allyTotalMagDmg: number;
    allyTotalDamageTaken: number;
    allyTotalMpSpent: number;
    allyDeaths: number;
    procurementKills: number;
  };
}

export interface LootBundle {
  expGained: number;
  silverGained: number;
  equipments: EquipmentInstance[];
  learnedSpell?: SpellDef;
  consumables: { id: ConsumableId; qty: number }[];
  newlyUnlockedUltimates: string[];
  newlyUnlockedSkills: string[];
  bossDefeatedId?: string;
}

export interface GameState {
  version: number;
  created: boolean;
  silver: number;
  bagCapacity: number;
  selectedFormationId: string;
  roster: CharacterUnit[];
  gridPlacements: GridPlacement[];
  bag: EquipmentInstance[];
  pendingLoot: EquipmentInstance[];
  consumables: Record<ConsumableId, number>;
  learnedSpells: string[]; // Legacy / squad-wide unique learned spell IDs
  spellBooks: SpellBookInstance[]; // Consumable spellbooks in inventory (disappear once learned!)
  clearedSites: string[]; // site IDs where boss was defeated
  defeatedBosses: string[]; // boss IDs defeated at least once
  siteClearCounts: Record<string, number>;
  milestones: Record<MilestoneKey, number>;
  recentChat: { id: string; channel: 'world' | 'taichung' | 'system'; sender: string; text: string; time: string }[];
}
