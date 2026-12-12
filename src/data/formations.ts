import { FormationDef } from '../types/game';

export const FORMATIONS: FormationDef[] = [
  {
    id: 'straight_pipe',
    name: '一字直管陣',
    referenceName: '長蛇陣',
    unlockLevel: 1,
    auraDesc: '全隊物理攻擊 +10%',
    specialDesc: '普攻時有 15% 機率貫穿該橫排後方敵人（造成 50% 貫穿傷）',
    patkMult: 1.1,
  },
  {
    id: 'tee_split',
    name: '三通分流陣',
    referenceName: '魚鱗陣',
    unlockLevel: 15,
    auraDesc: '全隊魔法攻擊 +12%',
    specialDesc: '元素法術命中目標時，濺射相鄰敵人 20% 傷害',
    matkMult: 1.12,
  },
  {
    id: 'panel_square',
    name: '方型配電盤陣',
    referenceName: '方圓陣',
    unlockLevel: 30,
    auraDesc: '前排物理／魔法防禦 +18%',
    specialDesc: '前排受到攻擊時，額外回復我方全體 +5 怒氣值',
    frontDefMult: 1.18,
  },
  {
    id: 'high_pressure',
    name: '高壓衝擊陣',
    referenceName: '鋒矢陣',
    unlockLevel: 50,
    auraDesc: '中橫排角色暴擊率 +15%、傷害 +15%',
    specialDesc: '必殺技命中「業主 Boss」時額外增傷 10%',
    midRowDmgMult: 1.15,
    midRowCritBonus: 0.15,
  },
  {
    id: 'circuit_boost',
    name: '迴路加速陣',
    referenceName: '鶴翼陣',
    unlockLevel: 80,
    auraDesc: '全隊速度 +15%、迴避率 +8%',
    specialDesc: '每次成功閃避攻擊後，立即反擊造成 60% 傷害',
    spdMult: 1.15,
    evaBonus: 8,
  },
  {
    id: 'dual_power',
    name: '雙電源備援陣',
    referenceName: '八卦陣',
    unlockLevel: 120,
    auraDesc: '全隊血量 +12%、補血效果 +20%',
    specialDesc: '每 3 回合自動回復我方全隊 10% 魔力並穩固士氣',
    hpMult: 1.12,
    healMult: 1.2,
  },
];

export function getFormationById(id: string): FormationDef {
  return FORMATIONS.find((f) => f.id === id) ?? FORMATIONS[0];
}
