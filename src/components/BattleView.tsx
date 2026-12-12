import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Crosshair,
  FastForward,
  Film,
  Flame,
  Hand,
  LayoutTemplate,
  RotateCcw,
  Shield,
  SkipForward,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { ELEMENTS } from '../data/elements';
import { RARITY_META, SLOT_LABELS } from '../data/equipments';
import {
  BattleSession,
  buildBattleReport,
  finishBattleAutomatically,
  getAvailableCommandsForActor,
  getScopeCells,
  GridCoord,
  isAreaScope,
  ManualCommandOption,
  peekCurrentActor,
  pickBestAnchorCell,
  stepBattleTurn,
} from '../engine/battleEngine';
import { calcUnitPower } from '../engine/formulas';
import { isSfxMuted, playImpactSfx, setSfxMuted } from '../engine/soundFx';
import { BattleActionEvent, BattleCombatantSnapshot, BattleReport, ElementId, LootBundle } from '../types/game';
import { BattleImpactCanvas, ImpactBurst } from './BattleImpactCanvas';
import { EquipIcon } from './EquipIcon';
import { PaperDollAvatar } from './PaperDollAvatar';
import { QAvatar } from './QAvatar';
import { ScopeMiniGrid } from './ScopeMiniGrid';

type BattleStyle = 'circle' | 'aoshitang';
const BATTLE_STYLE_KEY = 'taiwan_mep_battle_style_v2';
const AUTO_BATTLE_KEY = 'taiwan_mep_auto_battle_v1';

interface BattleViewProps {
  session: BattleSession;
  finishedReport?: BattleReport;
  loot?: LootBundle;
  bagFullWarning?: boolean;
  onBattleComplete: (report: BattleReport) => void;
  onNextFloor?: () => void;
  onRetry: () => void;
  onExit: () => void;
  onOpenBag: () => void;
}

interface FloatingBadge {
  id: string;
  targetBattleId: string;
  text: string;
  color: string;
  isMega?: boolean;
}

/**
 * 真 2.5D 梯形透視九宮格座標（近大遠小、上窄下寬，完全對照《傲視天地》經典沙場透視角度）
 * row: 0=遠排(上), 1=中排, 2=近排(下)
 * col: 0=前鋒(靠近戰場中央), 1=中軍, 2=後衛(外側)
 */
const ALLY_25D_POS: Record<number, Record<number, { x: number; y: number; scale: number; z: number }>> = {
  0: {
    2: { x: 16, y: 27, scale: 0.86, z: 10 },
    1: { x: 27.5, y: 27, scale: 0.86, z: 11 },
    0: { x: 39, y: 27, scale: 0.86, z: 12 },
  },
  1: {
    2: { x: 12, y: 54, scale: 0.98, z: 20 },
    1: { x: 25, y: 54, scale: 0.98, z: 21 },
    0: { x: 38, y: 54, scale: 0.98, z: 22 },
  },
  2: {
    2: { x: 8, y: 82, scale: 1.1, z: 30 },
    1: { x: 22.5, y: 82, scale: 1.1, z: 31 },
    0: { x: 37, y: 82, scale: 1.1, z: 32 },
  },
};

const ENEMY_25D_POS: Record<number, Record<number, { x: number; y: number; scale: number; z: number }>> = {
  0: {
    0: { x: 61, y: 27, scale: 0.86, z: 12 },
    1: { x: 72.5, y: 27, scale: 0.86, z: 11 },
    2: { x: 84, y: 27, scale: 0.86, z: 10 },
  },
  1: {
    0: { x: 62, y: 54, scale: 0.98, z: 22 },
    1: { x: 75, y: 54, scale: 0.98, z: 21 },
    2: { x: 88, y: 54, scale: 0.98, z: 20 },
  },
  2: {
    0: { x: 63, y: 82, scale: 1.1, z: 32 },
    1: { x: 77.5, y: 82, scale: 1.1, z: 31 },
    2: { x: 92, y: 82, scale: 1.1, z: 30 },
  },
};

const ROWS: (0 | 1 | 2)[] = [0, 1, 2];
const COLS: (0 | 1 | 2)[] = [0, 1, 2];

export const BattleView: React.FC<BattleViewProps> = ({
  session,
  finishedReport,
  loot,
  bagFullWarning,
  onBattleComplete,
  onNextFloor,
  onRetry,
  onExit,
  onOpenBag,
}) => {
  const [battleStyle, setBattleStyle] = useState<BattleStyle>(() => {
    try {
      const saved = localStorage.getItem(BATTLE_STYLE_KEY);
      return saved === 'aoshitang' ? 'aoshitang' : 'circle';
    } catch {
      return 'circle';
    }
  });

  /** 跨場持久化的自動／手動戰鬥開關（開啟自動或取消切回手動皆會延續至下一場戰鬥） */
  const [autoBattle, setAutoBattle] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTO_BATTLE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [speed2x, setSpeed2x] = useState(false);
  const [skipCutscenes, setSkipCutscenes] = useState(false);
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => isSfxMuted());

  /** 5 段式爆炸受擊特效狀態：0.15s 閃白轉場、Canvas 粒子衝擊波、全場 Screen Shake（不重掛載 Canvas！） */
  const [impactBursts, setImpactBursts] = useState<ImpactBurst[]>([]);
  const [flashKey, setFlashKey] = useState(0);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [units, setUnits] = useState<Record<string, BattleCombatantSnapshot>>(() => {
    const map: Record<string, BattleCombatantSnapshot> = {};
    for (const u of [...session.initialAllies, ...session.initialEnemies]) {
      map[u.battleId] = { ...u };
    }
    return map;
  });

  const [eventQueue, setEventQueue] = useState<BattleActionEvent[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [currentRound, setCurrentRound] = useState(1);
  const [finished, setFinished] = useState(false);
  const [localReport, setLocalReport] = useState<BattleReport | null>(null);

  /** 等待玩家手動下指令的我方單位 ID 與選中招式／九宮格瞄準中心格位 */
  const [waitingActorId, setWaitingActorId] = useState<string | null>(null);
  const [selectedCommandId, setSelectedCommandId] = useState<string>('basic');
  const [selectedCell, setSelectedCell] = useState<GridCoord | null>(null);
  const [activeCmdGroup, setActiveCmdGroup] = useState<'attack' | 'skill' | 'spell' | 'ultimate'>('attack');

  const [activeActorId, setActiveActorId] = useState<string | null>(null);
  const [activeBanner, setActiveBanner] = useState<{ actorId: string; text: string } | null>(null);
  const [hitTargets, setHitTargets] = useState<Record<string, 'hit' | 'ko' | 'dodge' | 'heal'>>({});
  const [floaters, setFloaters] = useState<FloatingBadge[]>([]);
  const [cutscene, setCutscene] = useState<BattleActionEvent | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingVideoFinishRef = useRef<(() => void) | null>(null);
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const [logs, setLogs] = useState<string[]>(() => [
    `進入【${session.site.name}】第 ${session.floor}/${session.site.floors} 層${
      session.floor >= session.site.floors ? '（最終首領室！）' : ''
    }，啟用「${session.formationName}」！目前模式：${(() => {
      try {
        return localStorage.getItem(AUTO_BATTLE_KEY) === 'true' ? '自動戰鬥' : '手動操作';
      } catch {
        return '手動操作';
      }
    })()}`,
  ]);

  const completedRef = useRef(false);
  const onBattleCompleteRef = useRef(onBattleComplete);
  onBattleCompleteRef.current = onBattleComplete;

  const isBossFloor = session.floor >= session.site.floors;
  const isPlayingEvents = queueIdx < eventQueue.length;

  const switchBattleStyle = (next: BattleStyle) => {
    setBattleStyle(next);
    try {
      localStorage.setItem(BATTLE_STYLE_KEY, next);
    } catch {
      // ignore
    }
  };

  const toggleAutoBattle = () => {
    const next = !autoBattle;
    setAutoBattle(next);
    try {
      localStorage.setItem(AUTO_BATTLE_KEY, String(next));
    } catch {
      // ignore
    }
    setLogs((prevLogs) =>
      [
        next
          ? '🤖 已開啟【自動戰鬥】（之後每場戰鬥將維持自動模式，隨時可點選取消切回手動）'
          : '🎮 已取消自動戰鬥，切換為【手動操作】（下個我方回合由您親自下達指令，並延續至後續戰鬥）',
        ...prevLogs,
      ].slice(0, 14)
    );
  };

  const finalizeSession = (report: BattleReport) => {
    setWaitingActorId(null);
    setActiveCmdGroup('attack');
    setActiveActorId(null);
    setActiveBanner(null);
    setCutscene(null);
    setCurrentRound(report.roundsPlayed);
    setLocalReport(report);
    setFinished(true);
    if (!completedRef.current) {
      completedRef.current = true;
      onBattleCompleteRef.current(report);
    }
  };

  const toggleSfxMute = () => {
    const next = !sfxMuted;
    setSfxMutedState(next);
    setSfxMuted(next);
  };

  const applyEventToState = (ev: BattleActionEvent, opts?: { fromCutscene?: boolean }) => {
    setCurrentRound(ev.round);
    setActiveActorId(ev.isStunSkip ? null : ev.actorBattleId);
    setActiveBanner(
      ev.isStunSkip
        ? { actorId: ev.actorBattleId, text: '💫 暈眩中' }
        : ev.actionType !== 'basic'
          ? { actorId: ev.actorBattleId, text: ev.skillName }
          : null
    );

    const nextEffects: Record<string, 'hit' | 'ko' | 'dodge' | 'heal'> = {};
    const newFloaters: FloatingBadge[] = [];
    const newBursts: ImpactBurst[] = [];
    const currentUnits = unitsRef.current;

    let anyDamageHit = false;
    let anyHeavyHit = ev.actionType === 'ultimate';
    let anyHealHit = false;
    let anyStunInflicted = false;

    const actorUnit = currentUnits[ev.actorBattleId];
    const burstElem: ElementId = ev.skillElement ?? actorUnit?.element ?? 'neutral';

    ev.hits.forEach((h, hitIdx) => {
      const targetUnit = currentUnits[h.targetBattleId];
      const targetPos = targetUnit
        ? targetUnit.side === 'ally'
          ? ALLY_25D_POS[targetUnit.row][targetUnit.col]
          : ENEMY_25D_POS[targetUnit.row][targetUnit.col]
        : undefined;

      if (ev.isStunSkip) {
        newFloaters.push({
          id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-stunskip`,
          targetBattleId: h.targetBattleId,
          text: '💫 暈眩跳過！',
          color: 'text-yellow-300',
        });
        return;
      }

      if (ev.actionType === 'defend') {
        anyHealHit = true;
        nextEffects[h.targetBattleId] = 'heal';
        newFloaters.push({
          id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-defend`,
          targetBattleId: h.targetBattleId,
          text: '🛡️ 防禦！怒氣 +50',
          color: 'text-cyan-300',
          isMega: true,
        });
        return;
      }

      if (h.isMiss) {
        nextEffects[h.targetBattleId] = 'dodge';
        newFloaters.push({
          id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-m`,
          targetBattleId: h.targetBattleId,
          text: h.counterDamage ? `MISS! 反擊-${h.counterDamage.toLocaleString()}` : 'MISS!',
          color: 'text-emerald-300',
        });
      } else if (h.heal > 0) {
        anyHealHit = true;
        nextEffects[h.targetBattleId] = 'heal';
        newFloaters.push({
          id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-h`,
          targetBattleId: h.targetBattleId,
          text: `+${h.heal.toLocaleString()}${h.isCrit ? '!' : ''}`,
          color: 'text-emerald-300',
          isMega: h.isCrit,
        });
        if (targetPos) {
          newBursts.push({
            id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-hb`,
            xPct: targetPos.x,
            yPct: targetPos.y,
            element: 'light',
            intensity: 'heal',
          });
        }
      } else {
        anyDamageHit = true;
        if (h.isCrit || h.killed) anyHeavyHit = true;
        if (h.inflictedStun) anyStunInflicted = true;

        nextEffects[h.targetBattleId] = h.killed ? 'ko' : 'hit';
        const elemTag = h.elementFactor > 1.05 ? '剋制!' : h.elementFactor < 0.95 ? '減免' : '';
        const defTag = h.isDefended ? '防禦減傷 ' : '';
        const blkTag = h.isBlocked ? '格擋 ' : '';
        const stunTag = h.inflictedStun ? ' ⭐暈眩!' : '';
        newFloaters.push({
          id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-d`,
          targetBattleId: h.targetBattleId,
          text: `${defTag}${blkTag}-${h.damage.toLocaleString()}${h.isCrit ? ' 暴擊!' : ''}${elemTag ? ` ${elemTag}` : ''}${stunTag}`.trim(),
          color: h.isDefended || h.isBlocked
            ? 'text-sky-300'
            : h.isCrit || ev.actionType === 'ultimate'
              ? 'text-amber-300'
              : h.elementFactor > 1.05
                ? 'text-orange-300'
                : 'text-rose-400',
          isMega: h.isCrit || ev.actionType === 'ultimate' || h.killed,
        });

        if (targetPos) {
          newBursts.push({
            id: `${ev.seq}-${hitIdx}-${h.targetBattleId}-db`,
            xPct: targetPos.x,
            yPct: targetPos.y,
            element: burstElem,
            intensity: ev.actionType === 'ultimate' ? 'ultimate' : h.isCrit ? 'crit' : 'normal',
          });
        }
      }
    });

    // 1) 0.15 秒閃白轉場（從必殺影片／技能過場切回九宮格，或發動必殺重擊時觸發）
    if (opts?.fromCutscene || ev.actionType === 'ultimate') {
      setFlashKey((k) => k + 1);
    }

    // 2) Canvas 粒子＋衝擊波爆炸特效（依 7 大屬性自動變色）
    if (newBursts.length > 0) {
      setImpactBursts(newBursts);
    }

    // 3) 九宮格棋盤震動（Screen Shake，以 DOM reflow 重播而不重掛載 Canvas！）＋ 爆炸重擊音效
    if (anyDamageHit) {
      const stageEl = stageContainerRef.current;
      if (stageEl) {
        stageEl.classList.remove('animate-screen-shake', 'animate-screen-shake-heavy');
        void stageEl.offsetWidth;
        stageEl.classList.add(anyHeavyHit ? 'animate-screen-shake-heavy' : 'animate-screen-shake');
      }
      playImpactSfx(ev.actionType === 'ultimate' ? 'ultimate' : anyHeavyHit ? 'crit' : 'hit');
      if (anyStunInflicted) {
        setTimeout(() => playImpactSfx('stun'), 140);
      }
    } else if (anyHealHit) {
      playImpactSfx('heal');
    } else if (ev.isStunSkip) {
      playImpactSfx('stun');
    }

    setUnits((prev) => {
      const copy = { ...prev };
      if (copy[ev.actorBattleId]) {
        copy[ev.actorBattleId] = {
          ...copy[ev.actorBattleId],
          mp: ev.actorMpAfter,
          rage: ev.actorRageAfter,
          defending: Boolean(ev.actorDefendingAfter),
        };
      }
      for (const h of ev.hits) {
        if (copy[h.targetBattleId]) {
          copy[h.targetBattleId] = {
            ...copy[h.targetBattleId],
            hp: h.targetHpAfter,
            rage: h.targetRageAfter,
            stunned:
              h.targetStunnedAfter !== undefined
                ? h.targetStunnedAfter
                : h.killed
                  ? false
                  : copy[h.targetBattleId].stunned,
          };
        }
        if (h.isMiss && h.counterDamage && h.attackerHpAfterCounter !== undefined && copy[ev.actorBattleId]) {
          copy[ev.actorBattleId] = {
            ...copy[ev.actorBattleId],
            hp: h.attackerHpAfterCounter,
          };
        }
      }
      return copy;
    });

    setHitTargets(nextEffects);
    setFloaters(newFloaters);
    setLogs((prev) => [ev.logText, ...prev].slice(0, 14));
  };

  /** 當 MP4 必殺過場影片顯示時自動嘗試帶聲播放（若瀏覽器阻擋自動播音則優雅切靜音播放避免卡住） */
  useEffect(() => {
    const vid = videoRef.current;
    if (!cutscene?.cutsceneVideo || !vid) return;
    vid.currentTime = 0;
    vid.muted = sfxMuted;
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (videoRef.current) {
          videoRef.current.muted = true;
          videoRef.current.play().catch(() => {});
        }
      });
    }
  }, [cutscene?.seq, cutscene?.cutsceneVideo, sfxMuted]);

  /** Effect 1：播放當前事件佇列中的動畫（MP4 初始必殺影片 / 2D 過場切入 -> 0.15s 閃白 -> 0.8s 爆炸受擊） */
  useEffect(() => {
    if (finished || queueIdx >= eventQueue.length) return;

    const ev = eventQueue[queueIdx];
    const hasVideoCutscene = !skipCutscenes && Boolean(ev.cutsceneVideo);
    const has2DCutscene = !skipCutscenes && !hasVideoCutscene && ev.cutsceneTier !== 'none';

    const cutsceneMs = has2DCutscene
      ? ev.cutsceneTier === 'ultimate'
        ? speed2x
          ? 950
          : 1750
        : ev.cutsceneTier === 'skill'
          ? speed2x
            ? 550
            : 950
          : speed2x
            ? 420
            : 750
      : 0;

    // 切回九宮格後的爆炸打擊停留時間（必殺／重擊留足約 0.85 秒讓玩家完整欣賞衝擊波＋粒子＋震動！）
    const stepDelay =
      ev.actionType === 'ultimate'
        ? speed2x
          ? 640
          : 880
        : speed2x
          ? 380
          : 680;

    let hitTimer: ReturnType<typeof setTimeout> | undefined;
    let advanceTimer: ReturnType<typeof setTimeout> | undefined;
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    let resolved = false;

    const triggerImpactAndAdvance = (fromCutscene: boolean) => {
      if (resolved) return;
      resolved = true;
      pendingVideoFinishRef.current = null;
      if (safetyTimer) clearTimeout(safetyTimer);
      setCutscene(null);
      applyEventToState(ev, { fromCutscene });
      advanceTimer = setTimeout(() => setQueueIdx((idx) => idx + 1), stepDelay);
    };

    if (hasVideoCutscene) {
      pendingVideoFinishRef.current = () => triggerImpactAndAdvance(true);
      setCutscene(ev);
      // 安全保險：15 秒後若影片未觸發 ended 事件仍自動切回九宮格，絕不卡關
      safetyTimer = setTimeout(() => triggerImpactAndAdvance(true), 15000);
    } else if (has2DCutscene) {
      setCutscene(ev);
      hitTimer = setTimeout(() => triggerImpactAndAdvance(true), cutsceneMs);
    } else {
      hitTimer = setTimeout(() => triggerImpactAndAdvance(false), 60);
    }

    return () => {
      resolved = true;
      pendingVideoFinishRef.current = null;
      if (hitTimer) clearTimeout(hitTimer);
      if (advanceTimer) clearTimeout(advanceTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
    };
  }, [queueIdx, eventQueue, finished, speed2x, skipCutscenes]);

  /** Effect 2：回合推進器（動畫播畢時決定進入我方手動下指令或敵人／自動 AI 出手） */
  useEffect(() => {
    if (finished || isPlayingEvents) return;

    const delayMs = autoBattle ? (speed2x ? 110 : 220) : 110;
    const turnTimer = setTimeout(() => {
      if (session.finished) {
        finalizeSession(buildBattleReport(session));
        return;
      }

      const actor = peekCurrentActor(session);
      if (!actor) {
        finalizeSession(buildBattleReport(session));
        return;
      }

      setCurrentRound(session.round);

      if (actor.side === 'enemy' || autoBattle || actor.stunnedTurns > 0) {
        setWaitingActorId(null);
        setActiveCmdGroup('attack');
        const evs = stepBattleTurn(session);
        if (evs.length > 0) {
          setEventQueue(evs);
          setQueueIdx(0);
        } else if (session.finished) {
          finalizeSession(buildBattleReport(session));
        }
      } else {
        setActiveActorId(null);
        setActiveBanner(null);
        setHitTargets({});
        setWaitingActorId(actor.battleId);
        setSelectedCommandId('basic');
        setActiveCmdGroup('attack');
        setSelectedCell(pickBestAnchorCell(actor, 'enemy_single', session.allies, session.enemies));
      }
    }, delayMs);

    return () => clearTimeout(turnTimer);
  }, [isPlayingEvents, autoBattle, finished, session, speed2x]);

  /** 正在等待手動操作的我方單位與可用指令清單 */
  const waitingActor = useMemo(() => {
    if (!waitingActorId || finished || isPlayingEvents || autoBattle) return undefined;
    return session.allies.find((a) => a.battleId === waitingActorId && a.hp > 0);
  }, [waitingActorId, finished, isPlayingEvents, autoBattle, session]);

  const manualCommands = useMemo<ManualCommandOption[]>(() => {
    if (!waitingActor) return [];
    return getAvailableCommandsForActor(session, waitingActor);
  }, [waitingActor, session]);

  const selectedCommand = useMemo<ManualCommandOption | undefined>(() => {
    if (manualCommands.length === 0) return undefined;
    return manualCommands.find((c) => c.id === selectedCommandId && c.usable) ?? manualCommands[0];
  }, [manualCommands, selectedCommandId]);

  /** 目前選中招式＋瞄準中心格位所涵蓋的所有九宮格座標集合（空地與有角色格都會同步發光預覽！） */
  const previewCellKeys = useMemo<Set<string>>(() => {
    if (!waitingActor || !selectedCommand) return new Set();
    const anchor =
      selectedCell ?? pickBestAnchorCell(waitingActor, selectedCommand.scope, session.allies, session.enemies);
    const cells = getScopeCells(selectedCommand.scope, anchor.row, anchor.col);
    return new Set(cells.map((c) => `${c.row},${c.col}`));
  }, [waitingActor, selectedCommand, selectedCell, session]);

  /** 預計會被波及到的存活目標 ID 集合 */
  const previewTargetIds = useMemo<Set<string>>(() => {
    if (!waitingActor || !selectedCommand) return new Set();
    const pool =
      selectedCommand.targetSide === 'ally'
        ? session.allies
        : selectedCommand.targetSide === 'self'
          ? [waitingActor]
          : session.enemies;
    const hitSet = new Set<string>();
    for (const u of pool) {
      if (u.hp > 0 && previewCellKeys.has(`${u.row},${u.col}`)) {
        hitSet.add(u.battleId);
      }
    }
    return hitSet;
  }, [waitingActor, selectedCommand, previewCellKeys, session]);

  const executeManualAction = (
    cmd: ManualCommandOption,
    overrideCell?: GridCoord,
    overrideTargetId?: string
  ) => {
    if (!waitingActor || !cmd.usable || finished || isPlayingEvents) return;
    const finalCell =
      overrideCell ?? selectedCell ?? pickBestAnchorCell(waitingActor, cmd.scope, session.allies, session.enemies);

    setWaitingActorId(null);
    setActiveCmdGroup('attack');
    const evs = stepBattleTurn(session, {
      commandId: cmd.id,
      targetBattleId: overrideTargetId,
      targetCell: finalCell,
    });
    if (evs.length > 0) {
      setEventQueue(evs);
      setQueueIdx(0);
    } else if (session.finished) {
      finalizeSession(buildBattleReport(session));
    }
  };

  const handleSelectCommand = (cmd: ManualCommandOption) => {
    if (!waitingActor || !cmd.usable) return;

    // 若點擊已選中的同一招，直接依目前預覽範圍出招！
    if (selectedCommand?.id === cmd.id) {
      executeManualAction(cmd);
      return;
    }

    // 切換到新招式時，自動切到該招覆蓋最多目標的最佳預設格位，讓玩家立即預覽 3×3 範圍！
    setSelectedCommandId(cmd.id);
    setSelectedCell(pickBestAnchorCell(waitingActor, cmd.scope, session.allies, session.enemies));
  };

  const handleCellClick = (
    side: 'ally' | 'enemy',
    row: 0 | 1 | 2,
    col: 0 | 1 | 2,
    unit?: BattleCombatantSnapshot
  ) => {
    if (!waitingActor || !selectedCommand) return;
    const dead = unit ? unit.hp <= 0 : true;

    const sideMatches =
      (selectedCommand.targetSide === 'enemy' && side === 'enemy') ||
      (selectedCommand.targetSide === 'ally' && side === 'ally') ||
      (selectedCommand.targetSide === 'self' && side === 'ally' && unit?.battleId === waitingActor.battleId);

    if (!sideMatches) return;

    const areaMode = isAreaScope(selectedCommand.scope) || selectedCommand.scope === 'enemy_all' || selectedCommand.scope === 'ally_all';
    // 單體招式（含必殺技與普攻）僅能點選存活目標；範圍招式（十字／X字／2×2／橫排／直排）可點選九宮格任一格位（含空地中心）！
    if (!areaMode && dead) return;

    const coord: GridCoord = { row, col };
    setSelectedCell(coord);
    executeManualAction(selectedCommand, coord, !areaMode && unit ? unit.battleId : undefined);
  };

  const handleJumpToEnd = () => {
    const finalReport = finishBattleAutomatically(session);
    const map: Record<string, BattleCombatantSnapshot> = {};
    for (const u of [...session.allies, ...session.enemies]) {
      map[u.battleId] = {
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
        paperDollEquips: u.paperDollEquips ? { ...u.paperDollEquips } : undefined,
        stats: { ...u.stats },
      };
    }
    setUnits(map);
    setEventQueue([]);
    setQueueIdx(0);
    setLogs(finalReport.events.slice(-8).reverse().map((e) => e.logText));
    finalizeSession(finalReport);
  };

  const alliesList = useMemo(() => Object.values(units).filter((u) => u.side === 'ally'), [units]);
  const enemiesList = useMemo(() => Object.values(units).filter((u) => u.side === 'enemy'), [units]);

  const allyPower = useMemo(
    () => session.initialAllies.reduce((sum, u) => sum + calcUnitPower(u.stats), 0),
    [session.initialAllies]
  );
  const enemyPower = useMemo(
    () => session.initialEnemies.reduce((sum, u) => sum + calcUnitPower(u.stats), 0),
    [session.initialEnemies]
  );

  const allyHpRatio = useMemo(() => {
    const cur = alliesList.reduce((s, u) => s + Math.max(0, u.hp), 0);
    const max = alliesList.reduce((s, u) => s + u.maxHp, 0) || 1;
    return Math.round((cur / max) * 100);
  }, [alliesList]);

  const enemyHpRatio = useMemo(() => {
    const cur = enemiesList.reduce((s, u) => s + Math.max(0, u.hp), 0);
    const max = enemiesList.reduce((s, u) => s + u.maxHp, 0) || 1;
    return Math.round((cur / max) * 100);
  }, [enemiesList]);

  /** 單一 2.5D 透視格位渲染（支援九宮格任意格位點擊＋範圍覆蓋發光預覽！） */
  const render25DSlot = (side: 'ally' | 'enemy', row: 0 | 1 | 2, col: 0 | 1 | 2) => {
    const pos = side === 'ally' ? ALLY_25D_POS[row][col] : ENEMY_25D_POS[row][col];
    const unit = (side === 'ally' ? alliesList : enemiesList).find((u) => u.row === row && u.col === col);
    const isCircle = battleStyle === 'circle';
    const cellKey = `${row},${col}`;

    const isTargetSideMatch =
      Boolean(waitingActor) &&
      Boolean(selectedCommand) &&
      ((selectedCommand?.targetSide === 'enemy' && side === 'enemy') ||
        (selectedCommand?.targetSide === 'ally' && side === 'ally') ||
        (selectedCommand?.targetSide === 'self' &&
          side === 'ally' &&
          unit?.battleId === waitingActor?.battleId));

    const isAreaInteractive =
      isTargetSideMatch &&
      Boolean(selectedCommand) &&
      (isAreaScope(selectedCommand!.scope) ||
        selectedCommand!.scope === 'enemy_all' ||
        selectedCommand!.scope === 'ally_all');

    const isCellInPreview = isTargetSideMatch && previewCellKeys.has(cellKey);
    const isAnchorCell =
      isTargetSideMatch &&
      selectedCell?.row === row &&
      selectedCell?.col === col &&
      selectedCommand?.scope !== 'enemy_all' &&
      selectedCommand?.scope !== 'ally_all';

    const isAllyCmd = selectedCommand?.targetSide === 'ally' || selectedCommand?.targetSide === 'self';

    const circlePadClass =
      side === 'ally'
        ? 'border-cyan-400/75 bg-cyan-500/12 shadow-[0_0_18px_rgba(34,211,238,0.4)]'
        : 'border-rose-500/75 bg-rose-500/12 shadow-[0_0_18px_rgba(244,63,94,0.4)]';

    const sandPadClass =
      side === 'ally'
        ? 'border-sky-300/35 bg-blue-950/25'
        : 'border-amber-300/35 bg-red-950/25';

    // 空位：若是範圍招式目標側，可點擊作為中心點並即時亮出九宮格覆蓋範圍！
    if (!unit) {
      return (
        <div
          key={`empty-${side}-${row}-${col}`}
          data-testid={`grid-cell-${side}-${row}-${col}`}
          onClick={() => {
            if (isAreaInteractive) handleCellClick(side, row, col);
          }}
          onMouseEnter={() => {
            if (isAreaInteractive) setSelectedCell({ row, col });
          }}
          style={{
            left: `${pos.x}%`,
            top: `${pos.y}%`,
            zIndex: isCellInPreview ? pos.z + 4 : pos.z,
            transform: `translate(-50%, -50%) scale(${pos.scale})`,
          }}
          className={`absolute transition-all duration-150 ${
            isAreaInteractive ? 'cursor-pointer pointer-events-auto group' : 'pointer-events-none'
          }`}
        >
          <div
            className={`relative w-18 sm:w-26 h-8 sm:h-10 rounded-full border-2 flex items-center justify-center transition ${
              isCellInPreview
                ? isAllyCmd
                  ? 'border-emerald-300 bg-emerald-400/35 shadow-[0_0_22px_rgba(52,211,153,0.9)] opacity-100 scale-110'
                  : 'border-amber-300 bg-rose-500/40 shadow-[0_0_22px_rgba(251,191,36,0.9)] opacity-100 scale-110'
                : isAreaInteractive
                  ? `${isCircle ? circlePadClass : sandPadClass} opacity-70 hover:opacity-100 hover:border-amber-300`
                  : `border-dashed opacity-40 ${isCircle ? circlePadClass : sandPadClass}`
            }`}
          >
            {isAnchorCell && isAreaInteractive && (
              <span className="px-1.5 py-0.2 rounded-full bg-slate-950/90 border border-amber-300 text-[9px] font-black text-amber-200 whitespace-nowrap shadow">
                ✦ 範圍中心
              </span>
            )}
          </div>
        </div>
      );
    }

    const dead = unit.hp <= 0;
    const isActing = activeActorId === unit.battleId;
    const isWaitingTurn = waitingActor?.battleId === unit.battleId;
    const fx = hitTargets[unit.battleId];
    const elem = ELEMENTS[unit.element];
    const hpPct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
    const ragePct = Math.min(100, Math.round(unit.rage));
    const myFloaters = floaters.filter((f) => f.targetBattleId === unit.battleId);
    const myBanner = activeBanner?.actorId === unit.battleId ? activeBanner.text : null;

    const isClickableSlot = isTargetSideMatch && (!dead || isAreaInteractive);
    const isUnitInPreview = !dead && previewTargetIds.has(unit.battleId);

    const animClass = isActing
      ? side === 'ally'
        ? 'animate-lunge-right'
        : 'animate-lunge-left'
      : fx === 'ko'
        ? 'animate-ko'
        : fx === 'hit'
          ? 'animate-hit'
          : fx === 'dodge'
            ? 'animate-dodge'
            : '';

    return (
      <div
        key={unit.battleId}
        data-testid={`grid-cell-${side}-${row}-${col}`}
        onClick={() => {
          if (isClickableSlot) handleCellClick(side, row, col, unit);
        }}
        onMouseEnter={() => {
          if (isClickableSlot) setSelectedCell({ row, col });
        }}
        style={{
          left: `${pos.x}%`,
          top: `${pos.y}%`,
          zIndex: isActing || isWaitingTurn ? 45 : pos.z + 2,
          transform: `translate(-50%, -74%) scale(${pos.scale})`,
        }}
        className={`absolute transition-all duration-300 ${isClickableSlot ? 'cursor-pointer group' : ''}`}
      >
        <div className={`relative flex flex-col items-center ${animClass}`}>
          {/* 2.5D 透視發光底座／範圍鎖定地面光環 */}
          <div
            className={`absolute -bottom-2.5 w-20 sm:w-28 h-6 sm:h-8 rounded-full border-2 transition ${
              isWaitingTurn
                ? 'border-amber-300 bg-amber-400/25 shadow-[0_0_24px_rgba(251,191,36,0.9)] scale-115'
                : isCellInPreview
                  ? isAllyCmd
                    ? 'border-emerald-300 bg-emerald-400/35 shadow-[0_0_24px_rgba(52,211,153,0.95)] scale-115'
                    : 'border-amber-300 bg-rose-500/40 shadow-[0_0_24px_rgba(251,191,36,0.95)] scale-115'
                  : isCircle
                    ? circlePadClass
                    : 'border-amber-200/45 bg-stone-950/55 shadow-[0_6px_14px_rgba(0,0,0,0.65)]'
            } ${isActing ? 'scale-115 brightness-150' : ''}`}
          />

          {/* 輪到該角色手動操作提示（置於腳底底座前方，絕不遮擋後排立繪） */}
          {isWaitingTurn && (
            <div className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 z-40 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] whitespace-nowrap shadow-[0_0_16px_rgba(251,191,36,0.9)] animate-bounce">
              ▲ 輪到行動
            </div>
          )}

          {/* 手動瞄準準心提示（顯示於被覆蓋的存活目標底座前方） */}
          {isClickableSlot && isUnitInPreview && !isWaitingTurn && (
            <div
              className={`pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 z-40 px-2 py-0.5 rounded-full font-black text-[10px] whitespace-nowrap shadow-xl flex items-center gap-1 border ${
                isAllyCmd
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                  : isAnchorCell
                    ? 'bg-rose-600 text-white border-amber-300 animate-pulse'
                    : 'bg-amber-600/95 text-white border-amber-200'
              }`}
            >
              <Crosshair className="w-3 h-3" />
              {isAllyCmd ? (isAnchorCell ? '點擊施放' : '範圍治療') : isAnchorCell ? '點擊攻擊' : '波及範圍'}
            </div>
          )}

          {/* 防禦姿態護盾徽章 */}
          {!dead && unit.defending && (
            <div
              data-testid={`defending-badge-${unit.battleId}`}
              className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 z-40 px-2 py-0.5 rounded-full bg-cyan-500/95 text-slate-950 border border-cyan-100 font-black text-[9px] whitespace-nowrap shadow-[0_0_12px_rgba(34,211,238,0.9)]"
            >
              🛡️ 防禦中
            </div>
          )}

          {/* 司機重擊暈眩狀態：頭頂旋轉金色小星星光環！ */}
          {!dead && unit.stunned && (
            <div
              data-testid={`stun-stars-${unit.battleId}`}
              className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center"
            >
              <div className="relative w-12 h-5">
                <div className="animate-stun-orbit absolute left-1/2 top-0 w-10 h-5 flex items-center justify-between text-sm drop-shadow-[0_0_8px_rgba(250,204,21,0.95)]">
                  <span>⭐</span>
                  <span>✨</span>
                  <span>⭐</span>
                </div>
              </div>
              <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-black text-[9px] shadow">
                暈眩
              </span>
            </div>
          )}

          {/* 傲視天地金色大招橫幅 */}
          {myBanner && (
            <div className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-40 px-3 py-0.5 rounded bg-gradient-to-r from-transparent via-amber-900/95 to-transparent border-y border-amber-300 whitespace-nowrap text-xs font-black text-amber-200 shadow-xl">
              {myBanner}
            </div>
          )}

          {/* 超大彈跳粗體傷害／補血／MISS／格擋／暈眩 飄字 */}
          {myFloaters.map((fl) => (
            <div
              key={fl.id}
              className={`pointer-events-none absolute -top-5 left-1/2 z-50 whitespace-nowrap font-black drop-shadow-[0_4px_10px_rgba(0,0,0,1)] animate-float-dmg ${
                fl.isMega ? 'text-2xl sm:text-4xl tracking-tight' : 'text-base sm:text-2xl'
              } ${fl.color}`}
            >
              {fl.text}
            </div>
          ))}

          {/* 頭頂識別牌 */}
          <div
            className={`relative z-20 flex items-center gap-1 mb-1 px-1.5 py-0.5 rounded-md bg-slate-950/80 border backdrop-blur-[2px] ${
              isWaitingTurn
                ? 'border-amber-300'
                : isUnitInPreview
                  ? isAllyCmd
                    ? 'border-emerald-300'
                    : 'border-rose-400'
                  : 'border-slate-700/70'
            } ${dead ? 'opacity-30' : ''}`}
          >
            {isCircle ? (
              <span
                className={`px-1 rounded-sm text-[9px] font-black border ${elem.bgClass} ${elem.colorClass} ${elem.borderClass}`}
              >
                {elem.shortName}
              </span>
            ) : (
              <span
                className={`px-1.5 py-0.2 rounded-sm text-[9px] font-black border shadow ${
                  side === 'ally'
                    ? 'bg-blue-700 text-amber-100 border-blue-300/70'
                    : 'bg-red-700 text-amber-100 border-amber-300/70'
                }`}
              >
                {unit.name.slice(0, 1)}旗
              </span>
            )}
            <span className="text-[10px] sm:text-xs font-black text-white whitespace-nowrap max-w-[92px] sm:max-w-[125px] truncate">
              {unit.name}
            </span>
          </div>

          {/* 放大版 Q 版紙娃娃立繪（我方即時顯示 5 部位混搭裝備）／怪物立繪 */}
          <div
            className={`relative z-10 transition scale-[0.74] sm:scale-100 origin-bottom ${
              dead
                ? 'opacity-25 grayscale scale-75'
                : isClickableSlot
                  ? 'group-hover:scale-[0.8] sm:group-hover:scale-105'
                  : ''
            }`}
          >
            {side === 'ally' && unit.classId ? (
              <PaperDollAvatar
                classId={unit.classId}
                equips={unit.paperDollEquips}
                element={unit.element}
                size={88}
                className={
                  isActing || isWaitingTurn
                    ? 'ring-3 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.9)]'
                    : isUnitInPreview
                      ? isAllyCmd
                        ? 'ring-3 ring-emerald-300 shadow-[0_0_22px_rgba(52,211,153,0.85)]'
                        : 'ring-3 ring-rose-400 shadow-[0_0_22px_rgba(244,63,94,0.85)]'
                      : 'shadow-[0_10px_22px_rgba(0,0,0,0.72)]'
                }
              />
            ) : (
              <QAvatar
                classId={unit.classId}
                monsterId={unit.monsterId}
                isEnemy={side === 'enemy'}
                isBoss={unit.isBoss}
                isElite={unit.isElite}
                variant="portrait"
                size={unit.isBoss ? 92 : 84}
                className={
                  isActing || isWaitingTurn
                    ? 'ring-3 ring-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.9)]'
                    : isUnitInPreview
                      ? isAllyCmd
                        ? 'ring-3 ring-emerald-300 shadow-[0_0_22px_rgba(52,211,153,0.85)]'
                        : 'ring-3 ring-rose-400 shadow-[0_0_22px_rgba(244,63,94,0.85)]'
                      : 'shadow-[0_10px_22px_rgba(0,0,0,0.72)]'
                }
              />
            )}
          </div>

          {/* 腳下緊湊血條＋怒氣條 */}
          <div className={`relative z-20 w-20 sm:w-24 -mt-1 space-y-0.5 ${dead ? 'opacity-30' : ''}`}>
            <div className="h-2 bg-slate-950/95 rounded-full overflow-hidden border border-slate-600/80 shadow">
              <div
                className={`h-full transition-all duration-300 ${
                  hpPct > 50 ? 'bg-emerald-400' : hpPct > 25 ? 'bg-amber-400' : 'bg-rose-500'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <div className="h-1 bg-slate-950/95 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  ragePct >= 100 ? 'bg-yellow-300 animate-pulse' : 'bg-amber-500'
                }`}
                style={{ width: `${ragePct}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  };

  const cutsceneActor = cutscene ? units[cutscene.actorBattleId] : undefined;
  const resultReport = finishedReport ?? localReport;

  const basicCmd = useMemo(() => manualCommands.find((c) => c.category === 'basic'), [manualCommands]);
  const defendCmd = useMemo(() => manualCommands.find((c) => c.category === 'defend'), [manualCommands]);
  const skillManualCmds = useMemo(
    () => manualCommands.filter((c) => c.category === 'signature' || c.category === 'class_skill'),
    [manualCommands]
  );
  const spellManualCmds = useMemo(
    () => manualCommands.filter((c) => c.category === 'spell'),
    [manualCommands]
  );
  const ultManualCmds = useMemo(
    () => manualCommands.filter((c) => c.category === 'ultimate'),
    [manualCommands]
  );
  const ultIsReady = ultManualCmds.some((c) => c.usable);
  const activeSubCmds =
    activeCmdGroup === 'skill'
      ? skillManualCmds
      : activeCmdGroup === 'spell'
        ? spellManualCmds
        : activeCmdGroup === 'ultimate'
          ? ultManualCmds
          : [];

  return (
    <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950 flex flex-col">
      {/* Top Bar: 2.5D Style Switcher + Auto/Manual Persistent Toggle + Speed/Skip Controls（手機可左右滑動不擠壓戰場） */}
      <div className="shrink-0 px-2 sm:px-5 py-1.5 sm:py-2 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-2 overflow-x-auto game-scroll">
        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-amber-500/40 shrink-0">
          <LayoutTemplate className="w-3.5 h-3.5 text-amber-400 ml-1.5 hidden sm:block" />
          <button
            type="button"
            onClick={() => switchBattleStyle('circle')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
              battleStyle === 'circle' ? 'bg-cyan-500 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            2.5D 圓陣立繪
          </button>
          <button
            type="button"
            onClick={() => switchBattleStyle('aoshitang')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
              battleStyle === 'aoshitang' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            2.5D 傲視天地沙場
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleAutoBattle}
            data-testid="auto-battle-toggle"
            className={`px-3 py-1.5 rounded-lg text-xs font-black border-2 flex items-center gap-1.5 transition cursor-pointer shadow ${
              autoBattle
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.5)]'
                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/70'
            }`}
            title="切換自動／手動戰鬥（狀態會自動延續至下一場戰鬥）"
          >
            {autoBattle ? (
              <>
                <Bot className="w-4 h-4" /> 自動戰鬥：開（點此取消）
              </>
            ) : (
              <>
                <Hand className="w-4 h-4" /> 手動操作（開自動戰鬥）
              </>
            )}
          </button>

          <button
            type="button"
            onClick={toggleSfxMute}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 cursor-pointer ${
              sfxMuted
                ? 'bg-slate-900 text-slate-400 border-slate-700'
                : 'bg-slate-800 text-emerald-300 border-emerald-500/40'
            }`}
            title="切換戰鬥爆炸重擊音效與影片聲音"
          >
            {sfxMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {sfxMuted ? '靜音' : '音效'}
          </button>
          <button
            type="button"
            onClick={() => setSpeed2x((s) => !s)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 cursor-pointer ${
              speed2x
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-800 text-slate-200 border-slate-700'
            }`}
          >
            <FastForward className="w-3.5 h-3.5" /> {speed2x ? '快速' : '正常'}
          </button>
          <button
            type="button"
            onClick={() => setSkipCutscenes((s) => !s)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
              skipCutscenes
                ? 'bg-sky-500/20 text-sky-300 border-sky-400/50'
                : 'bg-slate-800 text-slate-200 border-slate-700'
            }`}
          >
            {skipCutscenes ? '已關閉特效' : '開啟特效'}
          </button>
          {!finished && (
            <button
              type="button"
              onClick={handleJumpToEnd}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" /> 直接結算
            </button>
          )}
        </div>
      </div>

      {/* Main 2.5D Perspective Stage Container（固定視窗、手機高度不足時自動啟用內部捲軸可拖動！） */}
      <div
        ref={stageContainerRef}
        className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden game-scroll flex flex-col justify-between px-2 sm:px-5 py-1.5 sm:py-2"
        style={
          battleStyle === 'circle'
            ? {
                background:
                  'radial-gradient(ellipse at 50% 24%, rgba(130,84,46,0.42), rgba(20,18,28,0.96) 66%), linear-gradient(180deg, #1b1615 0%, #26202a 52%, #11131d 100%)',
              }
            : {
                background:
                  'linear-gradient(180deg, #4b6149 0%, #5c6a4a 17%, #7a6744 29%, #7d6542 66%, #59452b 100%)',
              }
        }
      >
        {battleStyle === 'aoshitang' && (
          <svg
            viewBox="0 0 1200 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute top-0 inset-x-0 w-full h-36 opacity-55"
          >
            <path d="M0 130 Q220 50, 480 110 T960 95 L1200 115 L1200 220 L0 220 Z" fill="#3b4d36" />
            <path d="M0 160 Q320 110, 680 145 T1200 135 L1200 220 L0 220 Z" fill="#6b5838" />
            <rect x="980" y="75" width="220" height="80" fill="#2e2b27" />
            <polygon points="1030,75 1090,38 1150,75" fill="#1f1d1b" />
          </svg>
        )}

        {/* Top Battle Header */}
        <div className="relative z-20 max-w-4xl w-full mx-auto">
          {battleStyle === 'circle' ? (
            <div className="flex items-center justify-center gap-2 sm:gap-4">
              <div className="flex-1 bg-gradient-to-r from-cyan-950/90 to-cyan-700/70 border border-cyan-400/50 rounded-l-full px-3 sm:px-5 py-1 text-right">
                <div className="text-xs sm:text-sm font-black text-cyan-200">{allyPower.toLocaleString()} ⚔</div>
                <div className="text-[10px] text-cyan-100/80">
                  我方小隊（{session.formationName}）・第 {currentRound} 回合
                </div>
              </div>
              <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-full bg-gradient-to-b from-amber-300 via-amber-500 to-orange-700 border-2 border-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.6)] flex items-center justify-center shrink-0">
                <span className="font-black text-xs sm:text-sm text-slate-950">對決</span>
              </div>
              <div className="flex-1 bg-gradient-to-l from-rose-950/90 to-rose-700/70 border border-rose-400/50 rounded-r-full px-3 sm:px-5 py-1 text-left">
                <div className="text-xs sm:text-sm font-black text-rose-200">⚔ {enemyPower.toLocaleString()}</div>
                <div className="text-[10px] text-rose-100/80 truncate">
                  {session.site.name} 第 {session.floor}/{session.site.floors} 層
                </div>
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto flex items-center justify-center">
              <div className="flex-1 min-w-0 h-7 bg-stone-950/85 border-2 border-amber-600/80 rounded-l-full overflow-hidden relative flex items-center justify-end pl-2 pr-3">
                <div
                  className="absolute inset-y-0 right-0 bg-gradient-to-l from-blue-600 to-sky-500 transition-all duration-500"
                  style={{ width: `${allyHpRatio}%` }}
                />
                <span className="relative z-10 text-[10px] sm:text-xs font-black text-white drop-shadow truncate">
                  我方 {allyHpRatio}%（{session.formationName}）
                </span>
              </div>
              <div className="w-11 h-11 sm:w-13 sm:h-13 -mx-2 z-20 rounded-full bg-gradient-to-b from-yellow-300 via-orange-500 to-red-800 border-2 border-amber-200 shadow-[0_0_22px_rgba(249,115,22,0.85)] flex items-center justify-center shrink-0">
                <span className="text-xl sm:text-2xl font-black text-stone-950 drop-shadow">戰</span>
              </div>
              <div className="flex-1 min-w-0 h-7 bg-stone-950/85 border-2 border-amber-600/80 rounded-r-full overflow-hidden relative flex items-center justify-start pl-3 pr-2">
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-700 to-rose-500 transition-all duration-500"
                  style={{ width: `${enemyHpRatio}%` }}
                />
                <span className="relative z-10 text-[10px] sm:text-xs font-black text-white drop-shadow truncate">
                  {session.site.name} {enemyHpRatio}%
                </span>
              </div>
            </div>
          )}
        </div>

        {/* === 真 2.5D 梯形透視戰場舞台 === */}
        <div className="relative flex-1 w-full max-w-6xl mx-auto min-h-[250px] sm:min-h-[365px] my-1 overflow-hidden">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
          >
            <line x1="50" y1="16" x2="50" y2="96" stroke="#fbbf24" strokeWidth="0.3" strokeDasharray="2 2" />
            <line x1="17" y1="22" x2="4" y2="95" stroke="#38bdf8" strokeWidth="0.25" />
            <line x1="83" y1="22" x2="96" y2="95" stroke="#f43f5e" strokeWidth="0.25" />
            <line x1="12" y1="36" x2="88" y2="36" stroke="#ffffff" strokeWidth="0.18" opacity="0.5" />
            <line x1="8" y1="64" x2="92" y2="64" stroke="#ffffff" strokeWidth="0.18" opacity="0.5" />
          </svg>

          {ROWS.map((r) => COLS.map((c) => render25DSlot('ally', r, c)))}
          {ROWS.map((r) => COLS.map((c) => render25DSlot('enemy', r, c)))}

          {/* 即時 Canvas 7 屬性粒子＋衝擊波爆炸特效層（直接繪製於受擊怪物格子中心！） */}
          <BattleImpactCanvas bursts={impactBursts} />
        </div>

        {/* 0.15 秒閃白轉場覆蓋層（完美銜接 MP4 過場切回九宮格瞬間！） */}
        {flashKey > 0 && (
          <div
            key={`flash-${flashKey}`}
            data-testid="impact-white-flash"
            className="pointer-events-none absolute inset-0 z-50 bg-white animate-impact-flash"
          />
        )}

        {/* === 手動指令操作列（含 3×3 迷你範圍圖示與即時命中數預覽） === */}
        <div className="relative z-30 max-w-5xl w-full mx-auto">
          {waitingActor && selectedCommand ? (
            <div
              data-testid="manual-command-dock"
              className="rounded-2xl bg-slate-950/95 border-2 border-amber-400/80 shadow-[0_0_28px_rgba(251,191,36,0.28)] px-3 py-2.5 space-y-2 backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <QAvatar classId={waitingActor.classId} size={36} className="shrink-0 ring-2 ring-amber-400" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-black text-amber-300">
                        【{waitingActor.name}】手動行動回合
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-sky-500/20 border border-sky-400/40 text-[10px] font-bold text-sky-200">
                        MP {Math.round(waitingActor.mp)}/{waitingActor.maxMp}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded border text-[10px] font-black ${
                          waitingActor.rage >= 100
                            ? 'bg-amber-400 text-slate-950 border-yellow-200 animate-pulse'
                            : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                        }`}
                      >
                        怒氣 {Math.round(waitingActor.rage)}/100
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-rose-500/20 border border-rose-400/40 text-[10px] font-black text-rose-200">
                        預計命中 {previewTargetIds.size} 名目標
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 truncate flex items-center gap-1.5 mt-0.5">
                      <ScopeMiniGrid scope={selectedCommand.scope} size="sm" />
                      <span>
                        已選【<span className="text-amber-200 font-bold">{selectedCommand.name}</span>】
                        ({selectedCommand.scopeLabel}) —{' '}
                        {isAreaScope(selectedCommand.scope)
                          ? selectedCommand.targetSide === 'ally'
                            ? '點選我方九宮格任一格定位範圍中心，或按立即出招！'
                            : '點選敵方九宮格任一格（含空地）定位範圍中心，或按立即出招！'
                          : selectedCommand.targetSide === 'ally'
                            ? '點選我方目標隊友，或按立即出招！'
                            : '點選敵方單一目標，或按立即出招！'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => executeManualAction(selectedCommand)}
                  data-testid="manual-execute-btn"
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 hover:brightness-110 text-slate-950 font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-lg cursor-pointer shrink-0"
                >
                  <Zap className="w-4 h-4" /> 立即出招
                </button>
              </div>

              {/* 五大標準戰鬥指令列：攻擊 / 技能 / 法術 / 必殺技（滿怒發動） / 防禦（自動 +50 怒氣） */}
              <div className="grid grid-cols-5 gap-1 sm:gap-1.5">
                {/* 1. 攻擊 */}
                <button
                  type="button"
                  data-testid="cmd-tab-attack"
                  onClick={() => {
                    setActiveCmdGroup('attack');
                    if (basicCmd) {
                      if (selectedCommand.id === basicCmd.id) {
                        executeManualAction(basicCmd);
                      } else {
                        setSelectedCommandId(basicCmd.id);
                        setSelectedCell(pickBestAnchorCell(waitingActor, basicCmd.scope, session.allies, session.enemies));
                      }
                    }
                  }}
                  className={`px-1 sm:px-2 py-1.5 sm:py-2 rounded-xl border text-center transition cursor-pointer flex flex-col items-center justify-center gap-0.5 min-w-0 ${
                    activeCmdGroup === 'attack'
                      ? 'bg-cyan-500/25 border-cyan-300 text-white shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                      : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  <div className="text-[11px] sm:text-sm font-black flex items-center gap-0.5 sm:gap-1">
                    <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-cyan-300 shrink-0" /> 攻擊
                  </div>
                  <div className="text-[8px] sm:text-[9px] text-slate-300 truncate max-w-full">普攻 +25 怒氣</div>
                </button>

                {/* 2. 技能 */}
                <button
                  type="button"
                  data-testid="cmd-tab-skill"
                  disabled={skillManualCmds.length === 0}
                  onClick={() => {
                    setActiveCmdGroup('skill');
                    const first = skillManualCmds.find((c) => c.usable) ?? skillManualCmds[0];
                    if (first && first.usable) {
                      setSelectedCommandId(first.id);
                      setSelectedCell(pickBestAnchorCell(waitingActor, first.scope, session.allies, session.enemies));
                    }
                  }}
                  className={`px-1 sm:px-2 py-1.5 sm:py-2 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 min-w-0 ${
                    skillManualCmds.length === 0
                      ? 'bg-slate-900/50 border-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                      : activeCmdGroup === 'skill'
                        ? 'bg-amber-500/25 border-amber-300 text-white shadow-[0_0_12px_rgba(251,191,36,0.45)] cursor-pointer'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 cursor-pointer'
                  }`}
                >
                  <div className="text-[11px] sm:text-sm font-black flex items-center gap-0.5 sm:gap-1">
                    <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-300 shrink-0" /> 技能
                  </div>
                  <div className="text-[8px] sm:text-[9px] text-slate-300 truncate max-w-full">{skillManualCmds.length} 招職業技</div>
                </button>

                {/* 3. 法術（每人最多 3 招個人已學法術） */}
                <button
                  type="button"
                  data-testid="cmd-tab-spell"
                  disabled={spellManualCmds.length === 0}
                  onClick={() => {
                    setActiveCmdGroup('spell');
                    const first = spellManualCmds.find((c) => c.usable) ?? spellManualCmds[0];
                    if (first && first.usable) {
                      setSelectedCommandId(first.id);
                      setSelectedCell(pickBestAnchorCell(waitingActor, first.scope, session.allies, session.enemies));
                    }
                  }}
                  className={`px-1 sm:px-2 py-1.5 sm:py-2 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 min-w-0 ${
                    spellManualCmds.length === 0
                      ? 'bg-slate-900/50 border-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                      : activeCmdGroup === 'spell'
                        ? 'bg-indigo-500/35 border-indigo-300 text-white shadow-[0_0_12px_rgba(129,140,248,0.5)] cursor-pointer'
                        : 'bg-slate-900 hover:bg-slate-800 border-indigo-500/40 text-indigo-100 cursor-pointer'
                  }`}
                >
                  <div className="text-[11px] sm:text-sm font-black flex items-center gap-0.5 sm:gap-1">
                    <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-indigo-300 shrink-0" /> 法術
                  </div>
                  <div className="text-[8px] sm:text-[9px] text-indigo-200 truncate max-w-full">
                    {spellManualCmds.length > 0 ? `已學 ${spellManualCmds.length} / 3 招` : '尚未學習'}
                  </div>
                </button>

                {/* 4. 必殺技（須怒氣滿 100 才能發動） */}
                <button
                  type="button"
                  data-testid="cmd-tab-ultimate"
                  disabled={!ultIsReady}
                  onClick={() => {
                    if (!ultIsReady) return;
                    setActiveCmdGroup('ultimate');
                    const first = ultManualCmds.find((c) => c.usable);
                    if (first) {
                      setSelectedCommandId(first.id);
                      setSelectedCell(pickBestAnchorCell(waitingActor, first.scope, session.allies, session.enemies));
                    }
                  }}
                  className={`px-1 sm:px-2 py-1.5 sm:py-2 rounded-xl border text-center transition flex flex-col items-center justify-center gap-0.5 min-w-0 ${
                    !ultIsReady
                      ? 'bg-slate-900/60 border-slate-800 text-slate-500 opacity-60 cursor-not-allowed'
                      : activeCmdGroup === 'ultimate'
                        ? 'bg-gradient-to-r from-amber-500 to-orange-600 border-yellow-200 text-slate-950 shadow-[0_0_18px_rgba(251,191,36,0.85)] cursor-pointer'
                        : 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400 text-amber-100 animate-pulse cursor-pointer'
                  }`}
                >
                  <div className="text-[11px] sm:text-sm font-black flex items-center gap-0.5 sm:gap-1">
                    <Flame className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" /> 必殺技
                  </div>
                  <div
                    className={`text-[8px] sm:text-[9px] font-bold truncate max-w-full ${
                      ultIsReady && activeCmdGroup === 'ultimate' ? 'text-slate-950' : ultIsReady ? 'text-yellow-200' : 'text-slate-400'
                    }`}
                  >
                    {ultIsReady ? '🔥 怒氣滿可發動！' : `🔒 怒氣 ${Math.round(waitingActor.rage)}/100`}
                  </div>
                </button>

                {/* 5. 防禦（點擊立即進入防禦姿態：受傷害 -50% ＋ 自動 +50 怒氣！） */}
                <button
                  type="button"
                  data-testid="cmd-tab-defend"
                  onClick={() => {
                    if (defendCmd) {
                      executeManualAction(defendCmd, { row: waitingActor.row, col: waitingActor.col }, waitingActor.battleId);
                    }
                  }}
                  className="px-1 sm:px-2 py-1.5 sm:py-2 rounded-xl border border-emerald-400/70 bg-emerald-950/75 hover:bg-emerald-800/80 text-emerald-100 text-center transition cursor-pointer flex flex-col items-center justify-center gap-0.5 min-w-0 shadow"
                >
                  <div className="text-[11px] sm:text-sm font-black flex items-center gap-0.5 sm:gap-1">
                    <Shield className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-300 shrink-0" /> 防禦
                  </div>
                  <div className="text-[8px] sm:text-[9px] font-bold text-emerald-300 truncate max-w-full">+50怒氣・減傷</div>
                </button>
              </div>

              {/* 子招式選擇抽屜（點選 技能 / 法術 / 必殺技 時展開對應招式與 3×3 範圍預覽） */}
              {activeSubCmds.length > 0 && (
                <div
                  data-testid={`cmd-subdrawer-${activeCmdGroup}`}
                  className="pt-1.5 border-t border-slate-800 flex items-center gap-1.5 overflow-x-auto game-scroll sm:flex-wrap pb-1"
                >
                  {activeSubCmds.map((cmd) => {
                    const isSelected = selectedCommand.id === cmd.id;
                    const isUlt = cmd.category === 'ultimate';
                    const elem = ELEMENTS[cmd.element];
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        disabled={!cmd.usable}
                        onClick={() => handleSelectCommand(cmd)}
                        title={cmd.usable ? cmd.desc : cmd.disabledReason ?? cmd.desc}
                        className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-left transition flex items-center gap-2 ${
                          !cmd.usable
                            ? 'bg-slate-900/50 border-slate-800 text-slate-500 opacity-50 cursor-not-allowed'
                            : isSelected
                              ? isUlt
                                ? 'bg-gradient-to-r from-amber-500 to-orange-600 border-yellow-200 text-slate-950 cursor-pointer shadow-[0_0_14px_rgba(251,191,36,0.75)]'
                                : 'bg-indigo-500/35 border-indigo-300 text-white cursor-pointer shadow-[0_0_10px_rgba(129,140,248,0.5)]'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100 cursor-pointer'
                        }`}
                      >
                        <ScopeMiniGrid scope={cmd.scope} size="sm" inverted={isSelected && isUlt} />
                        <div>
                          <div className="text-[11px] font-black flex items-center gap-1">
                            {isUlt && (cmd.cutsceneVideo ? <Film className="w-3 h-3 shrink-0" /> : <Flame className="w-3 h-3 shrink-0" />)}
                            <span
                              className={`px-1 rounded text-[9px] ${
                                isSelected && isUlt ? 'bg-slate-950/25 text-slate-950' : `${elem.bgClass} ${elem.colorClass}`
                              }`}
                            >
                              {elem.shortName}
                            </span>
                            {cmd.name}
                          </div>
                          <div
                            className={`text-[9px] ${
                              isSelected && isUlt ? 'text-slate-950 font-bold' : 'text-slate-400'
                            }`}
                          >
                            {cmd.scopeLabel} ・{' '}
                            {!cmd.usable
                              ? cmd.disabledReason
                              : cmd.rageCost > 0
                                ? `消耗怒氣 ${cmd.rageCost}`
                                : `MP ${cmd.mpCost}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : battleStyle === 'circle' ? (
            <div className="flex items-center justify-center gap-2 overflow-x-auto pb-0.5">
              {alliesList.map((u) => {
                const hpPct = Math.max(0, Math.round((u.hp / u.maxHp) * 100));
                return (
                  <div
                    key={u.battleId}
                    className={`shrink-0 p-1 rounded-xl border bg-slate-900/90 flex items-center gap-2 ${
                      u.hp <= 0 ? 'opacity-40 grayscale border-slate-700' : 'border-amber-400/60'
                    }`}
                  >
                    <div className="relative">
                      <QAvatar classId={u.classId} size={36} />
                      <span className="absolute -bottom-1 -left-1 px-1 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black">
                        {u.level}
                      </span>
                    </div>
                    <div className="w-16 pr-1">
                      <div className="text-[10px] font-black text-white truncate">{u.name}</div>
                      <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden mt-0.5">
                        <div className="h-full bg-emerald-400" style={{ width: `${hpPct}%` }} />
                      </div>
                      <div className="text-[9px] text-amber-300 font-bold">怒 {Math.round(u.rage)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center text-xs font-black text-amber-100 drop-shadow">
              第 {currentRound} 回合 ・ {session.site.name} 第 {session.floor}/{session.site.floors} 層 ・{' '}
              {autoBattle ? '🤖 自動戰鬥中' : '🎮 手動操作中'}
            </div>
          )}
        </div>
      </div>

      {/* === MP4 初始必殺技專屬動畫 ／ 分層 2D 過場動畫覆蓋層 === */}
      {cutscene && cutsceneActor && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden ${
            cutscene.cutsceneVideo ? 'bg-black' : 'pointer-events-none'
          }`}
        >
          {cutscene.cutsceneVideo ? (
            <div
              data-testid="ultimate-video-overlay"
              className="relative w-full h-full flex items-center justify-center bg-black"
            >
              <video
                ref={videoRef}
                key={cutscene.seq}
                src={cutscene.cutsceneVideo}
                autoPlay
                playsInline
                muted={sfxMuted}
                onEnded={() => pendingVideoFinishRef.current?.()}
                onError={() => pendingVideoFinishRef.current?.()}
                className="w-full h-full object-contain sm:object-cover"
              />

              {/* 頂部必殺技發動徽章 ＋ 右上角跳過按鈕 */}
              <div className="absolute top-4 inset-x-4 flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 text-slate-950 font-black text-xs sm:text-sm tracking-widest shadow-[0_0_24px_rgba(251,191,36,0.85)]">
                  <Film className="w-4 h-4" /> 初始必殺技發動！！
                </div>
                <button
                  type="button"
                  data-testid="skip-ultimate-video-btn"
                  onClick={() => pendingVideoFinishRef.current?.()}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-amber-400/70 text-amber-200 font-black text-xs flex items-center gap-1.5 backdrop-blur-md cursor-pointer shadow-lg"
                >
                  <SkipForward className="w-3.5 h-3.5" /> 跳過動畫
                </button>
              </div>

              {/* 底部電影字幕風格招式名稱與台詞 */}
              <div className="pointer-events-none absolute bottom-5 inset-x-4 flex flex-col items-center text-center">
                <div className="px-5 py-2.5 rounded-2xl bg-slate-950/80 border-2 border-amber-400/80 backdrop-blur-md shadow-[0_0_32px_rgba(0,0,0,0.9)] max-w-2xl">
                  <div className="text-2xl sm:text-4xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 via-amber-400 to-orange-500 drop-shadow-[0_3px_10px_rgba(0,0,0,1)]">
                    {cutscene.actorName} — 【{cutscene.skillName}】！
                  </div>
                  {cutscene.cutsceneText && (
                    <div className="mt-1 text-xs sm:text-base font-bold text-amber-100">
                      {cutscene.cutsceneText}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : cutscene.cutsceneTier === 'ultimate' ? (
            <div className="w-full h-full bg-slate-950/85 bg-speedlines flex flex-col items-center justify-center p-6 animate-ultimate">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500 text-slate-950 font-black text-xs tracking-widest mb-3">
                <Sparkles className="w-4 h-4" /> 職業必殺技發動！！
              </div>
              <div className="relative">
                <div className="absolute -inset-6 rounded-full bg-amber-400/25 blur-2xl" />
                <QAvatar
                  classId={cutsceneActor.classId}
                  monsterId={cutsceneActor.monsterId}
                  isEnemy={cutsceneActor.side === 'enemy'}
                  isBoss={cutsceneActor.isBoss}
                  variant="portrait"
                  size={175}
                  className="relative drop-shadow-[0_0_24px_rgba(251,191,36,0.8)]"
                />
              </div>
              <div className="mt-4 text-3xl sm:text-5xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 via-amber-400 to-orange-500 drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)] text-center">
                {cutscene.skillName}！
              </div>
              {cutscene.cutsceneText && (
                <div className="mt-2 px-4 py-1.5 rounded-lg bg-slate-900/90 border border-amber-400/50 text-amber-100 font-bold text-sm sm:text-base text-center">
                  {cutscene.cutsceneText}
                </div>
              )}
            </div>
          ) : (
            <div className="w-full max-w-2xl px-4 animate-cutin">
              <div
                className={`rounded-2xl border-2 px-5 py-4 shadow-2xl flex items-center gap-4 ${
                  cutscene.cutsceneTier === 'skill'
                    ? 'bg-gradient-to-r from-amber-950/95 via-slate-900/95 to-amber-900/90 border-amber-400'
                    : 'bg-gradient-to-r from-sky-950/95 via-slate-900/95 to-indigo-950/95 border-sky-400'
                }`}
              >
                <QAvatar
                  classId={cutsceneActor.classId}
                  monsterId={cutsceneActor.monsterId}
                  isEnemy={cutsceneActor.side === 'enemy'}
                  isBoss={cutsceneActor.isBoss}
                  variant="portrait"
                  size={88}
                  className="shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                    {cutscene.cutsceneTier === 'skill' ? '職業技能切入！' : '屬性法術詠唱！'}
                  </div>
                  <div className="text-xl sm:text-2xl font-black text-white truncate">
                    {cutscene.actorName} — 【{cutscene.skillName}】
                  </div>
                  {cutscene.cutsceneText && (
                    <div className="text-xs sm:text-sm text-slate-200 mt-0.5">{cutscene.cutsceneText}</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Live Combat Log */}
      <div className="bg-slate-900/95 border-t border-slate-800 px-3 sm:px-6 py-1.5 h-14 overflow-y-auto game-scroll shrink-0 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        <div className="max-w-5xl mx-auto space-y-0.5 text-xs">
          {logs.map((line, i) => (
            <div key={i} className={i === 0 ? 'text-amber-200 font-bold' : 'text-slate-400'}>
              • {line}
            </div>
          ))}
        </div>
      </div>

      {/* Victory / Defeat Result Modal */}
      {finished && resultReport && (
        <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="w-full max-w-lg bg-slate-900 border-2 border-amber-400/50 rounded-2xl shadow-2xl overflow-hidden max-h-[calc(100dvh-20px)] sm:max-h-[90dvh] flex flex-col">
            <div
              className={`px-5 py-4 text-center ${
                resultReport.victory
                  ? 'bg-gradient-to-r from-amber-500/25 via-emerald-500/20 to-amber-500/25'
                  : 'bg-gradient-to-r from-rose-950 via-slate-900 to-rose-950'
              }`}
            >
              <div className="flex items-center justify-center gap-2 text-2xl font-black text-white">
                {resultReport.victory ? (
                  <>
                    <Trophy className="w-7 h-7 text-amber-400" /> 施工驗收勝利！
                  </>
                ) : (
                  <>工地撤退重整</>
                )}
              </div>
              <div className="text-xs text-slate-300 mt-1">
                {resultReport.siteName} 第 {resultReport.floor}/{resultReport.totalFloors} 層 ・ 共歷經{' '}
                {resultReport.roundsPlayed} 回合
              </div>
              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-950/75 border border-slate-700 text-[11px] font-bold text-slate-200">
                下場戰鬥將維持：{autoBattle ? '🤖 自動戰鬥' : '🎮 手動操作'}
              </div>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {resultReport.victory && loot ? (
                <>
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="bg-slate-950 rounded-xl p-3 border border-slate-800">
                      <div className="text-xs text-slate-400">出戰全員獲得經驗</div>
                      <div className="text-lg font-black text-emerald-300">+{loot.expGained.toLocaleString()} EXP</div>
                    </div>
                    <div className="bg-slate-950 rounded-xl p-3 border border-slate-800">
                      <div className="text-xs text-slate-400">工程請款銀幣</div>
                      <div className="text-lg font-black text-amber-300">+{loot.silverGained.toLocaleString()}</div>
                    </div>
                  </div>

                  {loot.learnedSpell && (
                    <div className="p-3 rounded-xl bg-sky-500/15 border border-sky-400/50 text-xs text-sky-200 space-y-1">
                      <div>
                        <span className="font-black text-sky-300">📖 獲得法術書：</span>
                        《{loot.learnedSpell.name}》({ELEMENTS[loot.learnedSpell.element].name}) —{' '}
                        {loot.learnedSpell.effectDesc}
                      </div>
                      <div className="text-[11px] text-amber-200 font-bold">
                        適合學習職業：{loot.learnedSpell.allowedClasses.map((c) => CLASSES[c].name).join('／')}
                        （可至角色頁「[3] 法術與目標」或背包「法術書」讓對應角色學習，學習後法術書即消耗！）
                      </div>
                    </div>
                  )}

                  {loot.newlyUnlockedUltimates.map((msg, i) => (
                    <div key={i} className="p-3 rounded-xl bg-amber-500/20 border border-amber-400 text-xs font-black text-amber-200">
                      🔥 {msg}
                    </div>
                  ))}

                  {loot.newlyUnlockedSkills.map((msg, i) => (
                    <div key={i} className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/60 text-xs font-bold text-emerald-200">
                      🏅 {msg}
                    </div>
                  ))}

                  {loot.equipments.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-300">掉落機電裝備（可至背包查看詳情與穿戴）：</div>
                      {loot.equipments.map((eq) => {
                        const meta = RARITY_META[eq.rarity];
                        return (
                          <div
                            key={eq.uid}
                            className={`p-2.5 rounded-xl border ${meta.bgClass} ${meta.borderClass} flex items-center gap-3`}
                          >
                            <EquipIcon item={eq} size={44} />
                            <div>
                              <div className={`text-sm font-black ${meta.textClass}`}>{eq.name}</div>
                              <div className="text-[11px] text-slate-300">
                                部位：{SLOT_LABELS[eq.slot]} ・ 需求 Lv.{eq.reqLevel} ・ {meta.label}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {bagFullWarning && (
                    <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400 text-xs text-rose-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                      <div>
                        <div className="font-black">背包空間已滿！</div>
                        <div>新掉落裝備已暫存至待領區，請前往背包整理丟棄舊裝備後領取。</div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-sm text-slate-300 text-center py-2 leading-relaxed">
                  這座景點的對手火力太猛了！試著強化機電裝備、調整【九宮格陣型】，或先刷低階景點練等再來挑戰！
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                {resultReport.victory && !isBossFloor && onNextFloor && (
                  <button
                    type="button"
                    onClick={onNextFloor}
                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-sm cursor-pointer"
                  >
                    前進第 {resultReport.floor + 1} 層 →
                  </button>
                )}
                {(!resultReport.victory || isBossFloor) && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="flex-1 py-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" /> 再次挑戰本層
                  </button>
                )}
                {bagFullWarning && (
                  <button
                    type="button"
                    onClick={onOpenBag}
                    className="px-4 py-3 rounded-xl bg-rose-500 text-white font-bold text-sm cursor-pointer"
                  >
                    去清背包
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExit}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm cursor-pointer"
                >
                  返回地圖
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
