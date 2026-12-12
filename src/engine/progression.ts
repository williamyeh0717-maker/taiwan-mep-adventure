import { getMonsterById } from '../data/monsters';
import { CLASS_SKILLS, ULTIMATES } from '../data/skills';
import { getSiteById } from '../data/taichungSites';
import { BattleReport, CharacterUnit, GameState, LootBundle, MilestoneKey } from '../types/game';
import { expToNextLevel, MAX_LEVEL } from './formulas';

export function grantExpToUnit(unit: CharacterUnit, amount: number): CharacterUnit {
  let level = unit.level;
  let exp = unit.exp + amount;
  while (level < MAX_LEVEL) {
    const needed = expToNextLevel(level);
    if (exp >= needed) {
      exp -= needed;
      level += 1;
    } else {
      break;
    }
  }
  if (level >= MAX_LEVEL) {
    level = MAX_LEVEL;
    exp = 0;
  }
  return { ...unit, level, exp };
}

/** 戰鬥勝利後結算經驗值、里程碑、必殺技解鎖、職業成就技能解鎖、背包滿載處理 */
export function applyVictoryOutcome(
  state: GameState,
  report: BattleReport,
  loot: LootBundle
): { nextState: GameState; finalLoot: LootBundle } {
  const site = getSiteById(report.siteId);
  const participatingIds = new Set(state.gridPlacements.map((p) => p.unitId));

  // 1. 更新里程碑統計
  const milestones: Record<MilestoneKey, number> = { ...state.milestones };
  milestones.totalDodges += report.statsSummary.allyDodges;
  milestones.extraTurns += report.statsSummary.allyExtraTurns;
  milestones.spellMultiHits += report.statsSummary.allyMultiHits;
  milestones.elementalSpellsCast += report.statsSummary.allyElementalSpellsCast;
  milestones.lightDarkSpellsCast += report.statsSummary.allyLightDarkSpellsCast;
  milestones.darkSpellKills += report.statsSummary.allyDarkKills;
  milestones.ultimatesCast += report.statsSummary.allyUltimatesCast;
  milestones.totalHealed += report.statsSummary.allyTotalHealed;
  milestones.totalDamageTaken += report.statsSummary.allyTotalDamageTaken;
  milestones.totalMpSpent += report.statsSummary.allyTotalMpSpent;
  milestones.procurementKills += report.statsSummary.procurementKills;
  milestones.maxSingleBattleMagDmg = Math.max(
    milestones.maxSingleBattleMagDmg,
    report.statsSummary.allyTotalMagDmg
  );
  if (report.statsSummary.allyDodges >= 3) milestones.flawlessDodgeWins += 1;
  if (report.statsSummary.allyDeaths === 0) milestones.noAllyDeathWins += 1;

  // 判斷司機是否站前排
  const hasFrontDriver = state.gridPlacements.some((p) => {
    const u = state.roster.find((r) => r.id === p.unitId);
    return p.col === 0 && u?.classId === 'driver';
  });
  if (hasFrontDriver) milestones.frontRowWins += 1;

  // 2. 更新通關與業主擊敗紀錄
  const clearedSites = [...state.clearedSites];
  const defeatedBosses = [...state.defeatedBosses];
  const siteClearCounts = { ...state.siteClearCounts };

  if (report.isBossFloor) {
    if (!clearedSites.includes(site.id)) clearedSites.push(site.id);
    if (!defeatedBosses.includes(site.bossId)) defeatedBosses.push(site.bossId);
    siteClearCounts[site.id] = (siteClearCounts[site.id] ?? 0) + 1;
    milestones.bossesDefeated += 1;

    if (site.district === 'wuri') milestones.wuriClears += 1;
    if (site.district === 'fengyuan') milestones.fengyuanClears += 1;
    if (site.district === 'xinshe') milestones.xinsheClears += 1;

    const clearedDistricts = new Set(clearedSites.map((id) => getSiteById(id).district));
    milestones.districtsClearedCount = clearedDistricts.size;
  }

  // 3. 掉落法術書入袋（成為消耗型法術書道具，須交給符合職業的角色學習，學習後即消耗消失！）
  const learnedSpells = [...state.learnedSpells];
  const spellBooks = [...(state.spellBooks ?? [])];
  if (loot.learnedSpell) {
    spellBooks.push({
      uid: `sb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      spellId: loot.learnedSpell.id,
    });
  }
  const uniqueLearnedCount = new Set(state.roster.flatMap((u) => u.learnedSpells ?? [])).size;
  milestones.learnedSpellsCount = Math.max(milestones.learnedSpellsCount, uniqueLearnedCount);

  // 4. 參戰隊員均分取得經驗值（定案預設：主角與出戰 NPC 共同獲得經驗值）
  const newlyUnlockedUltimates: string[] = [];
  const newlyUnlockedSkills: string[] = [];

  const roster = state.roster.map((unit) => {
    let updated = participatingIds.has(unit.id) ? grantExpToUnit(unit, loot.expGained) : { ...unit };

    // 檢查《必殺技一覽.xlsx》全 396 招必殺技（每 10 級解鎖條件：達標領悟 / 擊敗指定業主 / 里程碑）
    const ults = [...updated.unlockedUltimates];
    const defeatedBossNames = new Set(defeatedBosses.map((id) => getMonsterById(id).name));
    for (const uDef of ULTIMATES) {
      if (uDef.classId !== updated.classId) continue;
      if (ults.includes(uDef.id)) continue;
      if (updated.level < uDef.unlockLevel) continue;

      let condMet = false;
      if (uDef.unlockCondDesc.includes('等級達標即可領悟')) {
        condMet = true;
      } else if (uDef.unlockBossName) {
        condMet =
          defeatedBossNames.has(uDef.unlockBossName) ||
          Array.from(defeatedBossNames).some((n) => n.includes(uDef.unlockBossName!) || uDef.unlockBossName!.includes(n));
      } else if (uDef.unlockBossId) {
        condMet = defeatedBosses.includes(uDef.unlockBossId);
      } else {
        // 里程碑數值條件（如：迴避 / 連擊 / 承受傷害 / 治癒量）或達高於需求 10 級自動悟道
        const numMatch = uDef.unlockCondDesc.match(/(\d+)/);
        const targetNum = numMatch ? parseInt(numMatch[1], 10) : 0;
        if (uDef.unlockCondDesc.includes('迴避') && milestones.totalDodges >= targetNum) condMet = true;
        else if (uDef.unlockCondDesc.includes('治癒') && milestones.totalHealed >= targetNum) condMet = true;
        else if (uDef.unlockCondDesc.includes('承受') && milestones.totalDamageTaken >= targetNum) condMet = true;
        else if (uDef.unlockCondDesc.includes('必殺技') && milestones.ultimatesCast >= targetNum) condMet = true;
        else if (updated.level >= uDef.unlockLevel + 5) condMet = true;
      }

      if (condMet) {
        ults.push(uDef.id);
        if (updated.isHero) newlyUnlockedUltimates.push(`${updated.name} 習得必殺技【${uDef.name}】(Lv.${uDef.unlockLevel})`);
      }
    }

    // 檢查職業里程碑成就技能解鎖
    const cSkills = [...updated.unlockedClassSkills];
    for (const sk of CLASS_SKILLS) {
      if (sk.classId !== updated.classId) continue;
      if (cSkills.includes(sk.id)) continue;
      if ((milestones[sk.milestoneKey] ?? 0) >= sk.milestoneTarget) {
        cSkills.push(sk.id);
        if (updated.isHero) newlyUnlockedSkills.push(`${updated.name} 解鎖職業技能【${sk.name}】`);
      }
    }

    updated = { ...updated, unlockedUltimates: ults, unlockedClassSkills: cSkills };
    return updated;
  });

  // 5. 背包與滿載待領戰利品處理
  const bag = [...state.bag];
  const pendingLoot = [...state.pendingLoot];
  for (const eq of loot.equipments) {
    if (bag.length < state.bagCapacity) {
      bag.push(eq);
    } else {
      pendingLoot.push(eq);
    }
  }

  // 6. 消耗品與銀幣
  const consumables = { ...state.consumables };
  for (const c of loot.consumables) {
    consumables[c.id] = (consumables[c.id] ?? 0) + c.qty;
  }

  // 7. 系統聊天室賀報（首殺業主或掉傳說裝）
  const recentChat = [...state.recentChat];
  const hero = roster.find((r) => r.isHero);
  const nowStr = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
  if (report.isBossFloor && hero) {
    recentChat.unshift({
      id: `sys-${Date.now()}`,
      channel: 'system',
      sender: '系統快訊',
      text: `恭喜【${hero.name}】率隊攻破 ${site.districtName}《${site.name}》，成功擊倒業主 Boss！`,
      time: nowStr,
    });
  }
  const legendDrop = loot.equipments.find(
    (e) => e.rarity === 'legendary' || e.rarity === 'epic' || e.rarity === 'super_rare'
  );
  if (legendDrop && hero) {
    recentChat.unshift({
      id: `drop-${Date.now() + 1}`,
      channel: 'system',
      sender: '打寶公告',
      text: `【${hero.name}】人品爆發！於 ${site.name} 獲得【${legendDrop.name}】！`,
      time: nowStr,
    });
  }

  const finalLoot: LootBundle = {
    ...loot,
    newlyUnlockedUltimates,
    newlyUnlockedSkills,
  };

  return {
    nextState: {
      ...state,
      silver: state.silver + loot.silverGained,
      roster,
      bag,
      pendingLoot,
      consumables,
      learnedSpells,
      spellBooks,
      clearedSites,
      defeatedBosses,
      siteClearCounts,
      milestones,
      recentChat: recentChat.slice(0, 30),
    },
    finalLoot,
  };
}
