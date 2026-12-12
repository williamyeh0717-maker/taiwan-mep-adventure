import rawClassSkills from './classSkillsRaw.json';
import rawUltimates from './ultimatesRaw.json';
import {
  ClassId,
  ClassSkillDef,
  ElementId,
  SignatureMoveDef,
  SpellDef,
  TargetScope,
  UltimateDef,
} from '../types/game';

interface RawSignatureRow {
  className: string;
  kind: string;
  name: string;
  scope: string;
  mpCost: number;
  hits: number;
  perHitPct: number;
  totalPct: number;
  effectType: string;
  desc: string;
}

interface RawUltimateRow {
  id: string;
  className: string;
  unlockLevel: number;
  name: string;
  scope: string;
  effectType: string;
  element: string;
  rageCost: number;
  hits: number;
  perHitPct: number;
  totalPct: number;
  unlockCond: string;
  cutsceneLine: string;
}

const CLASS_NAME_TO_ID: Record<string, ClassId> = {
  工務: 'engineer',
  業務: 'sales',
  司機: 'driver',
  行政助理: 'assistant',
};

const ELEM_NAME_TO_ID: Record<string, ElementId> = {
  水: 'water',
  火: 'fire',
  風: 'wind',
  土: 'earth',
  光: 'light',
  暗: 'dark',
  無: 'neutral',
};

export function getScopeLabel(scope: TargetScope): string {
  switch (scope) {
    case 'enemy_single':
      return '單體';
    case 'enemy_row':
      return '橫排貫穿';
    case 'enemy_col':
      return '直排橫掃';
    case 'enemy_cross':
      return '十字型';
    case 'enemy_x':
      return 'X字斜角';
    case 'enemy_2x2':
      return '2×2方陣';
    case 'enemy_all':
      return '敵方全體';
    case 'ally_single_low_hp':
      return '我方單體';
    case 'ally_row':
      return '我方橫排';
    case 'ally_col':
      return '我方直排';
    case 'ally_cross':
      return '我方十字';
    case 'ally_all':
      return '我方全體';
    case 'self':
      return '自身';
  }
}

function mapScope(scopeStr: string, isHeal: boolean): TargetScope {
  if (scopeStr.includes('我方全體')) return 'ally_all';
  if (scopeStr.includes('我方十字')) return 'ally_cross';
  if (scopeStr.includes('我方橫排')) return 'ally_row';
  if (scopeStr.includes('我方直排') || scopeStr.includes('我方縱排')) return 'ally_col';
  if (scopeStr.includes('我方')) return 'ally_single_low_hp';
  if (scopeStr.includes('全體')) return 'enemy_all';
  if (scopeStr.includes('X字') || scopeStr.includes('斜角')) return 'enemy_x';
  if (scopeStr.includes('二乘二') || scopeStr.includes('2x2') || scopeStr.includes('2×2')) return 'enemy_2x2';
  if (scopeStr.includes('十字')) return 'enemy_cross';
  if (scopeStr.includes('橫排')) return 'enemy_row';
  if (scopeStr.includes('直排') || scopeStr.includes('縱排')) return 'enemy_col';
  return isHeal ? 'ally_single_low_hp' : 'enemy_single';
}

/** 匯入《角色與技能法術.xlsx》四大職業 8 招招牌主動技能與法術（含元素三連轟擊＝十字型等多元九宮格範圍） */
export const CLASS_SIGNATURE_MOVES: SignatureMoveDef[] = (rawClassSkills as RawSignatureRow[]).map(
  (row, idx) => {
    const classId = CLASS_NAME_TO_ID[row.className] ?? 'engineer';
    const isHeal = row.effectType.includes('治癒') || row.effectType.includes('補血');
    const isPhysical = row.effectType.includes('物理');
    let element: ElementId = 'neutral';
    if (row.effectType.includes('光') || row.name.includes('聖光')) element = 'light';
    else if (row.name.includes('暗影')) element = 'dark';
    else if (row.name.includes('水壓')) element = 'water';
    else if (row.name.includes('感電') || row.name.includes('元素')) element = 'fire';

    const scope = mapScope(row.scope, isHeal);
    return {
      id: `SIG-${classId}-${idx + 1}`,
      classId,
      kind: row.kind === '技能' ? 'skill' : 'spell',
      name: row.name,
      scope,
      scopeLabel: getScopeLabel(scope),
      mpCost: row.mpCost,
      hits: row.hits,
      multiplier: Number((row.totalPct / 100).toFixed(2)),
      isPhysical,
      isHeal,
      element,
      desc: row.desc,
    };
  }
);

/**
 * 匯入全職業 76 招正式必殺技（Lv.50 ~ Lv.950 每 50 級解鎖一招；初始 Lv.1 必殺技維持不變）
 * 依規劃：所有必殺技皆統一維持「單體角色」（enemy_single），須怒氣滿 100 才可發動！
 */
export const MAX_LEARNED_SPELLS = 3;

export const ULTIMATES: UltimateDef[] = (rawUltimates as RawUltimateRow[]).map((row) => {
  const classId = CLASS_NAME_TO_ID[row.className] ?? 'engineer';
  const isHeal = row.effectType.includes('治癒') || row.effectType.includes('補血');
  const isPhysical = row.effectType.includes('物理');
  const elem = ELEM_NAME_TO_ID[row.element] ?? 'neutral';

  let unlockBossName: string | undefined;
  const bossMatch = row.unlockCond.match(/業主：(.+)$/) ?? row.unlockCond.match(/大魔王：(.+)$/);
  if (bossMatch) unlockBossName = bossMatch[1].trim();

  return {
    id: row.id,
    classId,
    unlockLevel: row.unlockLevel,
    name: row.name,
    scope: 'enemy_single',
    scopeLabel: '單體',
    element: elem,
    multiplier: Number((row.totalPct / 100).toFixed(2)),
    isPhysical,
    isHealAlso: isHeal,
    hits: Math.max(1, row.hits),
    unlockBossName,
    unlockCondDesc: row.unlockCond,
    effectDesc: `單體・${row.hits}段${row.effectType}（總倍率 ${row.totalPct}%・${row.element}屬性）`,
    cutsceneLine: `「${row.cutsceneLine}」`,
  };
});

/** 新手 Lv.1~49 初始必殺技（維持不變！怒氣滿 100 發動單體鎖定爆發 ＋ 專屬 MP4 過場動畫！） */
export const STARTER_ULTIMATE_BY_CLASS: Record<ClassId, UltimateDef> = {
  engineer: {
    id: 'ULT-E-01',
    classId: 'engineer',
    unlockLevel: 1,
    name: '情緒減壓閥組',
    scope: 'enemy_single',
    scopeLabel: '單體',
    element: 'water',
    multiplier: 2.0,
    isPhysical: true,
    hits: 1,
    unlockCondDesc: '初始內建（Lv.50 起每 50 級解鎖正式必殺技）',
    effectDesc: '怒氣水柱噴向敵方（200%）',
    cutsceneLine: '「壓力破表了！！情緒減壓閥全開，怒氣水柱噴射！」',
    cutsceneVideo: '/assets/ultimates/ult_engineer_valve.mp4',
  },
  sales: {
    id: 'ULT-S-01',
    classId: 'sales',
    unlockLevel: 1,
    name: '跪地求單',
    scope: 'enemy_single',
    scopeLabel: '單體',
    element: 'neutral',
    multiplier: 2.0,
    isPhysical: false,
    hits: 1,
    unlockCondDesc: '初始內建（Lv.50 起每 50 級解鎖正式必殺技）',
    effectDesc: '額頭撞擊地面發出超強哀求音波（200%）',
    cutsceneLine: '「老闆拜託簽約吧！！（額頭重擊地板——超強哀求音波！）」',
    cutsceneVideo: '/assets/ultimates/ult_sales_kneel.mp4',
  },
  driver: {
    id: 'ULT-D-01',
    classId: 'driver',
    unlockLevel: 1,
    name: '不銹鋼管投擲術',
    scope: 'enemy_single',
    scopeLabel: '單體',
    element: 'earth',
    multiplier: 2.15,
    isPhysical: true,
    hits: 1,
    unlockCondDesc: '初始內建（Lv.50 起每 50 級解鎖正式必殺技）',
    effectDesc: '單體 215% 投擲深重的5吋不銹鋼管丟向敵人（高機率暈眩）',
    cutsceneLine: '「看我的五吋不銹鋼管！接招吧！」',
    cutsceneVideo: '/assets/ultimates/ult_driver_pipe.mp4',
  },
  assistant: {
    id: 'ULT-A-01',
    classId: 'assistant',
    unlockLevel: 1,
    name: '微笑核銷',
    scope: 'enemy_single',
    scopeLabel: '單體',
    element: 'light',
    multiplier: 1.85,
    isPhysical: false,
    isHealAlso: true,
    hits: 1,
    unlockCondDesc: '初始內建（Lv.50 起每 50 級解鎖正式必殺技）',
    effectDesc: '劃出「NG 」與「退件」字眼給予 185%制裁 ＋ 同步治癒我方全隊',
    cutsceneLine: '「不好意思喔（微笑）——這裡 NG、那裡退件！請重送！」',
    cutsceneVideo: '/assets/ultimates/ult_assistant_smile.mp4',
  },
};

/**
 * 28 招七大屬性法術書（全面標註「適合學習職業」與「能力影響明細」，學習後法術書即消耗消失）
 * 依各職業能力定位自動分類：
 * - 工務：配電高壓／管線檢修／機動點刺（含專屬【跳電詛咒】）
 * - 業務：四大元素高魔攻連打爆發
 * - 司機：土系重壓／水壓衝擊／前排輔助
 * - 行政助理：光系治癒／暗系審計退件／團隊支援
 */
export const SPELLS: SpellDef[] = [
  // 水系
  {
    id: 'MAG-W1',
    element: 'water',
    tier: 1,
    tierLabel: '初級',
    name: '高壓水柱術',
    mpCost: 18,
    scope: 'enemy_row',
    multiplier: 1.32,
    allowedClasses: ['engineer', 'sales', 'driver'],
    statImpactDesc: '依【魔法攻擊】132% 對抗敵方【魔防】・水剋火 +30%・命中回 +25 怒氣',
    effectDesc: '橫排貫穿（1×3）132% 水系魔傷',
    cutsceneDesc: 'Q版水管爆射高壓水柱，貫穿整條橫排！',
  },
  {
    id: 'MAG-W2',
    element: 'water',
    tier: 2,
    tierLabel: '中級',
    name: '冷水管冰封',
    mpCost: 36,
    scope: 'enemy_2x2',
    multiplier: 1.48,
    allowedClasses: ['engineer', 'sales'],
    statImpactDesc: '依【魔法攻擊】148% 對抗敵方【魔防】・業務施放可觸發元素法術連打',
    effectDesc: '2×2方陣（4格）148% 水系冰封魔傷',
    cutsceneDesc: '藍色霜管在 2×2 區域瞬間結冰炸裂！',
  },
  {
    id: 'MAG-W3',
    element: 'water',
    tier: 3,
    tierLabel: '高級',
    name: '加壓馬達洪流',
    mpCost: 62,
    scope: 'enemy_cross',
    multiplier: 1.68,
    allowedClasses: ['driver', 'sales'],
    statImpactDesc: '依【魔法攻擊】168% 對抗敵方【魔防】・十字五格重壓水爆・水剋火 +30%',
    effectDesc: '十字型（5格）168% 水系洪流魔傷',
    cutsceneDesc: '巨型加壓馬達轟鳴沖出十字型滔天洪流！',
  },
  {
    id: 'MAG-W4',
    element: 'water',
    tier: 4,
    tierLabel: '終極',
    name: '頂樓水塔潰堤',
    mpCost: 110,
    scope: 'enemy_all',
    multiplier: 2.05,
    allowedClasses: ['sales', 'driver'],
    statImpactDesc: '依【魔法攻擊】205% 淹沒全體（不可閃避）・水剋火 +30%・命中回 +25 怒氣',
    effectDesc: '敵方全體（9格）205% 終極水系魔傷',
    cutsceneDesc: '高空不鏽鋼水塔傾倒，洪水淹沒全場！',
  },

  // 火系
  {
    id: 'MAG-F1',
    element: 'fire',
    tier: 1,
    tierLabel: '初級',
    name: '乙炔焊槍焰',
    mpCost: 18,
    scope: 'enemy_single',
    multiplier: 1.48,
    allowedClasses: ['engineer', 'sales'],
    statImpactDesc: '依【魔法攻擊】148% 單體精準爆發・火剋風 +30%・三通分流陣可觸發濺射',
    effectDesc: '單體（1格）148% 火系精準灼燒',
    cutsceneDesc: '手持乙炔焊槍噴出藍橘烈焰集中炙燒！',
  },
  {
    id: 'MAG-F2',
    element: 'fire',
    tier: 2,
    tierLabel: '中級',
    name: '過載短路爆',
    mpCost: 38,
    scope: 'enemy_cross',
    multiplier: 1.52,
    ignoreDefRatio: 0.15,
    allowedClasses: ['engineer', 'sales'],
    statImpactDesc: '依【魔法攻擊】152% 並【無視敵方 15% 魔防】・火剋風 +30%・十字五格爆燃',
    effectDesc: '十字型（5格）152% 火系爆燃，無視 15% 魔防',
    cutsceneDesc: '配電盤火花四濺，引發十字五格爆燃！',
  },
  {
    id: 'MAG-F3',
    element: 'fire',
    tier: 3,
    tierLabel: '高級',
    name: '高壓變壓器熔毀',
    mpCost: 66,
    scope: 'enemy_2x2',
    multiplier: 1.85,
    allowedClasses: ['sales'],
    statImpactDesc: '【業務專屬】依高【魔法攻擊】185% 爆發・可觸發話術連珠二連擊與三段轟炸',
    effectDesc: '2×2方陣（4格）185% 火系熔毀爆發',
    cutsceneDesc: '變壓器紅熱過載，熔毀指定 2×2 區域！',
  },
  {
    id: 'MAG-F4',
    element: 'fire',
    tier: 4,
    tierLabel: '終極',
    name: '三相紅火大跳電',
    mpCost: 115,
    scope: 'enemy_all',
    multiplier: 2.15,
    allowedClasses: ['sales', 'engineer'],
    statImpactDesc: '依【魔法攻擊】215% 全體高壓電弧（不可閃避）・火剋風 +30%',
    effectDesc: '敵方全體（9格）215% 火系毀滅電弧',
    cutsceneDesc: '全場紅光閃爍，三相熔岩電弧席捲敵陣！',
  },

  // 風系
  {
    id: 'MAG-A1',
    element: 'wind',
    tier: 1,
    tierLabel: '初級',
    name: '強風排氣刃',
    mpCost: 16,
    scope: 'enemy_col',
    multiplier: 1.3,
    allowedClasses: ['engineer', 'sales'],
    statImpactDesc: '依【魔法攻擊】130% 低耗魔快速施放・風剋土 +30%・適合高【速度】搶先清前排',
    effectDesc: '直排橫掃（3×1）130% 風系高速斬擊',
    cutsceneDesc: '抽風機葉片高速旋轉，青色風刃橫掃整列直排！',
  },
  {
    id: 'MAG-A2',
    element: 'wind',
    tier: 2,
    tierLabel: '中級',
    name: '抽風機龍捲',
    mpCost: 36,
    scope: 'enemy_x',
    multiplier: 1.5,
    allowedClasses: ['sales', 'engineer'],
    statImpactDesc: '依【魔法攻擊】150% X字斜角五格斬擊・風剋土 +30%・命中回 +25 怒氣',
    effectDesc: 'X字斜角（5格）150% 風系龍捲魔傷',
    cutsceneDesc: '交叉風管捲起雙股漩渦斜切 X 字五格！',
  },
  {
    id: 'MAG-A3',
    element: 'wind',
    tier: 3,
    tierLabel: '高級',
    name: '冰水主機狂嵐',
    mpCost: 60,
    scope: 'enemy_row',
    multiplier: 1.75,
    allowedClasses: ['sales'],
    statImpactDesc: '【業務專屬】依【魔法攻擊】175% 貫穿橫排三格・高度契合元素法術連打',
    effectDesc: '橫排貫穿（1×3）175% 風系超強狂嵐',
    cutsceneDesc: '屋頂冷卻水塔颳出猛烈暴風直穿橫排！',
  },
  {
    id: 'MAG-A4',
    element: 'wind',
    tier: 4,
    tierLabel: '終極',
    name: '雙颱搶修風暴',
    mpCost: 105,
    scope: 'enemy_all',
    multiplier: 2.0,
    allowedClasses: ['sales', 'engineer'],
    statImpactDesc: '依【魔法攻擊】200% 全場雙颱必中魔傷・風剋土 +30%・暴擊機率吃職業天賦',
    effectDesc: '敵方全體（9格）200% 雙颱風系大招',
    cutsceneDesc: '台灣氣象雲圖切入，雙龍捲橫掃九宮格！',
  },

  // 土系
  {
    id: 'MAG-E1',
    element: 'earth',
    tier: 1,
    tierLabel: '初級',
    name: '水泥灌漿震',
    mpCost: 20,
    scope: 'enemy_2x2',
    multiplier: 1.28,
    allowedClasses: ['driver', 'sales'],
    statImpactDesc: '依【魔法攻擊】128% 2×2 區域震盪・土剋水 +30%・前排司機也能穩打群傷',
    effectDesc: '2×2方陣（4格）128% 土系灌漿震盪',
    cutsceneDesc: '預拌桶傾倒水泥塊砸落指定 2×2 區域！',
  },
  {
    id: 'MAG-E2',
    element: 'earth',
    tier: 2,
    tierLabel: '中級',
    name: '地基鋼筋刺',
    mpCost: 36,
    scope: 'enemy_col',
    multiplier: 1.52,
    allowedClasses: ['driver', 'engineer'],
    statImpactDesc: '依【魔法攻擊】152% 直排穿刺・土剋水 +30%・專門瓦解敵方前排肉盾線',
    effectDesc: '直排橫掃（3×1）152% 土系鋼筋穿刺',
    cutsceneDesc: '地面轟然破開，冒出一整列直排鋼筋刺！',
  },
  {
    id: 'MAG-E3',
    element: 'earth',
    tier: 3,
    tierLabel: '高級',
    name: '打石機大地震',
    mpCost: 64,
    scope: 'enemy_cross',
    multiplier: 1.72,
    allowedClasses: ['driver'],
    statImpactDesc: '【司機專屬】依【魔法攻擊】172% 十字裂震・土剋水 +30%・快速累積怒氣開必殺',
    effectDesc: '十字型（5格）172% 土系十字裂震',
    cutsceneDesc: '電動破碎機猛鑽中心點，十字裂縫震翻敵陣！',
  },
  {
    id: 'MAG-E4',
    element: 'earth',
    tier: 4,
    tierLabel: '終極',
    name: '連續壁崩塌術',
    mpCost: 112,
    scope: 'enemy_all',
    multiplier: 2.1,
    allowedClasses: ['driver', 'sales'],
    statImpactDesc: '依【魔法攻擊】210% 全場碾壓（不可閃避）・土剋水 +30%・巨量群體輸出',
    effectDesc: '敵方全體（9格）210% 土系終極碾壓',
    cutsceneDesc: '巨型連續壁鋼構砸下，掀翻全場砂塵！',
  },

  // 光系
  {
    id: 'MAG-L1',
    element: 'light',
    tier: 1,
    tierLabel: '初級',
    name: '天使工安祈禱',
    mpCost: 20,
    scope: 'ally_single_low_hp',
    multiplier: 1.45,
    isHeal: true,
    allowedClasses: ['assistant', 'sales'],
    statImpactDesc: '依【魔法攻擊】145% ＋【角色等級】補血・吃行政助理「精準請款治癒 +12%」與治療陣加成',
    effectDesc: '我方單體（1格）大幅補血（145%）',
    cutsceneDesc: '頭戴安全帽的天使灑落溫暖金光治癒指定隊友！',
  },
  {
    id: 'MAG-L2',
    element: 'light',
    tier: 2,
    tierLabel: '中級',
    name: 'LED 強光淨化',
    mpCost: 38,
    scope: 'enemy_x',
    multiplier: 1.55,
    allowedClasses: ['assistant', 'engineer'],
    statImpactDesc: '依【魔法攻擊】155% 光系魔傷・光暗互剋 +35%・行政助理施放額外 +15% 光暗天賦增傷',
    effectDesc: 'X字斜角（5格）155% 光系強光淨化',
    cutsceneDesc: '四向探照燈交叉閃盲照射敵方 X 字五格！',
  },
  {
    id: 'MAG-L3',
    element: 'light',
    tier: 3,
    tierLabel: '高級',
    name: '聖光群體驗收',
    mpCost: 62,
    scope: 'ally_cross',
    multiplier: 1.45,
    isHeal: true,
    allowedClasses: ['assistant'],
    statImpactDesc: '【行政助理專屬】依【魔法攻擊】145% 十字五格群療・疊加治療被動與暴擊補血',
    effectDesc: '我方十字（5格）群體補血（145%）',
    cutsceneDesc: '溫暖白金色竣工光柱籠罩我方十字陣型！',
  },
  {
    id: 'MAG-L4',
    element: 'light',
    tier: 4,
    tierLabel: '終極',
    name: '滿分竣工審判光',
    mpCost: 115,
    scope: 'enemy_all',
    multiplier: 2.1,
    allowedClasses: ['assistant', 'sales'],
    statImpactDesc: '依【魔法攻擊】210% 全體審判光（不可閃避）・光暗互剋 +35%・行政助理再享天賦加成',
    effectDesc: '敵方全體（9格）210% 光系審判傷害',
    cutsceneDesc: '璀璨光束自天而降，照耀整座工地！',
  },

  // 暗系
  {
    id: 'MAG-D1',
    element: 'dark',
    tier: 1,
    tierLabel: '初級',
    name: '漏電黑影蝕',
    mpCost: 18,
    scope: 'enemy_single',
    multiplier: 1.46,
    allowedClasses: ['assistant', 'engineer'],
    statImpactDesc: '依【魔法攻擊】146% 單體暗系侵蝕・光暗互剋 +35%・計入行政助理「暗影對帳」解鎖進度',
    effectDesc: '單體（1格）146% 暗系精準蝕傷',
    cutsceneDesc: '黑色電線影蛇竄出纏咬指定目標！',
  },
  {
    id: 'MAG-D2',
    element: 'dark',
    tier: 2,
    tierLabel: '中級',
    name: '跳電詛咒',
    mpCost: 36,
    scope: 'enemy_row',
    multiplier: 1.48,
    allowedClasses: ['engineer'],
    statImpactDesc: '【工務專屬】依【魔法攻擊】148% 貫穿橫排三格・光暗互剋 +35%・高速度工務先手斷電壓制',
    effectDesc: '橫排貫穿（1×3）148% 暗系侵蝕魔傷',
    cutsceneDesc: '畫面瞬間熄燈跳電，紫黑符咒貫穿橫排！',
  },
  {
    id: 'MAG-D3',
    element: 'dark',
    tier: 3,
    tierLabel: '高級',
    name: '暗影退件審計',
    mpCost: 64,
    scope: 'enemy_x',
    multiplier: 1.75,
    allowedClasses: ['assistant'],
    statImpactDesc: '【行政助理專屬】依【魔法攻擊】175% X字轟炸・疊加光暗天賦 +15% 與晨昏文書 +15%',
    effectDesc: 'X字斜角（5格）175% 暗系退件轟炸',
    cutsceneDesc: '滿天黑色退件印章狂砸敵方 X 字斜角！',
  },
  {
    id: 'MAG-D4',
    element: 'dark',
    tier: 4,
    tierLabel: '終極',
    name: '全區大停電終焉',
    mpCost: 115,
    scope: 'enemy_all',
    multiplier: 2.2,
    ignoreDefRatio: 0.25,
    allowedClasses: ['assistant', 'sales'],
    statImpactDesc: '依【魔法攻擊】220% 並【無視敵方 25% 魔防】・全體必中・光暗互剋 +35%',
    effectDesc: '敵方全體（9格）220% 暗系終極魔傷，無視 25% 魔防',
    cutsceneDesc: '全場斷電漆黑，紫黑雷光撕裂夜空！',
  },

  // 無屬性
  {
    id: 'MAG-N1',
    element: 'neutral',
    tier: 1,
    tierLabel: '初級',
    name: '檢驗電筆點刺',
    mpCost: 14,
    scope: 'enemy_row',
    multiplier: 1.25,
    allowedClasses: ['engineer', 'sales', 'driver', 'assistant'],
    statImpactDesc: '【全職業通用】依【魔法攻擊】125% 無屬性穩定輸出・不受屬性減免・低耗魔回 +25 怒氣',
    effectDesc: '橫排貫穿（1×3）125% 無屬性穩傷',
    cutsceneDesc: '發光驗電筆放電貫穿整排敵人要害！',
  },
  {
    id: 'MAG-N2',
    element: 'neutral',
    tier: 2,
    tierLabel: '中級',
    name: '急件提神咖啡',
    mpCost: 32,
    scope: 'ally_col',
    multiplier: 1.0,
    isBuff: true,
    buffType: 'rage_mp',
    allowedClasses: ['assistant', 'driver'],
    statImpactDesc: '回復目標【最大血量 12%】並立即增加【+30 怒氣】・大幅加速隊友施放必殺技',
    effectDesc: '我方直排（3×1）友軍回復 +30 怒氣與回血',
    cutsceneDesc: '替整列隊友遞上冰涼罐裝咖啡，士氣暴漲！',
  },
  {
    id: 'MAG-N3',
    element: 'neutral',
    tier: 3,
    tierLabel: '高級',
    name: '緊急臨時供電',
    mpCost: 55,
    scope: 'ally_all',
    multiplier: 1.0,
    isBuff: true,
    buffType: 'team_spd_atk',
    allowedClasses: ['engineer', 'assistant'],
    statImpactDesc: '全隊回復【最大血量 12%】＋全員【+15 怒氣】・逆轉高難度業主戰必備輔助',
    effectDesc: '我方全體（9格）回復怒氣 +15 與小幅治癒',
    cutsceneDesc: '啟動備用發電機，無色能量環覆蓋全隊！',
  },
  {
    id: 'MAG-N4',
    element: 'neutral',
    tier: 4,
    tierLabel: '終極',
    name: '全能機電總開關',
    mpCost: 100,
    scope: 'enemy_cross',
    multiplier: 2.35,
    cannotMiss: true,
    allowedClasses: ['engineer', 'sales', 'driver', 'assistant'],
    statImpactDesc: '【全職業通用】依【魔法攻擊】235%【絕對必中】十字五格重擊・專剋高閃避怪物',
    effectDesc: '十字型（5格）235% 無屬性必中貫穿重擊',
    cutsceneDesc: '巨型總開關「啪」一聲拉下，十字電漿震撼全場！',
  },
];

/** 各職業創角／招募時預設自帶的初始基礎法術（高階與專屬法術需透過消耗法術書學習！） */
export function getDefaultInnateSpellsForClass(classId: ClassId): string[] {
  switch (classId) {
    case 'engineer':
      return ['MAG-W1'];
    case 'sales':
      return ['MAG-F1', 'MAG-W1'];
    case 'driver':
      return ['MAG-E1'];
    case 'assistant':
      return ['MAG-L1', 'MAG-D1'];
  }
}

/** 24 招四大職業成就目標被動／主動技能（8 招主動技全部配置專屬九宮格戰術範圍） */
export const CLASS_SKILLS: ClassSkillDef[] = [
  { id: 'SK-E1', classId: 'engineer', name: '靈活爬梯', type: 'passive', milestoneKey: 'totalDodges', milestoneTarget: 15, milestoneDesc: '戰鬥中累計成功迴避 15 次攻擊', effectDesc: '永久提升迴避率 +5%、速度 +8%', cutsceneDesc: '身手矯健躍上鷹架！' },
  { id: 'SK-E2', classId: 'engineer', name: '神速剝線', type: 'active', mpCost: 22, multiplier: 1.48, scope: 'enemy_row', milestoneKey: 'wuriClears', milestoneTarget: 3, milestoneDesc: '於烏日區通關任一景點達 3 次', effectDesc: '橫排貫穿（1×3）148% 物理高速斬擊，暴擊率 +20%', cutsceneDesc: '剝線鉗閃過寒光，瞬斬橫排三格要害！' },
  { id: 'SK-E3', classId: 'engineer', name: '雙手並用', type: 'passive', milestoneKey: 'extraTurns', milestoneTarget: 10, milestoneDesc: '累計觸發「重複行動」10 次', effectDesc: '重複行動基礎機率額外 +6%', cutsceneDesc: '雙手同時配線，動作快如殘影！' },
  { id: 'SK-E4', classId: 'engineer', name: '殘影查管', type: 'active', mpCost: 34, multiplier: 1.62, scope: 'enemy_x', milestoneKey: 'flawlessDodgeWins', milestoneTarget: 3, milestoneDesc: '單場閃避 3 次以上並獲勝累計 3 場', effectDesc: 'X字斜角（5格）162% 高速突襲並額外回復 +15 怒氣', cutsceneDesc: '高速殘影交叉穿梭，X字斬擊敵陣！' },
  { id: 'SK-E5', classId: 'engineer', name: '輕裝上陣', type: 'passive', milestoneKey: 'equipsWornCount', milestoneTarget: 4, milestoneDesc: '累計穿戴過 4 件機電裝備', effectDesc: '永久速度 +10%、迴避率 +4%', cutsceneDesc: '輕量化機電配裝達成！' },
  { id: 'SK-E6', classId: 'engineer', name: '極限趕工魂', type: 'passive', milestoneKey: 'bossesDefeated', milestoneTarget: 3, milestoneDesc: '累計擊敗 3 次景點業主／大魔王', effectDesc: '血量低於 40% 時傷害 +20%、迴避 +8%', cutsceneDesc: '趕工魂燃燒！絕不延期交屋！' },

  { id: 'SK-S1', classId: 'sales', name: '話術連珠', type: 'passive', milestoneKey: 'spellMultiHits', milestoneTarget: 8, milestoneDesc: '累計觸發「法術連續打擊」8 次', effectDesc: '連續打擊觸發率 +10%，第 2 段傷害提升至 75%', cutsceneDesc: '連珠炮報價話術啟動！' },
  { id: 'SK-S2', classId: 'sales', name: '屬性簡報', type: 'active', mpCost: 26, multiplier: 1.52, scope: 'enemy_row', milestoneKey: 'elementalSpellsCast', milestoneTarget: 15, milestoneDesc: '累計施放元素法術合計 15 次', effectDesc: '橫排貫穿（1×3）152% 元素魔傷', cutsceneDesc: '投影簡報切入，精準打擊敵方橫排弱點！' },
  { id: 'SK-S3', classId: 'sales', name: '三段報價轟炸', type: 'passive', milestoneKey: 'maxSingleBattleMagDmg', milestoneTarget: 1200, milestoneDesc: '單場戰鬥造成超過 1,200 點累計魔法傷害', effectDesc: '法術連續打擊有 25% 機率追加第 3 段 60% 傷害', cutsceneDesc: '追加第三份追加工程報價單！' },
  { id: 'SK-S4', classId: 'sales', name: '案場情報網', type: 'passive', milestoneKey: 'districtsClearedCount', milestoneTarget: 2, milestoneDesc: '通關至少 2 個不同區域的景點', effectDesc: '永久魔攻 +10%，開場額外獲得 +15 怒氣', cutsceneDesc: '全台中案場情報一手掌握！' },
  { id: 'SK-S5', classId: 'sales', name: '元素魔力溢流', type: 'active', mpCost: 38, multiplier: 1.8, scope: 'enemy_2x2', milestoneKey: 'learnedSpellsCount', milestoneTarget: 4, milestoneDesc: '收集或領悟至少 4 種法術', effectDesc: '2×2方陣（4格）180% 無視 20% 魔防元素爆裂', cutsceneDesc: '元素魔力過載溢流，2×2 區域全面爆發！' },
  { id: 'SK-S6', classId: 'sales', name: '簽約必殺談判', type: 'passive', milestoneKey: 'procurementKills', milestoneTarget: 5, milestoneDesc: '累計擊敗 5 隻現場管理／採購怪', effectDesc: '對業主與大魔王魔法傷害永久 +12%', cutsceneDesc: '完美談判，強勢拿下標案！' },

  { id: 'SK-D1', classId: 'driver', name: '老司機鐵壁', type: 'passive', milestoneKey: 'totalDamageTaken', milestoneTarget: 2500, milestoneDesc: '累計承受超過 2,500 點總傷害', effectDesc: '永久血量 +10%、物理防禦 +12%', cutsceneDesc: '老司機穩如泰山！' },
  { id: 'SK-D2', classId: 'driver', name: '滿載鐵頭功', type: 'active', mpCost: 20, multiplier: 1.58, scope: 'enemy_row', milestoneKey: 'fengyuanClears', milestoneTarget: 3, milestoneDesc: '於豐原區通關任一景點達 3 次', effectDesc: '橫排貫穿（1×3）158% 重型物理衝撞', cutsceneDesc: '貨車滿載加速直線衝撞貫穿敵排！' },
  { id: 'SK-D3', classId: 'driver', name: '穩如貨車底盤', type: 'passive', milestoneKey: 'frontRowWins', milestoneTarget: 10, milestoneDesc: '站於前排贏得 10 場戰鬥', effectDesc: '永久減傷 12%', cutsceneDesc: '底盤加固，紋風不動！' },
  { id: 'SK-D4', classId: 'driver', name: '重裝超載搬運', type: 'passive', milestoneKey: 'equipsWornCount', milestoneTarget: 6, milestoneDesc: '累計穿戴或更換過 6 件機電裝備', effectDesc: '將自身 12% 物理防禦轉化為額外物理攻擊', cutsceneDesc: '重型機具扛上肩，攻防一體！' },
  { id: 'SK-D5', classId: 'driver', name: '鳴笛援護', type: 'active', mpCost: 26, multiplier: 1.48, scope: 'enemy_col', milestoneKey: 'noAllyDeathWins', milestoneTarget: 5, milestoneDesc: '保護全隊無人陣亡通關累計 5 場', effectDesc: '直排橫掃（3×1）148% 壓制重擊並自我回血', cutsceneDesc: '貨車雙音喇叭全開，氣勢橫掃整列直排！' },
  { id: 'SK-D6', classId: 'driver', name: '怒火引擎增壓', type: 'passive', milestoneKey: 'ultimatesCast', milestoneTarget: 5, milestoneDesc: '累計施放必殺技 5 次', effectDesc: '受擊額外 +5 怒氣，必殺技暴擊率 +15%', cutsceneDesc: '渦輪增壓全開，怒火直衝紅線！' },

  { id: 'SK-A1', classId: 'assistant', name: '精準請款治癒', type: 'passive', milestoneKey: 'totalHealed', milestoneTarget: 1500, milestoneDesc: '累計為隊友回復超過 1,500 點血量', effectDesc: '治療效果永久 +12%', cutsceneDesc: '請款單準時入帳，全隊士氣大振！' },
  { id: 'SK-A2', classId: 'assistant', name: '晨昏雙面文書', type: 'passive', milestoneKey: 'lightDarkSpellsCast', milestoneTarget: 12, milestoneDesc: '累計施放光系／暗系法術達 12 次', effectDesc: '光系與暗系法術額外增傷 +15%', cutsceneDesc: '白天溫柔對帳，夜晚暗影退單！' },
  { id: 'SK-A3', classId: 'assistant', name: '緊急加急核銷', type: 'active', mpCost: 28, multiplier: 1.55, scope: 'ally_row', milestoneKey: 'xinsheClears', milestoneTarget: 3, milestoneDesc: '於新社區通關任一景點達 3 次', effectDesc: '我方橫排（1×3）隊友緊急大幅補血（155%）', cutsceneDesc: '蓋下紅色急件章，我方橫排瞬間補滿！' },
  { id: 'SK-A4', classId: 'assistant', name: '暗影對帳減壓', type: 'active', mpCost: 30, multiplier: 1.5, scope: 'enemy_cross', milestoneKey: 'darkSpellKills', milestoneTarget: 6, milestoneDesc: '使用暗系法術累計擊敗 6 隻怪物', effectDesc: '十字型（5格）150% 暗系帳本魔傷', cutsceneDesc: '發票抬頭錯誤！暗影帳本以十字陣轟炸敵軍！' },
  { id: 'SK-A5', classId: 'assistant', name: '完美備檔魔力', type: 'passive', milestoneKey: 'totalMpSpent', milestoneTarget: 400, milestoneDesc: '累計魔力消耗達 400 點', effectDesc: '每回合開始自動回復 8% 最大魔力', cutsceneDesc: '雲端備份完成，魔力源源不絕！' },
  { id: 'SK-A6', classId: 'assistant', name: '全公司守護者', type: 'passive', milestoneKey: 'noAllyDeathWins', milestoneTarget: 8, milestoneDesc: '無陣亡通關累計 8 場', effectDesc: '全隊治療量再 +10%、自身魔防 +12%', cutsceneDesc: '有我在，公司一個都不能倒！' },
];

export function getSignatureMovesForClass(classId: ClassId): SignatureMoveDef[] {
  return CLASS_SIGNATURE_MOVES.filter((m) => m.classId === classId);
}

export function getSpellById(id: string): SpellDef | undefined {
  return SPELLS.find((s) => s.id === id);
}

export function getUltimateById(id: string): UltimateDef | undefined {
  return (
    ULTIMATES.find((u) => u.id === id) ??
    Object.values(STARTER_ULTIMATE_BY_CLASS).find((u) => u.id === id)
  );
}
