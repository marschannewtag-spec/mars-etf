# Graph Report - mars-etf  (2026-12-23)

## Corpus Check
- 38 files · ~53,318 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 760 nodes · 1615 edges · 36 communities (33 shown, 3 thin omitted)
- Extraction: 82% EXTRACTED · 18% INFERRED · 0% AMBIGUOUS · INFERRED: 283 edges (avg confidence: 0.88)
- Token cost: 307,526 input · 0 output

## Community Hubs (Navigation)
- 網頁主流程與月檢
- 決策引擎 engine.js
- 規則文件與紅線
- 改動分區與審查紀錄
- 每日監控
- 網頁頁面與狀態
- 每日監控排程
- 凍結的舊實作
- 測試框架與入口
- 畫面錯誤測試
- CI 關卡
- 機器人測試
- 機器人說明文字與配置
- 回測資料驗證
- 模擬機器人規則
- 平價測試
- 機器人逐日推進
- 資料集測試與凍結工具
- 畫面更新測試
- 機器人頁操作
- 機器人存檔與備份
- 月檢資料流與稽核發現
- 網頁重複邏輯稽核
- 監控測試
- 2026-10 全面稽核
- 閘門與介面檢討
- 機器人市場與匯率資料
- 機器人水池
- 防線測試
- 監控稽核發現
- 機器人準備與水池狀態
- 截圖辨識與貼上解析
- 介面檢討 2026-11
- 手機版面規則
- fmt 格式化

## God Nodes (most connected - your core abstractions)
1. `render() main redraw` - 31 edges
2. `index.html (2x 配置台 PWA)` - 25 edges
3. `REVIEW-2026-11-30 配置台改善與參考研究` - 19 edges
4. `runCheck() monthly check` - 19 edges
5. `btnAuto handler (auto allocate by target)` - 19 edges
6. `live()` - 18 edges
7. `makePlan()` - 18 edges
8. `draw()（機器人頁重畫）` - 18 edges
9. `gateReasons()` - 17 edges
10. `CLAUDE.md：mars-etf 2x 配置台` - 17 edges

## Surprising Connections (you probably didn't know these)
- `被暫停的標的佔著現金，買單等比例縮小` --conceptually_related_to--> `affordable()`  [INFERRED]
  CLAUDE.md → engine/robot.js
- `整批成交或整批順延` --conceptually_related_to--> `advance()`  [INFERRED]
  CLAUDE.md → engine/robot.js
- `打開機器人頁才抓價補算` --conceptually_related_to--> `advance()`  [INFERRED]
  CLAUDE.md → engine/robot.js
- `訊號驗證 fail closed` --conceptually_related_to--> `validateSignal()`  [INFERRED]
  CLAUDE.md → engine/engine.js
- `Cloudflare Worker（/signal、/fx、/tw、/quotes）` --conceptually_related_to--> `riskAgrees()`  [INFERRED]
  CLAUDE.md → engine/engine.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **本輪三項額外改善** — docs_review_2026_11_30_data_health_summary, docs_review_2026_11_30_share_mode, docs_review_2026_11_30_monthly_check_checklist [EXTRACTED 1.00]
- **六個參考開源專案 (只借鑑設計原則)** — docs_review_2026_11_30_ghostfolio, docs_review_2026_11_30_wealthfolio, docs_review_2026_11_30_portfolio_performance, docs_review_2026_11_30_openbb, docs_review_2026_11_30_quantstats, docs_review_2026_11_30_riskfolio_lib [EXTRACTED 1.00]
- **月度檢查流程** — index_runcheck, index_synctabs, index_readui, index_fetchall, index_render, index_makeplan, index_applyplan [EXTRACTED 1.00]
- **截圖／貼上庫存到套用流程** — index_handleimage, index_loadtesseract, index_prepvariants, index_ocrscore, index_btnparse_onclick, index_applyparsed, index_runcheck [EXTRACTED 1.00]
- **機器人補算流程** — index_go_robot, index_run, index_load, index_market, index_history, index_store, index_draw [EXTRACTED 1.00]
- **Daily monitor notification trustworthiness defects** — docs_audit_2026_10_14_tripwire_no_hysteresis, docs_audit_2026_10_14_cron_delay, docs_audit_2026_10_14_notification_loop, docs_audit_2026_10_14_dead_mans_switch, docs_audit_2026_10_14_stale_alert_dedup, docs_audit_2026_10_14_heartbeat_push_no_pull [EXTRACTED 1.00]
- **三面防線：入口、訂單、權重** — claude_three_sided_guards, engine_engine_validateimport, engine_engine_checkinvariants, engine_engine_makeplan [EXTRACTED 1.00]
- **扳機遲滯狀態迴路（監控寫、網頁讀）** — docs_architecture_heartbeat_loop, docs_architecture_heartbeat_json, monitor_check_observe, monitor_check_evaluate, engine_engine_tripwireheld, index_fetchhb [EXTRACTED 1.00]
- **Broker screenshot OCR to holdings pipeline** — docs_ui_review_2026_11_03_tesseract_ocr, docs_ui_review_2026_11_03_round2_ocr_dual_preprocessing, docs_ui_review_2026_11_03_fixocrcodes, docs_ui_review_2026_11_03_parsebrokerpaste, docs_ui_review_2026_11_03_round2_cost_from_buy_price [INFERRED 0.85]
- **上游資料限制與備援 (本輪不擴大)** — docs_review_2026_11_30_month_daily_empty_array, docs_review_2026_11_30_worker_tw_http_502, docs_review_2026_11_30_quotes_fallback, docs_review_2026_11_30_ocr_duplicate_fetch [INFERRED 0.85]
- **Interception layer must guard entry, orders and weights** — docs_audit_2026_10_14_checkinvariants, docs_audit_2026_10_14_orders_units_consistency, docs_audit_2026_10_14_input_validation_gap, docs_audit_2026_10_14_zero_target_weights [INFERRED 0.85]
- **機器人帳務完整性：寧停不錯** — claude_robot_batch_all_or_nothing, claude_robot_missing_fetch_no_advance, claude_robot_ledger_recompute, claude_robot_price_jump_pause, claude_robot_fx_outlier [INFERRED 0.85]

## Communities (36 total, 3 thin omitted)

### Community 0 - "網頁主流程與月檢"
Cohesion: 0.08
Nodes (53): /tw 查不到即時價時改用 /quotes, 五道閘門（gateReasons）, 網頁資料流（載入 → fetchAll → runCheck → checkInvariants）, /quotes 備援, Worker /tw 間歇性 HTTP 502, advanceTier(), freshPrice(), gateReasons() (+45 more)

### Community 1 - "決策引擎 engine.js"
Cohesion: 0.08
Nodes (49): 目標配置修正值用最大餘數法（0.1 個百分點）, 成本優先用「買入價 × 股數」, dd 恰為 -35% 時遲滯提早一格鬆綁, fixOcrCodes 把句點當成 L 的混淆, 引擎參數 PARAMS（BASE、DEF、CAP、T30、DRIFT、STALE、LADDER、REARM、TRIP_*）, 為什麼要動由 planReasons 說明, 三條決策路徑（風險期／再平衡／無動作）, 三層攻守引擎（趨勢 × 波動 × 分層抄底） (+41 more)

### Community 2 - "規則文件與紅線"
Cohesion: 0.06
Nodes (29): AGENTS.md：給 Codex 的作業契約, 陷阱二：行尾是 CRLF, 🔴 紅線：絕對不要動, CI 四道關卡, Cloudflare Worker（/signal、/fx、/tw、/quotes）, 與 Codex 協作的設計（尚未實施）, GitHub Pages 部署（main 分支根目錄）, 本機工作日誌（.notes/JOURNAL.md） (+21 more)

### Community 3 - "改動分區與審查紀錄"
Cohesion: 0.05
Nodes (41): 交付前檢查清單, 🟢 綠區：可以放手做（CSS、版面、文案、無障礙、效能、文件）, 🟡 黃區：滿足條件才可以動, 回測資料 D_RETS（432 筆月報酬）, engine.json 機器可讀規格, 已佚失的 STEP 3b Python 回測引擎, 模組地圖, 前一次接續 2026-12-01：資料健康、分享遮蔽、月檢檢核清單 (+33 more)

### Community 4 - "每日監控"
Cohesion: 0.09
Nodes (35): 陷阱一：git push 被心跳 commit 拒絕（pull --rebase）, 每日監控, 每週五存活回報, ③ monitor/heartbeat.json：市場狀態，絕不含持倉, monitor/check.js 的函式, 每日監控會自己 push 心跳 commit, 通知矩陣（會通知／不通知）, ② Q：記憶體內的市場資料 (+27 more)

### Community 5 - "網頁頁面與狀態"
Cohesion: 0.07
Nodes (24): 深色終端機風格與綠色重點色 #3ddc97, 四個頁面的職責不要混（today／hold／set／more）, 陷阱三：index.html 不是單一檔案, 備份與進階在 #view-more，不在設定頁, 沒有 service worker，離線打不開, JSON 壞掉時隔離備份再以預設值啟動, 四個執行環境（瀏覽器、Actions、Worker、本機 Node）, ① localStorage etf2x：真實持倉，只在本機 (+16 more)

### Community 6 - "每日監控排程"
Cohesion: 0.06
Nodes (32): runs-on, steps, concurrency, cancel-in-progress, group, default, description, type (+24 more)

### Community 7 - "凍結的舊實作"
Cohesion: 0.17
Nodes (32): applyPlan(), D_RETS, DEFAULT_INST, esc(), ESC_MAP, fetchAll(), fetchPx(), fin() (+24 more)

### Community 8 - "測試框架與入口"
Cohesion: 0.12
Nodes (12): INST, okSignal(), PRICES, scenario(), assert, C, describe(), it() (+4 more)

### Community 9 - "畫面錯誤測試"
Cohesion: 0.09
Nodes (6): el(), fs, html, page(), path, vm

### Community 10 - "CI 關卡"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, test, name, on, pull_request (+14 more)

### Community 11 - "機器人測試"
Cohesion: 0.11
Nodes (14): at(), cfg(), DATES, flat(), fs, go(), IDS, line() (+6 more)

### Community 12 - "機器人說明文字與配置"
Cohesion: 0.19
Nodes (21): 機器人畫面上的話由 robot.js 產生, ackedNow(), allocation(), brief(), cfgAt(), countText(), kindOf(), kindText() (+13 more)

### Community 13 - "回測資料驗證"
Cohesion: 0.11
Nodes (15): all, cagr(), fs, hi, lo, lossProb(), path, path2000 (+7 more)

### Community 14 - "模擬機器人規則"
Cohesion: 0.14
Nodes (10): 打開機器人頁才抓價補算, 機器人沒算到的：配息、最低手續費、流動性, 機器人策略數字集中在 SPEC, 模擬機器人（只用虛擬資金）, ④ localStorage etf2x.robot：模擬機器人狀態，只在本機, 機器人補算流程（needed → /quotes → advance → 寫回重畫）, 最新接續 2026-12-22：新增模擬機器人頁, 同日第二輪：備援報價、多分頁、換日、分割、假日啟用修正與五頁統一資訊階層 (+2 more)

### Community 15 - "平價測試"
Cohesion: 0.15
Nodes (12): el(), fs, LEGACY, legacyPlan(), loadLegacy(), makeSandbox(), path, vm (+4 more)

### Community 16 - "機器人逐日推進"
Cohesion: 0.25
Nodes (16): acked(), advance(), at(), decide(), dropWhy(), keep(), findJump(), idx() (+8 more)

### Community 17 - "資料集測試與凍結工具"
Cohesion: 0.13
Nodes (9): fs, path, R, { execSync }, fs, html, m, OUT (+1 more)

### Community 18 - "畫面更新測試"
Cohesion: 0.12
Nodes (6): end, fs, html, path, start, vm

### Community 19 - "機器人頁操作"
Cohesion: 0.27
Nodes (14): needed(), change()（機器人操作：重讀存檔再改）, draw()（機器人頁重畫）, drawAlloc(), drawStart()（啟用前畫面）, go.robot()（打開機器人頁才補算）, history()（單一代碼歷史價，重試三次）, load()（機器人存檔讀取） (+6 more)

### Community 20 - "機器人存檔與備份"
Cohesion: 0.24
Nodes (13): backup(), capitalOk(), changeCfg(), clone(), create(), defaults(), hasMarkup(), readBackup() (+5 more)

### Community 21 - "月檢資料流與稽核發現"
Cohesion: 0.19
Nodes (12): checkInvariants Interception Layer, P3 2.13 Import Can Replace Worker URL, P1 2.2 Zero Input Validation (validateContext), makePlan Three Decision Paths, Monthly Check Data Flow, P2 2.7 Notification Loop Not Closed, Persistent State S.peak / S.tierTc, Tier Ladder with REARM Hysteresis (+4 more)

### Community 22 - "網頁重複邏輯稽核"
Cohesion: 0.17
Nodes (13): P3 2.11 applyPlan Cash Rounding and Silent Zero Floor, CI Four Gates (contract test deliberately excluded), D_RETS Monthly Returns Dataset, P3 2.10 index.html Glue Has Zero Tests, P3 2.9 index.html Reimplements Engine Formulas, Parity Test vs Frozen Legacy Engine 4916c0a, P3 2.17 Pruning Candidates (engine.json, D_RETS, parity, stress claims), Test Topology (golden / invariant / parity / monitor / dataset / contract) (+5 more)

### Community 23 - "監控測試"
Cohesion: 0.17
Nodes (5): FS, PATH, ROOT, src, wfCode

### Community 24 - "2026-10 全面稽核"
Cohesion: 0.22
Nodes (10): mars-etf Full Audit 2026-10-14, Cloudflare Worker (risk_flag / armed source), Layered Architecture (presentation / decision / monitor / test), P3 2.14 Offline Failure Regression (no service worker), P1 2.1 Invariants Do Not Check Orders vs Units, PARAMS (single source of strategy parameters), Four-Phase Remediation Plan, Strategy Logic Scattered Across Four Places (+2 more)

### Community 25 - "閘門與介面檢討"
Cohesion: 0.20
Nodes (7): allocateCash, Add-Funds Calculator Had No Gate (btnAdd), EG.gateReasons Five Gates, OCR Lost P&L Sign, Cost via Three-Number Cross-Derivation (PR #12), Cost From Buy Price x Shares, openDaysBehind (trading-day staleness display), UI Review Round 2 2026-11-03

### Community 26 - "機器人市場與匯率資料"
Cohesion: 0.22
Nodes (7): cleanFx(), dayBefore(), factor(), marketAt(), pick(), monthSma(), toTWD()

### Community 27 - "機器人水池"
Cohesion: 0.33
Nodes (9): addPool(), affordable(), codeOk(), marketOf(), poolFrom(), poolItem(), quote(), rate() (+1 more)

### Community 28 - "防線測試"
Cohesion: 0.25
Nodes (6): FS, INST, okSignal(), PATH, PRICES, scenario()

### Community 29 - "監控稽核發現"
Cohesion: 0.25
Nodes (8): P2 2.6 Cron Delay (median 5h, top-of-hour congestion), Daily Monitor Workflow (issue-on-exception), P2 2.8 Silence Indistinguishable (Dead Man's Switch), P3 2.15 Heartbeat Push Without Pull, MIN_TRADE_FRACTION (0.5% vs bare 0.2%), 2.18 Self-Refuted Hypotheses, P3 2.12 Inaccurate 'No Trade After Rounding' Message, P3 2.16 Stale Alert Title Changes Daily (dedup fails)

### Community 30 - "機器人準備與水池狀態"
Cohesion: 0.36
Nodes (8): activePool(), clean(), currentCfg(), dropped(), poolStatus(), prepare(), drawHead(), drawPool()

### Community 31 - "截圖辨識與貼上解析"
Cohesion: 0.33
Nodes (6): fixOcrCodes (L/1 confusion repair), parseBrokerPaste (shares x price ~ value check), OCR psm6 + Dual Preprocessing, Parser Picks Winner, OCR Period-for-L Confusion (00647.), Pasted Holdings Are Complete (diffHoldings / applyParsed), Tesseract.js On-Demand OCR for Broker Screenshots

### Community 32 - "介面檢討 2026-11"
Cohesion: 0.33
Nodes (6): CSS Specificity Tie Pitfalls, Live Deployment Verification (cache-bust, LF vs CRLF sizes), .instrow Instrument Row Two-Line Layout, Multi-Width Overflow Measurement Method, .strip.lead Headline Strip Layout, UI Full Review 2026-11-03

## Knowledge Gaps
- **34 isolated node(s):** `P2 2.7 Notification Loop Not Closed`, `auditWeights + Largest-Remainder Fix to 100%`, `#view-more Page (backup and advanced)`, `Layered Architecture (presentation / decision / monitor / test)`, `P3 2.14 Offline Failure Regression (no service worker)` (+29 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 221 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `index.html (2x 配置台 PWA)` connect `網頁頁面與狀態` to `網頁主流程與月檢`, `決策引擎 engine.js`, `規則文件與紅線`, `改動分區與審查紀錄`, `機器人說明文字與配置`, `機器人頁操作`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `btnAuto handler (auto allocate by target)` (e.g. with `自動分配只列清單，按「一鍵套用」才寫入持倉` and `自動分配的最小交易門檻與引擎相同（0.5%）`) actually correct?**
  _`btnAuto handler (auto allocate by target)` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `P2 2.7 Notification Loop Not Closed`, `auditWeights + Largest-Remainder Fix to 100%`, `#view-more Page (backup and advanced)` to the rest of the system?**
  _34 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `網頁主流程與月檢` be split into smaller, more focused modules?**
  _Cohesion score 0.08013640238704177 - nodes in this community are weakly interconnected._
- **Why does `CLAUDE.md：mars-etf 2x 配置台` connect `規則文件與紅線` to `決策引擎 engine.js`, `改動分區與審查紀錄`, `每日監控`, `網頁頁面與狀態`, `模擬機器人規則`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `決策引擎 engine.js` be split into smaller, more focused modules?**
  _Cohesion score 0.07868852459016394 - nodes in this community are weakly interconnected._
- **Why does `模組地圖` connect `改動分區與審查紀錄` to `決策引擎 engine.js`, `規則文件與紅線`, `每日監控`, `網頁頁面與狀態`, `機器人說明文字與配置`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._