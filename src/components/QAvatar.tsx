import React from 'react';
import { getMonsterById } from '../data/monsters';
import { ClassId } from '../types/game';

interface QAvatarProps {
  classId?: ClassId;
  monsterId?: string;
  isBoss?: boolean;
  isElite?: boolean;
  isEnemy?: boolean;
  variant?: 'avatar' | 'portrait';
  size?: number;
  className?: string;
}

export const CLASS_PORTRAIT_SRC: Record<ClassId, string> = {
  engineer: '/assets/characters/engineer.jpg',
  sales: '/assets/characters/sales.jpg',
  driver: '/assets/characters/driver.jpg',
  assistant: '/assets/characters/assistant.jpg',
};

const CLASS_BORDER_RING: Record<ClassId, string> = {
  engineer: 'border-amber-400/80',
  sales: 'border-sky-400/80',
  driver: 'border-orange-500/85',
  assistant: 'border-purple-400/80',
};

/** 角色與怪物 Q版動畫立繪（我方使用四張正式角色立繪，敵方使用 27 張官方怪物／大魔王 PNG ＋ 6 款業主 Q版立繪） */
export const QAvatar: React.FC<QAvatarProps> = ({
  classId,
  monsterId,
  isBoss,
  isElite,
  isEnemy,
  variant = 'avatar',
  size = 64,
  className = '',
}) => {
  if (isEnemy) {
    const monster = monsterId ? getMonsterById(monsterId) : undefined;
    const src = monster?.icon ?? (isBoss ? '/assets/monsters/boss_owner_ceo.png' : '/assets/monsters/mob_site_director.png');
    const isDemon = Boolean(monster?.isDemonKing);
    const borderClass = isDemon
      ? 'border-amber-300 shadow-amber-500/40'
      : isBoss
        ? 'border-amber-400 shadow-amber-500/30'
        : isElite
          ? 'border-purple-400 shadow-purple-500/25'
          : 'border-rose-500/70';

    return (
      <div
        style={{ width: size, height: variant === 'portrait' ? Math.round(size * 1.1) : size }}
        className={`relative overflow-hidden rounded-xl border-2 bg-[#222c3c] shadow-md shrink-0 ${borderClass} ${className}`}
      >
        <img
          src={src}
          alt={monster?.name ?? (isBoss ? '業主 Boss' : '工地怪物')}
          className={`w-full h-full select-none ${variant === 'portrait' ? 'object-contain' : 'object-cover object-top'}`}
          draggable={false}
        />
      </div>
    );
  }

  const cid = classId ?? 'engineer';
  const src = CLASS_PORTRAIT_SRC[cid];
  const borderClass = CLASS_BORDER_RING[cid];

  if (variant === 'portrait') {
    return (
      <div
        style={{ width: size, height: Math.round(size * 1.18) }}
        className={`relative overflow-hidden rounded-2xl border-2 bg-[#222c3c] shadow-xl shrink-0 ${borderClass} ${className}`}
      >
        <img
          src={src}
          alt={cid}
          className="w-full h-full object-contain object-center select-none"
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative overflow-hidden rounded-xl border-2 bg-[#222c3c] shadow-md shrink-0 ${borderClass} ${className}`}
    >
      <img
        src={src}
        alt={cid}
        className="w-full h-full object-cover object-top select-none"
        draggable={false}
      />
    </div>
  );
};
