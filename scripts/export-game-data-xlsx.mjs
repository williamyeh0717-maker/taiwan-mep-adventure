import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import ExcelJS from 'exceljs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readJsonNoBom(relPath) {
  const full = path.join(ROOT, relPath);
  const raw = fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

async function loadSkillsModule() {
  const tmpOut = path.join(ROOT, 'node_modules', '.cache', 'skills-export-bundle.mjs');
  fs.mkdirSync(path.dirname(tmpOut), { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src', 'data', 'skills.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: tmpOut,
    logLevel: 'silent',
  });
  return import(`${pathToFileURL(tmpOut).href}?t=${Date.now()}`);
}

const CLASS_LABELS = {
  engineer: '工務',
  sales: '業務',
  driver: '司機',
  assistant: '行政助理',
};

const ELEM_LABELS = {
  water: '水',
  fire: '火',
  wind: '風',
  earth: '土',
  light: '光',
  dark: '暗',
  neutral: '無',
};

function styleHeaderRow(sheet, bgArgb = 'FF1E293B') {
  const header = sheet.getRow(1);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = { name: 'Microsoft JhengHei', bold: true, color: { argb: 'FFF8FAFC' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF475569' } },
      bottom: { style: 'medium', color: { argb: 'FFD4B66A' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } },
    };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columnCount },
  };
}

function styleDataRows(sheet) {
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const isEven = rowNumber % 2 === 0;
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: 'Microsoft JhengHei', size: 10, color: { argb: 'FF0F172A' } };
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } },
      };
    });
  });
}

async function main() {
  const equipments = readJsonNoBom('src/data/mepEquipmentsRaw.json');
  const monsters = readJsonNoBom('src/data/monstersRaw.json');
  const rawUltimates = readJsonNoBom('src/data/ultimatesRaw.json');
  const skillsMod = await loadSkillsModule();

  const {
    SPELLS,
    CLASS_SKILLS,
    CLASS_SIGNATURE_MOVES,
    STARTER_ULTIMATE_BY_CLASS,
    MAX_LEARNED_SPELLS,
    getScopeLabel,
  } = skillsMod;

  const wb = new ExcelJS.Workbook();
  wb.creator = '台灣水電冒險記';
  wb.created = new Date();

  // === Sheet 0: 資料總覽 ===
  const summarySheet = wb.addWorksheet('資料總覽');
  summarySheet.columns = [
    { header: '資料表名稱', key: 'sheet', width: 22 },
    { header: '資料筆數', key: 'count', width: 14 },
    { header: '系統規則與重點說明', key: 'note', width: 74 },
  ];
  summarySheet.addRows([
    {
      sheet: '裝備一覽',
      count: equipments.length,
      note: '涵蓋 5 大部位（武器／頭部／身體／手套／腳部），共 72 系列 × 18 階，含適用職業、需求等級、稀有度與 7 項屬性。',
    },
    {
      sheet: '怪物與業主一覽',
      count: monsters.length,
      note: '涵蓋台中各區一般怪物、菁英、景點業主與大魔王，含等級、種族、9 大屬性、招牌技能與掉落裝備。',
    },
    {
      sheet: '必殺技一覽',
      count: Object.keys(STARTER_ULTIMATE_BY_CLASS).length + rawUltimates.length,
      note: '四大職業各有 1 招 Lv.1 初始必殺技（附專屬 MP4 動畫，維持不變）＋ Lv.50 起每 50 級解鎖 1 招（Lv.50~950，各 19 招），戰鬥中須怒氣滿 100 發動。',
    },
    {
      sheet: '法術一覽',
      count: SPELLS.length,
      note: `七大屬性 28 招法術書；每位角色法術上限為 ${MAX_LEARNED_SPELLS} 招，學習第 4 招時須選擇取代前面 3 招之一；法術書學習後即消耗消失。`,
    },
    {
      sheet: '技能一覽',
      count: CLASS_SIGNATURE_MOVES.length + CLASS_SKILLS.length,
      note: `含四大職業招牌主動技（${CLASS_SIGNATURE_MOVES.length} 招）與職業里程碑被動／主動成就技（${CLASS_SKILLS.length} 招）。`,
    },
    {
      sheet: '戰鬥操作規則',
      count: 5,
      note: '戰鬥中每位角色皆可選擇 5 大指令：攻擊、技能、法術、必殺技（須怒氣滿 100 發動）、防禦（本回合受傷害減半，並自動增加 +50 怒氣）。',
    },
  ]);
  styleHeaderRow(summarySheet, 'FF6D161B');
  styleDataRows(summarySheet);

  // === Sheet 1: 裝備一覽 ===
  const eqSheet = wb.addWorksheet('裝備一覽');
  eqSheet.columns = [
    { header: '裝備ID', key: 'id', width: 26 },
    { header: '裝備圖示編號', key: 'iconKey', width: 22 },
    { header: '裝備名稱', key: 'name', width: 32 },
    { header: '系列名稱', key: 'series', width: 24 },
    { header: '部位', key: 'slot', width: 10 },
    { header: '稀有度', key: 'rarity', width: 10 },
    { header: '需求等級', key: 'reqLevel', width: 11 },
    { header: '適用職業1', key: 'class1', width: 12 },
    { header: '適用職業2', key: 'class2', width: 12 },
    { header: '血量(HP)', key: 'hp', width: 11 },
    { header: '魔力(MP)', key: 'mp', width: 11 },
    { header: '物攻', key: 'patk', width: 10 },
    { header: '物防', key: 'pdef', width: 10 },
    { header: '魔攻', key: 'matk', width: 10 },
    { header: '魔防', key: 'mdef', width: 10 },
    { header: '速度', key: 'spd', width: 10 },
    { header: '裝備說明', key: 'desc', width: 46 },
  ];
  for (const e of equipments) {
    eqSheet.addRow({
      id: e.id,
      iconKey: e.iconKey ?? '',
      name: e.name,
      series: e.series ?? '',
      slot: e.slot,
      rarity: e.rarity,
      reqLevel: e.reqLevel,
      class1: e.class1,
      class2: e.class2,
      hp: e.hp ?? 0,
      mp: e.mp ?? 0,
      patk: e.patk ?? 0,
      pdef: e.pdef ?? 0,
      matk: e.matk ?? 0,
      mdef: e.mdef ?? 0,
      spd: e.spd ?? 0,
      desc: e.desc ?? '',
    });
  }
  styleHeaderRow(eqSheet, 'FF1E3A5F');
  styleDataRows(eqSheet);

  // === Sheet 2: 怪物與業主一覽 ===
  const monSheet = wb.addWorksheet('怪物與業主一覽');
  monSheet.columns = [
    { header: '怪物ID', key: 'id', width: 26 },
    { header: '怪物名稱', key: 'name', width: 32 },
    { header: '種族／系別', key: 'tribe', width: 16 },
    { header: '階級', key: 'rank', width: 10 },
    { header: '是否業主Boss', key: 'isBoss', width: 13 },
    { header: '等級', key: 'level', width: 9 },
    { header: 'HP', key: 'hp', width: 11 },
    { header: 'MP', key: 'mp', width: 10 },
    { header: '物攻', key: 'patk', width: 10 },
    { header: '物防', key: 'pdef', width: 10 },
    { header: '魔攻', key: 'matk', width: 10 },
    { header: '魔防', key: 'mdef', width: 10 },
    { header: '速度', key: 'spd', width: 9 },
    { header: '迴避%', key: 'eva', width: 9 },
    { header: '暴擊%', key: 'crit', width: 9 },
    { header: '格擋%', key: 'block', width: 9 },
    { header: '招牌技能', key: 'skillName', width: 22 },
    { header: '掉落裝備清單', key: 'drops', width: 58 },
  ];
  for (const m of monsters) {
    monSheet.addRow({
      id: m.id,
      name: m.name,
      tribe: m.tribe ?? '',
      rank: m.rank ?? '',
      isBoss: m.isBoss ? '是' : '否',
      level: m.level,
      hp: m.hp,
      mp: m.mp,
      patk: m.patk,
      pdef: m.pdef,
      matk: m.matk,
      mdef: m.mdef,
      spd: m.spd,
      eva: m.eva,
      crit: m.crit,
      block: m.block,
      skillName: m.skillName ?? '',
      drops: m.drops ?? '',
    });
  }
  styleHeaderRow(monSheet, 'FF7C2D12');
  styleDataRows(monSheet);

  // === Sheet 3: 必殺技一覽（初始 Lv.1 ＋ 每 50 級解鎖 Lv.50~950） ===
  const ultSheet = wb.addWorksheet('必殺技一覽');
  ultSheet.columns = [
    { header: '必殺技ID', key: 'id', width: 18 },
    { header: '職業', key: 'className', width: 12 },
    { header: '類型', key: 'tier', width: 14 },
    { header: '解鎖等級', key: 'unlockLevel', width: 11 },
    { header: '必殺技名稱', key: 'name', width: 28 },
    { header: '攻擊範圍', key: 'scope', width: 12 },
    { header: '屬性', key: 'element', width: 9 },
    { header: '怒氣需求', key: 'rageCost', width: 11 },
    { header: '段數', key: 'hits', width: 8 },
    { header: '總倍率(%)', key: 'totalPct', width: 12 },
    { header: '傷害類型', key: 'effectType', width: 18 },
    { header: '解鎖條件', key: 'unlockCond', width: 42 },
    { header: '效果說明', key: 'effectDesc', width: 42 },
    { header: '發動台詞', key: 'cutsceneLine', width: 40 },
    { header: '專屬MP4動畫', key: 'cutsceneVideo', width: 34 },
  ];

  const classOrder = ['driver', 'engineer', 'sales', 'assistant'];
  const classOrderName = { 司機: 1, 工務: 2, 業務: 3, 行政助理: 4 };

  for (const cid of classOrder) {
    const u = STARTER_ULTIMATE_BY_CLASS[cid];
    ultSheet.addRow({
      id: u.id,
      className: CLASS_LABELS[cid],
      tier: '初始必殺技',
      unlockLevel: u.unlockLevel,
      name: u.name,
      scope: u.scopeLabel ?? '單體',
      element: ELEM_LABELS[u.element ?? 'neutral'] ?? '無',
      rageCost: 100,
      hits: u.hits,
      totalPct: Math.round(u.multiplier * 100),
      effectType: u.isHealAlso ? '魔法傷害＋全隊治癒' : u.isPhysical ? '物理傷害' : '魔法傷害',
      unlockCond: u.unlockCondDesc,
      effectDesc: u.effectDesc,
      cutsceneLine: u.cutsceneLine,
      cutsceneVideo: u.cutsceneVideo ?? '',
    });
  }

  const sortedUlts = [...rawUltimates].sort((a, b) => {
    const ca = classOrderName[a.className] ?? 99;
    const cb = classOrderName[b.className] ?? 99;
    if (ca !== cb) return ca - cb;
    return a.unlockLevel - b.unlockLevel;
  });

  for (const u of sortedUlts) {
    ultSheet.addRow({
      id: u.id,
      className: u.className,
      tier: '每50級必殺技',
      unlockLevel: u.unlockLevel,
      name: u.name,
      scope: '單體',
      element: u.element,
      rageCost: u.rageCost ?? 100,
      hits: u.hits,
      totalPct: u.totalPct,
      effectType: u.effectType,
      unlockCond: u.unlockCond,
      effectDesc: `單體・${u.hits}段${u.effectType}（總倍率 ${u.totalPct}%・${u.element}屬性）`,
      cutsceneLine: u.cutsceneLine,
      cutsceneVideo: '',
    });
  }
  styleHeaderRow(ultSheet, 'FF78350F');
  styleDataRows(ultSheet);

  // === Sheet 4: 法術一覽（含上限 3 招規則與適合學習職業） ===
  const spellSheet = wb.addWorksheet('法術一覽');
  spellSheet.columns = [
    { header: '法術ID', key: 'id', width: 12 },
    { header: '屬性', key: 'element', width: 9 },
    { header: '階級', key: 'tierLabel', width: 10 },
    { header: '法術名稱', key: 'name', width: 22 },
    { header: '適合學習職業', key: 'allowedClasses', width: 26 },
    { header: '消耗MP', key: 'mpCost', width: 10 },
    { header: '9宮格範圍', key: 'scope', width: 14 },
    { header: '倍率(%)', key: 'multPct', width: 11 },
    { header: '特性(補血/增益/必中/破防)', key: 'traits', width: 24 },
    { header: '能力影響明細', key: 'statImpactDesc', width: 48 },
    { header: '技能說明', key: 'effectDesc', width: 38 },
    { header: '學習上限規則', key: 'limitRule', width: 34 },
  ];

  for (const sp of SPELLS) {
    const traitParts = [];
    if (sp.isHeal) traitParts.push('治癒');
    if (sp.isBuff) traitParts.push('增益');
    if (sp.cannotMiss) traitParts.push('必中');
    if (sp.ignoreDefRatio) traitParts.push(`無視魔防${Math.round(sp.ignoreDefRatio * 100)}%`);
    spellSheet.addRow({
      id: sp.id,
      element: ELEM_LABELS[sp.element] ?? sp.element,
      tierLabel: sp.tierLabel,
      name: sp.name,
      allowedClasses: sp.allowedClasses.map((c) => CLASS_LABELS[c] ?? c).join('／'),
      mpCost: sp.mpCost,
      scope: getScopeLabel(sp.scope),
      multPct: Math.round(sp.multiplier * 100),
      traits: traitParts.join('、') || '元素魔攻',
      statImpactDesc: sp.statImpactDesc,
      effectDesc: sp.effectDesc,
      limitRule: `每人最多上限 ${MAX_LEARNED_SPELLS} 招，學第 4 招須取代前 3 招任一招；學習後法術書消耗消失`,
    });
  }
  styleHeaderRow(spellSheet, 'FF312E81');
  styleDataRows(spellSheet);

  // === Sheet 5: 技能一覽（職業招牌技 ＋ 職業里程碑成就技） ===
  const skillSheet = wb.addWorksheet('技能一覽');
  skillSheet.columns = [
    { header: '技能ID', key: 'id', width: 16 },
    { header: '技能分類', key: 'category', width: 16 },
    { header: '職業', key: 'className', width: 12 },
    { header: '主/被動', key: 'type', width: 10 },
    { header: '技能名稱', key: 'name', width: 22 },
    { header: '9宮格範圍', key: 'scope', width: 14 },
    { header: '消耗MP', key: 'mpCost', width: 10 },
    { header: '段數', key: 'hits', width: 8 },
    { header: '總倍率(%)', key: 'multPct', width: 12 },
    { header: '屬性', key: 'element', width: 9 },
    { header: '解鎖條件', key: 'unlockCond', width: 34 },
    { header: '效果說明', key: 'desc', width: 46 },
  ];

  for (const mv of CLASS_SIGNATURE_MOVES) {
    skillSheet.addRow({
      id: mv.id,
      category: mv.kind === 'skill' ? '職業招牌技能' : '職業招牌法術',
      className: CLASS_LABELS[mv.classId] ?? mv.classId,
      type: '主動',
      name: mv.name,
      scope: mv.scopeLabel,
      mpCost: mv.mpCost,
      hits: mv.hits,
      multPct: Math.round(mv.multiplier * 100),
      element: ELEM_LABELS[mv.element] ?? '無',
      unlockCond: '創角內建',
      desc: mv.desc,
    });
  }

  for (const sk of CLASS_SKILLS) {
    skillSheet.addRow({
      id: sk.id,
      category: '職業里程碑技能',
      className: CLASS_LABELS[sk.classId] ?? sk.classId,
      type: sk.type === 'active' ? '主動' : '被動',
      name: sk.name,
      scope: sk.scope ? getScopeLabel(sk.scope) : '被動常駐',
      mpCost: sk.mpCost ?? 0,
      hits: 1,
      multPct: sk.multiplier ? Math.round(sk.multiplier * 100) : 0,
      element: sk.id === 'SK-A3' ? '光' : '依角色屬性',
      unlockCond: sk.milestoneDesc,
      desc: sk.effectDesc,
    });
  }
  styleHeaderRow(skillSheet, 'FF065F46');
  styleDataRows(skillSheet);

  const outPath = path.join(ROOT, '台灣水電冒險記_遊戲完整資料庫.xlsx');
  await wb.xlsx.writeFile(outPath);
  console.log('EXCEL_EXPORT_OK:', outPath);
  console.log({
    equipments: equipments.length,
    monsters: monsters.length,
    ultimates: Object.keys(STARTER_ULTIMATE_BY_CLASS).length + rawUltimates.length,
    spells: SPELLS.length,
    skills: CLASS_SIGNATURE_MOVES.length + CLASS_SKILLS.length,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
