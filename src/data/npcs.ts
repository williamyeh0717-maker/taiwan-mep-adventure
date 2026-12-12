import { NpcTemplate } from '../types/game';

/** 台中四區首批 8 名可招募 NPC 水電同事／學徒 */
export const NPCS: NpcTemplate[] = [
  {
    id: 'NPC-01',
    name: '阿傑學徒',
    classId: 'engineer',
    district: 'wuri',
    recruitMinLevel: 1,
    recruitCost: 0,
    recruitDesc: '新手開局免費加入',
    bio: '剛考上丙級水電證照的熱血學徒，手腳俐落，負責幫你補刀與閃避！',
  },
  {
    id: 'NPC-05',
    name: '豐原阿宏師傅',
    classId: 'driver',
    district: 'fengyuan',
    recruitMinLevel: 5,
    recruitCost: 400,
    recruitDesc: '達 Lv.5 可招募',
    bio: '開了二十年 3.5 噸貨車的老司機，前排肉盾最讓人安心！',
  },
  {
    id: 'NPC-07',
    name: '新社小花助理',
    classId: 'assistant',
    district: 'xinshe',
    recruitMinLevel: 5,
    recruitCost: 400,
    recruitDesc: '達 Lv.5 可招募',
    bio: '超強新手補師！不只會請款補血，還會放光系與暗系魔法。',
  },
  {
    id: 'NPC-03',
    name: '清水話術小雯',
    classId: 'sales',
    district: 'qingshui',
    recruitMinLevel: 8,
    recruitCost: 600,
    recruitDesc: '達 Lv.8 可招募',
    bio: '海線最強業務女王，水火風土元素連擊報價讓怪物無處可逃！',
  },
  {
    id: 'NPC-02',
    name: '烏日快手阿明',
    classId: 'engineer',
    district: 'wuri',
    recruitSiteId: 'site_wuri_01',
    recruitCost: 600,
    recruitDesc: '通關烏日【高鐵台中站】解鎖',
    bio: '烏日工地傳說中的配電神手，高速迴避再動無人能敵。',
  },
  {
    id: 'NPC-04',
    name: '海線王牌阿凱',
    classId: 'sales',
    district: 'qingshui',
    recruitSiteId: 'site_qingshui_02',
    recruitCost: 1200,
    recruitDesc: '通關清水【梧棲觀光漁港】解鎖',
    bio: '專簽大型廠房標案的魔攻爆發專家。',
  },
  {
    id: 'NPC-06',
    name: '吊卡車阿勇哥',
    classId: 'driver',
    district: 'fengyuan',
    recruitSiteId: 'site_fengyuan_04',
    recruitCost: 1500,
    recruitDesc: '通關豐原【廟東夜市】解鎖',
    bio: '吊掛重機具一把罩，破防重錘專剋高防包商！',
  },
  {
    id: 'NPC-08',
    name: '會計雙面莉莉',
    classId: 'assistant',
    district: 'xinshe',
    recruitSiteId: 'site_xinshe_04',
    recruitCost: 1500,
    recruitDesc: '通關新社【青青湖畔】解鎖',
    bio: '光系群補與暗系退件審判兼修的雙面強者。',
  },
];

/** 依主角等級解鎖九宮格可上陣人數 */
export function getMaxPartySize(heroLevel: number): number {
  if (heroLevel >= 50) return 5;
  if (heroLevel >= 25) return 4;
  if (heroLevel >= 10) return 3;
  return 2;
}
