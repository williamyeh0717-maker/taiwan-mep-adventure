import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Filter,
  Hammer,
  Lock,
  Package,
  Search,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { ELEMENTS } from '../data/elements';
import {
  CONSUMABLES,
  EQUIPMENT_SERIES,
  EQUIPMENT_TEMPLATES,
  EquipmentSeriesInfo,
  RARITY_META,
  SLOT_LABELS,
} from '../data/equipments';
import { getScopeLabel, getSpellById, MAX_LEARNED_SPELLS } from '../data/skills';
import {
  getEffectiveEquipStats,
  getEnhanceCost,
  getEnhanceSuccessRate,
  MAX_ENHANCE_LEVEL,
  scoreEquipForClass,
} from '../engine/formulas';
import { ConsumableId, EquipmentInstance, EquipSlot, GameState, StatBonus } from '../types/game';
import { EquipIcon } from './EquipIcon';
import { ScopeMiniGrid } from './ScopeMiniGrid';

interface BagModalProps {
  state: GameState;
  initialSlotFilter?: EquipSlot | 'all';
  initialUnitId?: string;
  onlyCompatibleInitial?: boolean;
  onReturnToCharacter?: (unitId: string) => void;
  onLearnSpellBook?: (
    unitId: string,
    bookUid: string,
    replaceSpellId?: string
  ) => { success: boolean; needsReplace?: boolean; message: string };
  onClose: () => void;
  onEquip: (unitId: string, equipUid: string) => void;
  onEnhanceEquipment: (equipUid: string) => { success: boolean; message: string };
  onToggleLock: (equipUid: string) => void;
  onDiscard: (equipUid: string) => void;
  onBatchDiscardLowRarity: () => void;
  onClaimPendingLoot: (equipUid: string) => void;
  onDiscardPendingLoot: (equipUid: string) => void;
  onBuyConsumable: (id: ConsumableId) => void;
  onUseBagExpand: () => void;
}

const STAT_LABELS: { key: keyof StatBonus; label: string; isPct?: boolean }[] = [
  { key: 'hp', label: '血量 (HP)' },
  { key: 'mp', label: '魔力 (MP)' },
  { key: 'patk', label: '物理攻擊' },
  { key: 'pdef', label: '物理防禦' },
  { key: 'matk', label: '魔法攻擊' },
  { key: 'mdef', label: '魔法防禦' },
  { key: 'spd', label: '速度' },
  { key: 'eva', label: '迴避率', isPct: true },
];

export const BagModal: React.FC<BagModalProps> = ({
  state,
  initialSlotFilter = 'all',
  initialUnitId,
  onlyCompatibleInitial = false,
  onReturnToCharacter,
  onLearnSpellBook,
  onClose,
  onEquip,
  onEnhanceEquipment,
  onToggleLock,
  onDiscard,
  onBatchDiscardLowRarity,
  onClaimPendingLoot,
  onDiscardPendingLoot,
  onBuyConsumable,
  onUseBagExpand,
}) => {
  const [filter, setFilter] = useState<'all' | EquipSlot | 'spellbooks' | 'shop' | 'catalog'>(initialSlotFilter);
  const [targetUnitId, setTargetUnitId] = useState(initialUnitId ?? state.roster[0]?.id ?? 'hero');
  const [onlyCompatible, setOnlyCompatible] = useState<boolean>(onlyCompatibleInitial);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [confirmDiscardUid, setConfirmDiscardUid] = useState<string | null>(null);
  const [enhanceToast, setEnhanceToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Catalog tab states
  const [catalogSlot, setCatalogSlot] = useState<'all' | EquipSlot>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedSeries, setSelectedSeries] = useState<EquipmentSeriesInfo | null>(EQUIPMENT_SERIES[0] ?? null);
  const [pendingReplaceBookId, setPendingReplaceBookId] = useState<string | null>(null);

  const targetUnit = state.roster.find((u) => u.id === targetUnitId) ?? state.roster[0];
  const bagFillPct = Math.round((state.bag.length / state.bagCapacity) * 100);

  const filteredItems = useMemo(() => {
    if (filter === 'shop' || filter === 'catalog' || filter === 'spellbooks') return [];
    return state.bag
      .filter((item) => {
        if (filter !== 'all' && item.slot !== filter) return false;
        // 啟用「僅顯示可穿戴」時，自動隱藏不符合穿戴對象職業的裝備！
        if (onlyCompatible && !item.allowedClasses.includes(targetUnit.classId)) return false;
        return true;
      })
      .sort((a, b) => {
        // 目前角色已穿戴的最優先，再依該職業綜合評分高→低排序！
        const aMine = a.equippedBy === targetUnit.id ? 1 : 0;
        const bMine = b.equippedBy === targetUnit.id ? 1 : 0;
        if (aMine !== bMine) return bMine - aMine;

        const aWearNow = a.allowedClasses.includes(targetUnit.classId) && targetUnit.level >= a.reqLevel ? 1 : 0;
        const bWearNow = b.allowedClasses.includes(targetUnit.classId) && targetUnit.level >= b.reqLevel ? 1 : 0;
        if (aWearNow !== bWearNow) return bWearNow - aWearNow;

        const scoreDiff =
          scoreEquipForClass(b, targetUnit.classId) - scoreEquipForClass(a, targetUnit.classId);
        if (Math.abs(scoreDiff) > 0.01) return scoreDiff;
        return b.reqLevel - a.reqLevel;
      });
  }, [state.bag, filter, onlyCompatible, targetUnit.id, targetUnit.classId, targetUnit.level]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return EQUIPMENT_SERIES.filter((s) => {
      if (catalogSlot !== 'all' && s.slot !== catalogSlot) return false;
      if (!q) return true;
      return (
        s.seriesName.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        CLASSES[s.allowedClasses[0]].name.includes(q) ||
        CLASSES[s.allowedClasses[1]].name.includes(q)
      );
    });
  }, [catalogSlot, catalogSearch]);

  const selectedItem: EquipmentInstance | undefined =
    filteredItems.find((i) => i.uid === selectedUid) ?? filteredItems[0];

  const currentSlotEquip = selectedItem
    ? state.bag.find((i) => i.uid === targetUnit.equips[selectedItem.slot])
    : undefined;

  const selectedEffectiveStats = selectedItem ? getEffectiveEquipStats(selectedItem) : {};
  const nextEnhanceStats =
    selectedItem && (selectedItem.enhanceLevel ?? 0) < MAX_ENHANCE_LEVEL
      ? getEffectiveEquipStats(selectedItem, (selectedItem.enhanceLevel ?? 0) + 1)
      : null;
  const currentSlotEffectiveStats = currentSlotEquip ? getEffectiveEquipStats(currentSlotEquip) : {};

  const canTargetEquip = selectedItem
    ? selectedItem.allowedClasses.includes(targetUnit.classId) && targetUnit.level >= selectedItem.reqLevel
    : false;

  const handleRequestDiscard = (item: EquipmentInstance) => {
    if (item.locked || item.equippedBy) return;
    if (item.rarity === 'super_rare' || item.rarity === 'epic' || item.rarity === 'legendary') {
      setConfirmDiscardUid(item.uid);
    } else {
      onDiscard(item.uid);
    }
  };

  const handleEnhance = (uid: string) => {
    const res = onEnhanceEquipment(uid);
    setEnhanceToast({ ok: res.success, text: res.message });
  };

  const selEnh = selectedItem?.enhanceLevel ?? 0;
  const selCost = selectedItem ? getEnhanceCost(selectedItem) : 0;
  const selRate = selectedItem ? getEnhanceSuccessRate(selectedItem) : 0;

  return (
    <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-1.5 sm:p-4">
      <div className="w-full max-w-5xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-h-[calc(100dvh-12px)] sm:max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Package className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-black text-white">機電裝備背包＆強化工坊</h2>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-black ${
                bagFillPct >= 90
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-400/50'
                  : 'bg-slate-800 text-amber-300'
              }`}
            >
              {state.bag.length} / {state.bagCapacity} {bagFillPct >= 90 ? '即將滿載!' : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onReturnToCharacter && (
              <button
                type="button"
                data-testid="return-to-character-btn"
                onClick={() => onReturnToCharacter(targetUnit.id)}
                className="px-3 py-1.5 rounded-lg bg-[#8b1e24] hover:bg-[#a6262d] border border-[#d4b66a]/80 text-[#fdf6e3] font-black text-xs flex items-center gap-1.5 shadow cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> 返回 [1] 裝備・所持
              </button>
            )}
            <span className="text-xs font-bold text-amber-300 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800">
              銀幣：{state.silver.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Pending Loot Banner (when bag overflowed) */}
        {state.pendingLoot.length > 0 && (
          <div className="px-4 py-3 bg-rose-950/70 border-b border-rose-500/40 space-y-2">
            <div className="flex items-center gap-2 text-xs font-black text-rose-200">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              背包空間不足！有 {state.pendingLoot.length} 件新掉落機電裝備暫存於戰利品欄（清理背包後可領取）：
            </div>
            <div className="flex flex-wrap gap-2">
              {state.pendingLoot.map((item) => (
                <div
                  key={item.uid}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-rose-400/40 flex items-center gap-2 text-xs"
                >
                  <EquipIcon item={item} size={28} />
                  <span className={RARITY_META[item.rarity].textClass}>{item.name}</span>
                  <button
                    type="button"
                    disabled={state.bag.length >= state.bagCapacity}
                    onClick={() => onClaimPendingLoot(item.uid)}
                    className="px-2 py-0.5 rounded bg-emerald-500 disabled:opacity-40 text-slate-950 font-bold cursor-pointer"
                  >
                    收入
                  </button>
                  <button
                    type="button"
                    onClick={() => onDiscardPendingLoot(item.uid)}
                    className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                  >
                    丟棄
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter Tabs + Character Selector */}
        <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'weapon', label: '武器' },
                { id: 'head', label: '頭部' },
                { id: 'body', label: '身體' },
                { id: 'gloves', label: '手套' },
                { id: 'feet', label: '腳' },
                { id: 'spellbooks', label: `法術書 (${(state.spellBooks ?? []).length})` },
                { id: 'shop', label: '道具＆商店' },
                { id: 'catalog', label: `圖鑑 (${EQUIPMENT_TEMPLATES.length.toLocaleString()})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 ${
                  filter === t.id
                    ? t.id === 'catalog'
                      ? 'bg-sky-500 text-slate-950'
                      : t.id === 'spellbooks'
                        ? 'bg-indigo-500 text-white'
                        : 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {(t.id === 'catalog' || t.id === 'spellbooks') && <BookOpen className="w-3.5 h-3.5" />}
                {t.label}
              </button>
            ))}
          </div>

          {filter !== 'shop' && filter !== 'catalog' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {filter !== 'spellbooks' && (
                <button
                  type="button"
                  data-testid="only-compatible-toggle"
                  onClick={() => setOnlyCompatible((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border font-bold flex items-center gap-1 cursor-pointer transition ${
                    onlyCompatible
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/70'
                      : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-slate-200'
                  }`}
                  title="只顯示目前穿戴對象職業可用的裝備，隱藏不符職業的裝備"
                >
                  <Filter className="w-3.5 h-3.5" />
                  {onlyCompatible
                    ? `僅顯示【${CLASSES[targetUnit.classId].name}】可穿 (${filteredItems.length})`
                    : '顯示全部職業'}
                </button>
              )}
              <span className="text-slate-400">{filter === 'spellbooks' ? '學習對象：' : '穿戴對象：'}</span>
              <select
                value={targetUnit.id}
                onChange={(e) => setTargetUnitId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-bold"
              >
                {state.roster.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({CLASSES[u.classId].name} Lv.{u.level})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Main Content */}
        {filter === 'spellbooks' ? (
          <div className="p-3 sm:p-5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll space-y-3">
            {enhanceToast && (
              <div
                className={`p-2.5 rounded-xl text-xs font-bold border ${
                  enhanceToast.ok
                    ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                    : 'bg-amber-500/15 border-amber-400/60 text-amber-200'
                }`}
              >
                {enhanceToast.text}
              </div>
            )}
            {(state.spellBooks ?? []).length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">
                目前背包沒有待學習的法術書！挑戰工地怪物與業主即可掉落各職業專屬法術書。
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {(state.spellBooks ?? []).map((book) => {
                  const sp = getSpellById(book.spellId);
                  if (!sp) return null;
                  const elem = ELEMENTS[sp.element];
                  const canClass = sp.allowedClasses.includes(targetUnit.classId);
                  const alreadyKnown = (targetUnit.learnedSpells ?? []).includes(sp.id);
                  return (
                    <div
                      key={book.uid}
                      className="p-3.5 rounded-2xl bg-slate-950 border border-indigo-500/50 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <ScopeMiniGrid scope={sp.scope} size="md" />
                            <span className="text-sm font-black text-white truncate">《{sp.name}》</span>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 ${elem.bgClass} ${elem.colorClass} ${elem.borderClass}`}
                          >
                            {elem.shortName}・MP {sp.mpCost}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 text-[10px]">
                          <span className="text-slate-400 font-bold">適合學習：</span>
                          {sp.allowedClasses.map((cid) => (
                            <span
                              key={cid}
                              className={`px-1.5 py-0.5 rounded font-black ${
                                cid === targetUnit.classId
                                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/60'
                                  : 'bg-slate-800 text-slate-300 border border-slate-700'
                              }`}
                            >
                              {CLASSES[cid].name}
                            </span>
                          ))}
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 font-bold">
                            {getScopeLabel(sp.scope)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed">{sp.effectDesc}</p>
                        <p className="text-[11px] text-sky-300 leading-relaxed">{sp.statImpactDesc}</p>
                      </div>

                      <button
                        type="button"
                        disabled={!canClass || alreadyKnown || !onLearnSpellBook}
                        onClick={() => {
                          if (!onLearnSpellBook) return;
                          const res = onLearnSpellBook(targetUnit.id, book.uid);
                          if (res.needsReplace) {
                            setPendingReplaceBookId(book.uid);
                            return;
                          }
                          setEnhanceToast({ ok: res.success, text: res.message });
                        }}
                        className="w-full py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-xs cursor-pointer"
                      >
                        {alreadyKnown
                          ? `✓ ${targetUnit.name} 已習得`
                          : canClass
                            ? (targetUnit.learnedSpells ?? []).length >= MAX_LEARNED_SPELLS
                              ? `🔄 取代既有法術學習（上限 ${MAX_LEARNED_SPELLS} 招・消耗此書）`
                              : `📖 讓【${targetUnit.name}】學習（${(targetUnit.learnedSpells ?? []).length}/${MAX_LEARNED_SPELLS}・消耗此書）`
                            : `職業不符（限 ${sp.allowedClasses.map((c) => CLASSES[c].name).join('／')}）`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : filter === 'shop' ? (
          <div className="p-3 sm:p-5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll grid sm:grid-cols-3 gap-4">
            {Object.values(CONSUMABLES).map((c) => {
              const owned = state.consumables[c.id] ?? 0;
              return (
                <div
                  key={c.id}
                  className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black text-amber-300">{c.name}</span>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-white font-bold">
                        持有 {owned}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-2 leading-relaxed">{c.desc}</p>
                    <p className="text-[11px] text-slate-500 mt-1">來源：{c.sourceHint}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={state.silver < c.price}
                      onClick={() => onBuyConsumable(c.id)}
                      className="flex-1 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" /> {c.price.toLocaleString()} 銀幣購買
                    </button>
                    {c.id === 'ITEM-BAG-01' && owned > 0 && (
                      <button
                        type="button"
                        onClick={onUseBagExpand}
                        className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs cursor-pointer"
                      >
                        立即擴充
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : filter === 'catalog' ? (
          /* === 60 系列 × 18 階 = 1,080 件真實機電裝備圖鑑 === */
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden md:overflow-hidden flex flex-col md:grid md:grid-cols-12 game-scroll">
            <div className="md:col-span-7 p-3 sm:p-4 md:overflow-y-auto md:game-scroll border-b md:border-b-0 md:border-r border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder="搜尋機電系列或職業（如：螺絲起子、電火布、扭力扳手、業務）"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
                {(['all', 'weapon', 'head', 'body', 'gloves', 'feet'] as const).map((sl) => (
                  <button
                    key={sl}
                    type="button"
                    onClick={() => setCatalogSlot(sl)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      catalogSlot === sl ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {sl === 'all' ? `全部${EQUIPMENT_SERIES.length}系` : SLOT_LABELS[sl]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {filteredCatalog.map((series) => {
                  const active = selectedSeries?.iconKey === series.iconKey;
                  return (
                    <button
                      key={series.iconKey}
                      type="button"
                      onClick={() => setSelectedSeries(series)}
                      className={`p-2 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                        active
                          ? 'bg-sky-500/15 border-sky-400 ring-1 ring-sky-400'
                          : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <img
                        src={series.icon}
                        alt={series.seriesName}
                        className="w-11 h-11 rounded-lg border border-slate-700 bg-[#1e293b] object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] text-amber-300 font-bold">{SLOT_LABELS[series.slot]}</div>
                        <div className="text-xs font-black text-white line-clamp-2 leading-tight">
                          {series.seriesName}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                          {CLASSES[series.allowedClasses[0]].name}/{CLASSES[series.allowedClasses[1]].name}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-5 p-3 sm:p-4 md:overflow-y-auto md:game-scroll bg-slate-950/60">
              {selectedSeries ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <img
                      src={selectedSeries.icon}
                      alt={selectedSeries.seriesName}
                      className="w-20 h-20 rounded-2xl border-2 border-amber-400/70 bg-[#1e293b] object-cover shrink-0 shadow-lg"
                    />
                    <div>
                      <div className="text-base font-black text-white">{selectedSeries.seriesName}</div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                          部位：{SLOT_LABELS[selectedSeries.slot]}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-bold">
                          [{CLASSES[selectedSeries.allowedClasses[0]].name}] [{CLASSES[selectedSeries.allowedClasses[1]].name}]
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-2 leading-relaxed">{selectedSeries.description}</p>
                    </div>
                  </div>

                  <div className="text-xs font-bold text-amber-300 pt-2 border-t border-slate-800">
                    全系列 18 階規格一覽（Lv.1 ～ Lv.980）：
                  </div>
                  <div className="space-y-1.5">
                    {selectedSeries.tiers.map((tier) => {
                      const rm = RARITY_META[tier.defaultRarity];
                      return (
                        <div
                          key={tier.id}
                          className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${rm.bgClass} ${rm.borderClass}`}
                        >
                          <div className="min-w-0">
                            <div className={`font-black truncate ${rm.textClass}`}>{tier.name}</div>
                            <div className="text-[10px] text-slate-400">
                              Lv.{tier.reqLevel} ・ {rm.label}
                            </div>
                          </div>
                          <div className="text-right text-[10px] text-slate-200 shrink-0">
                            {tier.baseBonus.hp ? `HP+${tier.baseBonus.hp} ` : ''}
                            {tier.baseBonus.patk ? `物攻+${tier.baseBonus.patk} ` : ''}
                            {tier.baseBonus.matk ? `魔攻+${tier.baseBonus.matk} ` : ''}
                            {tier.baseBonus.pdef ? `物防+${tier.baseBonus.pdef} ` : ''}
                            {tier.baseBonus.spd ? `速+${tier.baseBonus.spd}` : ''}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden md:overflow-hidden flex flex-col md:grid md:grid-cols-12 game-scroll">
            {/* Left: Bag Item Grid with Real Official Q-Version PNG Icons */}
            <div className="md:col-span-7 p-3 sm:p-4 md:overflow-y-auto md:game-scroll border-b md:border-b-0 md:border-r border-slate-800 flex flex-col justify-between">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {filteredItems.map((item) => {
                  const meta = RARITY_META[item.rarity];
                  const active = selectedItem?.uid === item.uid;
                  const wearer = item.equippedBy
                    ? state.roster.find((r) => r.id === item.equippedBy)?.name
                    : undefined;
                  const compat = item.allowedClasses.includes(targetUnit.classId);
                  const enh = item.enhanceLevel ?? 0;

                  return (
                    <button
                      key={item.uid}
                      type="button"
                      onClick={() => {
                        setSelectedUid(item.uid);
                        setConfirmDiscardUid(null);
                        setEnhanceToast(null);
                      }}
                      className={`p-2 rounded-xl border text-left transition flex items-center gap-2.5 cursor-pointer ${meta.bgClass} ${
                        active ? 'ring-2 ring-amber-400 border-amber-400' : meta.borderClass
                      }`}
                    >
                      <EquipIcon item={item} size={46} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-bold text-slate-300">{SLOT_LABELS[item.slot]}</span>
                          <span className="text-slate-400">Lv.{item.reqLevel}</span>
                        </div>
                        <div className={`text-xs font-black truncate mt-0.5 ${meta.textClass}`}>
                          {item.name} {enh > 0 && <span className="text-amber-300">+{enh}</span>}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px]">
                          {wearer ? (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-bold truncate">
                              {wearer}穿戴中
                            </span>
                          ) : !compat ? (
                            <span className="text-rose-400">不符職業</span>
                          ) : (
                            <span className="text-slate-400">{meta.label}</span>
                          )}
                          {item.locked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredItems.length === 0 && (
                  <div className="col-span-full py-10 text-center text-sm text-slate-500">
                    這個分類目前沒有裝備，去台中工地打怪刷裝吧！
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onBatchDiscardLowRarity}
                  className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 一鍵批次丟棄未穿戴白／綠裝（回收銀幣）
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('shop')}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold cursor-pointer"
                >
                  擴充背包 (+10格)
                </button>
              </div>
            </div>

            {/* Right: Equipment Detail, Comparison & Enhancement (+0 -> +15) */}
            <div className="md:col-span-5 p-3 sm:p-4 md:overflow-y-auto md:game-scroll bg-slate-950/60">
              {selectedItem ? (
                <div className="space-y-3.5">
                  <div className="flex items-start gap-3">
                    <EquipIcon item={selectedItem} size={68} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-base font-black leading-snug ${RARITY_META[selectedItem.rarity].textClass}`}>
                          {selectedItem.name}
                        </span>
                        {selEnh > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-xs font-black">
                            +{selEnh}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-slate-300">
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold">
                          部位：{SLOT_LABELS[selectedItem.slot]}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            targetUnit.level >= selectedItem.reqLevel
                              ? 'bg-slate-800 text-slate-200'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          需求 Lv.{selectedItem.reqLevel}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {RARITY_META[selectedItem.rarity].label}
                        </span>
                      </div>
                    </div>
                  </div>

                  {selectedItem.description && (
                    <p className="text-xs text-slate-300 bg-slate-900/70 px-3 py-2 rounded-xl border border-slate-800/80 leading-relaxed">
                      {selectedItem.description}
                    </p>
                  )}

                  {/* Dual-Class Compatibility */}
                  <div className="text-xs">
                    <span className="text-slate-400">適用 2 職業：</span>
                    <span className="font-bold text-sky-300">
                      [{CLASSES[selectedItem.allowedClasses[0]].name}] [{CLASSES[selectedItem.allowedClasses[1]].name}]
                    </span>
                    {!selectedItem.allowedClasses.includes(targetUnit.classId) && (
                      <div className="text-rose-400 font-bold mt-0.5">
                        ⚠ {targetUnit.name}（{CLASSES[targetUnit.classId].name}）無法穿戴此裝備
                      </div>
                    )}
                  </div>

                  {/* Stat Diff vs Currently Equipped */}
                  <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-1.5 text-xs">
                    <div className="text-[11px] font-bold text-slate-400 mb-1">
                      有效數值（與 {targetUnit.name} 目前【{SLOT_LABELS[selectedItem.slot]}】比對）
                    </div>
                    {STAT_LABELS.map(({ key, label, isPct }) => {
                      const val = selectedEffectiveStats[key] ?? 0;
                      const curVal = currentSlotEffectiveStats[key] ?? 0;
                      const nextVal = nextEnhanceStats?.[key] ?? val;
                      if (val === 0 && curVal === 0) return null;
                      const diff = Number((val - curVal).toFixed(1));
                      const enhanceDelta = Number((nextVal - val).toFixed(1));

                      return (
                        <div key={key} className="flex items-center justify-between">
                          <span className="text-slate-300">{label}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-white">
                              +{val}
                              {isPct ? '%' : ''}
                            </span>
                            {enhanceDelta > 0 && (
                              <span className="text-[10px] font-bold text-amber-300">
                                (強化+{enhanceDelta}
                                {isPct ? '%' : ''})
                              </span>
                            )}
                            {diff !== 0 && currentSlotEquip?.uid !== selectedItem.uid && (
                              <span
                                className={`text-[11px] font-bold ${
                                  diff > 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                ({diff > 0 ? `▲+${diff}` : `▼${diff}`}
                                {isPct ? '%' : ''})
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {selectedItem.affixDesc && (
                      <div className="pt-2 mt-2 border-t border-slate-800 text-[11px] text-amber-300">
                        附加詞綴：{selectedItem.affixDesc}
                      </div>
                    )}
                  </div>

                  {/* === 機電裝備強化工坊 (+0 -> +15) === */}
                  <div className="bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-900 border border-amber-500/40 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-amber-300 flex items-center gap-1.5">
                        <Hammer className="w-4 h-4" /> 裝備強化（+{selEnh} / +{MAX_ENHANCE_LEVEL}）
                      </span>
                      {selEnh < MAX_ENHANCE_LEVEL && (
                        <span className="text-[11px] font-bold text-emerald-300">
                          成功率 {selRate}%{(selectedItem.enhancePity ?? 0) > 0 ? ` (含保底+${selectedItem.enhancePity}%)` : ''}
                        </span>
                      )}
                    </div>

                    {enhanceToast && (
                      <div
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black ${
                          enhanceToast.ok
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                            : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                        }`}
                      >
                        {enhanceToast.text}
                      </div>
                    )}

                    {selEnh < MAX_ENHANCE_LEVEL ? (
                      <button
                        type="button"
                        disabled={state.silver < selCost}
                        onClick={() => handleEnhance(selectedItem.uid)}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> 消耗 {selCost.toLocaleString()} 銀幣強化至 +{selEnh + 1}（失敗不降級）
                      </button>
                    ) : (
                      <div className="text-center text-xs font-black text-amber-300 py-1">
                        ★ 已強化至頂級 +15 滿階！
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={!canTargetEquip || selectedItem.equippedBy === targetUnit.id}
                      onClick={() => onEquip(targetUnit.id, selectedItem.uid)}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-400 hover:to-indigo-400 disabled:opacity-40 text-white font-black text-sm cursor-pointer"
                    >
                      {selectedItem.equippedBy === targetUnit.id
                        ? `${targetUnit.name} 已穿戴此裝備`
                        : `給 ${targetUnit.name} 穿戴裝備`}
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleLock(selectedItem.uid)}
                        className="py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {selectedItem.locked ? (
                          <>
                            <Unlock className="w-3.5 h-3.5 text-amber-400" /> 解除上鎖
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-amber-400" /> 上鎖保護
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={selectedItem.locked || Boolean(selectedItem.equippedBy)}
                        onClick={() => handleRequestDiscard(selectedItem)}
                        className="py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-40 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> 丟棄裝備
                      </button>
                    </div>

                    {confirmDiscardUid === selectedItem.uid && (
                      <div className="p-3 rounded-xl bg-rose-950 border border-rose-400 text-xs space-y-2">
                        <div className="font-bold text-rose-200">
                          確定要丟棄稀有裝備【{selectedItem.name}】嗎？丟棄後無法復原！
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onDiscard(selectedItem.uid);
                              setConfirmDiscardUid(null);
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-rose-500 text-white font-black cursor-pointer"
                          >
                            確認丟棄
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDiscardUid(null)}
                            className="flex-1 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-bold cursor-pointer"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-slate-500">
                  點選左側裝備查看詳細數值、強化與穿戴
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 背包內法術格已滿 (3/3) 取代選擇對話框 */}
      {pendingReplaceBookId && (() => {
        const book = (state.spellBooks ?? []).find((b) => b.uid === pendingReplaceBookId);
        const newSp = book ? getSpellById(book.spellId) : undefined;
        if (!book || !newSp) return null;
        const oldSpells = (targetUnit.learnedSpells ?? [])
          .map((sid) => getSpellById(sid))
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
        return (
          <div
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
            onClick={() => setPendingReplaceBookId(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl overflow-hidden bg-slate-900 border-2 border-amber-400 shadow-2xl text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                <div className="text-sm font-black text-amber-300">
                  🔄 【{targetUnit.name}】法術已達 {MAX_LEARNED_SPELLS}/{MAX_LEARNED_SPELLS} 上限 — 請選擇取代目標
                </div>
                <button
                  type="button"
                  onClick={() => setPendingReplaceBookId(null)}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/50 text-xs">
                  <div className="text-amber-300 font-bold mb-1">即將學習：《{newSp.name}》（MP {newSp.mpCost}・取代後原書消耗消失）</div>
                  <div className="text-slate-200">{newSp.effectDesc}</div>
                </div>
                <div className="space-y-2">
                  {oldSpells.map((oldSp) => (
                    <button
                      key={oldSp.id}
                      type="button"
                      onClick={() => {
                        if (!onLearnSpellBook) return;
                        const res = onLearnSpellBook(targetUnit.id, book.uid, oldSp.id);
                        setEnhanceToast({ ok: res.success, text: res.message });
                        if (res.success) setPendingReplaceBookId(null);
                      }}
                      className="w-full p-2.5 rounded-xl bg-slate-950 hover:bg-rose-950/60 border border-slate-700 hover:border-amber-400 text-left flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ScopeMiniGrid scope={oldSp.scope} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white">{oldSp.name}（MP {oldSp.mpCost}）</div>
                          <div className="text-[10px] text-slate-400 truncate">{oldSp.effectDesc}</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-black shrink-0">
                        取代此招
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
