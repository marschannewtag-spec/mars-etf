# AGENTS.md — 給 Codex 的作業契約

這個檔名是慣例,Codex 會自動讀。**開工前先讀完這一份。**

你可以維護、優化功能、美化版面。**你不可以改壞程式。**
這兩件事的界線不是靠你小心,是靠下面的機械檢查 —— 它們已經存在,不是為你新寫的。

---

## 0. 三十秒認識這個 repo

台股 2 倍槓桿 ETF 的配置決策台。每個月回答一個問題:**這個月要不要動持倉、動什麼。**
輸出是一句話結論加一張可以照著下單的清單。**下單永遠是人自己去做。**

```
index.html        PWA:取資料、存狀態、呈現。★ 不含決策邏輯
engine/engine.js  決策核心「單一真相」。純函式,37 個函式,無 DOM / 無網路 / 無 localStorage
engine/robot.js   模擬機器人,只用虛擬資金。純函式,規則呼叫 engine.js
monitor/check.js  每日監控:抓資料 → 用同一份引擎判斷 → 例外才開 GitHub Issue
test/             7 個檔 282 項
```

更深的背景:`CLAUDE.md`(規格與為什麼)、`docs/ARCHITECTURE.md`(東西長在哪、誰呼叫誰)。

---

## 1. 開工前,一行

```bash
node test/run.js
```

**必須全綠。** 沒有全綠就停手 —— 問題不在你的改動,先搞清楚環境。

驗收條件是「零失敗」,不是某個特定數字。測試會持續增加(2026-11-24 當下是 282 項),
**不要把數字寫進任何文件當門檻** —— 這個 repo 的 `CLAUDE.md` 已經為此漂過兩次。
沒有 `package.json`、沒有 `npm install`、零相依。需要 **Node 24 以上**。

要在瀏覽器看頁面:

```bash
node tools/serve.js . 8777
```

**不要用 `file://` 直接開 `index.html`。** CORS 會擋掉 `fetch`,`engine/` 與 `data/` 載不進來,
整頁報錯 —— 那是刻意的大聲失敗,不是環境壞了。

---

## 2. 最重要的一件事:push 就是上線

```
main 分支根目錄 → GitHub Pages → https://marschannewtag-spec.github.io/mars-etf/
```

**沒有審核環節。** CI 的四道關卡是「壞掉的引擎」與「上線」之間唯一的關卡。
而這個 App 的輸出是**一個人會照著去下單的訂單清單**。

所以:**每一次改動都要 `node test/run.js` 全綠才可以推。** 沒有例外。

---

## 3. 🔴 紅線:絕對不要動

| 不要做 | 會怎麼壞 |
|---|---|
| 在 `index.html` 裡重寫任何決策公式 | 決定要不要下單的程式會變成零測試。`test/guards.test.js` 會直接紅 |
| 改 `engine/engine.js` 的 `PARAMS` 數值 | 那是策略參數,不是程式碼風格。改它等於改投資策略 |
| 動 `test/fixtures/legacy-engine-4916c0a.js` | 它是凍結的參照,證明重構沒改變決策。改它等於把證據改掉 |
| 把 `--contract` 加進 CI | 需連網,上游抖動造成與程式碼無關的紅燈。被忽略的紅燈等於沒有 CI。有測試釘住這個決定 |
| 刪 `.nojekyll` | `engine/` 與 `data/` 不會原樣發布,線上版直接停機 |
| 讓 `index.html` 不再引用 `engine/engine.js` | CI 第 4 關會紅。引擎缺席時整頁必須報錯,不可 fallback、不可猜預設值 |
| 加入任何自動下單、自動送單、券商 API | **紅線,不是技術限制。** 這個系統永遠不碰券商帳戶 |
| 把實際持倉寫進任何檔案 | repo 是公開的。持倉絕不進版控、commit message、測試 fixture、UI placeholder |
| 把 repo 改成私有 | Pages 在私有 repo 需付費方案,改了線上版停機 |
| 在 `https://marschannewtag-spec.github.io` 上寫 localStorage | 那是正式網域,裡面是本人真實持倉 |

### 紅線不是靠你記住的

`test/guards.test.js` 有 27 個 suite 165 項,其中好幾項是**直接讀 `index.html` 的原始碼**,
斷言目標權重、容忍帶、過期天數、最小交易門檻這些公式**不在網頁裡**。
你把公式搬進網頁,測試就紅。這是設計好的。

---

## 4. 🟢 綠區:可以放手做

- **CSS**:顏色、間距、圓角、陰影、對齊、響應式
- **版面結構**:四個頁面內部的排列順序、分組、卡片切法
- **文案**:標籤、說明、提示、錯誤訊息的措辭(語意不變的前提下)
- **無障礙**:對比、焦點環、`aria-*`、鍵盤操作、`prefers-reduced-motion`
- **效能**:載入順序、避免重排、減少重繪
- **文件**:`docs/` 底下任何東西
- **`tools/serve.js`**:開發工具,不上線

這些都不碰決策,改壞了最多是醜,不會讓人下錯單。

---

## 5. 🟡 黃區:可以動,但要滿足條件

| 動什麼 | 條件 |
|---|---|
| `index.html` 的 JavaScript | 只能動呈現與互動。碰到數字計算就停下來想:這個公式是不是該在引擎裡? |
| 新增 UI 功能 | 如果它需要新的決策邏輯,邏輯寫進 `engine/engine.js` 並補測試,網頁只呼叫 |
| 改 `engine/engine.js` 的**程式碼** | 行為不變的重構可以。`node test/run.js` 全綠,且 `test/parity.test.js` 必須綠 |
| 真的要改 `PARAMS` | 三件事一起:改值 → `node engine/dump-params.js` 重新產生 `engine.json` → 在 `golden.test.js` 記錄新行為。CI 第 2 關會抓參數漂移 |
| 改 `engine/robot.js` | 風險、扳機、容忍帶一律呼叫 `engine.js`,不可重寫。策略數字只放 `SPEC`。只能讀寫 `etf2x.robot`,不可碰 `etf2x`。不可用到決定日之後的資料,`test/robot.test.js` 釘住 |
| 改 `monitor/check.js` | `evaluate()` **由設計上拿不到持倉**(參數只有前次心跳與市場觀測)。`test/monitor.test.js` 釘住這件事,不要給它持倉 |

---

## 6. 美化版面:這個專案的具體規矩

版面是上一輪刻意收緊過的,不是隨手設的。改之前先知道為什麼。

### 字級階層:一個東西最大,其他全部小

這個 App 每個月只回答一個問題,**那句話要最大**。而「最大」是相對的 ——
上一版 結論 40px / 標題 32px / 數字 34px,三個一樣大,結果**沒有任何一個在領**,
而且字大了盒子就高,每一塊都變成大框裝一點點東西,整頁讀起來空洞。

現在的 token(`index.html` 的 `:root`):

```css
--fs-verdict:32px   /* 一句話結論。唯一的主角 */
--fs-title:22px
--fs-kpi:24px
--fs-section:17px
--fs-body:15px
--fs-small:13px     /* ★ 下限。不要再往下 */
--gap:20px  --pad:24px  --rail:176px  --control-h:40px
```

手機(`@media(max-width:900px)`)覆寫:

```css
--pad:16px  --gap:16px  --control-h:48px  --fs-verdict:26px  --fs-title:20px
```

手機的 `--control-h` 是 **48px 而不是 40px**,刻意的:手指不是滑鼠。

### `--fs-small:13px` 是下限

資料與標籤讀 13–14px;11–12px 只給副標與軸標籤。
上一輪把它降到 12px,檢查器量出 57% 的文字低於 13px,被判 WARN,又改回來。
**不要再降。**

### 斷點只有三個

```
@media(max-width:1240px)                  側欄收起
@media(min-width:901px) and (max-width:1240px)
@media(max-width:900px)                   手機:單欄、標籤左數字右
@media(prefers-reduced-motion:reduce)     ★ 不要拿掉
```

不要新增第四個斷點來解決單一元素的問題 —— 先想那個元素能不能自己流動。

### 手機的 KPI 是「標籤左、數字右」

原本每格「標籤疊在數字上面」各佔滿一列,市場快照四格就吃掉 440px,
看完一個月的結論要捲三屏。現在是一行一格。**領頭那格留著疊**,它是這頁的答案數字。

### 風格基調

深色、終端機感、等寬字給數字(`--mono` + `font-variant-numeric:tabular-nums`)。
重點色是**綠** `#3ddc97`(專案自己的,不是工具發的藍),所以 `--positive` 就是重點色。
不要加漸層、光暈、把圖示塞進有底色的方塊、彩虹配色的圖表。

### 四個頁面的職責不要混

```
#view-today   本月檢查。一句話結論 + 訂單 + 市場快照
#view-hold    持倉。每檔市值、權重、偏離、損益
#view-set     設定。標的、目標權重、現金、貼上庫存、最壞情況
#view-more    備份與進階。★ 沒有自己的頁籤,高亮留給「設定」
```

備份與進階一年用一次,刻意搬離設定頁 —— 不要把它們搬回去「比較好找」。

---

## 7. 交付前檢查清單

```bash
node test/run.js                 # 必須全綠(零失敗)
node tools/serve.js . 8777       # 開 http://localhost:8777 親眼看
```

然後:

- [ ] 主控台零錯誤(四個頁面都切過)
- [ ] 360 / 390 / 768 / 1440 四個寬度沒有水平溢出
- [ ] 沒有輸入框窄於 60px、沒有控制項矮於 32px
- [ ] 改了 `engine/` → `node engine/dump-params.js` 跑過,`engine.json` 跟著更新
- [ ] 沒有任何實際持倉數字進到檔案裡
- [ ] `git status` 沒有意外的檔案(特別是 `graphify-out/` 底下非白名單的東西)

---

## 8. 這個專案的三個陷阱

**一、`git push` 常常會被拒絕,那是正常的。**
每日監控會自己 commit `chore(monitor): 更新心跳` 到 `main`(只動 `monitor/heartbeat.json`)。

```bash
git pull --rebase origin main
```

不會衝突。不要 force push。

**二、行尾是 CRLF。**
本機工作目錄是 CRLF,git 與 Pages 服務 LF。
要驗證線上位元組時:**期望值 = 本機位元組 − CRLF 數**。
不要為了「統一行尾」整檔重寫 —— 那會產生一個什麼都看不出來的巨大 diff。

**三、`index.html` 不是單一檔案。**
必須與 `engine/` 和 `data/` 一起部署。它沒有 service worker,**離線打不開**。
那是拆成多檔案帶進來的回歸,刻意不補,只讓訊息分辨得出「沒網路」與「部署壞了」。

---

## 9. 卡住了、或覺得紅線擋住你

**停下來問人,不要繞過去。**

紅線每一條背後都有一次真的出過的事:
缺 `risk_flag` 的驗證曾讓 SPX 破線 + VIX 48 的崩盤顯示成「正常期」並建議加碼;
匯入 -500 股能造出 -70% 的假回撤並寫進峰值;
一鍵套用曾在美元現金超過計畫現金時無聲歸零,總資產憑空蒸發還寫進峰值。

你看到的「多餘的檢查」通常是其中一次的疤。
`CLAUDE.md` 的「安全設計」與「已知行為」兩節逐條記了為什麼,動手前先去讀那一條。

### 不要做的三件事

1. **不要為了讓測試變綠而改測試。** 測試紅了是它在講話。
2. **不要把「已知行為」當 bug 修掉。** 例如 `dd` 恰為 -35% 時遲滯提早一格鬆綁,
   那是 IEEE754 的 `-0.40+0.05 = -0.35000000000000003`,已如實記錄,修它要獨立變更並同步平價參照。
3. **不要自己決定「這個數字應該是多少」。** 策略參數的唯一真相是 `PARAMS`,改它要問人。
