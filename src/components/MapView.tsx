import React, { useState } from 'react';
import { MapPin, Building2, Crown, Swords, CheckCircle2, Users, Flame, Compass, Lock, Unlock } from 'lucide-react';
import { CLASSES, DISTRICTS, REGION_GROUPS } from '../data/classes';
import { getMonsterById } from '../data/monsters';
import { getDistrictSites, isBirthDistrictCleared, TAICHUNG_SITES } from '../data/taichungSites';
import { ConstructionSite, GameState, RegionGroupId } from '../types/game';
import { QAvatar } from './QAvatar';

interface MapViewProps {
  state: GameState;
  onStartSite: (site: ConstructionSite, startFloor: number) => void;
  onOpenFormation: () => void;
}

export const MapView: React.FC<MapViewProps> = ({ state, onStartSite, onOpenFormation }) => {
  const hero = state.roster.find((u) => u.isHero)!;
  const [selectedRegion, setSelectedRegion] = useState<RegionGroupId>(hero.birthDistrict);

  const homeDistrict = DISTRICTS[hero.birthDistrict];
  const homeSites = getDistrictSites(hero.birthDistrict);
  const homeClearedCount = homeSites.filter((s) => state.clearedSites.includes(s.id)).length;
  const homeCompleted = isBirthDistrictCleared(hero.birthDistrict, state.clearedSites);

  const regionMeta = REGION_GROUPS.find((r) => r.id === selectedRegion) ?? REGION_GROUPS[0];
  const isTaichungDistrict =
    selectedRegion === 'wuri' ||
    selectedRegion === 'qingshui' ||
    selectedRegion === 'fengyuan' ||
    selectedRegion === 'xinshe';
  const districtInfo = isTaichungDistrict ? DISTRICTS[selectedRegion] : null;
  const sites = TAICHUNG_SITES.filter((s) => s.regionGroup === selectedRegion).sort((a, b) => a.order - b.order);

  const isSelectedRegionUnlocked = selectedRegion === hero.birthDistrict || homeCompleted;

  // 預覽本區最終大魔王
  const finalSite = sites[sites.length - 1];
  const finalBoss = finalSite ? getMonsterById(finalSite.bossId) : null;

  return (
    <div className="space-y-4">
      {/* Top Region / District Selector Strip */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <Compass className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm sm:text-base font-black text-white">
              台灣實景地圖・全 {TAICHUNG_SITES.length} 大景點與大魔王
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {homeCompleted ? (
              <span className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-bold inline-flex items-center gap-1">
                <Unlock className="w-3 h-3" /> 出生地已制霸・全區自由通行
              </span>
            ) : (
              <span className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-300 font-bold">
                出生地【{homeDistrict.name}】進度：{homeClearedCount}/{homeSites.length}
              </span>
            )}
            <button
              type="button"
              onClick={onOpenFormation}
              className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" /> 招募／布陣
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {REGION_GROUPS.map((rg) => {
            const active = selectedRegion === rg.id;
            const isHome = hero.birthDistrict === rg.id;
            const unlocked = isHome || homeCompleted;

            return (
              <button
                key={rg.id}
                type="button"
                onClick={() => setSelectedRegion(rg.id)}
                className={`shrink-0 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                  active
                    ? unlocked
                      ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg shadow-amber-500/15'
                      : 'bg-slate-800 text-slate-200 border-rose-400/70'
                    : unlocked
                      ? 'bg-slate-950/80 text-slate-200 border-slate-800 hover:border-amber-500/50'
                      : 'bg-slate-950/50 text-slate-500 border-slate-800/70 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-black flex items-center gap-1">
                  {isHome && <span>★</span>}
                  {!unlocked && <Lock className="w-3 h-3 text-rose-400" />}
                  {rg.label}
                </div>
                <div
                  className={`text-[10px] font-bold ${
                    active && unlocked ? 'text-slate-900' : unlocked ? 'text-amber-300/80' : 'text-slate-500'
                  }`}
                >
                  {unlocked ? rg.lvRange : '未解鎖'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lock Explanation Banner when viewing another class's birth district before finishing own */}
      {!isSelectedRegionUnlocked && (
        <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-400/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-rose-100">
            <Lock className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-black text-rose-200">
                【{regionMeta.label}】尚未開放進入！
                {districtInfo && (
                  <span className="ml-1 text-amber-300">
                    （此區為「{CLASSES[districtInfo.homeClass].name}」專屬出生地）
                  </span>
                )}
              </div>
              <div className="text-xs text-rose-200/85 mt-0.5">
                你目前為「{CLASSES[hero.classId].name}」，必須先將自己出生地【{homeDistrict.name}】全部{' '}
                <strong>{homeSites.length} 座景點</strong>（含最終大魔王）全部通關（目前進度{' '}
                <strong>
                  {homeClearedCount} / {homeSites.length}
                </strong>
                ），才能解鎖其餘 3 個出生地與全台灣遠征地圖！
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedRegion(hero.birthDistrict)}
            className="shrink-0 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
          >
            回到我的出生地【{homeDistrict.name}】
          </button>
        </div>
      )}

      {/* Main Split: Left Illustrated District Scene Map | Right Landmarks & Boss List */}
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* Left: Official Taichung Illustrated Map Showcase */}
        <div className="lg:col-span-6 bg-slate-900/90 border border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3 lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-amber-400 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {districtInfo ? districtInfo.fullName : `${regionMeta.label}（${regionMeta.lvRange}）`}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {districtInfo ? districtInfo.theme : regionMeta.subtitle}
              </div>
            </div>
            {!isSelectedRegionUnlocked && (
              <span className="px-2 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[11px] font-black inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> 僅供預覽
              </span>
            )}
          </div>

          {regionMeta.mapImage ? (
            <div className="relative rounded-xl overflow-hidden border-2 border-amber-500/40 shadow-xl bg-slate-950">
              <img
                src={regionMeta.mapImage}
                alt={regionMeta.label}
                className={`w-full h-auto object-cover block select-none ${!isSelectedRegionUnlocked ? 'opacity-65 grayscale-[30%]' : ''}`}
                draggable={false}
              />
              <div className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-950/85 backdrop-blur-sm border border-amber-400/40 text-[11px] font-bold text-amber-200">
                共 {sites.length} 座實景地標
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-slate-950 via-indigo-950/50 to-amber-950/40 p-6 text-center space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-black">
                <Flame className="w-3.5 h-3.5" /> 全台高階建案遠征區（{regionMeta.lvRange}）
              </div>
              <div className="text-lg font-black text-white">
                {regionMeta.label} — {regionMeta.subtitle}
              </div>
              <p className="text-xs text-slate-300 max-w-md mx-auto">
                制霸自己的台中出生地後即可進軍全台，挑戰超級業主與 Lv.999 終極甲方大帝！
              </p>
            </div>
          )}

          {/* Region Final Boss Spotlight */}
          {finalSite && finalBoss && (
            <div className="p-3 rounded-xl bg-gradient-to-r from-rose-950/70 via-slate-950 to-amber-950/50 border border-amber-500/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <QAvatar isEnemy monsterId={finalBoss.id} isBoss size={58} />
                <div className="min-w-0">
                  <div className="text-[10px] font-black text-amber-300 flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" /> 本區鎮守最終大魔王（{finalSite.name}）
                  </div>
                  <div className="text-sm font-black text-white truncate">{finalBoss.name}</div>
                  <div className="text-[11px] text-rose-300">
                    Lv.{finalBoss.maxLevel} ・ 招牌大招：【{finalBoss.signatureSkillName}】
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={!isSelectedRegionUnlocked}
                onClick={() => onStartSite(finalSite, finalSite.floors)}
                className="shrink-0 px-3 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 disabled:opacity-40 disabled:cursor-not-allowed border border-rose-400/60 text-rose-100 text-xs font-black cursor-pointer"
              >
                {isSelectedRegionUnlocked ? '直挑魔王' : '未解鎖'}
              </button>
            </div>
          )}
        </div>

        {/* Right: Landmarks & Construction Sites List（手機由外層統一捲動避免雙重卡住，桌面維持右側獨立捲軸） */}
        <div className="lg:col-span-6 space-y-2.5 lg:max-h-[74dvh] lg:overflow-y-auto lg:game-scroll pr-0.5 sm:pr-1">
          {sites.map((site) => {
            const boss = getMonsterById(site.bossId);
            const cleared = state.clearedSites.includes(site.id);
            const clears = state.siteClearCounts[site.id] ?? 0;

            return (
              <div
                key={site.id}
                className={`bg-slate-900/90 border rounded-2xl p-3.5 transition ${
                  !isSelectedRegionUnlocked
                    ? 'border-slate-800/70 opacity-75'
                    : site.isDemonSite
                      ? 'border-amber-400/70 bg-gradient-to-r from-slate-900 via-amber-950/20 to-rose-950/25'
                      : cleared
                        ? 'border-emerald-500/40'
                        : 'border-slate-800 hover:border-amber-500/50'
                }`}
              >
                <div className="flex items-start gap-3">
                  <QAvatar isEnemy monsterId={boss.id} isBoss size={54} />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        Lv.{site.minLevel}
                      </span>
                      <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        {site.name}
                      </h3>
                      {site.isDemonSite && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-rose-500 text-white">
                          區域大魔王
                        </span>
                      )}
                      {cleared && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" /> ({clears})
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center gap-1 text-xs text-rose-300 font-bold truncate">
                      <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">
                        {boss.name}（Lv.{boss.maxLevel}）
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">{site.highlightReward}</div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        disabled={!isSelectedRegionUnlocked}
                        onClick={() => onStartSite(site, 1)}
                        className="flex-1 min-w-[120px] py-2 px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-35 disabled:cursor-not-allowed text-slate-950 font-black text-[11px] sm:text-xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {isSelectedRegionUnlocked ? (
                          <>
                            <Swords className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">第 1 層開打（共 {site.floors} 層）</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">需先通關【{homeDistrict.name}】</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!isSelectedRegionUnlocked}
                        onClick={() => onStartSite(site, site.floors)}
                        className="shrink-0 py-2 px-2.5 sm:px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-35 disabled:cursor-not-allowed border border-rose-400/50 text-rose-200 font-bold text-[11px] sm:text-xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" /> 直挑首領
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
