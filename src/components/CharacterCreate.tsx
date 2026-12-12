import React, { useState } from 'react';
import { Sparkles, MapPin, Shield, Zap, Flame, Heart, Cloud, LogOut } from 'lucide-react';
import { CLASS_LIST } from '../data/classes';
import { ELEMENTS, randomElement } from '../data/elements';
import { ClassId, ElementId } from '../types/game';
import { QAvatar } from './QAvatar';

interface CharacterCreateProps {
  onComplete: (name: string, classId: ClassId, element: ElementId) => void;
  onOpenCloudLogin?: () => void;
  cloudUserEmail?: string;
  onLogoutCloud?: () => void;
}

export const CharacterCreate: React.FC<CharacterCreateProps> = ({
  onComplete,
  onOpenCloudLogin,
  cloudUserEmail,
  onLogoutCloud,
}) => {
  const [name, setName] = useState('阿明師傅');
  const [selectedClass, setSelectedClass] = useState<ClassId>('engineer');
  const [rolledElement, setRolledElement] = useState<ElementId | null>(null);

  const chosen = CLASS_LIST.find((c) => c.id === selectedClass)!;

  const handleStart = () => {
    const finalElement = rolledElement ?? randomElement();
    onComplete(name.trim() || '阿明師傅', selectedClass, finalElement);
  };

  const handlePreviewRoll = () => {
    setRolledElement(randomElement());
  };

  return (
    <div className="h-[100dvh] w-full max-w-[100vw] overflow-y-auto overflow-x-hidden game-scroll bg-gradient-to-b from-slate-950 via-slate-900 to-amber-950/30 px-3 sm:px-4 py-4 sm:py-10 flex items-start sm:items-center justify-center">
      <div className="w-full max-w-4xl bg-slate-900/90 border border-amber-500/30 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-500/20 via-slate-900 to-sky-500/20 px-5 py-5 border-b border-slate-800 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-bold mb-2">
            <Sparkles className="w-3.5 h-3.5" /> 台中四大出生地起步 ・ 九宮格策略頁遊 v0.2 雲端版
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
            台灣水電冒險記
          </h1>
          <p className="text-slate-300 text-xs sm:text-sm mt-1">
            從台中建案工地出發，排兵布陣討伐「業主」解鎖必殺技，一路直衝 Lv.999！
          </p>
          {cloudUserEmail ? (
            <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-emerald-500/35 text-xs">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-bold">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                已登入：{cloudUserEmail}
              </span>
              {onLogoutCloud && (
                <button
                  type="button"
                  onClick={onLogoutCloud}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-300 hover:text-rose-200 font-bold cursor-pointer"
                >
                  <LogOut className="w-3 h-3" /> 切換帳號
                </button>
              )}
            </div>
          ) : (
            onOpenCloudLogin && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={onOpenCloudLogin}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-sky-400/40 text-sky-300 text-xs font-bold cursor-pointer transition"
                >
                  <Cloud className="w-3.5 h-3.5" /> 已有雲端帳號？點此登入讀取舊存檔
                </button>
              </div>
            )
          )}
        </div>

        <div className="p-5 sm:p-7 space-y-6">
          {/* Step 1: Name */}
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-bold text-amber-300 uppercase tracking-wider mb-1.5">
                1. 職人名稱
              </label>
              <input
                type="text"
                maxLength={12}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="輸入你的水電職人名號"
                className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none text-white font-bold text-base"
              />
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-400">2. 出生隨機 7 大屬性（鎖定）</div>
                {rolledElement ? (
                  <div className={`text-sm font-black mt-0.5 ${ELEMENTS[rolledElement].colorClass}`}>
                    已抽中：{ELEMENTS[rolledElement].name}
                  </div>
                ) : (
                  <div className="text-xs text-slate-300 mt-0.5">
                    水 / 火 / 風 / 土 / 光 / 暗 / 無（開局自動隨機分配）
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handlePreviewRoll}
                className="shrink-0 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-300 border border-amber-500/30 transition cursor-pointer"
              >
                {rolledElement ? '重抽預覽' : '先抽屬性'}
              </button>
            </div>
          </div>

          {/* Step 2: 4 Classes with Full Q-Version Anime Portraits */}
          <div>
            <div className="text-xs font-bold text-amber-300 uppercase tracking-wider mb-2.5">
              3. 選擇職業與台中出生地（皆從 Lv.1 開始，最高 Lv.999）
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {CLASS_LIST.map((cls) => {
                const active = cls.id === selectedClass;
                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClass(cls.id)}
                    className={`text-left p-3 rounded-2xl border-2 transition flex flex-col items-center text-center cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/15 scale-[1.01]'
                        : 'bg-slate-950/75 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <QAvatar classId={cls.id} variant="portrait" size={112} />
                    <div className="mt-2.5 font-black text-base text-white">{cls.name}</div>
                    <div className="inline-flex items-center gap-1 text-[11px] text-amber-300 font-bold mt-0.5">
                      <MapPin className="w-3 h-3" /> {cls.birthDistrictName}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{cls.roleTitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected class detail box */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 sm:p-5 grid md:grid-cols-5 gap-4 items-center">
            <div className="md:col-span-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-lg font-black text-amber-300">{chosen.name}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  出生地：{chosen.birthDistrictName}
                </span>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">{chosen.description}</p>
              <div className="text-xs text-emerald-300 font-bold bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                職業天賦：{chosen.specialtyText}
              </div>
            </div>

            <div className="md:col-span-2 grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-900 rounded-lg p-2 border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5 text-rose-400" /> 血量
                </span>
                <span className="font-bold text-white">{chosen.base.hp}</span>
              </div>
              <div className="bg-slate-900 rounded-lg p-2 border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 text-orange-400" /> 物攻/魔攻
                </span>
                <span className="font-bold text-white">
                  {chosen.base.patk}/{chosen.base.matk}
                </span>
              </div>
              <div className="bg-slate-900 rounded-lg p-2 border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-sky-400" /> 物防/魔防
                </span>
                <span className="font-bold text-white">
                  {chosen.base.pdef}/{chosen.base.mdef}
                </span>
              </div>
              <div className="bg-slate-900 rounded-lg p-2 border border-slate-800 flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-amber-300" /> 速度/迴避
                </span>
                <span className="font-bold text-emerald-300">
                  {chosen.base.spd} / {chosen.base.eva}%
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStart}
            className="w-full py-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-lg shadow-lg shadow-amber-500/20 active:scale-[0.99] transition cursor-pointer"
          >
            戴上安全帽，出發前往 {chosen.birthDistrictName} 開工！
          </button>
        </div>
      </div>
    </div>
  );
};
