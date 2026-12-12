import React, { useState } from 'react';
import { X, Sparkles, RefreshCw, Hammer, ChevronLeft, ChevronRight, Flame, BookOpen, Award } from 'lucide-react';
import { CLASSES, DISTRICTS } from '../data/classes';
import { ALL_ELEMENT_IDS, ELEMENTS } from '../data/elements';
import { CONSUMABLES, RARITY_META, SLOT_LABELS } from '../data/equipments';
import {
  CLASS_SKILLS,
  getScopeLabel,
  getSignatureMovesForClass,
  getSpellById,
  MAX_LEARNED_SPELLS,
  SPELLS,
  STARTER_ULTIMATE_BY_CLASS,
  ULTIMATES,
} from '../data/skills';
import { buildPaperDollEquips } from '../data/paperdoll';
import { getScopeCells } from '../engine/battleEngine';
import {
  calcUnitFullStats,
  calcUnitPower,
  expToNextLevel,
  getEnhanceCost,
  getEnhanceSuccessRate,
  MAX_ENHANCE_LEVEL,
} from '../engine/formulas';
import { ElementId, EquipSlot, GameState, SpellBookInstance, SpellDef } from '../types/game';
import { EquipIcon } from './EquipIcon';
import { PaperDollAvatar } from './PaperDollAvatar';
import { QAvatar } from './QAvatar';
import { ScopeMiniGrid } from './ScopeMiniGrid';

interface CharacterModalProps {
  state: GameState;
  initialUnitId?: string;
  onClose: () => void;
  onUnequip: (unitId: string, slot: EquipSlot) => void;
  onAutoOptimizeEquips: (unitId: string) => { changedSlots: number; powerDelta: number; message: string };
  onLearnSpellBook: (
    unitId: string,
    bookUid: string,
    replaceSpellId?: string
  ) => { success: boolean; needsReplace?: boolean; message: string };
  onOpenBagForSlot: (slot: EquipSlot, unitId: string) => void;
  onEnhanceEquipment: (equipUid: string) => { success: boolean; message: string };
  onUseRandomElementStone: (unitId: string) => void;
  onUseSelectElementTicket: (unitId: string, element: ElementId) => void;
}

const SLOTS: EquipSlot[] = ['weapon', 'head', 'body', 'gloves', 'feet'];

/**
 * 參考圖 1（聖火降魔錄：風花雪月 戰棋角色狀態與裝備頁面排版）：
 * - 左側：酒紅標題＋羊皮紙角色資訊卡（頭像、等級/EXP、攻擊/魔攻/暴擊/防禦/迴避/格擋格、含進度條之八大能力＋統計、特技圖示列）
 * - 中間：角色完整 Q版立繪鑑賞台（含穿戴裝備徽章與屬性轉換快捷鍵）
 * - 右側：深紫標題「裝備・所持 (1/3 ~ 3/3)」切換分頁（裝備強化列表＋所持道具、396 招職業必殺技、法術與成就），下方附經典控制提示列
 */
export const CharacterModal: React.FC<CharacterModalProps> = ({
  state,
  initialUnitId,
  onClose,
  onUnequip,
  onAutoOptimizeEquips,
  onLearnSpellBook,
  onOpenBagForSlot,
  onEnhanceEquipment,
  onUseRandomElementStone,
  onUseSelectElementTicket,
}) => {
  const [selectedUnitId, setSelectedUnitId] = useState(initialUnitId ?? state.roster[0]?.id ?? 'hero');
  const [rightPage, setRightPage] = useState<1 | 2 | 3>(1); // 1=裝備・所持, 2=職業必殺技, 3=法術與職業目標
  const [ultBand, setUltBand] = useState<'low' | 'mid' | 'high' | 'end' | 'unlocked'>('low');
  const [showElemPicker, setShowElemPicker] = useState(false);
  const [enhanceToast, setEnhanceToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedSkillTip, setSelectedSkillTip] = useState<string | null>(null);
  const [previewVideo, setPreviewVideo] = useState<{ name: string; src: string; line: string } | null>(null);
  const [previewNaked, setPreviewNaked] = useState(false);
  const [inspectedSpellSel, setInspectedSpellSel] = useState<{ spellId: string; bookUid?: string } | null>(null);
  const [pendingReplaceBook, setPendingReplaceBook] = useState<{ book: SpellBookInstance; spell: SpellDef } | null>(null);

  const unit = state.roster.find((u) => u.id === selectedUnitId) ?? state.roster[0];
  const unitPaperDollEquips = buildPaperDollEquips(unit, state.bag);
  const equippedCount = Object.keys(unitPaperDollEquips).length;
  const cls = CLASSES[unit.classId];
  const elem = ELEMENTS[unit.element];
  const { equipBonus, total } = calcUnitFullStats(unit, state.bag, state.selectedFormationId);
  const nextExp = expToNextLevel(unit.level);
  const expRemain = Math.max(0, nextExp - unit.exp);
  const expPct = nextExp > 0 ? Math.min(100, Math.round((unit.exp / nextExp) * 100)) : 100;
  const power = calcUnitPower(total);

  const statTotalSum =
    total.patk + total.pdef + total.matk + total.mdef + total.spd + Math.round(total.eva);
  const maxBarRef = Math.max(80, total.patk, total.matk, total.pdef, total.mdef, total.spd);

  const classUlts = [STARTER_ULTIMATE_BY_CLASS[unit.classId], ...ULTIMATES.filter((u) => u.classId === unit.classId)];
  const visibleUlts = classUlts.filter((u) => {
    if (ultBand === 'unlocked') return u.unlockLevel === 1 || unit.unlockedUltimates.includes(u.id);
    if (ultBand === 'low') return u.unlockLevel <= 250;
    if (ultBand === 'mid') return u.unlockLevel >= 300 && u.unlockLevel <= 550;
    if (ultBand === 'high') return u.unlockLevel >= 600 && u.unlockLevel <= 800;
    return u.unlockLevel >= 850;
  });
  const sigMoves = getSignatureMovesForClass(unit.classId);
  const classSkills = CLASS_SKILLS.filter((s) => s.classId === unit.classId);
  const unitLearnedIds = unit.learnedSpells ?? [];
  const learnedSpellDefs = SPELLS.filter((s) => unitLearnedIds.includes(s.id));
  const spellBookEntries: { book: SpellBookInstance; spell: SpellDef }[] = (state.spellBooks ?? [])
    .map((book) => {
      const spell = getSpellById(book.spellId);
      return spell ? { book, spell } : null;
    })
    .filter((x): x is { book: SpellBookInstance; spell: SpellDef } => Boolean(x));

  // 目前在 Page 3 下方詳情卡顯示的法術（優先顯示使用者點選者，否則預設選中第一本可學法術書或第一招已學法術）
  const activeInspectBook = inspectedSpellSel?.bookUid
    ? spellBookEntries.find((e) => e.book.uid === inspectedSpellSel.bookUid)
    : undefined;
  const defaultCompatibleBook = spellBookEntries.find(
    (e) => e.spell.allowedClasses.includes(unit.classId) && !unitLearnedIds.includes(e.spell.id)
  );
  const inspectedSpell: SpellDef | undefined =
    (inspectedSpellSel ? getSpellById(inspectedSpellSel.spellId) : undefined) ??
    defaultCompatibleBook?.spell ??
    learnedSpellDefs[0] ??
    spellBookEntries[0]?.spell ??
    SPELLS[0];
  const inspectedBookForLearn: SpellBookInstance | undefined =
    activeInspectBook?.book ??
    (inspectedSpell
      ? spellBookEntries.find((e) => e.spell.id === inspectedSpell.id)?.book
      : undefined);

  const randomStones = state.consumables['ITEM-ELEM-01'] ?? 0;
  const selectTickets = state.consumables['ITEM-ELEM-02'] ?? 0;
  const bagExpands = state.consumables['ITEM-BAG-01'] ?? 0;

  const handleQuickEnhance = (uid: string) => {
    const res = onEnhanceEquipment(uid);
    setEnhanceToast({ ok: res.success, text: res.message });
  };

  const handleAttemptLearnBook = (book: SpellBookInstance, spell: SpellDef) => {
    const res = onLearnSpellBook(unit.id, book.uid);
    if (res.needsReplace) {
      setPendingReplaceBook({ book, spell });
      return;
    }
    setEnhanceToast({ ok: res.success, text: res.message });
    if (res.success) {
      setInspectedSpellSel({ spellId: spell.id });
    }
  };

  const cyclePage = (dir: -1 | 1) => {
    setRightPage((p) => {
      const next = p + dir;
      if (next < 1) return 3;
      if (next > 3) return 1;
      return next as 1 | 2 | 3;
    });
  };

  const pageTitle =
    rightPage === 1 ? '裝備・所持' : rightPage === 2 ? '職業必殺技' : '法術・職業目標';

  return (
    <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-1.5 sm:p-4">
      <div className="w-full max-w-6xl bg-[#1a1826] border-2 border-[#b79a61]/70 rounded-2xl shadow-2xl max-h-[calc(100dvh-12px)] sm:max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Top Unit Selector Strip */}
        <div className="shrink-0 px-2.5 sm:px-4 py-2 bg-[#141220] border-b border-[#b79a61]/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto game-scroll pb-0.5 min-w-0">
            {state.roster.map((u) => {
              const active = u.id === unit.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setSelectedUnitId(u.id);
                    setShowElemPicker(false);
                    setEnhanceToast(null);
                    setSelectedSkillTip(null);
                  }}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-black border transition cursor-pointer ${
                    active
                      ? 'bg-[#8b1e24] text-[#fdf6e3] border-[#e4c67a]'
                      : 'bg-[#252236] text-slate-300 border-slate-700 hover:border-[#b79a61]'
                  }`}
                >
                  {u.isHero ? '★ ' : ''}
                  {u.name}（{CLASSES[u.classId].name}）
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-black text-[#f3d98b] bg-[#252236] px-2.5 py-1 rounded-lg border border-[#b79a61]/40">
              銀幣：{state.silver.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-[#2a263d] hover:bg-[#8b1e24] text-[#f3e9d2] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toast feedback for Enhancement */}
        {enhanceToast && (
          <div
            className={`px-4 py-2 text-xs font-black flex items-center justify-between border-b ${
              enhanceToast.ok
                ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
                : 'bg-amber-950/90 border-amber-500/50 text-amber-200'
            }`}
          >
            <span>{enhanceToast.text}</span>
            <button
              type="button"
              onClick={() => setEnhanceToast(null)}
              className="text-slate-300 hover:text-white ml-2 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* === 頁面內容：Page 1~2 採經典三欄戰棋排版；Page 3【法術・職業目標】採寬版上下雙區完整詳解排版 === */}
        {rightPage === 3 ? (
          <div
            data-testid="page3-spell-layout"
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll p-2.5 sm:p-3 space-y-2.5"
            style={{
              backgroundImage:
                'radial-gradient(circle at 50% 45%, rgba(183,154,97,0.12), rgba(20,18,32,0.96) 72%)',
            }}
          >
            {/* 上半區：左（個人已學法術 ＋ 背包待學法術書）｜ 右（職業里程碑目標） */}
            <div className="grid md:grid-cols-12 gap-2.5 items-stretch">
              {/* 左上：法術書與個人已學法術 */}
              <div className="md:col-span-7 rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-xl flex flex-col">
                <div className="bg-gradient-to-r from-[#241d38] via-[#342a52] to-[#241d38] px-3 py-1.5 border-b-2 border-[#d4b66a] flex items-center justify-between text-[#f3e9d2]">
                  <button
                    type="button"
                    onClick={() => cyclePage(-1)}
                    className="px-2 py-0.5 rounded bg-[#443866] hover:bg-[#594985] text-[11px] font-black flex items-center gap-0.5 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> 上頁
                  </button>
                  <div className="text-sm font-black tracking-wider">
                    {unit.name}（{cls.name}）法術與法術書 <span className="text-xs text-[#f3d98b] ml-1">3 / 3</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => cyclePage(1)}
                    className="px-2 py-0.5 rounded bg-[#443866] hover:bg-[#594985] text-[11px] font-black flex items-center gap-0.5 cursor-pointer"
                  >
                    下頁 <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-2.5 space-y-2.5 max-h-[260px] md:max-h-[215px] overflow-y-auto game-scroll">
                  {/* 區塊 A：背包持有可消耗法術書 */}
                  <div>
                    <div className="text-xs font-black text-[#6d161b] flex items-center justify-between mb-1.5">
                      <span>📖 背包持有法術書（{spellBookEntries.length} 本・學習後即消耗消失）</span>
                      <span className="text-[10px] text-[#5c4b37]">點擊任一卡片下方顯示完整詳解與 9 宮格</span>
                    </div>
                    {spellBookEntries.length === 0 ? (
                      <div className="p-2.5 rounded-lg bg-[#e9dfc5] border border-dashed border-[#bfb295] text-xs text-[#5c4b37] text-center">
                        目前背包沒有未學習的法術書（挑戰台中各地工地怪物與業主將隨機掉落法術書！）
                      </div>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-1.5">
                        {spellBookEntries.map(({ book, spell }) => {
                          const canClassLearn = spell.allowedClasses.includes(unit.classId);
                          const alreadyKnown = unitLearnedIds.includes(spell.id);
                          const isSelected = inspectedSpell?.id === spell.id && inspectedBookForLearn?.uid === book.uid;
                          const spElem = ELEMENTS[spell.element];
                          return (
                            <div
                              key={book.uid}
                              onClick={() => setInspectedSpellSel({ spellId: spell.id, bookUid: book.uid })}
                              data-testid={`spellbook-card-${spell.id}`}
                              className={`p-2 rounded-lg border text-[11px] transition cursor-pointer ${
                                isSelected
                                  ? 'bg-[#312d3c] text-[#fdf6e3] border-[#d4b66a] ring-2 ring-amber-400'
                                  : canClassLearn && !alreadyKnown
                                    ? 'bg-[#fff9eb] border-amber-500/70 hover:border-amber-600 text-[#2b241d]'
                                    : 'bg-[#ebe2cc] border-[#cbbda0] hover:border-[#8b1e24]/60 text-[#4a3d2d]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <ScopeMiniGrid scope={spell.scope} size="sm" />
                                  <span className="font-black truncate">《{spell.name}》</span>
                                </div>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-black border shrink-0 bg-[#241d38] ${spElem.colorClass} ${spElem.borderClass}`}
                                >
                                  {spElem.shortName}・MP {spell.mpCost}
                                </span>
                              </div>
                              <div className="mt-1 flex items-center justify-between gap-1">
                                <span
                                  className={`text-[10px] font-bold ${
                                    isSelected ? 'text-amber-200' : canClassLearn ? 'text-emerald-800' : 'text-[#8b1e24]'
                                  }`}
                                >
                                  適合：{spell.allowedClasses.map((c) => CLASSES[c].name).join('／')}
                                </span>
                                {alreadyKnown ? (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-600 text-slate-100 text-[9px] font-bold">
                                    ✓ 已習得
                                  </span>
                                ) : canClassLearn ? (
                                  <button
                                    type="button"
                                    data-testid={`learn-spellbook-btn-${spell.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAttemptLearnBook(book, spell);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black cursor-pointer shadow"
                                  >
                                    {unitLearnedIds.length >= MAX_LEARNED_SPELLS ? '🔄 取代學習' : '📖 學習'}
                                  </button>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-[#d4c6a8] text-[#6d161b] text-[9px] font-bold">
                                    職業不符
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 區塊 B：本角色已習得法術清單（戰鬥中可直接於法術欄施放！） */}
                  <div className="pt-2 border-t border-[#cbbda0]">
                    <div className="text-xs font-black text-[#1d4ed8] mb-1.5 flex items-center justify-between gap-2">
                      <span>
                        ✨ {unit.name} 已習得法術（{learnedSpellDefs.length} / {MAX_LEARNED_SPELLS} 招上限）
                      </span>
                      <span className="text-[10px] text-[#5c4b37]">滿 {MAX_LEARNED_SPELLS} 招時學新法術須取代任一招</span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-1.5">
                      {learnedSpellDefs.map((sp) => {
                        const isSelected = inspectedSpell?.id === sp.id && !inspectedBookForLearn;
                        const spElem = ELEMENTS[sp.element];
                        return (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => setInspectedSpellSel({ spellId: sp.id })}
                            data-testid={`learned-spell-card-${sp.id}`}
                            className={`p-2 rounded-lg border text-left text-[11px] transition cursor-pointer ${
                              isSelected
                                ? 'bg-[#312d3c] text-[#fdf6e3] border-[#d4b66a] ring-2 ring-sky-400'
                                : 'bg-[#ebe2cc] hover:bg-[#e2d6b8] border-[#cbbda0] text-[#2b241d]'
                            }`}
                          >
                            <div className="font-black flex items-center justify-between gap-1">
                              <span className="flex items-center gap-1.5 min-w-0">
                                <ScopeMiniGrid scope={sp.scope} size="sm" />
                                <span className="truncate">{sp.name}</span>
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black border shrink-0 bg-[#241d38] ${spElem.colorClass} ${spElem.borderClass}`}
                              >
                                {spElem.shortName}・MP {sp.mpCost}
                              </span>
                            </div>
                            <div className={`text-[10px] mt-1 flex items-center justify-between gap-2 ${isSelected ? 'text-amber-200' : 'text-[#5c4b37]'}`}>
                              <span className="shrink-0">範圍：{getScopeLabel(sp.scope)}</span>
                              <span className="truncate">適合：{sp.allowedClasses.map((c) => CLASSES[c].name).join('／')}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* 右上：職業里程碑目標技能 */}
              <div className="md:col-span-5 rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-xl flex flex-col">
                <div className="bg-[#2c2541] px-3 py-1.5 border-b-2 border-[#d4b66a] flex items-center justify-between text-xs font-black text-[#f3e9d2]">
                  <span>🏅 {cls.name} 職業里程碑目標</span>
                  <span className="text-[#f3d98b]">
                    {unit.unlockedClassSkills.length} / {classSkills.length}
                  </span>
                </div>
                <div className="p-2 space-y-1.5 max-h-[240px] md:max-h-[215px] overflow-y-auto game-scroll">
                  {classSkills.map((sk) => {
                    const unlocked = unit.unlockedClassSkills.includes(sk.id);
                    const cur = state.milestones[sk.milestoneKey] ?? 0;
                    const pct = Math.min(100, Math.round((cur / sk.milestoneTarget) * 100));
                    return (
                      <div
                        key={sk.id}
                        className={`p-2 rounded-lg border text-[11px] ${
                          unlocked
                            ? 'bg-emerald-900/15 border-emerald-700/50 text-[#1b4332]'
                            : 'bg-[#ebe2cc] border-[#cbbda0] text-[#4a3d2d]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-black gap-1.5">
                          <span className="flex items-center gap-1.5 min-w-0">
                            {sk.type === 'active' && sk.scope && <ScopeMiniGrid scope={sk.scope} size="sm" />}
                            <span className="truncate">
                              {sk.name}
                              {sk.type === 'active' && sk.scope ? ` (${getScopeLabel(sk.scope)})` : ' (被動)'}
                            </span>
                          </span>
                          <span className="shrink-0">
                            {unlocked ? '✓ 已解鎖' : `${Math.min(cur, sk.milestoneTarget)}/${sk.milestoneTarget}`}
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#d5c8aa] rounded-full overflow-hidden my-1">
                          <div
                            className={`h-full ${unlocked ? 'bg-emerald-600' : 'bg-amber-600'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[10px] opacity-90">{sk.effectDesc}</div>
                        <div className="text-[9px] opacity-75">達成條件：{sk.milestoneDesc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 下半區（全寬 12 欄）：完整顯示法術書技能、適合職業、說明、能力影響與大型 9 宮格施放範圍！ */}
            {inspectedSpell && (() => {
              const spElem = ELEMENTS[inspectedSpell.element];
              const isAllyScope =
                inspectedSpell.scope === 'ally_single_low_hp' ||
                inspectedSpell.scope === 'ally_row' ||
                inspectedSpell.scope === 'ally_col' ||
                inspectedSpell.scope === 'ally_cross' ||
                inspectedSpell.scope === 'ally_all' ||
                inspectedSpell.scope === 'self';
              const anchorRow: 0 | 1 | 2 = inspectedSpell.scope === 'enemy_2x2' ? 0 : 1;
              const anchorCol: 0 | 1 | 2 = inspectedSpell.scope === 'enemy_2x2' ? 0 : 1;
              const coveredCells = getScopeCells(inspectedSpell.scope, anchorRow, anchorCol);
              const coveredSet = new Set(coveredCells.map((c) => `${c.row},${c.col}`));
              const unitCanLearn = inspectedSpell.allowedClasses.includes(unit.classId);
              const unitAlreadyKnows = unitLearnedIds.includes(inspectedSpell.id);
              const estPower = inspectedSpell.isBuff
                ? Math.floor(total.hp * 0.12)
                : inspectedSpell.isHeal
                  ? Math.round((total.matk * 0.85 + 18 + unit.level * 4) * inspectedSpell.multiplier)
                  : Math.round(total.matk * inspectedSpell.multiplier);

              return (
                <div
                  data-testid="spell-detail-bottom-panel"
                  className="rounded-xl overflow-hidden border-2 border-[#d4b66a] bg-[#f4eedc] text-[#2b241d] shadow-2xl"
                >
                  <div className="bg-gradient-to-r from-[#6d161b] via-[#8b1e24] to-[#2c2541] px-4 py-2 border-b-2 border-[#d4b66a] flex flex-wrap items-center justify-between gap-2 text-[#fdf6e3]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <BookOpen className="w-4 h-4 text-[#f3d98b]" />
                      <span className="text-sm sm:text-base font-black tracking-wide">
                        法術書技能詳解：【{inspectedSpell.name}】
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black border ${spElem.bgClass} ${spElem.colorClass} ${spElem.borderClass}`}
                      >
                        {spElem.name}・{inspectedSpell.tierLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-950/70 border border-sky-400/50 text-[11px] font-black text-sky-200">
                        消耗 MP {inspectedSpell.mpCost}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {unitAlreadyKnows ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-black">
                          ✓ {unit.name} 已習得（戰鬥法術欄可用）
                        </span>
                      ) : inspectedBookForLearn && unitCanLearn ? (
                        <button
                          type="button"
                          data-testid="detail-learn-spellbook-btn"
                          onClick={() => handleAttemptLearnBook(inspectedBookForLearn, inspectedSpell)}
                          className="px-3 py-1 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 hover:brightness-110 text-slate-950 text-xs font-black shadow cursor-pointer"
                        >
                          {unitLearnedIds.length >= MAX_LEARNED_SPELLS
                            ? `🔄 取代現有法術學習【${inspectedSpell.name}】（學習後法術書消失）`
                            : `📖 讓【${unit.name}】學習此法術（學習後法術書消失）`}
                        </button>
                      ) : !unitCanLearn ? (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900/80 border border-rose-400/50 text-rose-200 text-[11px] font-bold">
                          此法術不適合【{cls.name}】學習
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="p-2.5 sm:p-3 grid md:grid-cols-12 gap-3 items-stretch">
                    {/* 左區：適合學習職業 ＋ 完整法術說明 */}
                    <div className="md:col-span-5 flex flex-col justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-black text-[#6d161b] mb-1">適合學習職業</div>
                        <div className="flex flex-wrap gap-1.5">
                          {inspectedSpell.allowedClasses.map((cid) => {
                            const isCurrent = cid === unit.classId;
                            return (
                              <span
                                key={cid}
                                className={`px-2 py-0.5 rounded-lg text-xs font-black border ${
                                  isCurrent
                                    ? 'bg-emerald-700 text-white border-emerald-400 shadow'
                                    : 'bg-[#2c2541] text-[#f3e9d2] border-[#b79a61]'
                                }`}
                              >
                                {isCurrent ? '✓ ' : ''}
                                {CLASSES[cid].name}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-[#e9dfc5] border border-[#cbbda0] space-y-1 flex-1">
                        <div className="text-[11px] font-black text-[#6d161b]">法術技能說明</div>
                        <div className="text-xs font-bold text-[#1e293b] leading-snug">
                          {inspectedSpell.effectDesc}
                        </div>
                        <div className="text-[11px] text-[#5c4b37] italic leading-snug">
                          演出：{inspectedSpell.cutsceneDesc}
                        </div>
                      </div>
                    </div>

                    {/* 中區：完整能力影響與即時數值試算 */}
                    <div className="md:col-span-4 flex flex-col">
                      <div className="p-2.5 rounded-lg bg-[#312d3c] text-[#fdf6e3] border border-[#b79a61] space-y-1.5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="text-xs font-black text-[#f3d98b] mb-1">⚡ 能力影響明細</div>
                          <div className="text-[11px] leading-snug text-slate-100">
                            {inspectedSpell.statImpactDesc}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                          <div className="px-2 py-1 rounded bg-slate-950/60 border border-slate-700">
                            <div className="text-[9px] text-slate-400">核心影響能力</div>
                            <div className="font-black text-sky-300">
                              {inspectedSpell.isBuff ? `最大血量 / 怒氣` : `魔法攻擊 (${total.matk})`}
                            </div>
                          </div>
                          <div className="px-2 py-1 rounded bg-slate-950/60 border border-slate-700">
                            <div className="text-[9px] text-slate-400">技能倍率與特效</div>
                            <div className="font-black text-amber-300">
                              {Math.round(inspectedSpell.multiplier * 100)}%
                              {inspectedSpell.ignoreDefRatio
                                ? `・破魔防${Math.round(inspectedSpell.ignoreDefRatio * 100)}%`
                                : inspectedSpell.cannotMiss
                                  ? '・必中'
                                  : ''}
                            </div>
                          </div>
                          <div className="px-2 py-1 rounded bg-slate-950/60 border border-slate-700 col-span-2 flex items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-300">
                              依【{unit.name}】預估基準威力
                            </span>
                            <span className="font-black text-emerald-300 text-xs shrink-0">
                              {inspectedSpell.isBuff
                                ? `回血 +${estPower} ／ 怒氣 +${inspectedSpell.buffType === 'rage_mp' ? 30 : 15}`
                                : inspectedSpell.isHeal
                                  ? `補血 ≈ +${estPower.toLocaleString()}`
                                  : `基準魔傷 ≈ ${estPower.toLocaleString()} / 格`}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 右區：大型 9 宮格施放範圍示意圖 */}
                    <div className="md:col-span-3 flex flex-col items-center justify-center p-2 rounded-xl bg-[#241d38] border-2 border-[#b79a61] text-[#fdf6e3]">
                      <div className="text-xs font-black text-[#f3d98b] mb-0.5 flex items-center gap-1">
                        <span>🎯 9 宮格施放範圍</span>
                      </div>
                      <div className="text-[10px] text-slate-300 mb-1.5 text-center">
                        {isAllyScope ? '我方九宮格' : '敵方九宮格'} ・{' '}
                        <span className="text-amber-300 font-black">
                          {getScopeLabel(inspectedSpell.scope)}（{coveredCells.length} 格）
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1 w-[114px] text-center text-[9px] text-slate-400 mb-0.5">
                        <span>{isAllyScope ? '後排' : '前排'}</span>
                        <span>中排</span>
                        <span>{isAllyScope ? '前排' : '後排'}</span>
                      </div>
                      <div
                        data-testid="spell-9grid-diagram"
                        className="grid grid-cols-3 grid-rows-3 gap-1 p-1.5 rounded-xl bg-slate-950/90 border border-slate-700"
                      >
                        {([0, 1, 2] as const).map((r) =>
                          ([0, 1, 2] as const).map((c) => {
                            const hit = coveredSet.has(`${r},${c}`);
                            const isCenter =
                              r === anchorRow &&
                              c === anchorCol &&
                              inspectedSpell.scope !== 'enemy_all' &&
                              inspectedSpell.scope !== 'ally_all' &&
                              inspectedSpell.scope !== 'enemy_2x2';
                            return (
                              <div
                                key={`${r}-${c}`}
                                className={`w-8 h-8 rounded-md border-2 flex items-center justify-center text-[9px] font-black transition ${
                                  hit
                                    ? isAllyScope
                                      ? isCenter
                                        ? 'bg-emerald-400 border-emerald-100 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.85)]'
                                        : 'bg-emerald-600/80 border-emerald-300 text-white'
                                      : isCenter
                                        ? 'bg-amber-400 border-yellow-100 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                                        : 'bg-rose-600/85 border-rose-300 text-white'
                                    : 'bg-slate-900 border-slate-700/80 text-slate-600'
                                }`}
                              >
                                {hit ? (isCenter ? '✦中心' : isAllyScope ? '治癒' : '命中') : '·'}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        ) : (
        <div
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll p-2.5 sm:p-4 grid md:grid-cols-12 gap-3.5 items-stretch"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 45%, rgba(183,154,97,0.12), rgba(20,18,32,0.96) 72%)',
          }}
        >
          {/* ================= 左欄：角色狀態與能力（參考圖 1 左側羊皮紙卡） ================= */}
          <div className="md:col-span-4 flex flex-col gap-2.5">
            {/* 主卡：酒紅名牌 ＋ 基本資訊 ＋ 戰鬥核心數值 */}
            <div className="rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-xl">
              {/* 酒紅角色標題條 */}
              <div className="bg-gradient-to-r from-[#6d161b] via-[#8b1e24] to-[#6d161b] px-3 py-1.5 text-center border-b-2 border-[#d4b66a]">
                <span className="text-base font-black tracking-widest text-[#fdf6e3]">{unit.name}</span>
              </div>

              {/* 上段：所屬地區、Lv/EXP、HP/MP 與右側半身頭像 */}
              <div className="p-2.5 flex items-center justify-between gap-2 bg-gradient-to-b from-[#f7f2e3] to-[#eae0c8]">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-black text-[#7c1d24]">
                    <span className="px-1.5 py-0.5 rounded bg-[#7c1d24] text-[#fdf6e3] text-[10px]">
                      {DISTRICTS[unit.birthDistrict].name}
                    </span>
                    <span className="truncate">{cls.roleTitle}</span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-black">
                    <span className="text-[#5c4b37]">Lv.</span>
                    <span className="text-base text-[#1e1a16]">{unit.level}</span>
                    <div className="flex-1">
                      <div className="flex justify-between text-[10px] text-[#6b5b47]">
                        <span>EXP</span>
                        <span>還差 {expRemain.toLocaleString()}</span>
                      </div>
                      <div className="h-1.5 bg-[#cbbda0] rounded-full overflow-hidden">
                        <div className="h-full bg-[#3b4f9b]" style={{ width: `${expPct}%` }} />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-xs font-black pt-0.5">
                    <div className="flex items-baseline justify-between bg-[#e5d9bc]/80 px-2 py-0.5 rounded border border-[#cbbda0]">
                      <span className="text-[10px] text-[#6b5b47]">血量</span>
                      <span className="text-[#1f2937]">{total.hp}</span>
                    </div>
                    <div className="flex items-baseline justify-between bg-[#e5d9bc]/80 px-2 py-0.5 rounded border border-[#cbbda0]">
                      <span className="text-[10px] text-[#6b5b47]">魔力</span>
                      <span className="text-[#1d4ed8]">{total.mp}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-bold text-[#4b3e2e]">
                    <span>職業：{cls.name}</span>
                    <span className="px-1.5 py-0.2 rounded bg-[#252038] text-[#f3d98b] text-[10px]">
                      {elem.name}
                    </span>
                  </div>
                </div>

                <QAvatar classId={unit.classId} size={78} className="border-[#8b1e24]" />
              </div>

              {/* 中段：深紫標頭 3 大戰鬥核心數值（物攻 / 魔攻 / 暴擊） */}
              <div className="grid grid-cols-3 text-center border-t-2 border-[#b79a61]">
                {[
                  { label: '物理攻擊', val: total.patk, color: 'text-[#1d4ed8]' },
                  { label: '魔法攻擊', val: total.matk, color: 'text-[#6d28d9]' },
                  { label: '暴擊率', val: `${Math.round(cls.baseCrit * 100)}%`, color: 'text-[#991b1b]' },
                ].map((m, idx) => (
                  <div key={m.label} className={idx > 0 ? 'border-l border-[#cbbda0]' : ''}>
                    <div className="bg-[#2c2541] text-[#e8dcc0] text-[11px] font-bold py-1">{m.label}</div>
                    <div className={`bg-[#f7f2e4] text-lg font-black py-1.5 ${m.color}`}>{m.val}</div>
                  </div>
                ))}
              </div>

              {/* 中下段：2x3 精簡防禦與速度數值格 */}
              <div className="grid grid-cols-3 text-xs border-t border-[#cbbda0] bg-[#efe6cf]">
                {[
                  { k: '速度', v: total.spd },
                  { k: '物防', v: total.pdef },
                  { k: '魔防', v: total.mdef },
                  { k: '迴避', v: `${total.eva}%` },
                  { k: '格擋', v: `${Math.round(cls.baseBlock * 100)}%` },
                  { k: '戰力', v: power.toLocaleString() },
                ].map((cell) => (
                  <div
                    key={cell.k}
                    className="flex items-center border-b border-r border-[#cbbda0]/80 last:border-r-0"
                  >
                    <span className="bg-[#342c4c] text-[#ece2c8] text-[10px] font-bold px-1.5 py-1.5 w-11 text-center shrink-0">
                      {cell.k}
                    </span>
                    <span className="flex-1 text-center font-black text-[#1e3a8a] text-[11px] px-1 truncate">
                      {cell.v}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 能力進度條卡（參考圖 1 左中「能力｜統計」） */}
            <div className="rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-lg">
              <div className="bg-[#2c2541] px-3 py-1 flex items-center justify-between text-xs font-black text-[#f3e9d2]">
                <span>⚙ 能力數值明細</span>
                <span className="text-[#f3d98b]">統計 {statTotalSum.toLocaleString()}</span>
              </div>
              <div className="p-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                {[
                  { label: '物攻', val: total.patk, bonus: equipBonus.patk, pct: (total.patk / maxBarRef) * 100 },
                  { label: '物防', val: total.pdef, bonus: equipBonus.pdef, pct: (total.pdef / maxBarRef) * 100 },
                  { label: '魔攻', val: total.matk, bonus: equipBonus.matk, pct: (total.matk / maxBarRef) * 100 },
                  { label: '魔防', val: total.mdef, bonus: equipBonus.mdef, pct: (total.mdef / maxBarRef) * 100 },
                  { label: '速度', val: total.spd, bonus: equipBonus.spd, pct: (total.spd / maxBarRef) * 100 },
                  { label: '迴避', val: `${total.eva}%`, bonus: equipBonus.eva, pct: (total.eva / 65) * 100, isPct: true },
                ].map((row) => (
                  <div key={row.label} className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[#4a3d2d] w-8 shrink-0">{row.label}</span>
                    <div className="flex-1 h-2 bg-[#d8ccb0] rounded-sm overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#7c6ae6] to-[#4f46e5]"
                        style={{ width: `${Math.min(100, Math.max(12, Math.round(row.pct)))}%` }}
                      />
                    </div>
                    <span className="font-black text-[11px] text-[#1e293b] w-11 text-right shrink-0">
                      {row.val}
                      {row.bonus > 0 && <span className="text-emerald-700 text-[9px]">+</span>}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 特技圖示列（參考圖 1 左下「特技」） */}
            <div className="rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-lg">
              <div className="bg-[#2c2541] px-3 py-1 text-xs font-black text-[#f3e9d2]">
                ✦ 職業特技與招牌技
              </div>
              <div className="p-2.5 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {sigMoves.map((mv) => (
                    <button
                      key={mv.id}
                      type="button"
                      onClick={() =>
                        setSelectedSkillTip(`【${mv.name}】(${mv.scopeLabel}・MP ${mv.mpCost})：${mv.desc}`)
                      }
                      className="px-2 py-1.5 rounded-lg bg-[#2c2541] hover:bg-[#8b1e24] text-[#fdf6e3] text-[11px] font-black border border-[#d4b66a] transition cursor-pointer flex items-center gap-1.5"
                    >
                      <ScopeMiniGrid scope={mv.scope} size="sm" />
                      <span>
                        {mv.kind === 'skill' ? '⚔' : '✨'} {mv.name}
                      </span>
                    </button>
                  ))}
                  {classSkills
                    .filter((sk) => unit.unlockedClassSkills.includes(sk.id))
                    .map((sk) => (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => setSelectedSkillTip(`【${sk.name}】：${sk.effectDesc}`)}
                        className="px-2 py-1.5 rounded-lg bg-emerald-800 text-emerald-100 text-[11px] font-bold border border-emerald-400/60 cursor-pointer"
                      >
                        🏅 {sk.name}
                      </button>
                    ))}
                </div>
                <div className="text-[11px] text-[#5c4b37] bg-[#e9dfc5] rounded-lg px-2.5 py-1.5 border border-[#d1c3a3]">
                  {selectedSkillTip ?? `天賦：${cls.specialtyText}`}
                </div>
              </div>
            </div>
          </div>

          {/* ================= 中欄：5 部位即時紙娃娃鑑賞台（穿脫任何部位立刻變裝！） ================= */}
          <div className="md:col-span-3 flex flex-col items-center justify-center py-2 px-1 gap-2.5">
            <div className="relative flex flex-col items-center">
              <div className="mb-1.5 flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-[#241d38] border border-[#b79a61]/70 text-[10px] font-black text-[#f3d98b]">
                  紙娃娃換裝 {equippedCount}/5
                </span>
                <button
                  type="button"
                  data-testid="toggle-naked-preview"
                  onClick={() => setPreviewNaked((v) => !v)}
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-black cursor-pointer transition ${
                    previewNaked
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-[#1f1b2e] hover:bg-[#342a52] text-slate-200 border-[#b79a61]/60'
                  }`}
                >
                  {previewNaked ? '🧍 顯示空裝中' : '👕 空裝對照'}
                </button>
              </div>
              <div className="relative">
                <div className="absolute -inset-3 rounded-3xl bg-amber-400/15 blur-xl pointer-events-none" />
                <PaperDollAvatar
                  classId={unit.classId}
                  equips={unitPaperDollEquips}
                  element={unit.element}
                  size={218}
                  showNaked={previewNaked}
                  className="relative"
                />
              </div>

              {/* 穿戴裝備即時圖示底座 */}
              <div className="mt-3 flex items-center gap-1.5 bg-[#1f1b2e]/95 px-3 py-2 rounded-xl border border-[#b79a61]/70 shadow-lg">
                {SLOTS.map((slot) => {
                  const eqUid = unit.equips[slot];
                  const eq = eqUid ? state.bag.find((b) => b.uid === eqUid) : undefined;
                  return eq ? (
                    <EquipIcon key={slot} item={eq} size={36} />
                  ) : (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => onOpenBagForSlot(slot, unit.id)}
                      className="w-9 h-9 rounded-lg border border-dashed border-[#b79a61]/50 bg-[#141220] text-[10px] text-[#cbbda0] hover:border-amber-400 cursor-pointer"
                    >
                      {SLOT_LABELS[slot][0]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 屬性轉換道具快捷區 */}
            <div className="w-full max-w-[230px] space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={randomStones <= 0}
                  onClick={() => onUseRandomElementStone(unit.id)}
                  className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-[#252236] hover:bg-[#342e4d] disabled:opacity-40 border border-[#b79a61]/50 text-[#f3d98b] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> 轉屬性({randomStones})
                </button>
                <button
                  type="button"
                  disabled={selectTickets <= 0}
                  onClick={() => setShowElemPicker((s) => !s)}
                  className="px-2 py-1.5 rounded-lg text-[11px] font-bold bg-[#252236] hover:bg-[#342e4d] disabled:opacity-40 border border-purple-400/50 text-purple-200 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" /> 指定券({selectTickets})
                </button>
              </div>
              {showElemPicker && selectTickets > 0 && (
                <div className="p-2 rounded-xl bg-[#141220] border border-purple-400/50 flex flex-wrap justify-center gap-1">
                  {ALL_ELEMENT_IDS.map((eid) => (
                    <button
                      key={eid}
                      type="button"
                      onClick={() => {
                        onUseSelectElementTicket(unit.id, eid);
                        setShowElemPicker(false);
                      }}
                      className={`px-2 py-1 rounded text-xs font-bold border cursor-pointer ${ELEMENTS[eid].bgClass} ${ELEMENTS[eid].colorClass} ${ELEMENTS[eid].borderClass}`}
                    >
                      {ELEMENTS[eid].shortName}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ================= 右欄：裝備・所持／必殺技／法術目標（參考圖 1 右側羊皮紙卡） ================= */}
          <div className="md:col-span-5 flex flex-col gap-2.5">
            <div className="flex-1 rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-xl flex flex-col">
              {/* 深紫 ZL / ZR 翻頁標題列（參考圖 1 右上角） */}
              <div className="bg-gradient-to-r from-[#241d38] via-[#342a52] to-[#241d38] px-3 py-2 border-b-2 border-[#d4b66a] flex items-center justify-between text-[#f3e9d2]">
                <button
                  type="button"
                  onClick={() => cyclePage(-1)}
                  className="px-2 py-0.5 rounded bg-[#443866] hover:bg-[#594985] text-[11px] font-black flex items-center gap-0.5 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> 上頁
                </button>
                <div className="text-sm font-black tracking-wider">
                  {pageTitle}{' '}
                  <span className="text-xs text-[#f3d98b] ml-1">{rightPage} / 3</span>
                </div>
                <button
                  type="button"
                  onClick={() => cyclePage(1)}
                  className="px-2 py-0.5 rounded bg-[#443866] hover:bg-[#594985] text-[11px] font-black flex items-center gap-0.5 cursor-pointer"
                >
                  下頁 <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Page 1: 裝備・所持（五部位裝備清單＋一鍵最佳化裝備＋強化＋所持道具） */}
              {rightPage === 1 && (
                <div className="p-3 space-y-2.5 flex-1 overflow-y-auto">
                  <div className="text-[11px] font-black text-[#6d161b] flex flex-wrap items-center justify-between gap-2">
                    <span>穿戴機電裝備（武器・頭部・身體・手套・腳）</span>
                    <button
                      type="button"
                      data-testid="auto-optimize-equips-btn"
                      onClick={() => {
                        const res = onAutoOptimizeEquips(unit.id);
                        setEnhanceToast({ ok: res.changedSlots > 0, text: res.message });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black text-[11px] flex items-center gap-1 shadow cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> 一鍵最佳化裝備
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {SLOTS.map((slot) => {
                      const eqUid = unit.equips[slot];
                      const eq = eqUid ? state.bag.find((b) => b.uid === eqUid) : undefined;
                      const enh = eq?.enhanceLevel ?? 0;
                      const cost = eq ? getEnhanceCost(eq) : 0;
                      const rate = eq ? getEnhanceSuccessRate(eq) : 0;

                      return (
                        <div
                          key={slot}
                          className={`rounded-lg border px-2.5 py-2 flex items-center gap-2.5 ${
                            eq
                              ? 'bg-[#312d3c] text-[#f8f4e8] border-[#7a6845]'
                              : 'bg-[#d8ceb8]/75 text-[#6b5b47] border-[#bfb295]'
                          }`}
                        >
                          {eq ? (
                            <EquipIcon item={eq} size={42} />
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenBagForSlot(slot, unit.id)}
                              className="w-[42px] h-[42px] rounded-lg border-2 border-dashed border-[#8c7b5c] bg-[#e9dfc6] text-[10px] font-black text-[#6b5b47] hover:border-[#8b1e24] shrink-0 cursor-pointer"
                            >
                              {SLOT_LABELS[slot]}
                            </button>
                          )}

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-[#8b1e24] text-[#fdf6e3]">
                                {SLOT_LABELS[slot]}
                              </span>
                              {eq ? (
                                <div className="flex items-center gap-2 text-[10px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() => onOpenBagForSlot(slot, unit.id)}
                                    className="text-sky-300 hover:underline cursor-pointer"
                                  >
                                    更換
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onUnequip(unit.id, slot)}
                                    className="text-rose-300 hover:underline cursor-pointer"
                                  >
                                    卸下
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onOpenBagForSlot(slot, unit.id)}
                                  className="text-[11px] font-black text-[#8b1e24] hover:underline cursor-pointer"
                                >
                                  選擇裝備 →
                                </button>
                              )}
                            </div>

                            {eq ? (
                              <div className="mt-1 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className={`text-xs font-black truncate ${RARITY_META[eq.rarity].textClass}`}>
                                    {eq.name} {enh > 0 && <span className="text-amber-300">+{enh}</span>}
                                  </div>
                                </div>
                                {enh < MAX_ENHANCE_LEVEL ? (
                                  <button
                                    type="button"
                                    disabled={state.silver < cost}
                                    onClick={() => handleQuickEnhance(eq.uid)}
                                    className="shrink-0 px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-[10px] font-black inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <Hammer className="w-3 h-3" /> +{enh + 1} ({cost}銀・{rate}%)
                                  </button>
                                ) : (
                                  <span className="shrink-0 text-[10px] font-black text-amber-300">★+15</span>
                                )}
                              </div>
                            ) : (
                              <div className="text-xs font-bold mt-1 text-[#6b5b47]">暫無裝備</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 所持道具區（對應圖 1 右中「所持道具」） */}
                  <div className="pt-2 border-t border-[#cbbda0]">
                    <div className="text-[11px] font-black text-[#5c4b37] mb-1.5">所持道具</div>
                    <div className="space-y-1 text-xs">
                      {[
                        { name: CONSUMABLES['ITEM-ELEM-01'].name, qty: randomStones },
                        { name: CONSUMABLES['ITEM-ELEM-02'].name, qty: selectTickets },
                        { name: CONSUMABLES['ITEM-BAG-01'].name, qty: bagExpands },
                      ].map((d) => (
                        <div
                          key={d.name}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#ebe2cc] border border-[#d4c6a8]"
                        >
                          <span className="font-bold text-[#2b241d]">{d.name}</span>
                          <span className="font-black text-[#6d161b]">{String(d.qty).padStart(2, '0')} 個</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Page 2: 官方職業必殺技（Lv.1 初始必殺＋Lv.50 起每 50 級一招） */}
              {rightPage === 2 && (
                <div className="p-3 space-y-2.5 flex-1 overflow-y-auto">
                  <div className="text-[10px] font-bold text-[#6d161b] bg-[#ebe2cc] border border-[#cbbda0] rounded-lg px-2.5 py-1">
                    ★ 初始必殺技 Lv.1 內建；Lv.50 起每 50 級解鎖新必殺技（戰鬥中須怒氣滿 100 發動）
                  </div>
                  <div className="flex flex-wrap gap-1 text-[11px]">
                    {(
                      [
                        { id: 'low', label: 'Lv.1~250' },
                        { id: 'mid', label: 'Lv.300~550' },
                        { id: 'high', label: 'Lv.600~800' },
                        { id: 'end', label: 'Lv.850~950' },
                        { id: 'unlocked', label: `已習得(${unit.unlockedUltimates.length + 1})` },
                      ] as const
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setUltBand(b.id)}
                        className={`px-2 py-1 rounded font-black cursor-pointer ${
                          ultBand === b.id
                            ? 'bg-[#8b1e24] text-[#fdf6e3]'
                            : 'bg-[#e5d9bc] text-[#4a3d2d] hover:bg-[#d8c8a4]'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                    {visibleUlts.map((u) => {
                      const unlocked = u.unlockLevel === 1 || unit.unlockedUltimates.includes(u.id);
                      return (
                        <div
                          key={u.id}
                          className={`p-2.5 rounded-lg border text-xs ${
                            unlocked
                              ? 'bg-[#312d3c] text-[#fdf6e3] border-[#d4b66a]'
                              : 'bg-[#ebe2cc] text-[#4a3d2d] border-[#cbbda0]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <ScopeMiniGrid scope={u.scope} size="sm" />
                              <span className={`font-black truncate ${unlocked ? 'text-amber-300' : 'text-[#6d161b]'}`}>
                                {u.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {u.cutsceneVideo && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewVideo({ name: u.name, src: u.cutsceneVideo!, line: u.cutsceneLine })
                                  }
                                  className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black cursor-pointer"
                                >
                                  🎬 預覽動畫
                                </button>
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-black shrink-0 ${
                                  unlocked ? 'bg-emerald-500 text-slate-950' : 'bg-[#d4c6a8] text-[#4a3d2d]'
                                }`}
                              >
                                {unlocked ? '已習得' : `Lv.${u.unlockLevel}`}
                              </span>
                            </div>
                          </div>
                          <div className="text-[11px] mt-0.5 opacity-90">{u.effectDesc}</div>
                          <div className="text-[10px] opacity-75 mt-0.5">條件：{u.unlockCondDesc}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 右下：技能等級總覽卡（對應圖 1 右下「技能等級」） */}
            <div className="rounded-xl overflow-hidden border-2 border-[#b79a61] bg-[#f4eedc] text-[#2b241d] shadow-lg">
              <div className="bg-[#2c2541] px-3 py-1 text-xs font-black text-[#f3e9d2]">
                ❖ 職人熟練總覽
              </div>
              <div className="p-2 grid grid-cols-3 gap-1.5 text-center text-[11px]">
                <button
                  type="button"
                  onClick={() => setRightPage(2)}
                  className="p-1.5 rounded-lg bg-[#e9dfc5] hover:bg-[#dfd0ad] border border-[#cbbda0] cursor-pointer"
                >
                  <div className="font-black text-[#8b1e24] flex items-center justify-center gap-1">
                    <Flame className="w-3.5 h-3.5" /> 必殺技
                  </div>
                  <div className="text-xs font-black text-[#1e293b]">
                    {unit.unlockedUltimates.length + 1} / {classUlts.length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRightPage(3)}
                  className="p-1.5 rounded-lg bg-[#e9dfc5] hover:bg-[#dfd0ad] border border-[#cbbda0] cursor-pointer"
                >
                  <div className="font-black text-[#1d4ed8] flex items-center justify-center gap-1">
                    <BookOpen className="w-3.5 h-3.5" /> 法術書
                  </div>
                  <div className="text-xs font-black text-[#1e293b]">
                    {learnedSpellDefs.length} / {SPELLS.length}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRightPage(3)}
                  className="p-1.5 rounded-lg bg-[#e9dfc5] hover:bg-[#dfd0ad] border border-[#cbbda0] cursor-pointer"
                >
                  <div className="font-black text-[#047857] flex items-center justify-center gap-1">
                    <Award className="w-3.5 h-3.5" /> 職業目標
                  </div>
                  <div className="text-xs font-black text-[#1e293b]">
                    {unit.unlockedClassSkills.length} / {classSkills.length}
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Bottom Classic Tactical Hint Bar (對應圖 1 最底端功能提示條) */}
        <div className="px-4 py-2 bg-[#141220] border-t border-[#b79a61]/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRightPage(1)}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                rightPage === 1 ? 'bg-[#8b1e24] text-[#fdf6e3]' : 'bg-[#252236] text-slate-300'
              }`}
            >
              [1] 裝備・所持
            </button>
            <button
              type="button"
              onClick={() => setRightPage(2)}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                rightPage === 2 ? 'bg-[#8b1e24] text-[#fdf6e3]' : 'bg-[#252236] text-slate-300'
              }`}
            >
              [2] 職業必殺技
            </button>
            <button
              type="button"
              onClick={() => setRightPage(3)}
              className={`px-2.5 py-1 rounded font-bold cursor-pointer ${
                rightPage === 3 ? 'bg-[#8b1e24] text-[#fdf6e3]' : 'bg-[#252236] text-slate-300'
              }`}
            >
              [3] 法術與目標
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1 rounded bg-[#2c2541] hover:bg-[#8b1e24] text-[#fdf6e3] font-black border border-[#b79a61]/60 cursor-pointer"
          >
            返回地圖
          </button>
        </div>
      </div>

      {/* 法術格已滿 (3/3) 取代選擇對話框 */}
      {pendingReplaceBook && (
        <div
          data-testid="replace-spell-modal"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPendingReplaceBook(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl overflow-hidden bg-[#1e1b2e] border-2 border-[#d4b66a] shadow-2xl text-[#fdf6e3]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-gradient-to-r from-[#6d161b] via-[#8b1e24] to-[#2c2541] border-b border-[#d4b66a] flex items-center justify-between">
              <div className="text-sm font-black">
                🔄 法術格已滿（{MAX_LEARNED_SPELLS}/{MAX_LEARNED_SPELLS}）— 請選擇要取代的法術
              </div>
              <button
                type="button"
                onClick={() => setPendingReplaceBook(null)}
                className="p-1 rounded-lg bg-slate-900/70 hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-400/60">
                <div className="text-[11px] font-bold text-amber-300 mb-1">即將學習的新法術（取代後原法術書即消耗消失）：</div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ScopeMiniGrid scope={pendingReplaceBook.spell.scope} size="md" />
                    <div>
                      <div className="text-sm font-black text-white">《{pendingReplaceBook.spell.name}》</div>
                      <div className="text-[11px] text-amber-100">{pendingReplaceBook.spell.effectDesc}</div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-950 border border-sky-400/50 text-xs font-black text-sky-200 shrink-0">
                    MP {pendingReplaceBook.spell.mpCost}
                  </span>
                </div>
              </div>

              <div className="text-xs font-black text-slate-200">
                點擊下方【{unit.name}】目前已學的 {MAX_LEARNED_SPELLS} 招法術之一進行取代：
              </div>
              <div className="space-y-2">
                {learnedSpellDefs.map((oldSp) => {
                  const oldElem = ELEMENTS[oldSp.element];
                  return (
                    <button
                      key={oldSp.id}
                      type="button"
                      data-testid={`replace-slot-btn-${oldSp.id}`}
                      onClick={() => {
                        const res = onLearnSpellBook(unit.id, pendingReplaceBook.book.uid, oldSp.id);
                        setEnhanceToast({ ok: res.success, text: res.message });
                        if (res.success) {
                          setInspectedSpellSel({ spellId: pendingReplaceBook.spell.id });
                          setPendingReplaceBook(null);
                        }
                      }}
                      className="w-full p-2.5 rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-700 hover:border-amber-400 text-left flex items-center justify-between gap-3 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ScopeMiniGrid scope={oldSp.scope} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white flex items-center gap-1.5">
                            <span>{oldSp.name}</span>
                            <span className={`px-1.5 py-0.2 rounded text-[9px] border bg-slate-950 ${oldElem.colorClass} ${oldElem.borderClass}`}>
                              {oldElem.shortName}・MP {oldSp.mpCost}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-300 truncate">{oldSp.effectDesc}</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-black shrink-0">
                        取代此招
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setPendingReplaceBook(null)}
                  className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  取消保留原法術
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 必殺技專屬 MP4 動畫預覽燈箱 */}
      {previewVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPreviewVideo(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl overflow-hidden bg-slate-950 border-2 border-amber-400 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <div className="text-sm font-black text-amber-300">🎬 必殺技動畫預覽 — 【{previewVideo.name}】</div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              src={previewVideo.src}
              controls
              autoPlay
              playsInline
              className="w-full max-h-[65vh] bg-black object-contain"
            />
            <div className="px-4 py-2 text-xs text-amber-100 text-center bg-slate-900/90 font-bold">
              {previewVideo.line}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
