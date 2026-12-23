# Graph Report - mars-etf  (2026-12-23)

## Corpus Check
- 12 files · ~59,428 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 836 nodes · 1652 edges · 51 communities (45 shown, 6 thin omitted)
- Extraction: 86% EXTRACTED · 14% INFERRED · 0% AMBIGUOUS · INFERRED: 226 edges (avg confidence: 0.87)
- Token cost: 397,969 input · 0 output

## Community Hubs (Navigation)
- 機器人核心與頁面
- 每日監控 workflow
- 凍結的舊引擎
- 引擎：計畫與估值
- 網頁狀態與存檔
- 第三輪盲點測試
- 11-30 改善研究
- 測試框架
- 月檢、轉帳與分割詢問
- 網頁行為測試
- CI 流程
- 機器人測試
- 回測資料複核
- 平價測試
- 接手指引與多分頁
- 模擬機器人規則
- 監控程式 check.js
- 作業契約與紅線
- 網頁重畫與抓價
- 參數與決策路徑
- 版面測試
- 外部資料與已知限制
- 監控通知規則
- 防線與測試架構
- 快照與狀態計算
- 稽核：月檢資料流
- 產生規格與資料集
- 持倉安全設計
- 稽核：網頁重複邏輯
- 00653L 扳機與心跳
- 監控測試
- 本機伺服器與交付檢查
- 今日頁與視覺規範
- 決策不住在呈現層
- 截圖辨識
- 文件分工與紀錄規則
- 稽核：策略分散
- 介面檢討第二輪
- 資料閘門與過期
- 稽核：監控
- 凍結舊碼工具
- 貼庫存與辨識檢討
- 多寬度量測
- 存活回報與延遲
- 監控判斷
- 換機交接
- 版面斷點
- 分享模式
- 配色

## God Nodes (most connected - your core abstractions)
1. `render() main redraw` - 32 edges
2. `live()` - 20 edges
3. `CLAUDE.md：mars-etf 2x 配置台` - 20 edges
4. `模擬機器人（只用虛擬資金）` - 19 edges
5. `ARCHITECTURE.md：mars-etf 架構全圖` - 19 edges
6. `index.html (2x 配置台 PWA)` - 19 edges
7. `draw()（機器人頁重畫）` - 19 edges
8. `REVIEW-2026-11-30 配置台改善與參考研究` - 18 edges
9. `gateReasons()` - 18 edges
10. `runCheck() monthly check` - 17 edges

## Surprising Connections (you probably didn't know these)
- `valTWD()` --calls--> `valueTWD()`  [EXTRACTED]
  index.html → engine/engine.js
- `訊號驗證 fail closed` --rationale_for--> `validateSignal()`  [INFERRED]
  CLAUDE.md → engine/engine.js
- `旗標和指標矛盾時只通知矛盾，心跳沿用上次旗標` --references--> `riskAgrees()`  [INFERRED]
  CLAUDE.md → engine/engine.js
- `匯入拒絕而非自動修正` --rationale_for--> `validateImport()`  [INFERRED]
  CLAUDE.md → engine/engine.js
- `mutation testing 的驗收標準` --references--> `openDaysBehind()`  [EXTRACTED]
  docs/ARCHITECTURE.md → engine/engine.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **本輪三項額外改善** — docs_review_2026_11_30_data_health_summary, docs_review_2026_11_30_share_mode, docs_review_2026_11_30_monthly_check_checklist [EXTRACTED 1.00]
- **六個參考開源專案 (只借鑑設計原則)** — docs_review_2026_11_30_ghostfolio, docs_review_2026_11_30_wealthfolio, docs_review_2026_11_30_portfolio_performance, docs_review_2026_11_30_openbb, docs_review_2026_11_30_quantstats, docs_review_2026_11_30_riskfolio_lib [EXTRACTED 1.00]
- **月檢流程：抓價、閘門、詢問、計畫、結論、套用** — index_runcheck, index_fetchall, index_askjump, index_askflow, index_render, index_makeplan, index_setverdict, index_applyplan [EXTRACTED 1.00]
- **機器人更新：讀檔、抓價、推進、存檔、重畫** — index_go_robot, index_run, index_load, index_market, index_history, index_store, index_draw [EXTRACTED 1.00]
- **截圖到持倉：前處理、辨識、評分、解析、套用** — index_handleimage, index_loadtesseract, index_prepvariants, index_ocrscore, index_btnparse_onclick, index_applyparsed [EXTRACTED 1.00]
- **Daily monitor notification trustworthiness defects** — docs_audit_2026_10_14_tripwire_no_hysteresis, docs_audit_2026_10_14_cron_delay, docs_audit_2026_10_14_notification_loop, docs_audit_2026_10_14_dead_mans_switch, docs_audit_2026_10_14_stale_alert_dedup, docs_audit_2026_10_14_heartbeat_push_no_pull [EXTRACTED 1.00]
- **扳機狀態迴路：監控判斷、寫心跳、網頁讀回** — docs_architecture_heartbeat_loop, docs_architecture_heartbeat_json, docs_architecture_q_market_data, monitor_check_evaluate, engine_engine_tripwireheld [EXTRACTED 1.00]
- **Broker screenshot OCR to holdings pipeline** — docs_ui_review_2026_11_03_tesseract_ocr, docs_ui_review_2026_11_03_round2_ocr_dual_preprocessing, docs_ui_review_2026_11_03_fixocrcodes, docs_ui_review_2026_11_03_parsebrokerpaste, docs_ui_review_2026_11_03_round2_cost_from_buy_price [INFERRED 0.85]
- **上游資料限制與備援 (本輪不擴大)** — docs_review_2026_11_30_month_daily_empty_array, docs_review_2026_11_30_worker_tw_http_502, docs_review_2026_11_30_quotes_fallback, docs_review_2026_11_30_ocr_duplicate_fetch [INFERRED 0.85]
- **Interception layer must guard entry, orders and weights** — docs_audit_2026_10_14_checkinvariants, docs_audit_2026_10_14_orders_units_consistency, docs_audit_2026_10_14_input_validation_gap, docs_audit_2026_10_14_zero_target_weights [INFERRED 0.85]
- **寧可拒絕也不猜：資料不可信時停手的防線** — claude_fail_closed_signal_validation, claude_reject_not_autocorrect_import, claude_no_partial_apply, claude_engine_absent_halts, claude_gates_do_not_advance_state, claude_transfer_split_ask_first, claude_robot_missing_fetch_no_advance [INFERRED 0.85]
- **每日監控的 Issue 生命週期** — claude_one_alert_one_issue, claude_auto_close_recovered_alerts, claude_resolve_by_closing, claude_risk_flip_closes_opposite, claude_weekly_alive_report [INFERRED 0.95]

## Communities (51 total, 6 thin omitted)

### Community 0 - "機器人核心與頁面"
Cohesion: 0.06
Nodes (95): acked(), ackedNow(), ackJump(), activePool(), addPool(), advance(), affordable(), allocation() (+87 more)

### Community 1 - "每日監控 workflow"
Cohesion: 0.06
Nodes (33): runs-on, steps, concurrency, cancel-in-progress, group, default, description, type (+25 more)

### Community 2 - "凍結的舊引擎"
Cohesion: 0.17
Nodes (32): applyPlan(), D_RETS, DEFAULT_INST, esc(), ESC_MAP, fetchAll(), fetchPx(), fin() (+24 more)

### Community 3 - "引擎：計畫與估值"
Cohesion: 0.16
Nodes (27): 目標配置修正值用最大餘數法（0.1 個百分點）, 成本優先用「買入價 × 股數」, 為什麼要動由 planReasons 說明, allocateCash(), auditWeights(), cashTarget(), checkInvariants(), costAfter() (+19 more)

### Community 4 - "網頁狀態與存檔"
Cohesion: 0.11
Nodes (29): backupDue(), cashTWDAfter(), seenOk(), validateImport(), applyPlan() one-click apply holdings, badNum()（無效數字放回原值）, btnExport handler (JSON backup export), btnResetPeak handler (+21 more)

### Community 5 - "第三輪盲點測試"
Cohesion: 0.07
Nodes (10): el(), fs, html, INST, os, page(), path, ROOT (+2 more)

### Community 6 - "11-30 改善研究"
Cohesion: 0.10
Nodes (24): REVIEW-2026-11-30 配置台改善與參考研究, 回測證據層級 (2015起 18.3% / -34.5%), Claude Code 兩輪獨立審查, 連網資料契約測試, 獨立日頻資料來源, 資料健康摘要, Chrome 擴充套件主控台錯誤 (推測來源), fetchAll (抓價入口) (+16 more)

### Community 7 - "測試框架"
Cohesion: 0.12
Nodes (14): get(), once(), INST, okSignal(), PRICES, scenario(), assert, C (+6 more)

### Community 8 - "月檢、轉帳與分割詢問"
Cohesion: 0.12
Nodes (20): answerJump(), answered()（另一分頁已答過就重新檢查）, applyParsed() apply parsed broker holdings, askFlow()（先問是不是轉帳）, askJump()（先問是不是分割）, btnAdd handler (add-cash allocation), btnAuto handler (auto allocate by target), btnMC handler (4-year block bootstrap Monte Carlo) (+12 more)

### Community 9 - "網頁行為測試"
Cohesion: 0.09
Nodes (6): el(), fs, html, page(), path, vm

### Community 10 - "CI 流程"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, test, name, on, pull_request (+14 more)

### Community 11 - "機器人測試"
Cohesion: 0.11
Nodes (14): at(), cfg(), DATES, flat(), fs, go(), IDS, line() (+6 more)

### Community 12 - "回測資料複核"
Cohesion: 0.10
Nodes (17): 「最壞情況」有宣稱無法由 D_RETS 重現, D_RETS：三項宣稱無法重現, all, cagr(), fs, hi, lo, lossProb() (+9 more)

### Community 13 - "平價測試"
Cohesion: 0.13
Nodes (12): el(), fs, LEGACY, legacyPlan(), loadLegacy(), makeSandbox(), path, vm (+4 more)

### Community 14 - "接手指引與多分頁"
Cohesion: 0.11
Nodes (16): 陷阱二：行尾是 CRLF, 陷阱一：git push 被心跳 commit 拒絕（pull --rebase）, 同時開兩個分頁：以最後存檔為準（syncTabs）, /tw 查不到即時價時改用 /quotes, CI 四道關卡（ci.yml）, 本機 CRLF、線上 LF 的位元組換算, 每日監控會自己 push 心跳 commit, PICKUP.md 接手指引 (+8 more)

### Community 15 - "模擬機器人規則"
Cohesion: 0.13
Nodes (13): 打開機器人頁才抓價補算, 台幣匯率單日變動超過兩成視為資料錯誤（cleanFx）, 每次推進都用全部成交紀錄重算現金與股數, 機器人沒算到的：配息、最低手續費、流動性, 被暫停的標的佔著現金，買單等比例縮小, 價格跳動過大先暫停該檔, 當天賣台股、當天買美股，未算交割日（尚未處理）, 機器人備份是獨立格式，與真實持倉備份互相拒收 (+5 more)

### Community 16 - "監控程式 check.js"
Cohesion: 0.16
Nodes (18): aliveAlert(), contractAlert(), DRILL, DRY, fs, get(), HEARTBEAT, isFriday() (+10 more)

### Community 17 - "作業契約與紅線"
Cohesion: 0.23
Nodes (7): AGENTS.md：給 Codex 的作業契約, 🔴 紅線：絕對不要動, CI 四道關卡, 與 Codex 協作的設計（尚未實施）, GitHub Pages 部署（main 分支根目錄）, CLAUDE.md：mars-etf 2x 配置台, .nojekyll

### Community 18 - "網頁重畫與抓價"
Cohesion: 0.22
Nodes (18): freshPrice(), monitorLag(), pnlOf(), pnlTotal(), start() boot (monthly check, or signal/fx/heartbeat when empty), engCtx() engine context builder, fetchHb() monitor heartbeat reader, fetchOnce() parallel market fetch (+10 more)

### Community 19 - "參數與決策路徑"
Cohesion: 0.17
Nodes (13): 🟡 黃區：滿足條件才可以動, 回測資料 D_RETS（432 筆月報酬）, engine.json 機器可讀規格, 已佚失的 STEP 3b Python 回測引擎, 引擎參數 PARAMS（BASE、DEF、CAP、T30、DRIFT、STALE、LADDER、REARM、TRIP_*）, 風險期的持倉頁不標「超出容忍帶」, 三條決策路徑（風險期／再平衡／無動作）, 三層攻守引擎（趨勢 × 波動 × 分層抄底） (+5 more)

### Community 20 - "版面測試"
Cohesion: 0.12
Nodes (6): end, fs, html, path, start, vm

### Community 21 - "外部資料與已知限制"
Cohesion: 0.15
Nodes (11): 陷阱三：index.html 不是單一檔案, Cloudflare Worker（/signal、/fx、/tw、/quotes）, dd 恰為 -35% 時遲滯提早一格鬆綁, 沒有 service worker，離線打不開, 減碼會略微超過 50% 上限, 設定頁沒有「來源」欄位，美股標的只能靠匯入 JSON, Worker 網址存在 localStorage，改預設值不影響已在用的裝置, 已知限制 (+3 more)

### Community 22 - "監控通知規則"
Cohesion: 0.21
Nodes (8): 每日監控, monitor/check.js 的函式, 通知矩陣（會通知／不通知）, 2026-12-23 第三輪：修正轉帳與分割、VIX 過期、代碼重複、監控警報等盲點, Issue #16 風險期開始, Issue #17 風險期結束, 風險旗標翻轉時關閉相反 Issue（monitor/check.js）, STATUS

### Community 23 - "防線與測試架構"
Cohesion: 0.16
Nodes (7): 測試架構, FS, INST, okSignal(), PATH, PRICES, scenario()

### Community 24 - "快照與狀態計算"
Cohesion: 0.19
Nodes (9): 閘門之後的轉帳詢問（askFlow、sinceLast().ask）, 網頁資料流（載入 → fetchAll → runCheck → checkInvariants）, advanceTier(), computeState(), isPos(), peakAfterFlow(), sinceLast(), tierTarget() (+1 more)

### Community 25 - "稽核：月檢資料流"
Cohesion: 0.19
Nodes (12): checkInvariants Interception Layer, P3 2.13 Import Can Replace Worker URL, P1 2.2 Zero Input Validation (validateContext), makePlan Three Decision Paths, Monthly Check Data Flow, P2 2.7 Notification Loop Not Closed, Persistent State S.peak / S.tierTc, Tier Ladder with REARM Hysteresis (+4 more)

### Community 26 - "產生規格與資料集"
Cohesion: 0.15
Nodes (7): fs, out, path, payload, fs, path, R

### Community 27 - "持倉安全設計"
Cohesion: 0.17
Nodes (4): 自動分配只列清單，按「一鍵套用」才寫入持倉, 自動分配的最小交易門檻與引擎相同（0.5%）, ① localStorage etf2x：真實持倉，只在本機, 安全設計對照表：沒有它會怎樣

### Community 28 - "稽核：網頁重複邏輯"
Cohesion: 0.17
Nodes (13): P3 2.11 applyPlan Cash Rounding and Silent Zero Floor, CI Four Gates (contract test deliberately excluded), D_RETS Monthly Returns Dataset, P3 2.10 index.html Glue Has Zero Tests, P3 2.9 index.html Reimplements Engine Formulas, Parity Test vs Frozen Legacy Engine 4916c0a, P3 2.17 Pruning Candidates (engine.json, D_RETS, parity, stress claims), Test Topology (golden / invariant / parity / monitor / dataset / contract) (+5 more)

### Community 29 - "00653L 扳機與心跳"
Cohesion: 0.24
Nodes (8): ③ monitor/heartbeat.json：市場狀態，絕不含持倉, ② Q：記憶體內的市場資料, 狀態模型（各自住在不同地方，互不覆蓋）, Known unfinished work (real iPhone/Safari testing), 00653L 扳機遲滯（commit 38286bc）, numOk(), tripwireArmed(), tripwireHeld()

### Community 30 - "監控測試"
Cohesion: 0.17
Nodes (5): FS, PATH, ROOT, src, wfCode

### Community 31 - "本機伺服器與交付檢查"
Cohesion: 0.18
Nodes (8): 交付前檢查清單, 🟢 綠區：可以放手做（CSS、版面、文案、無障礙、效能、文件）, 四頁四寬版面量測 (360/390/768/1440), fs, http, path, ROOT, TYPE

### Community 32 - "今日頁與視覺規範"
Cohesion: 0.18
Nodes (6): index.html (2x 配置台 PWA), :root 設計代幣（顏色、字級、間距）, Drawdown tier ladder (0/-30/-40/-50/-60), One-line verdict card (要不要動、動什麼), 持倉（#view-hold）, 今日（#view-today）

### Community 33 - "決策不住在呈現層"
Cohesion: 0.20
Nodes (6): 四個頁面的職責不要混（today／hold／set／more）, 備份與進階在 #view-more，不在設定頁, 備份提醒：從沒備份或超過 35 天（backupDue）, 機器人畫面上的話由 robot.js 產生, 四個執行環境（瀏覽器、Actions、Worker、本機 Node）, index.html 頁面職責（today／hold／robot／set／more）

### Community 34 - "截圖辨識"
Cohesion: 0.24
Nodes (9): fixOcrCodes 把句點當成 L 的混淆, 截圖辨識主程式的完整性指紋（TESS_SRI）, fixOcrCodes(), sameOcrGroup(), handleImage() screenshot OCR pipeline, loadTesseract() CDN loader, ocrScore() parser-verified OCR ranking, prepVariants() grayscale + binarized image variants (+1 more)

### Community 35 - "文件分工與紀錄規則"
Cohesion: 0.24
Nodes (6): 本機工作日誌（.notes/JOURNAL.md）, 給接手 LLM 的閱讀指引, 四份文件的分工（CLAUDE／ARCHITECTURE／HANDOVER／AGENTS）, 新機器第一次 --update 會重抓全部文件, 圖譜已知缺口已於 2026-11-30 重建後消失, 知識圖譜 graphify-out

### Community 36 - "稽核：策略分散"
Cohesion: 0.22
Nodes (10): mars-etf Full Audit 2026-10-14, Cloudflare Worker (risk_flag / armed source), Layered Architecture (presentation / decision / monitor / test), P3 2.14 Offline Failure Regression (no service worker), P1 2.1 Invariants Do Not Check Orders vs Units, PARAMS (single source of strategy parameters), Four-Phase Remediation Plan, Strategy Logic Scattered Across Four Places (+2 more)

### Community 37 - "介面檢討第二輪"
Cohesion: 0.20
Nodes (7): allocateCash, Add-Funds Calculator Had No Gate (btnAdd), EG.gateReasons Five Gates, OCR Lost P&L Sign, Cost via Three-Number Cross-Derivation (PR #12), Cost From Buy Price x Shares, openDaysBehind (trading-day staleness display), UI Review Round 2 2026-11-03

### Community 38 - "資料閘門與過期"
Cohesion: 0.39
Nodes (7): 月檢閘門清單（訊號、旗標、報價、過期、匯率、重複、孤兒持股、疑似分割）, 過期報價與匯率當成缺價（freshPrice）, 閘門表（gateReasons，現列八項）, gateReasons(), oldestAsof(), openDaysBehind(), staleDays()

### Community 39 - "稽核：監控"
Cohesion: 0.25
Nodes (8): P2 2.6 Cron Delay (median 5h, top-of-hour congestion), Daily Monitor Workflow (issue-on-exception), P2 2.8 Silence Indistinguishable (Dead Man's Switch), P3 2.15 Heartbeat Push Without Pull, MIN_TRADE_FRACTION (0.5% vs bare 0.2%), 2.18 Self-Refuted Hypotheses, P3 2.12 Inaccurate 'No Trade After Rounding' Message, P3 2.16 Stale Alert Title Changes Daily (dedup fails)

### Community 40 - "凍結舊碼工具"
Cohesion: 0.25
Nodes (6): { execSync }, fs, html, m, OUT, path

### Community 41 - "貼庫存與辨識檢討"
Cohesion: 0.33
Nodes (6): fixOcrCodes (L/1 confusion repair), parseBrokerPaste (shares x price ~ value check), OCR psm6 + Dual Preprocessing, Parser Picks Winner, OCR Period-for-L Confusion (00647.), Pasted Holdings Are Complete (diffHoldings / applyParsed), Tesseract.js On-Demand OCR for Broker Screenshots

### Community 42 - "多寬度量測"
Cohesion: 0.33
Nodes (6): CSS Specificity Tie Pitfalls, Live Deployment Verification (cache-bust, LF vs CRLF sizes), .instrow Instrument Row Two-Line Layout, Multi-Width Overflow Measurement Method, .strip.lead Headline Strip Layout, UI Full Review 2026-11-03

### Community 43 - "存活回報與延遲"
Cohesion: 0.50
Nodes (4): 監控超過 5 天沒更新，網頁提醒（monitorLag）, 每週五存活回報, Issue #15 每週存活回報, slotDay()

### Community 45 - "換機交接"
Cohesion: 0.50
Nodes (3): etf2x-changelog.json (holdings backup outside repo), Machine Handover Guide (2026-11-09), Things git clone does not carry

## Knowledge Gaps
- **41 isolated node(s):** `Worker /tw 間歇性 HTTP 502`, `陷阱二：行尾是 CRLF`, `etf2x-changelog.json (holdings backup outside repo)`, `P2 2.7 Notification Loop Not Closed`, `auditWeights + Largest-Remainder Fix to 100%` (+36 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 260 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `交付前檢查清單` connect `本機伺服器與交付檢查` to `作業契約與紅線`, `產生規格與資料集`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `live()` (e.g. with `engine.js` and `hasId()`) actually correct?**
  _`live()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Worker /tw 間歇性 HTTP 502`, `陷阱二：行尾是 CRLF`, `etf2x-changelog.json (holdings backup outside repo)` to the rest of the system?**
  _41 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `機器人核心與頁面` be split into smaller, more focused modules?**
  _Cohesion score 0.05638544077424784 - nodes in this community are weakly interconnected._
- **Why does `四頁四寬版面量測 (360/390/768/1440)` connect `本機伺服器與交付檢查` to `11-30 改善研究`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Should `每日監控 workflow` be split into smaller, more focused modules?**
  _Cohesion score 0.058823529411764705 - nodes in this community are weakly interconnected._
- **Why does `REVIEW-2026-11-30 配置台改善與參考研究` connect `11-30 改善研究` to `本機伺服器與交付檢查`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._