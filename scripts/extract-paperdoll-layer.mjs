#!/usr/bin/env node
/**
 * 《台灣水電冒險記》AI 局部改圖一鍵自動差異去背工具
 *
 * 用法範例：
 *   node scripts/extract-paperdoll-layer.mjs --class driver --slot gloves --tier blue --input "C:\path\to\driver_blue_gloves.png"
 *
 * 參數說明：
 *   --class      driver | engineer | sales | assistant
 *   --slot       head | body | gloves | feet | weapon
 *   --tier       white | green | blue | purple | gold
 *   --input      AI 局部改圖後的完整圖片路徑（支援 1024x576 或 512x512 的 png/jpg）
 *   --threshold  像素差異門檻（預設 26，數值越高去背越嚴格）
 *   --no-mask    關閉部位區域保護遮罩（預設開啟，可濾除臉部/背景微弱 AI 雜訊）
 *
 * 執行後會自動：
 *   1. 鎖死 512x512 畫布與 base.png 逐像素比對，只保留改動部位並擦除其餘部分為透明
 *   2. 儲存至 public/assets/paperdoll/<class>/<slot>_<tier>.png
 *   3. 自動更新 public/assets/paperdoll/manifest.json（網頁重整立即套用，零改碼！）
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const VALID_CLASSES = ['driver', 'engineer', 'sales', 'assistant'];
const VALID_SLOTS = ['head', 'body', 'gloves', 'feet', 'weapon'];
const VALID_TIERS = ['white', 'green', 'blue', 'purple', 'gold'];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--no-mask') {
      args.noMask = true;
    } else if (k.startsWith('--')) {
      args[k.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const { class: classId, slot, tier, input, threshold = '26', noMask = false } = args;

if (!VALID_CLASSES.includes(classId) || !VALID_SLOTS.includes(slot) || !VALID_TIERS.includes(tier) || !input) {
  console.log(`
《台灣水電冒險記》AI 局部改圖自動去背工具
==========================================
用法：
  node scripts/extract-paperdoll-layer.mjs --class <職業> --slot <部位> --tier <階級> --input <改圖路徑>

可用選項：
  --class      ${VALID_CLASSES.join(' | ')}
  --slot       ${VALID_SLOTS.join(' | ')}
  --tier       ${VALID_TIERS.join(' | ')}
  --input      AI 局部改圖後的檔案路徑（PNG / JPG）
  --threshold  差異門檻（預設 26，範圍 12~60）
  --no-mask    停用部位區域防呆遮罩（改動超大造型如大型武器／披風時建議加上）

範例：
  node scripts/extract-paperdoll-layer.mjs --class driver --slot gloves --tier blue --input ./drafts/driver_blue_gloves.png
`);
  process.exit(1);
}

const resolvedInput = path.resolve(input);
if (!fs.existsSync(resolvedInput)) {
  console.error(`❌ 找不到輸入圖片：${resolvedInput}`);
  process.exit(1);
}

const paperdollRoot = path.join(projectRoot, 'public', 'assets', 'paperdoll');
const basePng = path.join(paperdollRoot, classId, 'base.png');
const outFileName = `${slot}_${tier}.png`;
const outPng = path.join(paperdollRoot, classId, outFileName);
const psScript = path.join(__dirname, 'extract-paperdoll-layer.ps1');

if (!fs.existsSync(basePng)) {
  console.error(`❌ 找不到素體底圖：${basePng}`);
  process.exit(1);
}

const psArgs = [
  '-ExecutionPolicy',
  'Bypass',
  '-File',
  psScript,
  '-BasePath',
  basePng,
  '-EditedPath',
  resolvedInput,
  '-OutPath',
  outPng,
  '-Slot',
  slot,
  '-Threshold',
  String(Number(threshold) || 26),
];
if (noMask) psArgs.push('-NoMask');

console.log(`🎨 正在與 ${classId}/base.png 比對差異並自動去背...`);
execFileSync('powershell', psArgs, { stdio: 'inherit' });

// 自動登記至 public/assets/paperdoll/manifest.json（遊戲載入後即刻切換為您的 AI 精緻 PNG！）
const manifestPath = path.join(paperdollRoot, 'manifest.json');
let manifest = { driver: [], engineer: [], sales: [], assistant: [] };
if (fs.existsSync(manifestPath)) {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8').replace(/^\uFEFF/, ''));
}
if (!Array.isArray(manifest[classId])) manifest[classId] = [];
if (!manifest[classId].includes(outFileName)) {
  manifest[classId].push(outFileName);
  manifest[classId].sort();
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');

console.log(`✅ 完成！已輸出：public/assets/paperdoll/${classId}/${outFileName}`);
console.log(`✅ 已自動更新 manifest.json，重新整理瀏覽器即可在遊戲中看到新裝備外觀！`);
