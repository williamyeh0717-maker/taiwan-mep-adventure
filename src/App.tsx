import React, { useEffect, useRef, useState } from 'react';
import {
  Map,
  User,
  Grid3X3,
  Backpack,
  MessageCircle,
  RotateCcw,
  Coins,
  AlertCircle,
  Cloud,
  CloudOff,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BagModal } from './components/BagModal';
import { BattleView } from './components/BattleView';
import { CharacterCreate } from './components/CharacterCreate';
import { CharacterModal } from './components/CharacterModal';
import { EquipIcon } from './components/EquipIcon';
import { FormationModal } from './components/FormationModal';
import { LoginScreen } from './components/LoginScreen';
import { MapView } from './components/MapView';
import { QAvatar } from './components/QAvatar';
import { SocialModal } from './components/SocialModal';
import { CLASSES } from './data/classes';
import { ELEMENTS, randomElement } from './data/elements';
import { CONSUMABLES } from './data/equipments';
import { NPCS } from './data/npcs';
import { getDefaultInnateSpellsForClass, getSpellById, MAX_LEARNED_SPELLS } from './data/skills';
import { isBirthDistrictCleared } from './data/taichungSites';
import { BattleSession, createBattleSession } from './engine/battleEngine';
import {
  calcUnitFullStats,
  calcUnitPower,
  expToNextLevel,
  getEnhanceCost,
  getEnhanceSuccessRate,
  MAX_ENHANCE_LEVEL,
  scoreEquipForClass,
} from './engine/formulas';
import { generateBattleLoot } from './engine/lootEngine';
import { applyVictoryOutcome } from './engine/progression';
import { clearGameState, createNewGameState, loadGameState, saveGameState } from './store/gameStore';
import {
  CloudChatMessage,
  CloudUser,
  downloadCloudSave,
  fetchRecentWorldChat,
  getCurrentCloudUser,
  sendWorldChat,
  signOutCloud,
  subscribeAuthChanges,
  subscribeRealtimeMultiplayer,
  uploadCloudSave,
} from './services/cloudService';
import { isSupabaseConfigured } from './services/supabaseClient';
import {
  BattleReport,
  ClassId,
  ConstructionSite,
  ConsumableId,
  ElementId,
  EquipSlot,
  GameState,
  GridPlacement,
  LootBundle,
} from './types/game';

type ActiveModal = 'none' | 'character' | 'formation' | 'bag' | 'social';

export function App() {
  const [cloudConfigRev, setCloudConfigRev] = useState(0);
  const cloudEnabled = isSupabaseConfigured();

  const [state, setState] = useState<GameState | null>(() => (cloudEnabled ? null : loadGameState()));
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => cloudEnabled);
  const [saveLoading, setSaveLoading] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [liveChatMessages, setLiveChatMessages] = useState<CloudChatMessage[]>([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const syncTimerRef = useRef<number | null>(null);
  const [characterModalUnitId, setCharacterModalUnitId] = useState<string | undefined>(undefined);
  const [bagOpenContext, setBagOpenContext] = useState<{
    slot?: EquipSlot;
    unitId?: string;
    fromCharacter?: boolean;
  }>({});

  // Active battle state (interactive session; settles loot once battle finishes!)
  const [activeBattle, setActiveBattle] = useState<{
    battleKey: string;
    site: ConstructionSite;
    floor: number;
    session: BattleSession;
    finishedReport?: BattleReport;
    loot?: LootBundle;
    bagFullWarning: boolean;
  } | null>(null);

  // 依帳號隔離儲存在本機快取，避免多帳號切換時互蓋存檔
  useEffect(() => {
    if (!state) return;
    if (cloudEnabled) {
      if (cloudUser) {
        saveGameState(state, cloudUser.id);
      }
    } else {
      saveGameState(state);
    }
  }, [state, cloudEnabled, cloudUser]);

  // 雲端帳號登入狀態初始化與監聽（必須先登入正確帳密才能進入遊戲）
  useEffect(() => {
    if (!cloudEnabled) {
      setCloudUser(null);
      setAuthLoading(false);
      setSaveLoading(false);
      return;
    }
    let mounted = true;
    setAuthLoading(true);
    void getCurrentCloudUser()
      .then((user) => {
        if (!mounted) return;
        setCloudUser(user);
        setAuthLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setCloudUser(null);
        setAuthLoading(false);
      });

    const unsubscribe = subscribeAuthChanges((user) => {
      if (!mounted) return;
      setCloudUser(user);
      if (!user) {
        setState(null);
        setActiveModal('none');
        setActiveBattle(null);
        setAuthModalOpen(false);
        setLastSyncedAt(null);
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [cloudEnabled, cloudConfigRev]);

  // 登入成功後自動讀取該帳號專屬雲端存檔（若雲端無舊檔則進入建立角色）
  useEffect(() => {
    if (!cloudEnabled || !cloudUser) {
      setSaveLoading(false);
      return;
    }
    let active = true;
    setSaveLoading(true);
    void downloadCloudSave(cloudUser.id)
      .then((dl) => {
        if (!active) return;
        if (dl.saveData) {
          setState(dl.saveData);
          saveGameState(dl.saveData, cloudUser.id);
          if (dl.updatedAt) setLastSyncedAt(dl.updatedAt);
        } else {
          const cachedForUser = loadGameState(cloudUser.id);
          if (cachedForUser) {
            setState(cachedForUser);
          } else {
            setState(null);
          }
          setLastSyncedAt(null);
        }
      })
      .finally(() => {
        if (active) setSaveLoading(false);
      });

    return () => {
      active = false;
    };
  }, [cloudEnabled, cloudUser?.id, cloudConfigRev]);

  // 自動防抖雲端備份（登入後每次進度更新約 3.5 秒自動同步）
  useEffect(() => {
    if (!cloudUser || !state || !cloudEnabled || saveLoading) return;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void uploadCloudSave(cloudUser.id, state).then((res) => {
        if (res.ok && res.updatedAt) {
          setLastSyncedAt(res.updatedAt);
        }
      });
    }, 3500);
    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [cloudUser, state, cloudEnabled, saveLoading, cloudConfigRev]);

  // 即時多人聊天與線上人數訂閱（Supabase Realtime）
  const activeHeroName = state?.roster.find((u) => u.isHero)?.name ?? '水電職人';
  useEffect(() => {
    if (!cloudEnabled || !cloudUser) return;
    let active = true;
    void fetchRecentWorldChat(60).then((rows) => {
      if (active) setLiveChatMessages(rows);
    });
    const unsubscribe = subscribeRealtimeMultiplayer({
      presenceKey: cloudUser.id,
      heroName: activeHeroName,
      onNewChat: (msg) => {
        setLiveChatMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg].slice(-80);
        });
      },
      onOnlineCount: (cnt) => {
        setOnlineCount(cnt);
      },
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [cloudEnabled, cloudUser?.id, activeHeroName, cloudConfigRev]);

  const handleFullLogout = async () => {
    if (cloudUser && state) {
      await uploadCloudSave(cloudUser.id, state);
    }
    await signOutCloud();
    setCloudUser(null);
    setState(null);
    setActiveModal('none');
    setActiveBattle(null);
    setAuthModalOpen(false);
    setLastSyncedAt(null);
  };

  // 1. 雲端驗證中畫面
  if (cloudEnabled && authLoading) {
    return (
      <div className="h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-4 border-amber-500/30 border-t-amber-400 animate-spin" />
          <div className="text-sm font-black text-amber-300">正在連線《台灣水電冒險記》雲端伺服器⋯</div>
        </div>
      </div>
    );
  }

  // 2. 強制登入閘道：每位玩家進入都必須先輸入正確帳密，或建立新帳號
  if (cloudEnabled && !cloudUser) {
    return <LoginScreen onLoginSuccess={(user) => setCloudUser(user)} />;
  }

  // 3. 登入後讀取雲端角色存檔中
  if (cloudEnabled && cloudUser && saveLoading) {
    return (
      <div className="h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-4 border-emerald-500/30 border-t-emerald-400 animate-spin" />
          <div className="text-sm font-black text-emerald-300">
            歡迎回來！正在讀取 {cloudUser.email} 的雲端存檔⋯
          </div>
        </div>
      </div>
    );
  }

  // 4. 新帳號首次建立角色畫面
  if (!state) {
    return (
      <>
        <CharacterCreate
          onComplete={(name, classId: ClassId, element: ElementId) => {
            const fresh = createNewGameState(name, classId, element);
            setState(fresh);
            if (cloudUser && cloudEnabled) {
              void uploadCloudSave(cloudUser.id, fresh).then((res) => {
                if (res.ok && res.updatedAt) setLastSyncedAt(res.updatedAt);
              });
            }
          }}
          cloudUserEmail={cloudUser?.email}
          onLogoutCloud={cloudUser ? () => void handleFullLogout() : undefined}
          onOpenCloudLogin={!cloudEnabled ? () => setAuthModalOpen(true) : undefined}
        />
        {authModalOpen && (
          <AuthModal
            cloudUser={cloudUser}
            currentState={null}
            lastSyncedAt={lastSyncedAt}
            onClose={() => setAuthModalOpen(false)}
            onAuthSuccess={(user) => setCloudUser(user)}
            onLoadCloudState={(nextState, syncedAt) => {
              setState(nextState);
              if (syncedAt) setLastSyncedAt(syncedAt);
              setAuthModalOpen(false);
            }}
            onSynced={(syncedAt) => setLastSyncedAt(syncedAt)}
            onConfigChanged={() => setCloudConfigRev((v) => v + 1)}
            onLoggedOut={() => {
              setCloudUser(null);
              setState(null);
              setAuthModalOpen(false);
            }}
          />
        )}
      </>
    );
  }

  const hero = state.roster.find((u) => u.isHero) ?? state.roster[0];
  const heroElem = ELEMENTS[hero.element];
  const nextExp = expToNextLevel(hero.level);
  const expPct = nextExp > 0 ? Math.min(100, Math.round((hero.exp / nextExp) * 100)) : 100;
  const bagNearFull = state.bag.length / state.bagCapacity >= 0.9 || state.pendingLoot.length > 0;

  // --- Launch Battle (Interactive Manual / Auto Session) ---
  const startBattleFloor = (site: ConstructionSite, floor: number, currentState: GameState = state) => {
    const h = currentState.roster.find((u) => u.isHero) ?? currentState.roster[0];
    if (site.regionGroup !== h.birthDistrict && !isBirthDistrictCleared(h.birthDistrict, currentState.clearedSites)) {
      return;
    }
    const session = createBattleSession({
      site,
      floor,
      formationId: currentState.selectedFormationId,
      roster: currentState.roster,
      placements: currentState.gridPlacements,
      bag: currentState.bag,
      learnedSpells: currentState.learnedSpells,
    });
    setActiveBattle({
      battleKey: `${site.id}-f${floor}-${Date.now()}`,
      site,
      floor,
      session,
      bagFullWarning: false,
    });
  };

  const handleBattleComplete = (report: BattleReport) => {
    setActiveBattle((prev) => {
      if (!prev || prev.finishedReport) return prev;
      if (report.victory) {
        const rawLoot = generateBattleLoot({
          site: prev.site,
          report,
          alreadyLearnedSpells: state.learnedSpells,
        });
        const { nextState, finalLoot } = applyVictoryOutcome(state, report, rawLoot);
        const bagFullWarning = nextState.pendingLoot.length > state.pendingLoot.length;
        setState(nextState);
        return { ...prev, finishedReport: report, loot: finalLoot, bagFullWarning };
      }
      return { ...prev, finishedReport: report, bagFullWarning: false };
    });
  };

  // --- Character & Equipment Handlers ---
  const handleEquip = (unitId: string, equipUid: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const item = prev.bag.find((i) => i.uid === equipUid);
      const unit = prev.roster.find((u) => u.id === unitId);
      if (!item || !unit) return prev;
      if (!item.allowedClasses.includes(unit.classId) || unit.level < item.reqLevel) return prev;

      const oldUid = unit.equips[item.slot];
      const previousOwnerId = item.equippedBy;

      const bag = prev.bag.map((b) => {
        if (b.uid === oldUid) return { ...b, equippedBy: undefined };
        if (b.uid === equipUid) return { ...b, equippedBy: unitId };
        return b;
      });

      const roster = prev.roster.map((u) => {
        let nextEquips = { ...u.equips };
        if (previousOwnerId && u.id === previousOwnerId && nextEquips[item.slot] === equipUid) {
          delete nextEquips[item.slot];
        }
        if (u.id === unitId) {
          nextEquips[item.slot] = equipUid;
        }
        return { ...u, equips: nextEquips };
      });

      return {
        ...prev,
        bag,
        roster,
        milestones: {
          ...prev.milestones,
          equipsWornCount: prev.milestones.equipsWornCount + 1,
        },
      };
    });
  };

  const handleUnequip = (unitId: string, slot: EquipSlot) => {
    setState((prev) => {
      if (!prev) return prev;
      const unit = prev.roster.find((u) => u.id === unitId);
      const uid = unit?.equips[slot];
      if (!unit || !uid) return prev;

      return {
        ...prev,
        bag: prev.bag.map((b) => (b.uid === uid ? { ...b, equippedBy: undefined } : b)),
        roster: prev.roster.map((u) => {
          if (u.id !== unitId) return u;
          const next = { ...u.equips };
          delete next[slot];
          return { ...u, equips: next };
        }),
      };
    });
  };

  /** 一鍵最佳化裝備：依指定角色職業特性自動從背包挑選 5 部位最強可穿戴裝備並立即換裝 */
  const handleAutoOptimizeEquips = (
    unitId: string
  ): { changedSlots: number; powerDelta: number; message: string } => {
    const unit = state.roster.find((u) => u.id === unitId);
    if (!unit) return { changedSlots: 0, powerDelta: 0, message: '找不到該角色' };

    const allSlots: EquipSlot[] = ['weapon', 'head', 'body', 'gloves', 'feet'];
    const beforePower = calcUnitPower(calcUnitFullStats(unit, state.bag, state.selectedFormationId).total);

    const nextEquips: Partial<Record<EquipSlot, string>> = { ...unit.equips };
    const chosenUids = new Set<string>();
    let changedSlots = 0;

    for (const slot of allSlots) {
      const candidates = state.bag
        .filter(
          (item) =>
            item.slot === slot &&
            item.allowedClasses.includes(unit.classId) &&
            unit.level >= item.reqLevel &&
            (!item.equippedBy || item.equippedBy === unit.id) &&
            !chosenUids.has(item.uid)
        )
        .sort((a, b) => {
          const diff = scoreEquipForClass(b, unit.classId) - scoreEquipForClass(a, unit.classId);
          if (Math.abs(diff) > 0.01) return diff;
          if ((b.enhanceLevel ?? 0) !== (a.enhanceLevel ?? 0)) {
            return (b.enhanceLevel ?? 0) - (a.enhanceLevel ?? 0);
          }
          return b.reqLevel - a.reqLevel;
        });

      const best = candidates[0];
      if (best) {
        chosenUids.add(best.uid);
        if (nextEquips[slot] !== best.uid) {
          nextEquips[slot] = best.uid;
          changedSlots += 1;
        }
      }
    }

    if (changedSlots === 0) {
      return {
        changedSlots: 0,
        powerDelta: 0,
        message: `【${unit.name}】目前 5 個部位已全部是背包中最適合的最強裝備囉！`,
      };
    }

    const updatedBag = state.bag.map((item) => {
      if (chosenUids.has(item.uid)) return { ...item, equippedBy: unit.id };
      if (item.equippedBy === unit.id) return { ...item, equippedBy: undefined };
      return item;
    });
    const updatedUnit = { ...unit, equips: nextEquips };
    const afterPower = calcUnitPower(calcUnitFullStats(updatedUnit, updatedBag, state.selectedFormationId).total);
    const powerDelta = afterPower - beforePower;

    setState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        bag: prev.bag.map((item) => {
          if (chosenUids.has(item.uid)) return { ...item, equippedBy: unit.id };
          if (item.equippedBy === unit.id) return { ...item, equippedBy: undefined };
          return item;
        }),
        roster: prev.roster.map((u) => (u.id === unit.id ? { ...u, equips: nextEquips } : u)),
        milestones: {
          ...prev.milestones,
          equipsWornCount: prev.milestones.equipsWornCount + changedSlots,
        },
      };
    });

    const deltaStr = powerDelta > 0 ? `，戰力 +${powerDelta.toLocaleString()}` : '';
    return {
      changedSlots,
      powerDelta,
      message: `✨ 已為【${unit.name}】自動換裝 ${changedSlots} 個部位（依${CLASSES[unit.classId].name}職業最佳配裝${deltaStr}）！`,
    };
  };

  const handleEnhanceEquipment = (equipUid: string): { success: boolean; message: string } => {
    const target = state.bag.find((b) => b.uid === equipUid);
    if (!target) return { success: false, message: '找不到該裝備' };
    const cur = target.enhanceLevel ?? 0;
    if (cur >= MAX_ENHANCE_LEVEL) return { success: false, message: '已達最高強化等級 +15！' };
    const cost = getEnhanceCost(target);
    if (state.silver < cost) return { success: false, message: `銀幣不足（需要 ${cost.toLocaleString()} 銀幣）` };

    const rate = getEnhanceSuccessRate(target);
    const rolledSuccess = Math.random() * 100 < rate;

    setState((prev) => {
      if (!prev || prev.silver < cost) return prev;
      return {
        ...prev,
        silver: prev.silver - cost,
        bag: prev.bag.map((b) => {
          if (b.uid !== equipUid) return b;
          if (rolledSuccess) {
            return { ...b, enhanceLevel: cur + 1, enhancePity: 0 };
          }
          return { ...b, enhancePity: Math.min(50, (b.enhancePity ?? 0) + 10) };
        }),
      };
    });

    if (rolledSuccess) {
      return { success: true, message: `✨ 強化成功！【${target.name}】提升至 +${cur + 1}！` };
    }
    return {
      success: false,
      message: `⚡ 強化差一點點！【${target.name}】維持 +${cur}（無降級，下次成功率保底 +10%）`,
    };
  };

  const handleToggleLock = (equipUid: string) => {
    setState((prev) =>
      prev ? { ...prev, bag: prev.bag.map((b) => (b.uid === equipUid ? { ...b, locked: !b.locked } : b)) } : prev
    );
  };

  const handleDiscard = (equipUid: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const target = prev.bag.find((b) => b.uid === equipUid);
      if (!target || target.locked || target.equippedBy) return prev;
      const salvageSilver = 15 + target.reqLevel * 3;
      return {
        ...prev,
        silver: prev.silver + salvageSilver,
        bag: prev.bag.filter((b) => b.uid !== equipUid),
      };
    });
  };

  const handleBatchDiscardLowRarity = () => {
    setState((prev) => {
      if (!prev) return prev;
      let gained = 0;
      const kept = prev.bag.filter((b) => {
        const shouldRemove = !b.locked && !b.equippedBy && (b.rarity === 'common' || b.rarity === 'uncommon');
        if (shouldRemove) gained += 15 + b.reqLevel * 3;
        return !shouldRemove;
      });
      return {
        ...prev,
        silver: prev.silver + gained,
        bag: kept,
      };
    });
  };

  const handleClaimPendingLoot = (equipUid: string) => {
    setState((prev) => {
      if (!prev || prev.bag.length >= prev.bagCapacity) return prev;
      const item = prev.pendingLoot.find((p) => p.uid === equipUid);
      if (!item) return prev;
      return {
        ...prev,
        bag: [...prev.bag, item],
        pendingLoot: prev.pendingLoot.filter((p) => p.uid !== equipUid),
      };
    });
  };

  const handleDiscardPendingLoot = (equipUid: string) => {
    setState((prev) =>
      prev ? { ...prev, pendingLoot: prev.pendingLoot.filter((p) => p.uid !== equipUid) } : prev
    );
  };

  const handleBuyConsumable = (id: ConsumableId) => {
    const def = CONSUMABLES[id];
    if (!def) return;
    setState((prev) => {
      if (!prev || prev.silver < def.price) return prev;
      return {
        ...prev,
        silver: prev.silver - def.price,
        consumables: {
          ...prev.consumables,
          [id]: (prev.consumables[id] ?? 0) + 1,
        },
      };
    });
  };

  const handleUseBagExpand = () => {
    setState((prev) => {
      if (!prev || (prev.consumables['ITEM-BAG-01'] ?? 0) <= 0) return prev;
      return {
        ...prev,
        bagCapacity: prev.bagCapacity + 10,
        consumables: {
          ...prev.consumables,
          'ITEM-BAG-01': prev.consumables['ITEM-BAG-01'] - 1,
        },
      };
    });
  };

  const handleUseRandomElementStone = (unitId: string) => {
    setState((prev) => {
      if (!prev || (prev.consumables['ITEM-ELEM-01'] ?? 0) <= 0) return prev;
      return {
        ...prev,
        consumables: {
          ...prev.consumables,
          'ITEM-ELEM-01': prev.consumables['ITEM-ELEM-01'] - 1,
        },
        roster: prev.roster.map((u) => (u.id === unitId ? { ...u, element: randomElement(u.element) } : u)),
      };
    });
  };

  const handleUseSelectElementTicket = (unitId: string, element: ElementId) => {
    setState((prev) => {
      if (!prev || (prev.consumables['ITEM-ELEM-02'] ?? 0) <= 0) return prev;
      return {
        ...prev,
        consumables: {
          ...prev.consumables,
          'ITEM-ELEM-02': prev.consumables['ITEM-ELEM-02'] - 1,
        },
        roster: prev.roster.map((u) => (u.id === unitId ? { ...u, element } : u)),
      };
    });
  };

  const handleUpdateFormation = (formationId: string, placements: GridPlacement[]) => {
    setState((prev) => (prev ? { ...prev, selectedFormationId: formationId, gridPlacements: placements } : prev));
  };

  const handleRecruitNpc = (npcId: string) => {
    const npc = NPCS.find((n) => n.id === npcId);
    if (!npc) return;
    setState((prev) => {
      if (!prev || prev.silver < npc.recruitCost) return prev;
      if (prev.roster.some((r) => r.id === npc.id)) return prev;
      return {
        ...prev,
        silver: prev.silver - npc.recruitCost,
        roster: [
          ...prev.roster,
          {
            id: npc.id,
            isHero: false,
            name: npc.name,
            classId: npc.classId,
            birthDistrict: npc.district,
            level: Math.max(1, Math.min(hero.level, npc.recruitMinLevel ?? 1)),
            exp: 0,
            element: randomElement(),
            equips: {},
            learnedSpells: getDefaultInnateSpellsForClass(npc.classId),
            unlockedUltimates: [],
            unlockedClassSkills: [],
          },
        ],
      };
    });
  };

  /** 消耗一本法術書，讓符合職業的角色習得該法術（每人上限 3 招；學第 4 招時須指定 replaceSpellId 取代既有 3 招之一，學習後法術書即消失！） */
  const handleLearnSpellBook = (
    unitId: string,
    bookUid: string,
    replaceSpellId?: string
  ): { success: boolean; needsReplace?: boolean; message: string } => {
    const book = (state.spellBooks ?? []).find((b) => b.uid === bookUid);
    if (!book) return { success: false, message: '找不到該本法術書（可能已被學習消耗）' };
    const spell = getSpellById(book.spellId);
    if (!spell) return { success: false, message: '法術資料異常' };
    const unit = state.roster.find((u) => u.id === unitId);
    if (!unit) return { success: false, message: '找不到指定角色' };

    if (!spell.allowedClasses.includes(unit.classId)) {
      const allowedNames = spell.allowedClasses.map((c) => CLASSES[c].name).join('／');
      return {
        success: false,
        message: `職業不符！【${spell.name}】僅適合【${allowedNames}】學習，${unit.name}（${CLASSES[unit.classId].name}）無法研讀。`,
      };
    }

    const currentLearned = unit.learnedSpells ?? [];
    if (currentLearned.includes(spell.id)) {
      return {
        success: false,
        message: `【${unit.name}】已經學會【${spell.name}】了，無需重複消耗法術書！`,
      };
    }

    let replacedName: string | null = null;
    if (currentLearned.length >= MAX_LEARNED_SPELLS) {
      if (!replaceSpellId || !currentLearned.includes(replaceSpellId)) {
        return {
          success: false,
          needsReplace: true,
          message: `【${unit.name}】已達法術上限（${MAX_LEARNED_SPELLS}/${MAX_LEARNED_SPELLS} 招），請選擇要取代的既有法術！`,
        };
      }
      replacedName = getSpellById(replaceSpellId)?.name ?? replaceSpellId;
    }

    setState((prev) => {
      if (!prev) return prev;
      const nextBooks = (prev.spellBooks ?? []).filter((b) => b.uid !== bookUid);
      const nextRoster = prev.roster.map((u) => {
        if (u.id !== unitId) return u;
        const list = [...(u.learnedSpells ?? [])];
        if (list.length >= MAX_LEARNED_SPELLS && replaceSpellId) {
          const idx = list.indexOf(replaceSpellId);
          if (idx >= 0) {
            list[idx] = spell.id;
          } else {
            list[list.length - 1] = spell.id;
          }
          return { ...u, learnedSpells: list.slice(0, MAX_LEARNED_SPELLS) };
        }
        return { ...u, learnedSpells: Array.from(new Set([...list, spell.id])).slice(0, MAX_LEARNED_SPELLS) };
      });
      const nextSharedLearned = Array.from(new Set([...prev.learnedSpells, spell.id]));
      const uniqueCount = new Set(nextRoster.flatMap((u) => u.learnedSpells ?? [])).size;
      return {
        ...prev,
        roster: nextRoster,
        spellBooks: nextBooks,
        learnedSpells: nextSharedLearned,
        milestones: {
          ...prev.milestones,
          learnedSpellsCount: Math.max(prev.milestones.learnedSpellsCount, uniqueCount),
        },
      };
    });

    if (replacedName) {
      return {
        success: true,
        message: `🔄 取代學習成功！【${unit.name}】以【${spell.name}】取代【${replacedName}】，原法術書已消耗消失！`,
      };
    }
    return {
      success: true,
      message: `📖 學習成功！【${unit.name}】習得【${spell.name}】（${currentLearned.length + 1}/${MAX_LEARNED_SPELLS}），該法術書已消耗並加入戰鬥法術欄！`,
    };
  };

  const handleCatchUpNpcLevel = (unitId: string) => {
    setState((prev) => {
      if (!prev) return prev;
      const h = prev.roster.find((u) => u.isHero);
      const target = prev.roster.find((u) => u.id === unitId);
      if (!h || !target || target.level >= h.level) return prev;
      const cost = (h.level - target.level) * 120;
      if (prev.silver < cost) return prev;
      return {
        ...prev,
        silver: prev.silver - cost,
        roster: prev.roster.map((u) => (u.id === unitId ? { ...u, level: h.level, exp: 0 } : u)),
      };
    });
  };

  const handleSendChat = async (text: string, channel: 'taichung' | 'world' = 'taichung') => {
    if (isSupabaseConfigured() && cloudUser) {
      const res = await sendWorldChat({
        userId: cloudUser.id,
        senderName: hero.name,
        classId: hero.classId,
        channel,
        message: text,
      });
      if (res.ok) return;
    }
    const time = new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
    setState((prev) =>
      prev
        ? {
            ...prev,
            recentChat: [
              { id: `msg-${Date.now()}`, channel, sender: hero.name, text, time },
              ...prev.recentChat,
            ].slice(0, 30),
          }
        : prev
    );
  };

  const handleAddSilver = (amount: number) => {
    if (amount <= 0) return;
    setState((prev) => (prev ? { ...prev, silver: prev.silver + amount } : prev));
  };

  const handleResetSave = () => {
    if (window.confirm('確定要清除目前角色進度並重新創角嗎？')) {
      clearGameState(cloudUser?.id);
      setState(null);
      setActiveModal('none');
      setActiveBattle(null);
    }
  };

  const cloudConnected = isSupabaseConfigured();
  const latestLiveMsg = liveChatMessages.length > 0 ? liveChatMessages[liveChatMessages.length - 1] : null;
  const latestChat =
    cloudConnected && latestLiveMsg
      ? {
          id: latestLiveMsg.id,
          channel: latestLiveMsg.channel,
          sender: latestLiveMsg.sender_name,
          text: latestLiveMsg.message,
          time: '',
        }
      : state.recentChat[0];

  return (
    <div className="h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Responsive HUD Bar（固定頂部不隨內容捲走） */}
      <header className="shrink-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-6 py-2.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          {/* Left: Hero Info */}
          <button
            type="button"
            onClick={() => setActiveModal('character')}
            className="flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
          >
            <QAvatar classId={hero.classId} size={44} className="shrink-0 group-hover:scale-105 transition" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-black text-sm sm:text-base text-white truncate">{hero.name}</span>
                <span className="text-[11px] font-bold text-amber-300">
                  {CLASSES[hero.classId].name} Lv.{hero.level}
                </span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-black border ${heroElem.bgClass} ${heroElem.colorClass} ${heroElem.borderClass}`}
                >
                  {heroElem.shortName}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="w-20 sm:w-32 h-1.5 bg-slate-950 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-amber-400 to-emerald-400" style={{ width: `${expPct}%` }} />
                </div>
                <span className="text-[10px] text-slate-400">{expPct}%</span>
              </div>
            </div>
            {/* Live Hero Equipped 5-Slot Gear Mini Icons */}
            <div className="hidden sm:flex items-center gap-1 ml-1 pl-2 border-l border-slate-800">
              {(['weapon', 'head', 'body', 'gloves', 'feet'] as EquipSlot[]).map((slot) => {
                const uid = hero.equips[slot];
                const eq = uid ? state.bag.find((b) => b.uid === uid) : undefined;
                return eq ? (
                  <EquipIcon key={slot} item={eq} size={28} />
                ) : (
                  <div
                    key={slot}
                    className="w-7 h-7 rounded-lg border border-dashed border-slate-700 bg-slate-950/60"
                  />
                );
              })}
            </div>
          </button>

          {/* Right: Resources & Desktop Nav */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-1.5 text-xs font-black text-amber-300">
              <Coins className="w-3.5 h-3.5" />
              <span>{state.silver.toLocaleString()}</span>
            </div>

            {/* Desktop Navigation Buttons */}
            <nav className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveModal('character')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <User className="w-4 h-4 text-amber-400" /> 角色裝備
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('formation')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Grid3X3 className="w-4 h-4 text-sky-400" /> 陣型招募
              </button>
              <button
                type="button"
                onClick={() => {
                  setBagOpenContext({});
                  setActiveModal('bag');
                }}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  bagNearFull
                    ? 'bg-rose-500/20 border border-rose-400 text-rose-200'
                    : 'bg-slate-800 hover:bg-slate-700 text-white'
                }`}
              >
                <Backpack className="w-4 h-4 text-emerald-400" /> 背包 ({state.bag.length}/{state.bagCapacity})
                {bagNearFull && <AlertCircle className="w-3.5 h-3.5 text-rose-400" />}
              </button>
              <button
                type="button"
                onClick={() => setActiveModal('social')}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 text-purple-400" /> 多人互動
              </button>
            </nav>

            <button
              type="button"
              data-testid="cloud-auth-btn"
              onClick={() => setAuthModalOpen(true)}
              title="雲端帳號登入與跨裝置存檔同步"
              className={`px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer border transition ${
                cloudConnected && cloudUser
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-slate-800/90 border-sky-500/30 text-sky-300 hover:bg-slate-700'
              }`}
            >
              {cloudConnected && cloudUser ? (
                <>
                  <Cloud className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">雲端已同步</span>
                </>
              ) : cloudConnected ? (
                <>
                  <Cloud className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">登入雲端</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline text-amber-300">雲端設定</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetSave}
              title="重新創角 / 清除本機存檔"
              className="p-2 rounded-xl bg-slate-800/80 hover:bg-rose-900/50 text-slate-400 hover:text-rose-300 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area（鎖定視窗內部捲動，超出畫面時提供清晰捲軸拖動） */}
      <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll">
        <div className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-3 sm:py-6 pb-6 space-y-4">
          <MapView
            state={state}
            onStartSite={(site, startFloor) => startBattleFloor(site, startFloor)}
            onOpenFormation={() => setActiveModal('formation')}
          />

          {/* Compact World Chat Ticker */}
          {latestChat && (
            <button
              type="button"
              onClick={() => setActiveModal('social')}
              className="w-full text-left px-4 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 flex items-center gap-2 text-xs transition cursor-pointer"
            >
              <span className="shrink-0 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-black">
                {latestChat.channel === 'system' ? '系統快訊' : '台中聊天'}
              </span>
              <span className="font-bold text-sky-300 shrink-0">[{latestChat.sender}]:</span>
              <span className="text-slate-300 truncate flex-1">{latestChat.text}</span>
              <span className="text-slate-500 shrink-0 hidden sm:inline">點擊開啟聊天室 →</span>
            </button>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar（固定底部安全區，絕不遮擋主畫面最後一項） */}
      <nav className="md:hidden shrink-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-5 py-1.5 px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setActiveModal('none')}
          className={`flex flex-col items-center py-1 text-[10px] font-bold ${
            activeModal === 'none' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Map className="w-5 h-5 mb-0.5" /> 台中地圖
        </button>
        <button
          type="button"
          onClick={() => setActiveModal('character')}
          className={`flex flex-col items-center py-1 text-[10px] font-bold ${
            activeModal === 'character' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <User className="w-5 h-5 mb-0.5" /> 角色
        </button>
        <button
          type="button"
          onClick={() => setActiveModal('formation')}
          className={`flex flex-col items-center py-1 text-[10px] font-bold ${
            activeModal === 'formation' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Grid3X3 className="w-5 h-5 mb-0.5" /> 陣型
        </button>
        <button
          type="button"
          onClick={() => {
            setBagOpenContext({});
            setActiveModal('bag');
          }}
          className={`relative flex flex-col items-center py-1 text-[10px] font-bold ${
            activeModal === 'bag' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Backpack className="w-5 h-5 mb-0.5" /> 背包
          {bagNearFull && <span className="absolute top-1 right-4 w-2 h-2 rounded-full bg-rose-500" />}
        </button>
        <button
          type="button"
          onClick={() => setActiveModal('social')}
          className={`flex flex-col items-center py-1 text-[10px] font-bold ${
            activeModal === 'social' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <MessageCircle className="w-5 h-5 mb-0.5" /> 互動
        </button>
      </nav>

      {/* Modals */}
      {activeModal === 'character' && (
        <CharacterModal
          state={state}
          initialUnitId={characterModalUnitId}
          onClose={() => setActiveModal('none')}
          onUnequip={handleUnequip}
          onAutoOptimizeEquips={handleAutoOptimizeEquips}
          onLearnSpellBook={handleLearnSpellBook}
          onOpenBagForSlot={(slot, unitId) => {
            setCharacterModalUnitId(unitId);
            setBagOpenContext({ slot, unitId, fromCharacter: true });
            setActiveModal('bag');
          }}
          onEnhanceEquipment={handleEnhanceEquipment}
          onUseRandomElementStone={handleUseRandomElementStone}
          onUseSelectElementTicket={handleUseSelectElementTicket}
        />
      )}

      {activeModal === 'formation' && (
        <FormationModal
          state={state}
          onClose={() => setActiveModal('none')}
          onUpdateFormation={handleUpdateFormation}
          onRecruitNpc={handleRecruitNpc}
          onCatchUpNpcLevel={handleCatchUpNpcLevel}
        />
      )}

      {activeModal === 'bag' && (
        <BagModal
          state={state}
          initialSlotFilter={bagOpenContext.slot ?? 'all'}
          initialUnitId={bagOpenContext.unitId}
          onlyCompatibleInitial={Boolean(bagOpenContext.fromCharacter)}
          onReturnToCharacter={(uid) => {
            setCharacterModalUnitId(uid);
            setActiveModal('character');
          }}
          onLearnSpellBook={handleLearnSpellBook}
          onClose={() => setActiveModal('none')}
          onEquip={handleEquip}
          onEnhanceEquipment={handleEnhanceEquipment}
          onToggleLock={handleToggleLock}
          onDiscard={handleDiscard}
          onBatchDiscardLowRarity={handleBatchDiscardLowRarity}
          onClaimPendingLoot={handleClaimPendingLoot}
          onDiscardPendingLoot={handleDiscardPendingLoot}
          onBuyConsumable={handleBuyConsumable}
          onUseBagExpand={handleUseBagExpand}
        />
      )}

      {activeModal === 'social' && (
        <SocialModal
          state={state}
          cloudUser={cloudUser}
          liveChatMessages={liveChatMessages}
          onlineCount={onlineCount}
          onClose={() => setActiveModal('none')}
          onSendChat={handleSendChat}
          onAddSilver={handleAddSilver}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      )}

      {authModalOpen && (
        <AuthModal
          cloudUser={cloudUser}
          currentState={state}
          lastSyncedAt={lastSyncedAt}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={(user) => setCloudUser(user)}
          onLoadCloudState={(nextState, syncedAt) => {
            setState(nextState);
            if (syncedAt) setLastSyncedAt(syncedAt);
            setAuthModalOpen(false);
          }}
          onSynced={(syncedAt) => setLastSyncedAt(syncedAt)}
          onConfigChanged={() => setCloudConfigRev((v) => v + 1)}
          onLoggedOut={() => {
            setCloudUser(null);
            setState(null);
            setActiveModal('none');
            setActiveBattle(null);
            setAuthModalOpen(false);
            setLastSyncedAt(null);
          }}
        />
      )}

      {/* Fullscreen 2.5D Battle Arena (Supports Manual Control + Persistent Auto-Battle Toggle) */}
      {activeBattle && (
        <BattleView
          key={activeBattle.battleKey}
          session={activeBattle.session}
          finishedReport={activeBattle.finishedReport}
          loot={activeBattle.loot}
          bagFullWarning={activeBattle.bagFullWarning}
          onBattleComplete={handleBattleComplete}
          onNextFloor={
            activeBattle.floor < activeBattle.site.floors
              ? () => startBattleFloor(activeBattle.site, activeBattle.floor + 1)
              : undefined
          }
          onRetry={() => startBattleFloor(activeBattle.site, activeBattle.floor)}
          onExit={() => setActiveBattle(null)}
          onOpenBag={() => {
            setActiveBattle(null);
            setBagOpenContext({});
            setActiveModal('bag');
          }}
        />
      )}
    </div>
  );
}

export default App;
