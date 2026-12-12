import { CLASSES } from '../data/classes';
import { ELEMENTS, getElementMultiplier, randomElement } from '../data/elements';
import { getFormationById } from '../data/formations';
import { getMonsterById } from '../data/monsters';
import { buildPaperDollEquips } from '../data/paperdoll';
import {
  CLASS_SKILLS,
  getScopeLabel,
  getSignatureMovesForClass,
  SPELLS,
  STARTER_ULTIMATE_BY_CLASS,
  ULTIMATES,
} from '../data/skills';
import {
  BattleActionEvent,
  BattleCombatantSnapshot,
  BattleHitDetail,
  BattleReport,
  CharacterUnit,
  ConstructionSite,
  ElementId,
  EquipmentInstance,
  GridPlacement,
  SpellDef,
  TargetScope,
  UltimateDef,
} from '../types/game';
import {
  calcCombatDodgeChance,
  calcDamage,
  calcExtraTurnChance,
  calcHeal,
  calcMonsterStats,
  calcUnitFullStats,
  clamp,
} from './formulas';

export interface RuntimeCombatant extends BattleCombatantSnapshot {
  baseCrit: number;
  baseBlock: number;
  stunnedTurns: number;
  defending: boolean;
  learnedSpells: string[];
  unlockedClassSkills: string[];
  unlockedUltimates: string[];
  monsterTribe?: string;
  signatureSkillName?: string;
}

export interface ManualCommandOption {
  id: string;
  category: 'basic' | 'signature' | 'class_skill' | 'spell' | 'ultimate' | 'defend';
  name: string;
  mpCost: number;
  rageCost: number;
  scope: TargetScope;
  scopeLabel: string;
  targetSide: 'enemy' | 'ally' | 'self';
  element: ElementId;
  multiplier: number;
  isPhysical: boolean;
  isHeal: boolean;
  isHealAlso?: boolean;
  isBuff?: boolean;
  buffType?: SpellDef['buffType'];
  ignoreDefRatio?: number;
  cannotMiss?: boolean;
  cutsceneTier: BattleActionEvent['cutsceneTier'];
  cutsceneText?: string;
  cutsceneVideo?: string;
  desc: string;
  usable: boolean;
  disabledReason?: string;
}

export interface GridCoord {
  row: 0 | 1 | 2;
  col: 0 | 1 | 2;
}

export interface ManualActionChoice {
  commandId: string;
  targetBattleId?: string;
  targetCell?: GridCoord;
}

export interface BattleSession {
  site: ConstructionSite;
  floor: number;
  formationId: string;
  formationName: string;
  allies: RuntimeCombatant[];
  enemies: RuntimeCombatant[];
  initialAllies: BattleCombatantSnapshot[];
  initialEnemies: BattleCombatantSnapshot[];
  learnedSpells: string[];
  round: number;
  maxRounds: number;
  turnQueue: string[]; // battleIds remaining in current round
  seq: number;
  events: BattleActionEvent[];
  finished: boolean;
  victory: boolean;
  statsSummary: BattleReport['statsSummary'];
}

function getLiving(list: RuntimeCombatant[]): RuntimeCombatant[] {
  return list.filter((u) => u.hp > 0);
}

function snapshotList(list: RuntimeCombatant[]): BattleCombatantSnapshot[] {
  return list.map((u) => ({
    battleId: u.battleId,
    unitId: u.unitId,
    side: u.side,
    name: u.name,
    classId: u.classId,
    monsterId: u.monsterId,
    isBoss: u.isBoss,
    isElite: u.isElite,
    level: u.level,
    element: u.element,
    row: u.row,
    col: u.col,
    maxHp: u.maxHp,
    hp: u.hp,
    maxMp: u.maxMp,
    mp: u.mp,
    rage: u.rage,
    stunned: u.stunnedTurns > 0,
    defending: Boolean(u.defending),
    paperDollEquips: u.paperDollEquips ? { ...u.paperDollEquips } : undefined,
    stats: { ...u.stats },
  }));
}

function scopeToLabel(scope: TargetScope): string {
  return getScopeLabel(scope);
}

function getTargetSide(scope: TargetScope): 'enemy' | 'ally' | 'self' {
  if (scope === 'self') return 'self';
  if (
    scope === 'ally_single_low_hp' ||
    scope === 'ally_row' ||
    scope === 'ally_col' ||
    scope === 'ally_cross' ||
    scope === 'ally_all'
  ) {
    return 'ally';
  }
  return 'enemy';
}

/** 是否為可在九宮格任意點選中心／排位（包含空格）的範圍技能／法術 */
export function isAreaScope(scope: TargetScope): boolean {
  return (
    scope === 'enemy_row' ||
    scope === 'enemy_col' ||
    scope === 'enemy_cross' ||
    scope === 'enemy_x' ||
    scope === 'enemy_2x2' ||
    scope === 'ally_row' ||
    scope === 'ally_col' ||
    scope === 'ally_cross'
  );
}

const GRID_ROWS: (0 | 1 | 2)[] = [0, 1, 2];
const GRID_COLS: (0 | 1 | 2)[] = [0, 1, 2];

/** 根據目標範圍形狀與中心格位 (anchorRow, anchorCol)，回傳所有被覆蓋的九宮格座標 */
export function getScopeCells(
  scope: TargetScope,
  anchorRow: 0 | 1 | 2,
  anchorCol: 0 | 1 | 2
): GridCoord[] {
  switch (scope) {
    case 'enemy_all':
    case 'ally_all': {
      const cells: GridCoord[] = [];
      for (const r of GRID_ROWS) {
        for (const c of GRID_COLS) cells.push({ row: r, col: c });
      }
      return cells;
    }
    case 'enemy_row':
    case 'ally_row':
      return GRID_COLS.map((c) => ({ row: anchorRow, col: c }));
    case 'enemy_col':
    case 'ally_col':
      return GRID_ROWS.map((r) => ({ row: r, col: anchorCol }));
    case 'enemy_cross':
    case 'ally_cross': {
      const cells: GridCoord[] = [];
      for (const r of GRID_ROWS) {
        for (const c of GRID_COLS) {
          if (
            (r === anchorRow && Math.abs(c - anchorCol) <= 1) ||
            (c === anchorCol && Math.abs(r - anchorRow) <= 1)
          ) {
            cells.push({ row: r, col: c });
          }
        }
      }
      return cells;
    }
    case 'enemy_x': {
      const cells: GridCoord[] = [];
      for (const r of GRID_ROWS) {
        for (const c of GRID_COLS) {
          const dr = Math.abs(r - anchorRow);
          const dc = Math.abs(c - anchorCol);
          if ((dr === 0 && dc === 0) || (dr === 1 && dc === 1)) {
            cells.push({ row: r, col: c });
          }
        }
      }
      return cells;
    }
    case 'enemy_2x2': {
      const rStart = anchorRow >= 2 ? 1 : anchorRow;
      const cStart = anchorCol >= 2 ? 1 : anchorCol;
      const cells: GridCoord[] = [];
      for (const r of GRID_ROWS) {
        for (const c of GRID_COLS) {
          if (r >= rStart && r <= rStart + 1 && c >= cStart && c <= cStart + 1) {
            cells.push({ row: r, col: c });
          }
        }
      }
      return cells;
    }
    case 'enemy_single':
    case 'ally_single_low_hp':
    case 'self':
    default:
      return [{ row: anchorRow, col: anchorCol }];
  }
}

/** 找出能涵蓋最多存活目標的最佳預設瞄準中心格位（供手動預設預覽與自動 AI 使用） */
export function pickBestAnchorCell(
  actor: RuntimeCombatant,
  scope: TargetScope,
  allies: RuntimeCombatant[],
  enemies: RuntimeCombatant[]
): GridCoord {
  if (scope === 'self') return { row: actor.row, col: actor.col };
  const side = getTargetSide(scope);
  const pool = getLiving(side === 'ally' ? allies : enemies);
  if (pool.length === 0) return { row: 1, col: 0 };

  if (scope === 'enemy_single') {
    const primary = pickPrimaryTarget(actor, enemies);
    return primary ? { row: primary.row, col: primary.col } : { row: pool[0].row, col: pool[0].col };
  }
  if (scope === 'ally_single_low_hp') {
    const lowest = [...pool].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    return { row: lowest.row, col: lowest.col };
  }
  if (scope === 'enemy_all' || scope === 'ally_all') {
    return { row: 1, col: 1 };
  }

  // 評估九宮格內所有 9 個中心點，選出覆蓋存活人數最多者（平手時優先有目標站立的格位，再優先接近主目標）
  const fallbackTarget =
    side === 'ally'
      ? [...pool].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
      : pickPrimaryTarget(actor, enemies) ?? pool[0];

  let bestCoord: GridCoord = { row: fallbackTarget.row, col: fallbackTarget.col };
  let bestScore = -1;

  for (const r of GRID_ROWS) {
    for (const c of GRID_COLS) {
      const cells = getScopeCells(scope, r, c);
      let hits = 0;
      for (const u of pool) {
        if (cells.some((cell) => cell.row === u.row && cell.col === u.col)) hits += 1;
      }
      const hasOccupant = pool.some((u) => u.row === r && u.col === c) ? 1 : 0;
      const dist = Math.abs(r - fallbackTarget.row) + Math.abs(c - fallbackTarget.col);
      const score = hits * 100 + hasOccupant * 10 - dist;
      if (score > bestScore) {
        bestScore = score;
        bestCoord = { row: r, col: c };
      }
    }
  }
  return bestCoord;
}

/** 傲視天地風格九宮格尋敵：同橫排優先打最前排(col最小)，否則找最近橫排最前排 */
export function pickPrimaryTarget(
  actor: RuntimeCombatant,
  enemies: RuntimeCombatant[]
): RuntimeCombatant | undefined {
  const living = getLiving(enemies);
  if (living.length === 0) return undefined;

  const sameRow = living.filter((e) => e.row === actor.row).sort((a, b) => a.col - b.col);
  if (sameRow.length > 0) return sameRow[0];

  const sorted = [...living].sort((a, b) => {
    const rowDistA = Math.abs(a.row - actor.row);
    const rowDistB = Math.abs(b.row - actor.row);
    if (rowDistA !== rowDistB) return rowDistA - rowDistB;
    return a.col - b.col;
  });
  return sorted[0];
}

export function pickTargetsByScope(
  actor: RuntimeCombatant,
  scope: TargetScope,
  allies: RuntimeCombatant[],
  enemies: RuntimeCombatant[],
  preferredTargetId?: string,
  preferredCell?: GridCoord
): RuntimeCombatant[] {
  const livingEnemies = getLiving(enemies);
  const livingAllies = getLiving(allies);

  if (scope === 'self') return [actor];
  if (scope === 'ally_all') return livingAllies;
  if (scope === 'enemy_all') return livingEnemies;

  const side = getTargetSide(scope);
  const pool = side === 'ally' ? livingAllies : livingEnemies;
  if (pool.length === 0) return [];

  // 若有指定單位 ID，以該單位格位為中心；否則若有指定九宮格座標（可為空地！），以該座標為中心；否則取最佳中心
  let anchor: GridCoord | undefined;
  if (preferredTargetId) {
    const found = pool.find((u) => u.battleId === preferredTargetId);
    if (found) anchor = { row: found.row, col: found.col };
  }
  if (!anchor && preferredCell) {
    anchor = preferredCell;
  }
  if (!anchor) {
    anchor = pickBestAnchorCell(actor, scope, allies, enemies);
  }

  const cells = getScopeCells(scope, anchor.row, anchor.col);
  const matched = pool.filter((u) => cells.some((c) => c.row === u.row && c.col === u.col));

  // 若為單體招式卻點到空地，防呆回退到預設目標
  if (matched.length === 0 && !isAreaScope(scope)) {
    const fallback = pickBestAnchorCell(actor, scope, allies, enemies);
    const fallbackUnit = pool.find((u) => u.row === fallback.row && u.col === fallback.col) ?? pool[0];
    return fallbackUnit ? [fallbackUnit] : [];
  }

  return matched.sort((a, b) => (a.col !== b.col ? a.col - b.col : a.row - b.row));
}

export function getBestUltimate(unit: RuntimeCombatant): UltimateDef {
  if (!unit.classId) return STARTER_ULTIMATE_BY_CLASS.engineer;
  const unlocked = ULTIMATES.filter(
    (u) => u.classId === unit.classId && unit.unlockedUltimates.includes(u.id)
  ).sort((a, b) => b.unlockLevel - a.unlockLevel);

  return unlocked[0] ?? STARTER_ULTIMATE_BY_CLASS[unit.classId];
}

function buildEnemyWave(site: ConstructionSite, floor: number): RuntimeCombatant[] {
  const isBossFloor = floor >= site.floors;
  const floorRatio = site.floors <= 1 ? 1 : (floor - 1) / (site.floors - 1);
  const waveLevel = Math.max(1, Math.round(site.minLevel + (site.maxLevel - site.minLevel) * floorRatio));

  const enemies: RuntimeCombatant[] = [];

  const addEnemy = (monsterId: string, lvl: number, row: 0 | 1 | 2, col: 0 | 1 | 2, idx: number) => {
    const tpl = getMonsterById(monsterId);
    const stats = calcMonsterStats(tpl, lvl);
    const elem = randomElement();
    enemies.push({
      battleId: `enemy-${idx}`,
      unitId: `${tpl.id}-${idx}`,
      side: 'enemy',
      name: tpl.name,
      monsterId: tpl.id,
      monsterTribe: tpl.tribe,
      signatureSkillName: tpl.signatureSkillName,
      isBoss: tpl.isBoss,
      isElite: tpl.isElite,
      level: tpl.isBoss ? tpl.maxLevel : lvl,
      element: elem,
      row,
      col,
      maxHp: stats.hp,
      hp: stats.hp,
      maxMp: stats.mp,
      mp: stats.mp,
      rage: tpl.isBoss ? 40 : 20,
      stats,
      baseCrit: tpl.critRate ?? (tpl.isBoss ? 0.14 : 0.08),
      baseBlock: tpl.blockRate ?? 0.06,
      stunnedTurns: 0,
      defending: false,
      learnedSpells: [],
      unlockedClassSkills: [],
      unlockedUltimates: [],
    });
  };

  if (isBossFloor) {
    addEnemy(site.bossId, site.maxLevel, 1, 2, 0);
    const guardSlots: [0 | 1 | 2, 0 | 1 | 2][] = [
      [0, 0],
      [1, 0],
      [2, 0],
    ];
    const guardCount = site.isDemonSite ? 3 : site.tier === 1 ? 2 : 3;
    for (let i = 0; i < guardCount; i++) {
      const mId = site.monsterPool[i % site.monsterPool.length];
      addEnemy(mId, Math.max(1, site.minLevel), guardSlots[i][0], guardSlots[i][1], i + 1);
    }
  } else {
    const enemyCount = Math.min(5, site.tier === 1 ? 2 + (floor > 1 ? 1 : 0) : 3 + (floor > 2 ? 1 : 0));
    const candidateSlots: [0 | 1 | 2, 0 | 1 | 2][] = [
      [1, 0],
      [0, 0],
      [2, 0],
      [1, 1],
      [0, 2],
    ];
    for (let i = 0; i < enemyCount; i++) {
      const mId = site.monsterPool[(i + floor) % site.monsterPool.length];
      const [r, c] = candidateSlots[i];
      addEnemy(mId, waveLevel, r, c, i);
    }
  }

  return enemies;
}

function buildRoundQueue(allies: RuntimeCombatant[], enemies: RuntimeCombatant[]): string[] {
  return [...getLiving(allies), ...getLiving(enemies)]
    .sort((a, b) => {
      if (b.stats.spd !== a.stats.spd) return b.stats.spd - a.stats.spd;
      return a.side === 'ally' ? -1 : 1;
    })
    .map((u) => u.battleId);
}

/** 建立可逐步手動／自動切換的戰鬥會話（BattleSession） */
export function createBattleSession(params: {
  site: ConstructionSite;
  floor: number;
  formationId: string;
  roster: CharacterUnit[];
  placements: GridPlacement[];
  bag: EquipmentInstance[];
  learnedSpells: string[];
}): BattleSession {
  const { site, floor, formationId, roster, placements, bag, learnedSpells } = params;
  const formation = getFormationById(formationId);

  const allies: RuntimeCombatant[] = placements
    .map((p, idx) => {
      const unit = roster.find((u) => u.id === p.unitId);
      if (!unit) return null;
      const cls = CLASSES[unit.classId];
      const { total } = calcUnitFullStats(unit, bag, formationId, p.col);
      const startRage = unit.unlockedClassSkills.includes('SK-S4') ? 40 : 25;
      return {
        battleId: `ally-${idx}`,
        unitId: unit.id,
        side: 'ally' as const,
        name: unit.name,
        classId: unit.classId,
        level: unit.level,
        element: unit.element,
        row: p.row,
        col: p.col,
        maxHp: total.hp,
        hp: total.hp,
        maxMp: total.mp,
        mp: total.mp,
        rage: startRage,
        paperDollEquips: buildPaperDollEquips(unit, bag),
        stats: total,
        baseCrit: cls.baseCrit,
        baseBlock: cls.baseBlock,
        stunnedTurns: 0,
        defending: false,
        learnedSpells: [...(unit.learnedSpells ?? [])],
        unlockedClassSkills: unit.unlockedClassSkills,
        unlockedUltimates: unit.unlockedUltimates,
      };
    })
    .filter((u): u is NonNullable<typeof u> => u !== null);

  const enemies = buildEnemyWave(site, floor);

  return {
    site,
    floor,
    formationId: formation.id,
    formationName: formation.name,
    allies,
    enemies,
    initialAllies: snapshotList(allies),
    initialEnemies: snapshotList(enemies),
    learnedSpells: [...learnedSpells],
    round: 1,
    maxRounds: 25,
    turnQueue: buildRoundQueue(allies, enemies),
    seq: 1,
    events: [],
    finished: false,
    victory: false,
    statsSummary: {
      allyDodges: 0,
      allyExtraTurns: 0,
      allyMultiHits: 0,
      allySpellsCast: 0,
      allyElementalSpellsCast: 0,
      allyLightDarkSpellsCast: 0,
      allyDarkKills: 0,
      allyUltimatesCast: 0,
      allyTotalHealed: 0,
      allyTotalMagDmg: 0,
      allyTotalDamageTaken: 0,
      allyTotalMpSpent: 0,
      allyDeaths: 0,
      procurementKills: 0,
    },
  };
}

/** 取得目前輪到行動的存活單位（自動跳過已陣亡者與跨回合處理） */
export function peekCurrentActor(session: BattleSession): RuntimeCombatant | null {
  if (session.finished) return null;
  if (getLiving(session.allies).length === 0 || getLiving(session.enemies).length === 0) {
    session.finished = true;
    session.victory = getLiving(session.enemies).length === 0 && getLiving(session.allies).length > 0;
    return null;
  }

  const allMap = new Map<string, RuntimeCombatant>();
  for (const u of [...session.allies, ...session.enemies]) allMap.set(u.battleId, u);

  while (session.round <= session.maxRounds) {
    while (session.turnQueue.length > 0) {
      const nextId = session.turnQueue[0];
      const u = allMap.get(nextId);
      if (u && u.hp > 0) return u;
      session.turnQueue.shift();
    }
    session.round += 1;
    if (session.round > session.maxRounds) break;

    if (session.formationId === 'dual_power' && session.round % 3 === 0) {
      for (const a of getLiving(session.allies)) {
        a.mp = Math.min(a.maxMp, a.mp + Math.floor(a.maxMp * 0.1));
      }
    }
    session.turnQueue = buildRoundQueue(session.allies, session.enemies);
  }

  session.finished = true;
  session.victory = getLiving(session.enemies).length === 0 && getLiving(session.allies).length > 0;
  return null;
}

/** 列出某我方單位目前可手動操作的所有指令（普攻、2 招招牌技、必殺技、職業主動技、法術書） */
export function getAvailableCommandsForActor(
  session: BattleSession,
  actor: RuntimeCombatant
): ManualCommandOption[] {
  const options: ManualCommandOption[] = [];
  const isPhysDefault = actor.classId ? actor.classId === 'engineer' || actor.classId === 'driver' : true;

  // 1. 機電普攻
  options.push({
    id: 'basic',
    category: 'basic',
    name: '機電普攻',
    mpCost: 0,
    rageCost: 0,
    scope: 'enemy_single',
    scopeLabel: '單體',
    targetSide: 'enemy',
    element: actor.element,
    multiplier: 1.0,
    isPhysical: isPhysDefault,
    isHeal: false,
    cutsceneTier: 'none',
    desc: '不消耗魔力，命中回復 +25 怒氣',
    usable: true,
  });

  // 2. 職業必殺技（怒氣 100 可立即發動；一律保留初始專屬 MP4 動畫必殺，若 Lv.10+ 解鎖更高階必殺也會並列顯示）
  const ultReady = actor.rage >= 100;
  const starterUlt = actor.classId ? STARTER_ULTIMATE_BY_CLASS[actor.classId] : STARTER_ULTIMATE_BY_CLASS.engineer;
  const bestUlt = getBestUltimate(actor);
  const ultChoices = bestUlt.id === starterUlt.id ? [starterUlt] : [starterUlt, bestUlt];

  for (const ult of ultChoices) {
    options.push({
      id: `ult:${ult.id}`,
      category: 'ultimate',
      name: ult.name,
      mpCost: 0,
      rageCost: 100,
      scope: ult.scope,
      scopeLabel: ult.scopeLabel ?? scopeToLabel(ult.scope),
      targetSide: getTargetSide(ult.scope),
      element: ult.element && ult.element !== 'neutral' ? ult.element : actor.element,
      multiplier: ult.multiplier,
      isPhysical: ult.isPhysical,
      isHeal: false,
      isHealAlso: Boolean(ult.isHealAlso),
      cannotMiss: true,
      cutsceneTier: 'ultimate',
      cutsceneText: ult.cutsceneLine,
      cutsceneVideo: ult.cutsceneVideo,
      desc: ult.effectDesc,
      usable: ultReady,
      disabledReason: ultReady ? undefined : `怒氣 ${Math.round(actor.rage)}/100`,
    });
  }

  // 3. 四大職業官方 2 招招牌技能／法術
  if (actor.classId) {
    const sigs = getSignatureMovesForClass(actor.classId);
    for (const mv of sigs) {
      const canAfford = actor.mp >= mv.mpCost;
      options.push({
        id: `sig:${mv.id}`,
        category: 'signature',
        name: mv.name,
        mpCost: mv.mpCost,
        rageCost: 0,
        scope: mv.scope,
        scopeLabel: mv.scopeLabel,
        targetSide: getTargetSide(mv.scope),
        element: mv.element !== 'neutral' ? mv.element : actor.element,
        multiplier: mv.multiplier,
        isPhysical: mv.isPhysical,
        isHeal: mv.isHeal,
        cutsceneTier: mv.kind === 'skill' ? 'skill' : 'spell',
        cutsceneText: mv.desc,
        desc: `${mv.scopeLabel}・${Math.round(mv.multiplier * 100)}%（MP ${mv.mpCost}）`,
        usable: canAfford,
        disabledReason: canAfford ? undefined : `MP 不足 (${actor.mp}/${mv.mpCost})`,
      });
    }

    // 4. 已解鎖主動職業成就技能
    const unlockedActives = CLASS_SKILLS.filter(
      (sk) => sk.classId === actor.classId && sk.type === 'active' && actor.unlockedClassSkills.includes(sk.id)
    );
    for (const sk of unlockedActives) {
      const cost = sk.mpCost ?? 20;
      const canAfford = actor.mp >= cost;
      const isHealSk = sk.id === 'SK-A3';
      const sc = sk.scope ?? 'enemy_single';
      options.push({
        id: `csk:${sk.id}`,
        category: 'class_skill',
        name: sk.name,
        mpCost: cost,
        rageCost: 0,
        scope: sc,
        scopeLabel: scopeToLabel(sc),
        targetSide: getTargetSide(sc),
        element: isHealSk ? 'light' : actor.element,
        multiplier: sk.multiplier ?? 1.5,
        isPhysical: actor.classId === 'engineer' || actor.classId === 'driver',
        isHeal: isHealSk,
        ignoreDefRatio: sk.id === 'SK-S5' ? 0.2 : 0,
        cutsceneTier: 'skill',
        cutsceneText: sk.cutsceneDesc,
        desc: sk.effectDesc,
        usable: canAfford,
        disabledReason: canAfford ? undefined : `MP 不足`,
      });
    }
  }

  // 5. 該角色「個人已習得」的七大屬性法術書（只有學過該法術的角色才會在戰鬥中出現！）
  const spells = SPELLS.filter((s) => actor.learnedSpells.includes(s.id));
  for (const sp of spells) {
    const canAfford = actor.mp >= sp.mpCost;
    options.push({
      id: `spl:${sp.id}`,
      category: 'spell',
      name: sp.name,
      mpCost: sp.mpCost,
      rageCost: 0,
      scope: sp.scope,
      scopeLabel: scopeToLabel(sp.scope),
      targetSide: getTargetSide(sp.scope),
      element: sp.element,
      multiplier: sp.multiplier,
      isPhysical: false,
      isHeal: Boolean(sp.isHeal),
      isBuff: Boolean(sp.isBuff),
      buffType: sp.buffType,
      ignoreDefRatio: sp.ignoreDefRatio ?? 0,
      cannotMiss: Boolean(sp.cannotMiss),
      cutsceneTier: 'spell',
      cutsceneText: sp.cutsceneDesc,
      desc: sp.effectDesc,
      usable: canAfford,
      disabledReason: canAfford ? undefined : `MP 不足`,
    });
  }

  // 6. 防禦指令（本回合減傷 50% ＋ 自動增加 +50 怒氣！）
  options.push({
    id: 'defend',
    category: 'defend',
    name: '防禦',
    mpCost: 0,
    rageCost: 0,
    scope: 'self',
    scopeLabel: '自身',
    targetSide: 'self',
    element: actor.element,
    multiplier: 0,
    isPhysical: false,
    isHeal: false,
    cutsceneTier: 'none',
    desc: '本回合受傷害減半（-50%），並自動增加 +50 怒氣！',
    usable: true,
  });

  return options;
}

/** AI 自動決策：選出本回合指令 */
function pickAutoCommand(session: BattleSession, actor: RuntimeCombatant): ManualCommandOption {
  const options = getAvailableCommandsForActor(session, actor);
  const actorAllies = actor.side === 'ally' ? session.allies : session.enemies;

  // 1. 怒氣滿優先必殺
  const ult = options.find((o) => o.category === 'ultimate' && o.usable);
  if (ult) return ult;

  // 2. 行政助理優先救血量 < 60% 友軍
  const lowestAlly = [...getLiving(actorAllies)].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  if (actor.classId === 'assistant' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.6) {
    const healCmd = options.find((o) => o.isHeal && o.usable);
    if (healCmd) return healCmd;
  }

  // 3. 優先招牌技／主動技能／屬性法術
  const castChance = actor.classId === 'sales' || actor.classId === 'assistant' ? 0.68 : 0.45;
  if (Math.random() < castChance) {
    const sigAttack = options.filter((o) => o.category === 'signature' && !o.isHeal && o.usable);
    if (sigAttack.length > 0 && Math.random() < 0.62) {
      return sigAttack[Math.floor(Math.random() * sigAttack.length)];
    }
    const otherAttacks = options.filter(
      (o) => (o.category === 'class_skill' || o.category === 'spell') && !o.isHeal && !o.isBuff && o.usable
    );
    if (otherAttacks.length > 0) {
      return otherAttacks[Math.floor(Math.random() * otherAttacks.length)];
    }
  }

  return options[0]; // basic
}

function resolveSingleAction(
  session: BattleSession,
  actor: RuntimeCombatant,
  cmd: ManualCommandOption,
  preferredTargetId: string | undefined,
  preferredCell: GridCoord | undefined,
  isExtraTurn: boolean,
  emittedEvents: BattleActionEvent[]
): void {
  if (actor.hp <= 0) return;
  const actorAllies = actor.side === 'ally' ? session.allies : session.enemies;
  const actorEnemies = actor.side === 'ally' ? session.enemies : session.allies;
  if (getLiving(actorEnemies).length === 0) return;

  const formation = getFormationById(session.formationId);
  const statsSummary = session.statsSummary;

  if (actor.side === 'ally' && actor.unlockedClassSkills.includes('SK-A5') && !isExtraTurn) {
    actor.mp = Math.min(actor.maxMp, actor.mp + Math.floor(actor.maxMp * 0.08));
  }

  // 扣資源
  if (cmd.rageCost > 0) actor.rage = 0;
  if (cmd.mpCost > 0) {
    actor.mp = Math.max(0, actor.mp - cmd.mpCost);
    if (actor.side === 'ally') statsSummary.allyTotalMpSpent += cmd.mpCost;
  }

  // 防禦指令：立即進入防禦減傷姿態（受傷害 -50%）並自動回復 +50 怒氣！
  if (cmd.category === 'defend') {
    actor.defending = true;
    const beforeRage = Math.round(actor.rage);
    actor.rage = Math.min(100, actor.rage + 50);
    const gainedRage = Math.round(actor.rage) - beforeRage;
    const ev: BattleActionEvent = {
      seq: session.seq++,
      round: session.round,
      actorBattleId: actor.battleId,
      actorName: actor.name,
      actorSide: actor.side,
      actionType: 'defend',
      skillName: '防禦',
      skillElement: actor.element,
      cutsceneTier: 'none',
      isExtraTurn,
      actorMpAfter: actor.mp,
      actorRageAfter: actor.rage,
      actorDefendingAfter: true,
      hits: [
        {
          targetBattleId: actor.battleId,
          damage: 0,
          heal: 0,
          isMiss: false,
          isCrit: false,
          elementFactor: 1.0,
          targetHpAfter: actor.hp,
          targetRageAfter: actor.rage,
          killed: false,
        },
      ],
      logText: `🛡️ ${actor.name} 採取【防禦】姿態，本回合受傷害減半，並自動增加 +${gainedRage > 0 ? gainedRage : 50} 怒氣（目前 ${Math.round(actor.rage)}/100）！`,
    };
    session.events.push(ev);
    emittedEvents.push(ev);
    return;
  }

  const actionType: BattleActionEvent['actionType'] =
    cmd.category === 'ultimate'
      ? 'ultimate'
      : cmd.category === 'spell'
        ? 'spell'
        : cmd.category === 'basic'
          ? 'basic'
          : 'class_skill';

  let isElementalSpell = false;
  let isDarkSpell = false;
  if (actor.side === 'ally') {
    if (actionType === 'ultimate') statsSummary.allyUltimatesCast += 1;
    if (cmd.category === 'spell' || (cmd.category === 'signature' && !cmd.isPhysical)) {
      statsSummary.allySpellsCast += 1;
      if (['water', 'fire', 'wind', 'earth'].includes(cmd.element)) {
        isElementalSpell = true;
        statsSummary.allyElementalSpellsCast += 1;
      }
      if (cmd.element === 'light' || cmd.element === 'dark') statsSummary.allyLightDarkSpellsCast += 1;
      if (cmd.element === 'dark') isDarkSpell = true;
    }
  }

  const targets = pickTargetsByScope(actor, cmd.scope, actorAllies, actorEnemies, preferredTargetId, preferredCell);
  if (targets.length === 0) {
    // 若玩家手動點在完全沒有敵人的空區域，回退記錄一筆「空放未命中」提示，避免回合卡死
    const ev: BattleActionEvent = {
      seq: session.seq++,
      round: session.round,
      actorBattleId: actor.battleId,
      actorName: actor.name,
      actorSide: actor.side,
      actionType,
      skillName: cmd.name,
      skillElement: cmd.element,
      cutsceneTier: 'none',
      isExtraTurn,
      actorMpAfter: actor.mp,
      actorRageAfter: actor.rage,
      hits: [],
      logText: `${actor.name} 對空位施放【${cmd.name}】，範圍內無任何目標！`,
    };
    session.events.push(ev);
    emittedEvents.push(ev);
    return;
  }

  const hits: BattleHitDetail[] = [];

  // 治療或增益
  if (cmd.isHeal || cmd.isBuff) {
    const formHealMult = actor.side === 'ally' && formation.healMult ? formation.healMult : 1.0;
    let skillHealBoost = 1.0;
    if (actor.unlockedClassSkills.includes('SK-A1')) skillHealBoost *= 1.12;
    if (actor.unlockedClassSkills.includes('SK-A6')) skillHealBoost *= 1.1;

    for (const t of targets) {
      const isCrit = Math.random() < actor.baseCrit;
      const healAmt = cmd.isBuff
        ? Math.floor(t.maxHp * 0.12)
        : calcHeal({
            matk: actor.stats.matk,
            skillFlat: 18 + actor.level * 4,
            skillMult: cmd.multiplier * skillHealBoost,
            formMult: formHealMult,
            isCrit,
          });
      t.hp = Math.min(t.maxHp, t.hp + healAmt);
      if (cmd.isBuff && cmd.buffType === 'rage_mp') t.rage = Math.min(100, t.rage + 30);
      else if (cmd.isBuff && cmd.buffType === 'team_spd_atk') t.rage = Math.min(100, t.rage + 15);
      if (actor.side === 'ally') statsSummary.allyTotalHealed += healAmt;

      hits.push({
        targetBattleId: t.battleId,
        damage: 0,
        heal: healAmt,
        isMiss: false,
        isCrit,
        elementFactor: 1.0,
        targetHpAfter: t.hp,
        targetRageAfter: t.rage,
        killed: false,
      });
    }

    if (actionType !== 'ultimate') {
      actor.rage = Math.min(100, actor.rage + (isExtraTurn ? 15 : 25));
    }

    const ev: BattleActionEvent = {
      seq: session.seq++,
      round: session.round,
      actorBattleId: actor.battleId,
      actorName: actor.name,
      actorSide: actor.side,
      actionType,
      skillName: cmd.name,
      skillElement: cmd.element,
      cutsceneTier: cmd.cutsceneTier,
      cutsceneText: cmd.cutsceneText,
      isExtraTurn,
      actorMpAfter: actor.mp,
      actorRageAfter: actor.rage,
      hits,
      logText: `${actor.name} 施放【${cmd.name}】，為我方回復生命！`,
    };
    session.events.push(ev);
    emittedEvents.push(ev);
    return;
  }

  // 傷害結算
  let anyHitLanded = false;
  let totalDmgThisAction = 0;

  for (const target of targets) {
    if (target.hp <= 0) continue;

    const canDodge = !cmd.cannotMiss && cmd.scope !== 'enemy_all';
    let extraEva = 0;
    if (target.unlockedClassSkills.includes('SK-E6') && target.hp / target.maxHp < 0.4) extraEva += 8;
    const dodgeChance = canDodge
      ? calcCombatDodgeChance(target.stats.eva + extraEva, target.stats.spd, actor.stats.spd)
      : 0;

    if (canDodge && Math.random() < dodgeChance) {
      target.rage = Math.min(100, target.rage + 10);
      if (target.side === 'ally') statsSummary.allyDodges += 1;

      let counterDamage = 0;
      if (target.side === 'ally' && formation.id === 'circuit_boost' && actor.hp > 0) {
        counterDamage = calcDamage({
          atk: Math.max(target.stats.patk, target.stats.matk),
          def: Math.min(actor.stats.pdef, actor.stats.mdef),
          skillMult: 0.6,
          elemMult: 1.0,
          formMult: 1.0,
          isCrit: false,
        });
        actor.hp = Math.max(0, actor.hp - counterDamage);
      }

      hits.push({
        targetBattleId: target.battleId,
        damage: 0,
        heal: 0,
        isMiss: true,
        isCrit: false,
        elementFactor: 1.0,
        targetHpAfter: target.hp,
        targetRageAfter: target.rage,
        killed: false,
        counterDamage: counterDamage > 0 ? counterDamage : undefined,
        attackerHpAfterCounter: counterDamage > 0 ? actor.hp : undefined,
      });
      continue;
    }

    anyHitLanded = true;
    const elemMult = getElementMultiplier(cmd.element, target.element);
    let formMult = 1.0;
    let critRate = actor.baseCrit;

    if (actor.side === 'ally') {
      if (formation.midRowDmgMult && actor.row === 1) formMult *= formation.midRowDmgMult;
      if (formation.midRowCritBonus && actor.row === 1) critRate += formation.midRowCritBonus;
      if (formation.id === 'high_pressure' && actionType === 'ultimate' && target.isBoss) formMult *= 1.1;
      if (actor.classId === 'assistant' && (cmd.element === 'light' || cmd.element === 'dark')) {
        formMult *= 1.15;
        if (actor.unlockedClassSkills.includes('SK-A2')) formMult *= 1.15;
      }
      if (actor.unlockedClassSkills.includes('SK-S6') && (target.isBoss || target.isElite)) formMult *= 1.12;
      if (actor.unlockedClassSkills.includes('SK-E6') && actor.hp / actor.maxHp < 0.4) formMult *= 1.2;
      if (actionType === 'ultimate' && actor.unlockedClassSkills.includes('SK-D6')) critRate += 0.15;
    }

    const isCrit = Math.random() < clamp(critRate, 0.05, 0.85);
    let dmg = calcDamage({
      atk: cmd.isPhysical ? actor.stats.patk : actor.stats.matk,
      def: cmd.isPhysical ? target.stats.pdef : target.stats.mdef,
      skillMult: cmd.multiplier,
      elemMult,
      formMult,
      isCrit,
      ignoreDefRatio: cmd.ignoreDefRatio ?? 0,
    });

    const isBlocked = Math.random() < clamp(target.baseBlock, 0, 0.5);
    if (isBlocked) dmg = Math.max(1, Math.floor(dmg * 0.55));
    const isDefended = Boolean(target.defending);
    if (isDefended) dmg = Math.max(1, Math.floor(dmg * 0.5));
    if (target.side === 'ally' && target.unlockedClassSkills.includes('SK-D3')) {
      dmg = Math.max(1, Math.floor(dmg * 0.88));
    }

    target.hp = Math.max(0, target.hp - dmg);
    totalDmgThisAction += dmg;

    let rageGain = 20;
    if (target.classId === 'driver') rageGain += 5;
    if (target.unlockedClassSkills.includes('SK-D6')) rageGain += 5;
    target.rage = Math.min(100, target.rage + rageGain);

    if (target.side === 'ally') {
      statsSummary.allyTotalDamageTaken += dmg;
      if (formation.id === 'panel_square' && target.col === 0) {
        for (const a of getLiving(session.allies)) a.rage = Math.min(100, a.rage + 5);
      }
    } else {
      if (!cmd.isPhysical) statsSummary.allyTotalMagDmg += dmg;
    }

    const killed = target.hp <= 0;
    // 司機重擊暈眩判定：必殺技「不銹鋼管投擲術」65% 觸發暈眩、職業主動技 30% 觸發暈眩（頭上出現旋轉小星星並跳過下回合！）
    let inflictedStun = false;
    if (!killed && actor.side === 'ally' && actor.classId === 'driver') {
      const stunChance = actionType === 'ultimate' ? 0.65 : actionType === 'class_skill' ? 0.3 : 0;
      if (stunChance > 0 && Math.random() < stunChance) {
        target.stunnedTurns = 1;
        inflictedStun = true;
      }
    }

    if (killed) {
      target.stunnedTurns = 0;
      target.defending = false;
      actor.rage = Math.min(100, actor.rage + 15);
      if (target.side === 'ally') {
        statsSummary.allyDeaths += 1;
      } else {
        if (isDarkSpell) statsSummary.allyDarkKills += 1;
        if (target.monsterTribe?.includes('現場管理') || target.monsterTribe?.includes('採購')) {
          statsSummary.procurementKills += 1;
        }
      }
    }

    hits.push({
      targetBattleId: target.battleId,
      damage: dmg,
      heal: 0,
      isMiss: false,
      isCrit,
      isBlocked,
      isDefended,
      inflictedStun,
      targetStunnedAfter: target.stunnedTurns > 0,
      elementFactor: elemMult,
      targetHpAfter: target.hp,
      targetRageAfter: target.rage,
      killed,
    });

    // 一字直管陣普攻貫穿
    if (actor.side === 'ally' && formation.id === 'straight_pipe' && actionType === 'basic' && Math.random() < 0.15) {
      const behind = getLiving(actorEnemies).find((e) => e.row === target.row && e.col > target.col);
      if (behind) {
        const pierceDmg = Math.max(1, Math.floor(dmg * 0.5));
        behind.hp = Math.max(0, behind.hp - pierceDmg);
        hits.push({
          targetBattleId: behind.battleId,
          damage: pierceDmg,
          heal: 0,
          isMiss: false,
          isCrit: false,
          elementFactor: elemMult,
          targetHpAfter: behind.hp,
          targetRageAfter: behind.rage,
          killed: behind.hp <= 0,
        });
      }
    }

    // 三通分流陣法術濺射
    if (actor.side === 'ally' && formation.id === 'tee_split' && actionType === 'spell' && cmd.scope === 'enemy_single') {
      const adj = getLiving(actorEnemies).find(
        (e) => e.battleId !== target.battleId && Math.abs(e.row - target.row) + Math.abs(e.col - target.col) === 1
      );
      if (adj) {
        const splashDmg = Math.max(1, Math.floor(dmg * 0.2));
        adj.hp = Math.max(0, adj.hp - splashDmg);
        hits.push({
          targetBattleId: adj.battleId,
          damage: splashDmg,
          heal: 0,
          isMiss: false,
          isCrit: false,
          elementFactor: elemMult,
          targetHpAfter: adj.hp,
          targetRageAfter: adj.rage,
          killed: adj.hp <= 0,
        });
      }
    }
  }

  if (cmd.isHealAlso && actor.side === 'ally') {
    for (const a of getLiving(session.allies)) {
      const hAmt = Math.floor(actor.stats.matk * 1.1 + actor.level * 6);
      a.hp = Math.min(a.maxHp, a.hp + hAmt);
      statsSummary.allyTotalHealed += hAmt;
      hits.push({
        targetBattleId: a.battleId,
        damage: 0,
        heal: hAmt,
        isMiss: false,
        isCrit: false,
        elementFactor: 1.0,
        targetHpAfter: a.hp,
        targetRageAfter: a.rage,
        killed: false,
      });
    }
  }

  if (anyHitLanded && actionType !== 'ultimate') {
    actor.rage = Math.min(100, actor.rage + (isExtraTurn ? 15 : 25));
  }

  const elemBadge = ELEMENTS[cmd.element]?.shortName ?? '';
  const extraPrefix = isExtraTurn ? '【極速再動】' : '';
  const anyStunned = hits.some((h) => h.inflictedStun);
  const ev: BattleActionEvent = {
    seq: session.seq++,
    round: session.round,
    actorBattleId: actor.battleId,
    actorName: actor.name,
    actorSide: actor.side,
    actionType,
    skillName: cmd.name,
    skillElement: cmd.element,
    cutsceneTier: cmd.cutsceneTier,
    cutsceneText: cmd.cutsceneText,
    cutsceneVideo: cmd.cutsceneVideo,
    isExtraTurn,
    actorMpAfter: actor.mp,
    actorRageAfter: actor.rage,
    hits,
    logText:
      totalDmgThisAction > 0
        ? `${extraPrefix}${actor.name} 使用【${cmd.name}】(${elemBadge})，造成總計 ${totalDmgThisAction.toLocaleString()} 傷害${
            anyStunned ? '並擊暈對手（頭冒金星）' : ''
          }！`
        : `${extraPrefix}${actor.name} 攻擊被對手俐落閃避（MISS）！`,
  };
  session.events.push(ev);
  emittedEvents.push(ev);

  // 業務元素法術連打
  if (
    actor.side === 'ally' &&
    actor.classId === 'sales' &&
    isElementalSpell &&
    getLiving(actorEnemies).length > 0
  ) {
    const multiChance = actor.unlockedClassSkills.includes('SK-S1') ? 0.3 : 0.2;
    const bonusMult = actor.unlockedClassSkills.includes('SK-S1') ? 0.75 : 0.65;
    if (Math.random() < multiChance) {
      statsSummary.allyMultiHits += 1;
      const bonusTarget = pickPrimaryTarget(actor, actorEnemies);
      if (bonusTarget) {
        const elemMult = getElementMultiplier(cmd.element, bonusTarget.element);
        const dmg2 = calcDamage({
          atk: actor.stats.matk,
          def: bonusTarget.stats.mdef,
          skillMult: cmd.multiplier * bonusMult,
          elemMult,
          formMult: 1.0,
          isCrit: Math.random() < actor.baseCrit,
        });
        bonusTarget.hp = Math.max(0, bonusTarget.hp - dmg2);
        statsSummary.allyTotalMagDmg += dmg2;
        const bonusEv: BattleActionEvent = {
          seq: session.seq++,
          round: session.round,
          actorBattleId: actor.battleId,
          actorName: actor.name,
          actorSide: 'ally',
          actionType: 'spell',
          skillName: `${cmd.name}・連擊`,
          skillElement: cmd.element,
          cutsceneTier: 'none',
          isMultiHitBonus: true,
          actorMpAfter: actor.mp,
          actorRageAfter: actor.rage,
          hits: [
            {
              targetBattleId: bonusTarget.battleId,
              damage: dmg2,
              heal: 0,
              isMiss: false,
              isCrit: false,
              elementFactor: elemMult,
              targetHpAfter: bonusTarget.hp,
              targetRageAfter: bonusTarget.rage,
              killed: bonusTarget.hp <= 0,
            },
          ],
          logText: `【法術連打！】${actor.name} 追加第 2 段【${cmd.name}】，再轟 ${dmg2.toLocaleString()} 傷害！`,
        };
        session.events.push(bonusEv);
        emittedEvents.push(bonusEv);
      }
    }
  }

  // 工務極速再動（觸發時自動追擊一次）
  if (
    !isExtraTurn &&
    actor.hp > 0 &&
    actor.side === 'ally' &&
    actor.classId === 'engineer' &&
    getLiving(actorEnemies).length > 0
  ) {
    const primaryEnemy = pickPrimaryTarget(actor, actorEnemies);
    const bonus = actor.unlockedClassSkills.includes('SK-E3') ? 0.06 : 0;
    const extraProb = calcExtraTurnChance(actor.stats.spd, primaryEnemy?.stats.spd ?? actor.stats.spd, bonus);
    if (Math.random() < extraProb) {
      statsSummary.allyExtraTurns += 1;
      const followCmd = getAvailableCommandsForActor(session, actor)[0];
      resolveSingleAction(session, actor, followCmd, primaryEnemy?.battleId, undefined, true, emittedEvents);
    }
  }
}

/** 執行當前行動者的這一個回合（若為我方手動可傳入 manualChoice，否則走 AI） */
export function stepBattleTurn(
  session: BattleSession,
  manualChoice?: ManualActionChoice
): BattleActionEvent[] {
  const actor = peekCurrentActor(session);
  if (!actor) return [];

  // 移出佇列頭
  session.turnQueue.shift();

  const emitted: BattleActionEvent[] = [];

  // 輪到自己新回合行動時解除上一回合的防禦姿態
  actor.defending = false;

  // 若當前行動者處於司機重擊造成的「暈眩」狀態，跳過本回合並解除暈眩！
  if (actor.stunnedTurns > 0) {
    actor.stunnedTurns = Math.max(0, actor.stunnedTurns - 1);
    const stunEv: BattleActionEvent = {
      seq: session.seq++,
      round: session.round,
      actorBattleId: actor.battleId,
      actorName: actor.name,
      actorSide: actor.side,
      actionType: 'basic',
      skillName: '暈眩中',
      skillElement: actor.element,
      cutsceneTier: 'none',
      isStunSkip: true,
      actorMpAfter: actor.mp,
      actorRageAfter: actor.rage,
      hits: [
        {
          targetBattleId: actor.battleId,
          damage: 0,
          heal: 0,
          isMiss: false,
          isCrit: false,
          targetStunnedAfter: actor.stunnedTurns > 0,
          elementFactor: 1.0,
          targetHpAfter: actor.hp,
          targetRageAfter: actor.rage,
          killed: false,
        },
      ],
      logText: `💫 ${actor.name} 頭冒金星陷入暈眩，本回合無法行動！`,
    };
    session.events.push(stunEv);
    emitted.push(stunEv);
    peekCurrentActor(session);
    return emitted;
  }

  if (actor.side === 'enemy') {
    // 敵人 AI
    const useUlt = actor.rage >= 100;
    const isPhys = actor.stats.patk >= actor.stats.matk;
    const enemyCmd: ManualCommandOption = useUlt
      ? {
          id: 'enemy_ult',
          category: 'ultimate',
          name: actor.signatureSkillName ?? '業主震怒',
          mpCost: 0,
          rageCost: 100,
          scope: actor.isBoss ? 'enemy_row' : 'enemy_single',
          scopeLabel: actor.isBoss ? '橫排' : '單體',
          targetSide: 'enemy',
          element: actor.element,
          multiplier: actor.isBoss ? 1.75 : 1.45,
          isPhysical: isPhys,
          isHeal: false,
          cannotMiss: Boolean(actor.isBoss),
          cutsceneTier: 'ultimate',
          cutsceneText: actor.isBoss
            ? `「${actor.signatureSkillName ?? '業主震怒'}！！今天誰也別想請款！」`
            : `「${actor.signatureSkillName ?? '工地突襲'}！」`,
          desc: '',
          usable: true,
        }
      : {
          id: 'enemy_basic',
          category: 'basic',
          name: '工地突襲',
          mpCost: 0,
          rageCost: 0,
          scope: 'enemy_single',
          scopeLabel: '單體',
          targetSide: 'enemy',
          element: actor.element,
          multiplier: 1.0,
          isPhysical: isPhys,
          isHeal: false,
          cutsceneTier: 'none',
          desc: '',
          usable: true,
        };
    resolveSingleAction(session, actor, enemyCmd, undefined, undefined, false, emitted);
  } else {
    const options = getAvailableCommandsForActor(session, actor);
    const chosenCmd =
      (manualChoice
        ? options.find((o) => o.id === manualChoice.commandId && o.usable)
        : undefined) ?? pickAutoCommand(session, actor);
    resolveSingleAction(
      session,
      actor,
      chosenCmd,
      manualChoice?.targetBattleId,
      manualChoice?.targetCell,
      false,
      emitted
    );
  }

  // 檢查勝負
  if (getLiving(session.allies).length === 0 || getLiving(session.enemies).length === 0) {
    session.finished = true;
    session.victory = getLiving(session.enemies).length === 0 && getLiving(session.allies).length > 0;
  } else {
    peekCurrentActor(session);
  }

  return emitted;
}

/** 立刻以自動 AI 跑完剩餘戰鬥（「直接結算」按鈕專用） */
export function finishBattleAutomatically(session: BattleSession): BattleReport {
  let safety = 0;
  while (!session.finished && safety < 400) {
    stepBattleTurn(session);
    safety += 1;
  }
  return buildBattleReport(session);
}

/** 將已完成的 BattleSession 輸出成標準 BattleReport */
export function buildBattleReport(session: BattleSession): BattleReport {
  return {
    siteId: session.site.id,
    siteName: session.site.name,
    floor: session.floor,
    totalFloors: session.site.floors,
    isBossFloor: session.floor >= session.site.floors,
    formationId: session.formationId,
    formationName: session.formationName,
    initialAllies: session.initialAllies,
    initialEnemies: session.initialEnemies,
    events: [...session.events],
    victory: session.victory,
    roundsPlayed: Math.min(session.round, session.maxRounds),
    statsSummary: { ...session.statsSummary },
  };
}
