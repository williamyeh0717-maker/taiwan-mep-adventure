import React from 'react';
import { getEquipIcon, RARITY_META } from '../data/equipments';
import { EquipmentInstance } from '../types/game';

interface EquipIconProps {
  item: Pick<EquipmentInstance, 'icon' | 'templateId' | 'slot' | 'rarity' | 'enhanceLevel' | 'name'>;
  size?: number;
  showEnhance?: boolean;
  className?: string;
}

export function getEnhanceBadgeColor(level: number): string {
  if (level >= 13) return 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950';
  if (level >= 10) return 'bg-purple-500 text-white';
  if (level >= 6) return 'bg-sky-500 text-slate-950';
  return 'bg-emerald-500 text-slate-950';
}

/** 機電裝備 Q版動畫圖示元件（含稀有度外框與 +1~+15 強化等級徽章） */
export const EquipIcon: React.FC<EquipIconProps> = ({
  item,
  size = 44,
  showEnhance = true,
  className = '',
}) => {
  const src = getEquipIcon(item);
  const meta = RARITY_META[item.rarity];
  const enh = item.enhanceLevel ?? 0;

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative rounded-xl border-2 overflow-hidden shrink-0 bg-[#1a2232] shadow-inner ${meta.borderClass} ${className}`}
      title={enh > 0 ? `${item.name} +${enh}` : item.name}
    >
      <img
        src={src}
        alt={item.name}
        className="w-full h-full object-cover select-none"
        draggable={false}
      />
      {showEnhance && enh > 0 && (
        <span
          className={`absolute bottom-0 right-0 px-1 py-0.2 rounded-tl-md text-[9px] leading-tight font-black shadow ${getEnhanceBadgeColor(
            enh
          )}`}
        >
          +{enh}
        </span>
      )}
    </div>
  );
};
