import React, { useState } from 'react';
import { X, Users, Grid3X3, UserPlus, ArrowUpCircle, Check } from 'lucide-react';
import { CLASSES } from '../data/classes';
import { ELEMENTS } from '../data/elements';
import { FORMATIONS } from '../data/formations';
import { getMaxPartySize, NPCS } from '../data/npcs';
import { GameState, GridPlacement } from '../types/game';
import { QAvatar } from './QAvatar';

interface FormationModalProps {
  state: GameState;
  onClose: () => void;
  onUpdateFormation: (formationId: string, placements: GridPlacement[]) => void;
  onRecruitNpc: (npcId: string) => void;
  onCatchUpNpcLevel: (unitId: string) => void;
}

export const FormationModal: React.FC<FormationModalProps> = ({
  state,
  onClose,
  onUpdateFormation,
  onRecruitNpc,
  onCatchUpNpcLevel,
}) => {
  const [tab, setTab] = useState<'grid' | 'recruit'>('grid');
  const [selectedUnitToPlace, setSelectedUnitToPlace] = useState<string>(state.roster[0]?.id ?? 'hero');

  const hero = state.roster.find((u) => u.isHero)!;
  const maxParty = getMaxPartySize(hero.level);

  const handleCellClick = (row: 0 | 1 | 2, col: 0 | 1 | 2) => {
    const existingHere = state.gridPlacements.find((p) => p.row === row && p.col === col);
    if (existingHere && existingHere.unitId === selectedUnitToPlace) {
      // Remove unit (except never allow empty party)
      if (state.gridPlacements.length > 1) {
        onUpdateFormation(
          state.selectedFormationId,
          state.gridPlacements.filter((p) => p.unitId !== selectedUnitToPlace)
        );
      }
      return;
    }

    const filtered = state.gridPlacements.filter(
      (p) => p.unitId !== selectedUnitToPlace && !(p.row === row && p.col === col)
    );
    if (filtered.length >= maxParty) {
      // Replace the clicked slot or drop last non-hero if over maxParty
      return;
    }
    onUpdateFormation(state.selectedFormationId, [...filtered, { unitId: selectedUnitToPlace, row, col }]);
  };

  // Visual columns: left=Back(col=2), mid=Mid(col=1), right=Front(col=0)
  const displayCols: (0 | 1 | 2)[] = [2, 1, 0];
  const rows: (0 | 1 | 2)[] = [0, 1, 2];

  return (
    <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-1.5 sm:p-4">
      <div className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-h-[calc(100dvh-12px)] sm:max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-3 sm:px-4 py-2.5 sm:py-3 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto game-scroll min-w-0">
            <button
              type="button"
              onClick={() => setTab('grid')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                tab === 'grid' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Grid3X3 className="w-4 h-4" /> 九宮格布陣 ({state.gridPlacements.length}/{maxParty}人)
            </button>
            <button
              type="button"
              onClick={() => setTab('recruit')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                tab === 'recruit' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <UserPlus className="w-4 h-4" /> 水電同事招募所 ({state.roster.length}/9)
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 sm:p-5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll space-y-5">
          {tab === 'grid' ? (
            <div className="grid md:grid-cols-12 gap-5">
              {/* Left: Select Roster Unit + 3x3 Grid */}
              <div className="md:col-span-7 space-y-4">
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-bold text-amber-300">1. 先點選要排陣的角色：</span>
                    <span className="text-slate-400">
                      上限 {maxParty} 人（Lv.10→3人 / Lv.25→4人 / Lv.50→5人）
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {state.roster.map((u) => {
                      const placed = state.gridPlacements.some((p) => p.unitId === u.id);
                      const active = selectedUnitToPlace === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedUnitToPlace(u.id)}
                          className={`px-2.5 py-2 rounded-xl border text-left flex items-center gap-2 cursor-pointer transition ${
                            active
                              ? 'bg-amber-500/20 border-amber-400 ring-1 ring-amber-400'
                              : 'bg-slate-900 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <QAvatar classId={u.classId} size={32} />
                          <div>
                            <div className="text-xs font-black text-white flex items-center gap-1">
                              {u.name}
                              {placed && <Check className="w-3 h-3 text-emerald-400" />}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {CLASSES[u.classId].name} Lv.{u.level}・{ELEMENTS[u.element].shortName}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3x3 Interactive Board */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-xs mb-3">
                    <span className="font-bold text-sky-300">2. 點擊九宮格配置站位（再點自己可下陣）：</span>
                    <span className="text-slate-400">右方「前排」最先扛敵火</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mb-1.5 text-center text-[11px] font-bold text-slate-400">
                    <div>後排（法師／補師）</div>
                    <div>中排（均衡輸出）</div>
                    <div className="text-amber-300">前排（坦克／高迴避）</div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {rows.map((r) =>
                      displayCols.map((c) => {
                        const placement = state.gridPlacements.find((p) => p.row === r && p.col === c);
                        const unit = placement ? state.roster.find((u) => u.id === placement.unitId) : undefined;
                        return (
                          <button
                            key={`${r}-${c}`}
                            type="button"
                            onClick={() => handleCellClick(r, c)}
                            className={`h-24 rounded-xl border-2 flex flex-col items-center justify-center p-2 transition cursor-pointer ${
                              unit
                                ? 'bg-slate-900 border-sky-400/70 hover:border-amber-400'
                                : 'bg-slate-950/60 border-dashed border-slate-800 hover:border-amber-500/50'
                            }`}
                          >
                            {unit ? (
                              <>
                                <QAvatar classId={unit.classId} size={42} />
                                <div className="text-xs font-black text-white mt-1 truncate max-w-full">
                                  {unit.name}
                                </div>
                                <div className="text-[10px] text-amber-300">
                                  {CLASSES[unit.classId].name}・Lv.{unit.level}
                                </div>
                              </>
                            ) : (
                              <span className="text-[11px] text-slate-600">點擊放置</span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Right: 6 Formations Selector */}
              <div className="md:col-span-5 space-y-2.5">
                <div className="text-xs font-bold text-amber-300">3. 選擇九宮格陣型（依主角等級解鎖）</div>
                {FORMATIONS.map((f) => {
                  const unlocked = hero.level >= f.unlockLevel;
                  const active = state.selectedFormationId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onUpdateFormation(f.id, state.gridPlacements)}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                        active
                          ? 'bg-amber-500/15 border-amber-400'
                          : unlocked
                            ? 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                            : 'bg-slate-950/40 border-slate-800/60 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-black text-white">
                          {f.name}{' '}
                          <span className="text-[10px] text-slate-400 font-normal">({f.referenceName})</span>
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            active
                              ? 'bg-amber-400 text-slate-950'
                              : unlocked
                                ? 'bg-slate-800 text-emerald-300'
                                : 'bg-slate-800 text-slate-500'
                          }`}
                        >
                          {active ? '啟用中' : unlocked ? '可切換' : `Lv.${f.unlockLevel}`}
                        </span>
                      </div>
                      <div className="text-xs text-emerald-300 font-bold mt-1">{f.auraDesc}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{f.specialDesc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <div className="text-slate-300 flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-400" />
                  <span>招募台中各地水電夥伴加入九宮格！出戰同伴會共享戰鬥經驗，也可花銀幣讓新夥伴快速追上主角等級。</span>
                </div>
                <span className="font-black text-amber-300">目前銀幣：{state.silver.toLocaleString()}</span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {NPCS.map((npc) => {
                  const ownedUnit = state.roster.find((u) => u.id === npc.id);
                  const cls = CLASSES[npc.classId];
                  const meetsLv = !npc.recruitMinLevel || hero.level >= npc.recruitMinLevel;
                  const meetsSite = !npc.recruitSiteId || state.clearedSites.includes(npc.recruitSiteId);
                  const canRecruit = !ownedUnit && meetsLv && meetsSite && state.silver >= npc.recruitCost;
                  const catchUpCost = ownedUnit ? Math.max(0, (hero.level - ownedUnit.level) * 120) : 0;

                  return (
                    <div
                      key={npc.id}
                      className={`p-4 rounded-2xl border flex items-start gap-3 ${
                        ownedUnit ? 'bg-emerald-950/20 border-emerald-500/40' : 'bg-slate-950/80 border-slate-800'
                      }`}
                    >
                      <QAvatar classId={npc.classId} size={56} className="shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-black text-white text-sm">{npc.name}</div>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">
                            {cls.name}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">{npc.bio}</p>
                        <div className="text-[11px] text-sky-300 mt-1">條件：{npc.recruitDesc}</div>

                        <div className="mt-2.5">
                          {ownedUnit ? (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-emerald-300">
                                已加入（Lv.{ownedUnit.level}・{ELEMENTS[ownedUnit.element].shortName}）
                              </span>
                              {ownedUnit.level < hero.level && (
                                <button
                                  type="button"
                                  disabled={state.silver < catchUpCost}
                                  onClick={() => onCatchUpNpcLevel(ownedUnit.id)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <ArrowUpCircle className="w-3.5 h-3.5" /> 追平 Lv.{hero.level} ({catchUpCost}銀)
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!canRecruit}
                              onClick={() => onRecruitNpc(npc.id)}
                              className="w-full py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-black text-xs cursor-pointer"
                            >
                              {meetsLv && meetsSite
                                ? `支付 ${npc.recruitCost.toLocaleString()} 銀幣招募`
                                : '尚未達成解鎖條件'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
