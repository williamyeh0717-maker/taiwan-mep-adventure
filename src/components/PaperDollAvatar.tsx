import React, { useEffect, useState } from 'react';
import {
  ELEMENT_AURA_HEX,
  EquippedSlotVisual,
  getCachedPaperDollManifest,
  getTransparentWeaponSprite,
  loadPaperDollManifest,
  mapRarityToVisualTier,
  PaperDollEquips,
  PaperDollManifest,
  PaperDollTier,
  TIER_PALETTES,
  TierPalette,
} from '../data/paperdoll';
import { ClassId, ElementId, EquipSlot } from '../types/game';

interface PaperDollAvatarProps {
  classId: ClassId;
  equips?: PaperDollEquips;
  element?: ElementId;
  size?: number;
  /** 設為 true 可一鍵預覽純空裝素體對照 */
  showNaked?: boolean;
  /** 是否顯示圓角深藍底座與外框 */
  framed?: boolean;
  className?: string;
}

/** 依照每個職業 512×512 素體實測像素座標，精準對齊 12 把實物手持武器的右手握持點 */
const WEAPON_GRIP_ANCHOR: Record<
  ClassId,
  { xPct: number; yPct: number; sizePct: number; rotateDeg: number }
> = {
  driver: { xPct: 26, yPct: 62, sizePct: 30, rotateDeg: -14 },
  engineer: { xPct: 29, yPct: 61, sizePct: 28, rotateDeg: -16 },
  sales: { xPct: 32, yPct: 57, sizePct: 25, rotateDeg: -12 },
  assistant: { xPct: 30, yPct: 56, sizePct: 26, rotateDeg: -12 },
};

const RARITY_RANK: Record<string, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  super_rare: 4,
  epic: 5,
  legendary: 6,
};

/** 6 種稀有度專屬光環配色（普通／優良／精良／稀有／史詩／傳說：圖案固定不位移，依稀有度與屬性展現不同光環流光！） */
const RARITY_AURA_STYLE: Record<
  string,
  {
    slotGlow: string;
    ringColor: string;
    bgRadial: string;
    label: string;
  }
> = {
  common: {
    slotGlow: 'drop-shadow(0 0 2px rgba(226,232,240,0.45))',
    ringColor: 'rgba(226,232,240,0.28)',
    bgRadial: 'rgba(226,232,240,0.12)',
    label: '普通微光',
  },
  uncommon: {
    slotGlow: 'drop-shadow(0 0 5px rgba(34,197,94,0.88))',
    ringColor: 'rgba(52,211,153,0.65)',
    bgRadial: 'rgba(34,197,94,0.24)',
    label: '優良翠綠光環',
  },
  rare: {
    slotGlow: 'drop-shadow(0 0 7px rgba(56,189,248,0.95))',
    ringColor: 'rgba(56,189,248,0.78)',
    bgRadial: 'rgba(56,189,248,0.28)',
    label: '精良水藍流光',
  },
  super_rare: {
    slotGlow: 'drop-shadow(0 0 7px rgba(34,211,238,0.95)) drop-shadow(0 0 11px rgba(250,204,21,0.58))',
    ringColor: 'rgba(34,211,238,0.85)',
    bgRadial: 'rgba(34,211,238,0.32)',
    label: '稀有青金流光',
  },
  epic: {
    slotGlow: 'drop-shadow(0 0 8px rgba(168,85,247,0.98)) drop-shadow(0 0 13px rgba(216,180,254,0.62))',
    ringColor: 'rgba(192,132,252,0.88)',
    bgRadial: 'rgba(168,85,247,0.34)',
    label: '史詩紫電光環',
  },
  legendary: {
    slotGlow: 'drop-shadow(0 0 9px rgba(251,191,36,1)) drop-shadow(0 0 16px rgba(249,115,22,0.85))',
    ringColor: 'rgba(251,191,36,0.95)',
    bgRadial: 'rgba(251,191,36,0.38)',
    label: '傳說金焰光環',
  },
};

function buildSlotFilter(
  visual: EquippedSlotVisual,
  isCyanGold: boolean,
  element: ElementId,
  withElemGlow: boolean,
  isSharedArtPng = false
): string | undefined {
  const parts: string[] = [];
  if (isCyanGold && !isSharedArtPng) {
    parts.push('hue-rotate(-16deg) saturate(1.25) brightness(1.08)');
  }
  const rarityAura = RARITY_AURA_STYLE[visual.rarity] ?? RARITY_AURA_STYLE.common;
  parts.push(rarityAura.slotGlow);

  const enh = visual.enhanceLevel ?? 0;
  const elemHex = ELEMENT_AURA_HEX[element]?.glow ?? 'rgba(251,191,36,0.6)';

  if (withElemGlow && element !== 'neutral') {
    parts.push(`drop-shadow(0 0 ${enh >= 10 ? 9 : 6}px ${elemHex})`);
  } else if (enh >= 12) {
    parts.push('drop-shadow(0 0 8px rgba(251,191,36,0.9))');
  } else if (enh >= 7) {
    parts.push('drop-shadow(0 0 5px rgba(125,211,252,0.75))');
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

/** 腳部 512×512 像素對齊向量防具層（覆蓋 4 位角色赤腳位置） */
function renderFeetSvg(classId: ClassId, p: TierPalette): React.ReactNode {
  const stroke = '#0b101b';
  if (classId === 'driver' || classId === 'engineer') {
    const lx = classId === 'driver' ? 160 : 166;
    const rx = classId === 'driver' ? 290 : 296;
    const ty = classId === 'driver' ? 430 : 436;
    return (
      <g stroke={stroke} strokeWidth="6" strokeLinejoin="round">
        {/* 左鋼頭安全靴 */}
        <path
          d={`M${lx + 30} ${ty} L${lx + 74} ${ty} L${lx + 78} ${ty + 52} Q${lx + 38} ${ty + 62} ${lx - 4} ${ty + 50} Q${lx - 6} ${ty + 30} ${lx + 22} ${ty + 24} Z`}
          fill={p.main}
        />
        <path d={`M${lx - 2} ${ty + 46} Q${lx + 36} ${ty + 58} ${lx + 77} ${ty + 48} L${lx + 77} ${ty + 56} Q${lx + 36} ${ty + 66} ${lx - 4} ${ty + 54} Z`} fill="#1e293b" strokeWidth="4" />
        <path d={`M${lx - 2} ${ty + 40} Q${lx + 12} ${ty + 26} ${lx + 28} ${ty + 36} L${lx + 24} ${ty + 50} Q${lx + 8} ${ty + 50} ${lx - 2} ${ty + 40} Z`} fill={p.light} strokeWidth="4" />
        <rect x={lx + 28} y={ty + 4} width="46" height="12" rx="4" fill={p.accent} strokeWidth="4" />

        {/* 右鋼頭安全靴 */}
        <path
          d={`M${rx} ${ty} L${rx + 42} ${ty} L${rx + 56} ${ty + 32} Q${rx + 66} ${ty + 44} ${rx + 58} ${ty + 56} Q${rx + 28} ${ty + 64} ${rx - 2} ${ty + 54} Z`}
          fill={p.main}
        />
        <path d={`M${rx - 2} ${ty + 48} Q${rx + 28} ${ty + 60} ${rx + 60} ${ty + 50} L${rx + 58} ${ty + 58} Q${rx + 28} ${ty + 68} ${rx - 2} ${ty + 56} Z`} fill="#1e293b" strokeWidth="4" />
        <path d={`M${rx + 30} ${ty + 36} Q${rx + 48} ${ty + 32} ${rx + 58} ${ty + 46} L${rx + 36} ${ty + 54} Z`} fill={p.light} strokeWidth="4" />
        <rect x={rx - 1} y={ty + 4} width="44" height="12" rx="4" fill={p.accent} strokeWidth="4" />
      </g>
    );
  }

  if (classId === 'sales') {
    return (
      <g stroke={stroke} strokeWidth="5.5" strokeLinejoin="round">
        {/* 左商務魔導皮鞋 */}
        <path d="M196 448 L228 448 L228 486 Q200 496 174 486 Q174 470 194 464 Z" fill={p.main} />
        <path d="M174 482 Q200 492 228 484 L228 492 Q200 500 174 489 Z" fill="#0f172a" strokeWidth="3.5" />
        <rect x="196" y="454" width="30" height="8" rx="3" fill={p.accent} strokeWidth="3" />
        {/* 右商務魔導皮鞋 */}
        <path d="M284 448 L316 448 L318 464 Q338 470 338 486 Q312 496 284 486 Z" fill={p.main} />
        <path d="M284 484 Q312 492 338 482 L338 489 Q312 500 284 492 Z" fill="#0f172a" strokeWidth="3.5" />
        <rect x="286" y="454" width="30" height="8" rx="3" fill={p.accent} strokeWidth="3" />
      </g>
    );
  }

  // assistant: 可愛瑪莉珍蝴蝶結魔導短靴
  return (
    <g stroke={stroke} strokeWidth="5.5" strokeLinejoin="round">
      <path d="M222 434 L256 434 L260 474 Q240 484 220 474 Z" fill={p.main} />
      <rect x="223" y="444" width="33" height="9" rx="4" fill={p.accent} strokeWidth="3.5" />
      <circle cx="240" cy="448" r="5" fill={p.light} strokeWidth="2.5" />

      <path d="M278 434 L312 434 L314 474 Q294 484 276 474 Z" fill={p.main} />
      <rect x="278" y="444" width="33" height="9" rx="4" fill={p.accent} strokeWidth="3.5" />
      <circle cx="294" cy="448" r="5" fill={p.light} strokeWidth="2.5" />
    </g>
  );
}

/** 身體 512×512 像素對齊向量防具層（反光背心／胸甲／西裝背心／行政披肩法袍） */
function renderBodySvg(classId: ClassId, p: TierPalette): React.ReactNode {
  const stroke = '#0b101b';
  if (classId === 'driver' || classId === 'engineer') {
    const x1 = classId === 'driver' ? 194 : 202;
    const x2 = classId === 'driver' ? 316 : 308;
    const y1 = classId === 'driver' ? 196 : 200;
    const y2 = classId === 'driver' ? 302 : 296;
    const cx = (x1 + x2) / 2;
    return (
      <g stroke={stroke} strokeWidth="6" strokeLinejoin="round">
        {/* 工地反光防護背心主體（左＋右開襟，保留中線拉鍊與立體感） */}
        <path
          d={`M${x1 + 10} ${y1} L${cx - 18} ${y1 + 12} L${cx - 4} ${y1 + 32} L${cx + 4} ${y1 + 32} L${cx + 18} ${y1 + 12} L${x2 - 10} ${y1} L${x2 + 2} ${y1 + 26} L${x2 - 4} ${y2} L${x1 + 4} ${y2} L${x1 - 2} ${y1 + 26} Z`}
          fill={p.main}
        />
        {/* 雙層高能見度反光條 */}
        <rect x={x1 + 4} y={y2 - 44} width={x2 - x1 - 8} height="13" rx="3" fill={p.light} strokeWidth="3.5" />
        <rect x={x1 + 5} y={y2 - 22} width={x2 - x1 - 10} height="13" rx="3" fill={p.accent} strokeWidth="3.5" />
        {/* 中央拉鍊與徽章核心 */}
        <line x1={cx} y1={y1 + 30} x2={cx} y2={y2} stroke={stroke} strokeWidth="5" />
        <polygon
          points={`${cx},${y1 + 36} ${cx + 12},${y1 + 50} ${cx},${y1 + 64} ${cx - 12},${y1 + 50}`}
          fill={p.isHighTier ? p.light : p.dark}
          strokeWidth="3.5"
        />
        {/* 高階紫／橘金肩甲翼飾 */}
        {p.isHighTier && (
          <>
            <path d={`M${x1 - 16} ${y1 + 4} Q${x1 - 4} ${y1 - 12} ${x1 + 20} ${y1 + 2} L${x1 + 12} ${y1 + 28} L${x1 - 12} ${y1 + 26} Z`} fill={p.light} strokeWidth="4.5" />
            <path d={`M${x2 + 16} ${y1 + 4} Q${x2 + 4} ${y1 - 12} ${x2 - 20} ${y1 + 2} L${x2 - 12} ${y1 + 28} L${x2 + 12} ${y1 + 26} Z`} fill={p.light} strokeWidth="4.5" />
          </>
        )}
      </g>
    );
  }

  if (classId === 'sales') {
    return (
      <g stroke={stroke} strokeWidth="5.5" strokeLinejoin="round">
        {/* 商務精英 V 領背心（中央完美露出藍條紋領帶！） */}
        <path
          d="M214 148 L244 166 L256 220 L268 166 L298 148 L308 178 L300 250 L256 260 L212 250 L204 178 Z"
          fill={p.main}
        />
        {/* V 領翻邊與扣飾 */}
        <path d="M232 156 L256 218 L280 156" fill="none" stroke={p.light} strokeWidth="5" />
        <circle cx="256" cy="230" r="4.5" fill={p.accent} strokeWidth="2.5" />
        <circle cx="256" cy="246" r="4.5" fill={p.accent} strokeWidth="2.5" />
        {/* 胸口口袋巾／高階名牌徽章 */}
        <path d="M274 186 L294 186 L290 198 L274 198 Z" fill={p.accent} strokeWidth="3" />
        {p.isHighTier && (
          <>
            <path d="M198 152 Q212 138 228 150 L218 174 L198 168 Z" fill={p.light} strokeWidth="4" />
            <path d="M314 152 Q300 138 284 150 L294 174 L314 168 Z" fill={p.light} strokeWidth="4" />
          </>
        )}
      </g>
    );
  }

  // assistant: 優雅行政法師披肩斗篷（還原立繪特色金鍊肩披！）
  return (
    <g stroke={stroke} strokeWidth="5.5" strokeLinejoin="round">
      <path
        d="M224 186 Q256 196 288 186 L316 212 Q314 244 294 252 L274 242 L256 220 L238 242 L218 252 Q198 244 196 212 Z"
        fill={p.main}
      />
      {/* 金邊下擺飾條 */}
      <path d="M200 236 Q218 246 238 236" fill="none" stroke={p.accent} strokeWidth="5" strokeLinecap="round" />
      <path d="M274 236 Q294 246 312 236" fill="none" stroke={p.accent} strokeWidth="5" strokeLinecap="round" />
      {/* 胸口雙金扣＋領結寶石 */}
      <path d="M236 206 Q256 218 276 206" fill="none" stroke={p.accent} strokeWidth="4.5" />
      <circle cx="236" cy="206" r="6" fill={p.light} strokeWidth="3" />
      <circle cx="276" cy="206" r="6" fill={p.light} strokeWidth="3" />
      <polygon points="256,214 264,226 256,238 248,226" fill={p.accent} strokeWidth="3" />
    </g>
  );
}

/** 頭部 512×512 像素對齊向量防具層（安全帽／護目鏡／商務冠飾／行政法師帽） */
function renderHeadSvg(classId: ClassId, p: TierPalette): React.ReactNode {
  const stroke = '#0b101b';
  if (classId === 'driver' || classId === 'engineer') {
    const cx = classId === 'driver' ? 250 : 254;
    const by = classId === 'driver' ? 108 : 110;
    return (
      <g stroke={stroke} strokeWidth="6" strokeLinejoin="round">
        {/* 經典 Q 版工地工程安全帽本體 */}
        <path
          d={`M${cx - 76} ${by} C${cx - 76} ${by - 78}, ${cx + 76} ${by - 78}, ${cx + 76} ${by} Z`}
          fill={p.main}
        />
        {/* 中央強化頂脊 */}
        <path
          d={`M${cx - 16} ${by - 62} Q${cx} ${by - 70} ${cx + 16} ${by - 62} L${cx + 20} ${by - 6} L${cx - 20} ${by - 6} Z`}
          fill={p.light}
          strokeWidth="4.5"
        />
        {/* 帽簷 */}
        <path
          d={`M${cx - 88} ${by + 2} Q${cx} ${by - 14} ${cx + 88} ${by + 2} Q${cx} ${by + 16} ${cx - 88} ${by + 2} Z`}
          fill={p.dark}
          strokeWidth="5.5"
        />
        {/* 工務專屬護目鏡（掛在帽簷上）或司機前額金屬徽章 */}
        {classId === 'engineer' ? (
          <g>
            <rect x={cx - 56} y={by - 32} width="48" height="26" rx="10" fill="#bae6fd" strokeWidth="4.5" />
            <rect x={cx + 8} y={by - 32} width="48" height="26" rx="10" fill="#bae6fd" strokeWidth="4.5" />
            <line x1={cx - 8} y1={by - 19} x2={cx + 8} y2={by - 19} stroke={stroke} strokeWidth="5" />
            <line x1={cx - 46} y1={by - 24} x2={cx - 24} y2={by - 14} stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
            <line x1={cx + 18} y1={by - 24} x2={cx + 40} y2={by - 14} stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        ) : (
          <polygon
            points={`${cx},${by - 40} ${cx + 14},${by - 24} ${cx},${by - 10} ${cx - 14},${by - 24}`}
            fill={p.accent}
            strokeWidth="4"
          />
        )}
        {/* 紫裝／橘金傳說羽翼角飾 */}
        {p.isHighTier && (
          <>
            <polygon points={`${cx - 66},${by - 22} ${cx - 98},${by - 56} ${cx - 54},${by - 46}`} fill={p.accent} strokeWidth="4.5" />
            <polygon points={`${cx + 66},${by - 22} ${cx + 98},${by - 56} ${cx + 54},${by - 46}`} fill={p.accent} strokeWidth="4.5" />
          </>
        )}
      </g>
    );
  }

  if (classId === 'sales') {
    return (
      <g stroke={stroke} strokeWidth="5" strokeLinejoin="round">
        {/* 商務精英戰術雷射額冠／偵測護目頭飾 */}
        <path d="M204 72 Q256 36 308 72 L302 84 Q256 62 210 84 Z" fill={p.main} />
        <polygon points="256,34 270,64 256,74 242,64" fill={p.accent} strokeWidth="4" />
        <circle cx="256" cy="58" r="6" fill={p.light} strokeWidth="2.5" />
        {p.isHighTier && (
          <>
            <path d="M212 66 L186 38 L226 52 Z" fill={p.light} strokeWidth="4" />
            <path d="M300 66 L326 38 L286 52 Z" fill={p.light} strokeWidth="4" />
          </>
        )}
      </g>
    );
  }

  // assistant: 可愛行政法師貝雷帽／星光皇冠
  return (
    <g stroke={stroke} strokeWidth="5.5" strokeLinejoin="round">
      <path d="M196 80 C196 34, 316 34, 316 80 Q256 66 196 80 Z" fill={p.main} />
      <path d="M206 76 Q256 64 306 76" fill="none" stroke={p.accent} strokeWidth="7" strokeLinecap="round" />
      <polygon points="256,28 264,46 282,48 268,60 272,76 256,66 240,76 244,60 230,48 248,46" fill={p.accent} strokeWidth="3.5" />
      {p.isHighTier && (
        <ellipse cx="256" cy="24" rx="44" ry="8" fill="none" stroke={p.light} strokeWidth="4.5" />
      )}
    </g>
  );
}

/** 手套 512×512 像素對齊向量防具層（左右雙手對稱包覆） */
function renderGlovesSvg(classId: ClassId, p: TierPalette): React.ReactNode {
  const stroke = '#0b101b';
  const hands: Record<ClassId, { lx: number; ly: number; rx: number; ry: number; r: number }> = {
    driver: { lx: 164, ly: 338, rx: 344, ry: 340, r: 27 },
    engineer: { lx: 176, ly: 330, rx: 336, ry: 334, r: 24 },
    sales: { lx: 194, ly: 298, rx: 318, ry: 298, r: 19 },
    assistant: { lx: 176, ly: 300, rx: 334, ry: 300, r: 20 },
  };
  const h = hands[classId];
  return (
    <g stroke={stroke} strokeWidth="5" strokeLinejoin="round">
      {/* 左手動力護手／手套 */}
      <circle cx={h.lx} cy={h.ly} r={h.r} fill={p.main} />
      <rect x={h.lx - h.r + 3} y={h.ly - h.r - 6} width={h.r * 2 - 6} height="13" rx="5" fill={p.accent} strokeWidth="4" />
      <circle cx={h.lx} cy={h.ly + 2} r={h.r * 0.42} fill={p.light} strokeWidth="3" />

      {/* 右手動力護手／手套 */}
      <circle cx={h.rx} cy={h.ry} r={h.r} fill={p.main} />
      <rect x={h.rx - h.r + 3} y={h.ry - h.r - 6} width={h.r * 2 - 6} height="13" rx="5" fill={p.accent} strokeWidth="4" />
      <circle cx={h.rx} cy={h.ry + 2} r={h.r * 0.42} fill={p.light} strokeWidth="3" />
    </g>
  );
}

/**
 * 《台灣水電冒險記》8 層 512×512 像素對齊紙娃娃元件
 * - Layer 0: 7 大屬性背後動態光環
 * - Layer 1: 空裝素體底圖 base.png
 * - Layer 2~5: 腳部 -> 身體 -> 頭部 -> 手套（各部位獨立混搭；支援 Phase 2 自訂 AI PNG 優先覆蓋！）
 * - Layer 6: 武器層（直接握持 12 把真實手持武器，或自訂 weapon_{tier}.png）
 * - Layer 7: 高階強化 (+7~+15) / 傳說流光粒子層
 */
export const PaperDollAvatar: React.FC<PaperDollAvatarProps> = ({
  classId,
  equips,
  element = 'neutral',
  size = 180,
  showNaked = false,
  framed = true,
  className = '',
}) => {
  const [manifest, setManifest] = useState<PaperDollManifest>(() => getCachedPaperDollManifest());

  useEffect(() => {
    let alive = true;
    loadPaperDollManifest().then((m) => {
      if (alive) setManifest(m);
    });
    return () => {
      alive = false;
    };
  }, []);

  const activeEquips: PaperDollEquips = showNaked ? {} : equips ?? {};
  const classFiles = manifest[classId] ?? [];
  const elemAura = ELEMENT_AURA_HEX[element] ?? ELEMENT_AURA_HEX.neutral;

  const maxEnhance = Math.max(
    0,
    ...Object.values(activeEquips).map((v) => v?.enhanceLevel ?? 0)
  );
  const highestRarity = Object.values(activeEquips).reduce<string>((best, v) => {
    if (!v) return best;
    return (RARITY_RANK[v.rarity] ?? 0) > (RARITY_RANK[best] ?? 0) ? v.rarity : best;
  }, 'common');
  const hasEquippedAny = Object.keys(activeEquips).length > 0;
  const highestRarityAura = RARITY_AURA_STYLE[highestRarity] ?? RARITY_AURA_STYLE.common;
  const hasLegendary = highestRarity === 'legendary';

  const renderArmorLayer = (slot: Exclude<EquipSlot, 'weapon'>, zClass: string) => {
    const visual = activeEquips[slot];
    if (!visual) return null;

    const { tier, isCyanGold } = mapRarityToVisualTier(visual.rarity);
    const palette = TIER_PALETTES[tier];
    const tierPngName = `${slot}_${tier}.png`;
    const defaultPngName = `${slot}_default.png`;
    const resolvedPngName = classFiles.includes(tierPngName)
      ? tierPngName
      : classFiles.includes(defaultPngName)
        ? defaultPngName
        : null;
    const isSharedArtPng = resolvedPngName === defaultPngName;
    const filter = buildSlotFilter(visual, isCyanGold, element, slot === 'gloves', isSharedArtPng);

    if (resolvedPngName) {
      return (
        <img
          key={`png-${slot}-${resolvedPngName}-${visual.rarity}`}
          src={`/assets/paperdoll/${classId}/${resolvedPngName}`}
          alt={`${slot}-${visual.rarity}`}
          draggable={false}
          style={{ filter }}
          className={`pointer-events-none absolute inset-0 w-full h-full object-contain select-none ${zClass}`}
        />
      );
    }

    return (
      <svg
        key={`svg-${slot}-${tier}`}
        viewBox="0 0 512 512"
        style={{ filter }}
        className={`pointer-events-none absolute inset-0 w-full h-full select-none ${zClass}`}
      >
        {slot === 'feet' && renderFeetSvg(classId, palette)}
        {slot === 'body' && renderBodySvg(classId, palette)}
        {slot === 'head' && renderHeadSvg(classId, palette)}
        {slot === 'gloves' && renderGlovesSvg(classId, palette)}
      </svg>
    );
  };

  const renderWeaponLayer = () => {
    const visual = activeEquips.weapon;
    if (!visual) return null;

    const { tier, isCyanGold } = mapRarityToVisualTier(visual.rarity);
    const palette = TIER_PALETTES[tier];
    const customPngName = `weapon_${tier}.png`;
    const hasCustomPng = classFiles.includes(customPngName);

    const glowParts: string[] = [];
    if (isCyanGold) glowParts.push('hue-rotate(-14deg) saturate(1.22)');
    glowParts.push(`drop-shadow(0 0 ${visual.rarity === 'legendary' ? 9 : 6}px ${palette.glow})`);
    if (element !== 'neutral') {
      glowParts.push(`drop-shadow(0 0 4px ${elemAura.glow})`);
    }
    const filter = glowParts.join(' ');

    if (hasCustomPng) {
      return (
        <img
          src={`/assets/paperdoll/${classId}/${customPngName}`}
          alt="weapon"
          draggable={false}
          style={{ filter }}
          className="pointer-events-none absolute inset-0 w-full h-full object-contain select-none z-[60]"
        />
      );
    }

    const grip = WEAPON_GRIP_ANCHOR[classId];
    const spriteSrc = getTransparentWeaponSprite(visual);

    return (
      <img
        src={spriteSrc}
        alt={visual.name ?? 'weapon'}
        draggable={false}
        style={{
          left: `${grip.xPct}%`,
          top: `${grip.yPct}%`,
          width: `${grip.sizePct}%`,
          height: `${grip.sizePct}%`,
          transform: `translate(-50%, -50%) rotate(${grip.rotateDeg}deg)`,
          filter,
        }}
        className="pointer-events-none absolute object-contain select-none z-[60] transition-all duration-200"
      />
    );
  };

  return (
    <div
      style={{ width: size, height: size }}
      data-testid={`paperdoll-${classId}`}
      className={`relative shrink-0 overflow-hidden select-none ${
        framed
          ? 'rounded-2xl border-2 border-[#d4b66a]/80 bg-gradient-to-b from-[#1e2c44] via-[#172133] to-[#0f1726] shadow-xl'
          : ''
      } ${className}`}
    >
      {/* Layer 0: 7 大屬性 ＋ 裝備最高稀有度背後流光光環 */}
      <div
        className="pointer-events-none absolute inset-0 z-0 transition-all duration-300"
        style={{
          background:
            hasEquippedAny && highestRarity !== 'common'
              ? `radial-gradient(circle at 50% 52%, ${highestRarityAura.bgRadial} 0%, ${elemAura.soft} 42%, rgba(15,23,42,0) 74%)`
              : `radial-gradient(circle at 50% 52%, ${elemAura.soft} 0%, rgba(15,23,42,0) 68%)`,
        }}
      />
      {hasEquippedAny && highestRarity !== 'common' && !showNaked && (
        <div
          className="pointer-events-none absolute inset-2 rounded-full z-[5] animate-pulse"
          style={{
            border: `2px solid ${highestRarityAura.ringColor}`,
            boxShadow: `0 0 18px ${highestRarityAura.ringColor}, inset 0 0 14px ${elemAura.soft}`,
            opacity: RARITY_RANK[highestRarity] >= 4 ? 0.78 : 0.52,
          }}
        />
      )}

      {/* Layer 1: 空裝素體底圖 base.png (512×512 鎖死座標) */}
      <img
        src={`/assets/paperdoll/${classId}/base.png`}
        alt={`${classId}-base`}
        draggable={false}
        className="pointer-events-none absolute inset-0 w-full h-full object-contain select-none z-10"
      />

      {/* Layer 2: 腳部防具層 */}
      {renderArmorLayer('feet', 'z-20')}

      {/* Layer 3: 身體防具層 */}
      {renderArmorLayer('body', 'z-30')}

      {/* Layer 4: 頭部防具層 */}
      {renderArmorLayer('head', 'z-40')}

      {/* Layer 5: 手套防具層（疊加 7 屬性微光） */}
      {renderArmorLayer('gloves', 'z-50')}

      {/* Layer 6: 武器層（直接握持 12 把實物手持武器！） */}
      {renderWeaponLayer()}

      {/* Layer 7: 高階強化 (+7~+15) / 傳說金裝閃耀粒子覆蓋層 */}
      {(hasLegendary || maxEnhance >= 7) && !showNaked && (
        <div
          className="pointer-events-none absolute inset-0 z-[70] animate-pulse"
          style={{
            background: hasLegendary
              ? 'radial-gradient(circle at 50% 45%, rgba(251,191,36,0.18), transparent 70%)'
              : 'radial-gradient(circle at 50% 45%, rgba(125,211,252,0.14), transparent 70%)',
          }}
        />
      )}
    </div>
  );
};
