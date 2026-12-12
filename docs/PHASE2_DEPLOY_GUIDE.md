# 《台灣水電冒險記 v0.2》免費免卡雲端上線操作手冊

本指南帶你使用 **3 個完全免費、免綁信用卡** 的服務，把《台灣水電冒險記》變成全世界都能用手機／電腦開啟的公開網址，並開啟「帳號跨裝置雲端存檔」、「100 人即時台中聊天室」、「全服 100 人戰力榜」與「水電案場搶奪戰」！

---

## 第一站：註冊 GitHub 並建立遊戲程式碼倉庫（約 3 分鐘）

1. 前往 [https://github.com/signup](https://github.com/signup) 註冊免費帳號（用 Gmail 即可，免信用卡）。
2. 登入後，點右上角 **`+`** → **`New repository`**。
3. Repository name 填 **`taiwan-mep-adventure`**，選擇 **Public** 或 **Private** 都可以，下方不要勾選 Add a README，點 **`Create repository`**。
4. 複製頁面顯示的倉庫網址（格式為 `https://github.com/你的帳號/taiwan-mep-adventure.git`）。
5. 在本機專案資料夾 `d:\Game\canjoy` 執行一次推送（或貼給 AI 幫你推送）：
   ```powershell
   git add .
   git commit -m "Release v0.2 cloud multiplayer"
   git branch -M main
   git remote add origin https://github.com/你的帳號/taiwan-mep-adventure.git
   git push -u origin main
   ```

---

## 第二站：註冊 Supabase 並一鍵建立雲端多人資料庫（約 5 分鐘）

1. 前往 [https://supabase.com](https://supabase.com) 點 **`Start your project`**，直接點 **`Continue with GitHub`** 免重新填表、免綁信用卡！
2. 點 **`New project`**：
   - **Name**：`taiwan-mep-adventure`
   - **Database Password**：隨意設一組安全密碼並記下來
   - **Region**：選 **`Northeast Asia (Tokyo)`** 或 **`Southeast Asia (Singapore)`**（台灣連線延遲最低！）
   - 點 **`Create new project`**，等待約 1~2 分鐘初始化。
3. **執行建表 SQL**：
   - 點左側選單 **`SQL Editor`** → **`New query`**。
   - 打開本專案的 `supabase/schema.sql`，全選複製貼到查詢框，點右下角 **`Run`**。
   - 看到 `Success. No rows returned` 就代表 4 張資料表（玩家存檔、全服聊天、8 大搶奪案場、復仇戰報）與 Realtime 即時推送全部建好了！
4. **（推薦）開啟免收信秒註冊登入**：
   - 左側 **`Authentication`** → **`Providers`** → 點開 **`Email`**。
   - 把 **`Confirm email`** 關掉後點 **`Save`**（這樣玩家註冊帳號後不需等收信就能馬上進入遊戲！）。
5. **取得兩把公開連線金鑰**：
   - 左側 **`Project Settings`（齒輪）** → **`API`**（或首頁 **`Connect`** → **`App Frameworks`**）。
   - 記下這兩個值：
     - **`Project URL`**（如 `https://abcdefg.supabase.co`）
     - **`anon / public key`**（以 `eyJhbGci...` 開頭的長字串，或新版 `sb_publishable_...`）

---

## 第三站：註冊 Cloudflare Pages 發布公開遊戲網址（約 3 分鐘）

1. 前往 [https://dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up) 註冊免費帳號（**完全免綁信用卡，不限流量！**）。
2. 左側選單點 **`Workers & Pages`** → **`Create`** → 切換到 **`Pages`** 分頁 → **`Connect to Git`**。
3. 連結你的 GitHub 帳號，選擇剛剛建立的 **`taiwan-mep-adventure`** 倉庫。
4. 建置設定填寫如下：
   - **Framework preset**：`Vite`
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
5. 展開下方的 **`Environment variables (advanced)`**，新增這 2 筆變數：
   - `VITE_SUPABASE_URL` ＝ 你在第二站複製的 Project URL
   - `VITE_SUPABASE_ANON_KEY` ＝ 你在第二站複製的 anon public key
6. 點 **`Save and Deploy`**！等 1~2 分鐘建置完成，就會拿到專屬的公開 HTTPS 網址：
   `https://taiwan-mep-adventure.pages.dev`

以後每次修改遊戲，只要推送到 GitHub，Cloudflare Pages 就會在 1 分鐘內自動重新部署最新版本！
