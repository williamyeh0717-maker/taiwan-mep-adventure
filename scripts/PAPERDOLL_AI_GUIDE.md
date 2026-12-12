# 《台灣水電冒險記》AI 局部改圖紙娃娃升級手冊

本專案已內建 **Phase 1 完整紙娃娃系統**（4 張 `512×512` 真實空裝素體 ＋ 5 階像素對齊向量防具 ＋ 12 把實物手持武器握持 ＋ 7 屬性光效）。

當您日後想將任一部位逐步升級為 **AI 手繪精緻透明 PNG** 時，只要照以下 3 步驟操作，**完全不需修改任何程式碼**！

---

## 步驟 1：拿 `base.png` 當母圖做 AI 局部改圖

母圖路徑：`public/assets/paperdoll/{driver|engineer|sales|assistant}/base.png`

### 通用 AI 局部改圖 Prompt 模板（鎖死姿勢與座標）
> Keep the EXACT same character pose, proportions, camera framing, and solid dark navy background (`#1E2B3E`) as the reference image. Do NOT move the head, body, arms, hands, or feet. ONLY add/replace **[目標部位與階級描述]** in matching chibi bold-outline cel-shaded anime art style. Keep every other part of the character 100% identical to the reference image.

### 各階級建議美術關鍵字
- `white`（白裝）：standard white-and-steel construction work gear
- `green`（綠裝）：emerald-green reinforced MEP technician gear with yellow trim
- `blue`（藍裝／青金）：cobalt-blue high-tech insulated hydraulic gear with glowing cyan accents
- `purple`（紫裝）：royal violet arcane-engineering armor with glowing purple crystal energy
- `gold`（橘金傳說）：legendary orange-gold master craftsman armor with radiant golden wings and glowing runes

---

## 步驟 2：一鍵執行自動差異去背腳本

將 AI 產出的改圖檔（支援 `512×512` 或 `1024×576`）交給本腳本：

```powershell
# 範例：擷取司機「藍階手套」
node scripts/extract-paperdoll-layer.mjs --class driver --slot gloves --tier blue --input "D:\drafts\driver_blue_gloves.png"

# 範例：擷取工務「橘金傳說頭盔」
node scripts/extract-paperdoll-layer.mjs --class engineer --slot head --tier gold --input "D:\drafts\engineer_gold_helm.png"

# 若該部位有超出人物外圍的超大武器或披風，可加上 --no-mask
node scripts/extract-paperdoll-layer.mjs --class assistant --slot weapon --tier purple --input "D:\drafts\assistant_purple_seal.png" --no-mask
```

腳本會自動完成：
1. 鎖定 `512×512` 畫布與 `base.png` 逐像素比對，將未變動素體與背景自動擦成透明。
2. 輸出至 `public/assets/paperdoll/<class>/<slot>_<tier>.png`。
3. 自動登記至 `public/assets/paperdoll/manifest.json`。

---

## 步驟 3：重整瀏覽器立即生效！

`<PaperDollAvatar />` 會優先讀取 `manifest.json` 中已登記的 AI 透明 PNG，未登記的部位自動維持內建向量防具或 12 把實物武器，支援「逐件漸進式替換」！
