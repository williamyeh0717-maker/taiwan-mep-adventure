import { CLASSES } from '../data/classes';
import { randomElement } from '../data/elements';
import { EQUIPMENT_TEMPLATES, getEquipIcon } from '../data/equipments';
import { getDefaultInnateSpellsForClass, getSpellById, MAX_LEARNED_SPELLS, ULTIMATES } from '../data/skills';
import { instantiateEquipment } from '../engine/lootEngine';
import {
  ClassId,
  ElementId,
  EquipmentInstance,
  EquipSlot,
  GameState,
  MilestoneKey,
  SpellBookInstance,
} from '../types/game';

const STORAGE_KEY = 'taiwan_mep_adventure_save_v01';

const PREFERRED_STARTER_WEAPON: Record<ClassId, string> = {
  engineer: 'wp_screwdriver_t01',
  sales: 'wp_laser_pointer_t01',
  driver: 'wp_pipe_wrench_t01',
  assistant: 'wp_company_seal_t01',
};

const BONUS_STARTER_WEAPON: Record<ClassId, string> = {
  engineer: 'wp_electrical_tape_t01',
  sales: 'wp_electrical_tape_t01',
  driver: 'wp_torque_wrench_t01',
  assistant: 'wp_voltage_pen_t01',
};

function makeBook(spellId: string, idx: number): SpellBookInstance {
  return {
    uid: `sb-init-${spellId}-${idx}-${Date.now().toString(36)}`,
    spellId,
  };
}

export function createEmptyMilestones(): Record<MilestoneKey, number> {
  return {
    totalDodges: 0,
    wuriClears: 0,
    extraTurns: 0,
    flawlessDodgeWins: 0,
    bossesDefeated: 0,
    spellMultiHits: 0,
    elementalSpellsCast: 0,
    maxSingleBattleMagDmg: 0,
    districtsClearedCount: 0,
    learnedSpellsCount: 2,
    procurementKills: 0,
    totalDamageTaken: 0,
    fengyuanClears: 0,
    frontRowWins: 0,
    equipsWornCount: 0,
    noAllyDeathWins: 0,
    ultimatesCast: 0,
    totalHealed: 0,
    lightDarkSpellsCast: 0,
    xinsheClears: 0,
    darkSpellKills: 0,
    totalMpSpent: 0,
    allySaves: 0,
  };
}

export function createNewGameState(heroName: string, classId: ClassId, element?: ElementId): GameState {
  const cls = CLASSES[classId];
  const heroElement = element ?? randomElement();
  const apprenticeElement = randomElement();

  const lv1Pool = EQUIPMENT_TEMPLATES.filter((e) => e.reqLevel === 1 && e.allowedClasses.includes(classId));

  const starterWeaponTpl =
    EQUIPMENT_TEMPLATES.find((e) => e.id === PREFERRED_STARTER_WEAPON[classId]) ??
    lv1Pool.find((e) => e.slot === 'weapon')!;

  const bonusWeaponTpl =
    EQUIPMENT_TEMPLATES.find((e) => e.id === BONUS_STARTER_WEAPON[classId]) ??
    lv1Pool.find((e) => e.slot === 'weapon' && e.id !== starterWeaponTpl.id)!;

  const starterHeadTpl =
    lv1Pool.find(
      (e) =>
        e.id === 'eq_insulated_helmet_t01' ||
        e.id === 'eq_multimeter_t01' ||
        e.id === 'eq_ul_fm_emblem_t01'
    ) ??
    lv1Pool.find((e) => e.slot === 'head') ??
    EQUIPMENT_TEMPLATES.find((e) => e.id === 'eq_multimeter_t01')!;

  const starterGlovesTpl =
    lv1Pool.find((e) => e.slot === 'gloves') ??
    EQUIPMENT_TEMPLATES.find((e) => e.id === 'eq_cut_proof_gloves_t01')!;

  const bonusBodyTpl =
    lv1Pool.find(
      (e) =>
        e.id === 'eq_prv_assembly_t01' ||
        e.id === 'eq_reflective_vest_t01' ||
        e.id === 'eq_xlpe_cable_t01' ||
        e.id === 'eq_bid_codex_t01'
    ) ??
    lv1Pool.find((e) => e.slot === 'body') ??
    EQUIPMENT_TEMPLATES.find((e) => e.id === 'eq_xlpe_cable_t01')!;

  const bonusFeetTpl =
    lv1Pool.find((e) => e.slot === 'feet') ??
    EQUIPMENT_TEMPLATES.find((e) => e.id === 'eq_steel_toe_boots_t01')!;

  const eqWeapon = instantiateEquipment(starterWeaponTpl, 'common');
  eqWeapon.equippedBy = 'hero';
  const eqHead = instantiateEquipment(starterHeadTpl, 'common');
  eqHead.equippedBy = 'hero';
  const eqGloves = instantiateEquipment(starterGlovesTpl, 'common');
  eqGloves.equippedBy = 'hero';
  const eqBonusWeapon = instantiateEquipment(bonusWeaponTpl, 'uncommon');
  const eqBody = instantiateEquipment(bonusBodyTpl, 'uncommon');
  const eqFeet = instantiateEquipment(bonusFeetTpl, 'common');

  const heroInnate = getDefaultInnateSpellsForClass(classId);
  const apprenticeInnate = getDefaultInnateSpellsForClass('engineer');

  // 新手開局附贈 4 本可消耗學習的法術書（包含工務專屬【跳電詛咒】！）
  const starterSpellBooks: SpellBookInstance[] = [
    makeBook('MAG-D2', 1), // 跳電詛咒（僅適合工務學習）
    makeBook('MAG-F2', 2), // 過載短路爆（適合工務／業務）
    makeBook('MAG-E2', 3), // 地基鋼筋刺（適合司機／工務）
    makeBook('MAG-L2', 4), // LED 強光淨化（適合行政助理／工務）
  ];

  return {
    version: 6,
    created: true,
    silver: 500,
    bagCapacity: 60,
    selectedFormationId: 'straight_pipe',
    roster: [
      {
        id: 'hero',
        isHero: true,
        name: heroName.trim() || '阿明師傅',
        classId,
        birthDistrict: cls.birthDistrict,
        level: 1,
        exp: 0,
        element: heroElement,
        equips: {
          weapon: eqWeapon.uid,
          head: eqHead.uid,
          gloves: eqGloves.uid,
        },
        learnedSpells: heroInnate,
        unlockedUltimates: [],
        unlockedClassSkills: [],
      },
      {
        id: 'NPC-01',
        isHero: false,
        name: '阿傑學徒',
        classId: 'engineer',
        birthDistrict: 'wuri',
        level: 1,
        exp: 0,
        element: apprenticeElement,
        equips: {},
        learnedSpells: apprenticeInnate,
        unlockedUltimates: [],
        unlockedClassSkills: [],
      },
    ],
    gridPlacements: [
      { unitId: 'hero', row: 1, col: classId === 'sales' || classId === 'assistant' ? 2 : 0 },
      { unitId: 'NPC-01', row: 0, col: 0 },
    ],
    bag: [eqWeapon, eqHead, eqGloves, eqBonusWeapon, eqBody, eqFeet],
    pendingLoot: [],
    consumables: {
      'ITEM-ELEM-01': 1,
      'ITEM-ELEM-02': 0,
      'ITEM-BAG-01': 0,
    },
    learnedSpells: Array.from(new Set([...heroInnate, ...apprenticeInnate])),
    spellBooks: starterSpellBooks,
    clearedSites: [],
    defeatedBosses: [],
    siteClearCounts: {},
    milestones: createEmptyMilestones(),
    recentChat: [
      {
        id: 'init-1',
        channel: 'taichung',
        sender: '豐原阿宏',
        text: '歡迎加入台灣水電冒險記！全新【職業限定法術書】上線，法術書上會標明適合職業（例如跳電詛咒僅限工務學習），學習後法術書即消耗並加入該角色戰鬥法術欄！',
        time: '20:00',
      },
      {
        id: 'init-2',
        channel: 'world',
        sender: '清水小雯',
        text: '打贏工地最裡面的【業主】必掉高稀有機電裝備與珍貴法術書，快到「角色頁 → 法術與目標」研究 9 宮格範圍！',
        time: '20:02',
      },
    ],
  };
}

const TEMP_ID_ALIAS: Record<string, string> = {
  eq_electrical_tape_t01: 'wp_electrical_tape_t01',
  eq_voltage_pen_t01: 'wp_voltage_pen_t01',
  eq_tape_measure_t01: 'wp_tape_measure_t01',
  eq_welding_gloves_t01: 'eq_cut_proof_gloves_t01',
};

function migrateEquipmentItem(item: EquipmentInstance): EquipmentInstance {
  const mappedId = TEMP_ID_ALIAS[item.templateId] ?? item.templateId;
  const tpl = EQUIPMENT_TEMPLATES.find((t) => t.id === mappedId);
  if (tpl) {
    return {
      ...item,
      templateId: tpl.id,
      slot: tpl.slot,
      name: tpl.name,
      series: tpl.series,
      icon: tpl.icon,
      description: tpl.description ?? item.description,
      enhanceLevel: item.enhanceLevel ?? 0,
      enhancePity: item.enhancePity ?? 0,
    };
  }
  return {
    ...item,
    icon: getEquipIcon(item),
    enhanceLevel: item.enhanceLevel ?? 0,
    enhancePity: item.enhancePity ?? 0,
  };
}

export function migrateGameState(parsed: GameState | null | undefined): GameState | null {
  try {
    if (!parsed || !parsed.created || !Array.isArray(parsed.roster)) return null;

    const migratedBag = (parsed.bag ?? []).map(migrateEquipmentItem);
    const migratedPending = (parsed.pendingLoot ?? []).map(migrateEquipmentItem);

    let nextVersion = parsed.version ?? 1;
    const legacySharedSpells = parsed.learnedSpells ?? [];

    const migratedRoster = parsed.roster.map((unit) => {
      const nextEquips: Partial<Record<EquipSlot, string>> = {};
      for (const item of migratedBag) {
        if (item.equippedBy !== unit.id) continue;
        if (!nextEquips[item.slot]) {
          nextEquips[item.slot] = item.uid;
        } else {
          item.equippedBy = undefined;
        }
      }

      // 升級至 v6：每人法術上限 3 招（要學第 4 招須取代既有 3 招之一）＋ 必殺技調整為每 50 級解鎖
      const validUltIds = new Set(ULTIMATES.map((u) => u.id));
      let unitSpells: string[];
      if (Array.isArray(unit.learnedSpells) && nextVersion >= 5) {
        unitSpells = unit.learnedSpells;
      } else {
        const innate = getDefaultInnateSpellsForClass(unit.classId);
        const compatibleLegacy = legacySharedSpells.filter((sid) => {
          if (sid === 'MAG-D2') return false; // 讓工務能親手使用《跳電詛咒》法術書體驗學習消耗
          const def = getSpellById(sid);
          return def ? def.allowedClasses.includes(unit.classId) : false;
        });
        unitSpells = Array.from(new Set([...innate, ...compatibleLegacy]));
      }
      // 強制套用每人最多 3 招法術上限（保留最後學到的優先，最多 3 招）
      if (unitSpells.length > MAX_LEARNED_SPELLS) {
        unitSpells = unitSpells.slice(-MAX_LEARNED_SPELLS);
      }

      const cleanedUlts = (unit.unlockedUltimates ?? []).filter((uid) => validUltIds.has(uid));

      return {
        ...unit,
        equips: nextEquips,
        learnedSpells: unitSpells,
        unlockedUltimates: cleanedUlts,
      };
    });

    if (nextVersion < 4) {
      const hero = migratedRoster.find((u) => u.isHero);
      if (hero && !hero.equips.weapon) {
        const heroWpTpl = EQUIPMENT_TEMPLATES.find((t) => t.id === PREFERRED_STARTER_WEAPON[hero.classId]);
        if (heroWpTpl) {
          const heroWp = instantiateEquipment(heroWpTpl, 'uncommon');
          heroWp.equippedBy = hero.id;
          hero.equips.weapon = heroWp.uid;
          migratedBag.push(heroWp);
        }
      }
      for (const giftId of ['wp_screwdriver_t01', 'wp_electrical_tape_t01']) {
        const tpl = EQUIPMENT_TEMPLATES.find((t) => t.id === giftId);
        if (tpl && !migratedBag.some((b) => b.templateId === tpl.id)) {
          migratedBag.push(instantiateEquipment(tpl, 'uncommon'));
        }
      }
    }

    let spellBooks: SpellBookInstance[] = Array.isArray(parsed.spellBooks) ? [...parsed.spellBooks] : [];
    if (nextVersion < 5) {
      // 舊存檔升級至 v5 時貼心贈送四大職業專屬法術書各 1 本（含工務專屬【跳電詛咒】！）
      const giftSpellIds = ['MAG-D2', 'MAG-F3', 'MAG-E3', 'MAG-L3'];
      giftSpellIds.forEach((sid, idx) => {
        if (!spellBooks.some((b) => b.spellId === sid)) {
          spellBooks.push(makeBook(sid, idx + 10));
        }
      });
    }
    if (nextVersion < 6) {
      // 升級至 v6（3 招法術上限取代制＋每 50 級必殺技）：若背包少於 3 本法術書，補贈可用法術書方便體驗取代學習
      const extraBooks = ['MAG-F2', 'MAG-E2', 'MAG-L2'];
      extraBooks.forEach((sid, idx) => {
        if (spellBooks.length < 4 && !spellBooks.some((b) => b.spellId === sid)) {
          spellBooks.push(makeBook(sid, idx + 30));
        }
      });
      nextVersion = 6;
    }

    return {
      ...parsed,
      version: nextVersion,
      roster: migratedRoster,
      bag: migratedBag,
      pendingLoot: migratedPending,
      spellBooks,
    };
  } catch {
    return null;
  }
}

function storageKeyForUser(userId?: string | null): string {
  return userId ? `${STORAGE_KEY}_u_${userId}` : STORAGE_KEY;
}

export function loadGameState(userId?: string | null): GameState | null {
  try {
    const raw = localStorage.getItem(storageKeyForUser(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    return migrateGameState(parsed);
  } catch {
    return null;
  }
}

export function saveGameState(state: GameState, userId?: string | null): void {
  try {
    localStorage.setItem(storageKeyForUser(userId), JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function clearGameState(userId?: string | null): void {
  try {
    localStorage.removeItem(storageKeyForUser(userId));
  } catch {
    // ignore
  }
}
