# Graph Report - mars-etf  (2026-12-01)

## Corpus Check
- Corpus is ~36,326 words - fits in a single context window. You may not need a graph.

## Summary
- 531 nodes · 811 edges · 39 communities (28 shown, 11 thin omitted)
- Extraction: 88% EXTRACTED · 12% INFERRED · 0% AMBIGUOUS · INFERRED: 98 edges (avg confidence: 0.84)
- Token cost: 243,721 input · 0 output

## Community Hubs (Navigation)
- 接手指引與參考研究
- 測試骨架與斷言
- 參數產生與 UI 回歸測試
- 每日監控排程
- 凍結的平價參照
- 網頁流程與閘門
- 監控程式與測試
- 引擎決策與估值
- CI 工作流
- 回測資料驗證腳本
- 匯入匯出與套用
- 平價測試機制
- 策略規格與單一真相
- 決策流程與稽核缺陷
- 券商貼上與截圖 OCR
- 測試拓撲與頁面重整
- Codex 契約與版面規矩
- 紅線與部署
- 狀態模型與閘門
- 2026-10 稽核總覽
- 加碼閘門與資料新鮮度
- 每日監控與 Issue 閉環
- 防線與測試方法
- 監控排程缺陷
- 外部相依與已知限制
- OCR 修補與解析
- 估值與模擬
- 版面量測與 CSS 陷阱
- 搬機交接
- CRLF 行尾(AGENTS)
- Codex 協作計畫
- CRLF 行尾(架構)
- fmt 格式化

## God Nodes (most connected - your core abstractions)
1. `render() main redraw` - 17 edges
2. `配置台改善與參考研究 (REVIEW-2026-11-30)` - 16 edges
3. `live()` - 14 edges
4. `runCheck()` - 13 edges
5. `runCheck() monthly check` - 13 edges
6. `render()` - 12 edges
7. `fetchAll() parallel market fetch` - 12 edges
8. `describe()` - 10 edges
9. `it()` - 10 edges
10. `Daily Monitor` - 10 edges

## Surprising Connections (you probably didn't know these)
- `Gates do not advance peak/tier state` --rationale_for--> `gateReasons()`  [INFERRED]
  index.html → engine/engine.js
- `btnAuto handler (auto allocate by target)` --calls--> `targetWeight()`  [EXTRACTED]
  index.html → engine/engine.js
- `renderWeights()` --calls--> `targetWeight()`  [EXTRACTED]
  index.html → engine/engine.js
- `render() main redraw` --calls--> `pnlTotal()`  [EXTRACTED]
  index.html → engine/engine.js
- `applyPlan() one-click apply holdings` --calls--> `costAfter()`  [EXTRACTED]
  index.html → engine/engine.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Engine Safety Defense Layers (fail closed, gates, invariants, guards)** — claude_fail_closed_signal_validation, claude_gates_do_not_advance_state, claude_invariant_interception, claude_three_sided_guards, claude_reject_not_autocorrect_import, claude_no_partial_apply, claude_engine_absent_halts [EXTRACTED 1.00]
- **Daily Monitor Issue Lifecycle Policy** — claude_weekly_alive_report, claude_resolve_by_closing, claude_risk_flip_closes_opposite, docs_architecture_notification_matrix [INFERRED 0.85]
- **Tripwire Hysteresis State Flow via Public Heartbeat** — claude_tripwire_hysteresis, docs_architecture_heartbeat_loop, docs_architecture_heartbeat_json, claude_daily_monitor, claude_cloudflare_worker [EXTRACTED 1.00]
- **Interception layer must guard entry, orders and weights** — docs_audit_2026_10_14_checkinvariants, docs_audit_2026_10_14_orders_units_consistency, docs_audit_2026_10_14_input_validation_gap, docs_audit_2026_10_14_zero_target_weights [INFERRED 0.85]
- **Daily monitor notification trustworthiness defects** — docs_audit_2026_10_14_tripwire_no_hysteresis, docs_audit_2026_10_14_cron_delay, docs_audit_2026_10_14_notification_loop, docs_audit_2026_10_14_dead_mans_switch, docs_audit_2026_10_14_stale_alert_dedup, docs_audit_2026_10_14_heartbeat_push_no_pull [EXTRACTED 1.00]
- **Broker screenshot OCR to holdings pipeline** — docs_ui_review_2026_11_03_tesseract_ocr, docs_ui_review_2026_11_03_round2_ocr_dual_preprocessing, docs_ui_review_2026_11_03_fixocrcodes, docs_ui_review_2026_11_03_parsebrokerpaste, docs_ui_review_2026_11_03_round2_cost_from_buy_price [INFERRED 0.85]
- **Monthly check flow (fetch -> gate -> plan -> invariants -> apply)** — index_runcheck, index_fetchall, engine_engine_gatereasons, index_makeplan, engine_engine_checkinvariants, index_applyplan, index_setverdict [EXTRACTED 1.00]
- **Broker holdings import pipeline (screenshot OCR / paste -> parse -> diff -> apply)** — index_handleimage, index_prepvariants, index_ocrscore, index_btnparse_onclick, engine_engine_parsebrokerpaste, engine_engine_diffholdings, index_applyparsed [EXTRACTED 1.00]
- **UI-side safety rails (fail closed, no state advance on gate, import confirm, engine-absent stop)** — index_fail_closed_signal_lamp, index_gate_no_state_advance, index_worker_url_import_confirm, index_engine_missing_guard, index_paste_full_inventory [INFERRED 0.85]
- **六個參考開源專案 (只借鑑設計原則)** — docs_review_2026_11_30_ghostfolio, docs_review_2026_11_30_wealthfolio, docs_review_2026_11_30_portfolio_performance, docs_review_2026_11_30_openbb, docs_review_2026_11_30_quantstats, docs_review_2026_11_30_riskfolio_lib [EXTRACTED 1.00]
- **2026-11-30 本輪改善 (資料健康 / 分享遮蔽 / 月檢檢核 / 舊訂單撤除)** — docs_review_2026_11_30_data_health_summary, docs_review_2026_11_30_share_mode_masking, docs_review_2026_11_30_monthly_check_checklist, docs_review_2026_11_30_stale_order_fix [EXTRACTED 1.00]
- **這個 repo 的三個陷阱** — docs_pickup_push_rejected_trap, docs_pickup_push_is_deploy, docs_pickup_crlf_line_endings [EXTRACTED 1.00]

## Communities (39 total, 11 thin omitted)

### Community 0 - "接手指引與參考研究"
Cohesion: 0.06
Nodes (35): PICKUP.md 接手指引, 候選事項 (非待辦), 與 Codex 協作 (尚未實施), 四份文件的分工 (CLAUDE.md / ARCHITECTURE / HANDOVER / AGENTS), 知識圖譜 graphify-out, Issue #15 每週存活回報, Issue #16 風險期開始, Issue #17 風險期結束 (+27 more)

### Community 1 - "測試骨架與斷言"
Cohesion: 0.07
Nodes (22): fs, path, R, INST, okSignal(), PRICES, scenario(), FS (+14 more)

### Community 2 - "參數產生與 UI 回歸測試"
Cohesion: 0.06
Nodes (21): fs, out, path, payload, { execSync }, fs, html, m (+13 more)

### Community 3 - "每日監控排程"
Cohesion: 0.06
Nodes (32): runs-on, steps, concurrency, cancel-in-progress, group, default, description, type (+24 more)

### Community 4 - "凍結的平價參照"
Cohesion: 0.17
Nodes (32): applyPlan(), D_RETS, DEFAULT_INST, esc(), ESC_MAP, fetchAll(), fetchPx(), fin() (+24 more)

### Community 5 - "網頁流程與閘門"
Cohesion: 0.11
Nodes (26): advanceTier(), gateReasons(), staleDays(), tierTarget(), Boot IIFE (signal/fx/heartbeat then runCheck), btnAdd handler (add-cash allocation), btnAuto handler (auto allocate by target), Data-terminal visual style (1px accent selection, mono numbers, <3% accent budget) (+18 more)

### Community 6 - "監控程式與測試"
Cohesion: 0.10
Nodes (22): aliveAlert(), contractAlert(), DRILL, DRY, evaluate(), fs, get(), HEARTBEAT (+14 more)

### Community 7 - "引擎決策與估值"
Cohesion: 0.18
Nodes (23): allocateCash(), auditWeights(), checkInvariants(), costAfter(), derivedRisk(), diffHoldings(), hasId(), live() (+15 more)

### Community 8 - "CI 工作流"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, test, name, on, pull_request (+14 more)

### Community 9 - "回測資料驗證腳本"
Cohesion: 0.11
Nodes (15): all, cagr(), fs, hi, lo, lossProb(), path, path2000 (+7 more)

### Community 10 - "匯入匯出與套用"
Cohesion: 0.12
Nodes (15): cashTWDAfter(), validateImport(), applyPlan() one-click apply holdings, btnExport handler (JSON backup export), btnResetPeak handler, DEFAULT_INST (six default 2x ETFs, core/sat pockets), impFile handler (JSON backup import), initUI() (+7 more)

### Community 11 - "平價測試機制"
Cohesion: 0.15
Nodes (12): el(), fs, LEGACY, legacyPlan(), loadLegacy(), makeSandbox(), path, vm (+4 more)

### Community 12 - "策略規格與單一真相"
Cohesion: 0.16
Nodes (6): mars-etf 2x Allocation Desk, Engine PARAMS (BASE, DEF, CAP, T30, DRIFT, STALE, LADDER, REARM, TRIP_*), engine.js 37 Functions in Seven Layers, Four Runtime Environments (Browser, Actions, Worker, Node Tests), Heartbeat Feedback Loop (Monitor -> heartbeat.json -> Web Page), Known unfinished work (real iPhone/Safari testing)

### Community 13 - "決策流程與稽核缺陷"
Cohesion: 0.19
Nodes (12): checkInvariants Interception Layer, P3 2.13 Import Can Replace Worker URL, P1 2.2 Zero Input Validation (validateContext), makePlan Three Decision Paths, Monthly Check Data Flow, P2 2.7 Notification Loop Not Closed, Persistent State S.peak / S.tierTc, Tier Ladder with REARM Hysteresis (+4 more)

### Community 14 - "券商貼上與截圖 OCR"
Cohesion: 0.19
Nodes (10): fixOcrCodes(), parseBrokerPaste(), sameOcrGroup(), applyParsed() apply parsed broker holdings, btnParse handler (broker paste preview/diff), handleImage() screenshot OCR pipeline, loadTesseract() CDN loader, ocrScore() parser-verified OCR ranking (+2 more)

### Community 15 - "測試拓撲與頁面重整"
Cohesion: 0.17
Nodes (13): P3 2.11 applyPlan Cash Rounding and Silent Zero Floor, CI Four Gates (contract test deliberately excluded), D_RETS Monthly Returns Dataset, P3 2.10 index.html Glue Has Zero Tests, P3 2.9 index.html Reimplements Engine Formulas, Parity Test vs Frozen Legacy Engine 4916c0a, P3 2.17 Pruning Candidates (engine.json, D_RETS, parity, stress claims), Test Topology (golden / invariant / parity / monitor / dataset / contract) (+5 more)

### Community 16 - "Codex 契約與版面規矩"
Cohesion: 0.20
Nodes (5): AGENTS.md Codex Work Contract, Dark terminal style with green accent #3ddc97, Pre-delivery checklist, Four views (#view-today/#view-hold/#view-set/#view-more), engine.json Machine-Readable Spec

### Community 17 - "紅線與部署"
Cohesion: 0.27
Nodes (4): CI Four Gates, GitHub Pages Deployment from main, Local Work Journal (.notes/JOURNAL.md), .nojekyll File

### Community 18 - "狀態模型與閘門"
Cohesion: 0.24
Nodes (8): Three Decision Paths (Risk / Normal-Rebalance / Hold), Five Gates (gateReasons), monitor/heartbeat.json Market State, localStorage etf2x Holdings State, Daily Monitor Self-Pushes Heartbeat Commits, Q In-Memory Market Data, Three-Part State Model, Web Data Flow (load -> fetchAll -> runCheck -> checkInvariants)

### Community 19 - "2026-10 稽核總覽"
Cohesion: 0.22
Nodes (10): mars-etf Full Audit 2026-10-14, Cloudflare Worker (risk_flag / armed source), Layered Architecture (presentation / decision / monitor / test), P3 2.14 Offline Failure Regression (no service worker), P1 2.1 Invariants Do Not Check Orders vs Units, PARAMS (single source of strategy parameters), Four-Phase Remediation Plan, Strategy Logic Scattered Across Four Places (+2 more)

### Community 20 - "加碼閘門與資料新鮮度"
Cohesion: 0.20
Nodes (7): allocateCash, Add-Funds Calculator Had No Gate (btnAdd), EG.gateReasons Five Gates, OCR Lost P&L Sign, Cost via Three-Number Cross-Derivation (PR #12), Cost From Buy Price x Shares, openDaysBehind (trading-day staleness display), UI Review Round 2 2026-11-03

### Community 21 - "每日監控與 Issue 閉環"
Cohesion: 0.31
Nodes (4): git push rejected by heartbeat commits (pull --rebase), Daily Monitor, monitor/check.js 11 Functions, Notification Matrix

### Community 23 - "監控排程缺陷"
Cohesion: 0.25
Nodes (8): P2 2.6 Cron Delay (median 5h, top-of-hour congestion), Daily Monitor Workflow (issue-on-exception), P2 2.8 Silence Indistinguishable (Dead Man's Switch), P3 2.15 Heartbeat Push Without Pull, MIN_TRADE_FRACTION (0.5% vs bare 0.2%), 2.18 Self-Refuted Hypotheses, P3 2.12 Inaccurate 'No Trade After Rounding' Message, P3 2.16 Stale Alert Title Changes Daily (dedup fails)

### Community 24 - "外部相依與已知限制"
Cohesion: 0.33
Nodes (4): Cloudflare Worker (/signal /fx /tw /quotes), D_RETS Backtest Dataset (432 Monthly Returns), Lost STEP 3b Python Backtest Engine, Known Limitations Table

### Community 25 - "OCR 修補與解析"
Cohesion: 0.33
Nodes (6): fixOcrCodes (L/1 confusion repair), parseBrokerPaste (shares x price ~ value check), OCR psm6 + Dual Preprocessing, Parser Picks Winner, OCR Period-for-L Confusion (00647.), Pasted Holdings Are Complete (diffHoldings / applyParsed), Tesseract.js On-Demand OCR for Broker Screenshots

### Community 26 - "估值與模擬"
Cohesion: 0.33
Nodes (7): computeState(), isPos(), totals(), btnMC handler (4-year block bootstrap Monte Carlo), capNow() portfolio total value, dRets() lazy loader for data/d_rets.json, totals()

### Community 27 - "版面量測與 CSS 陷阱"
Cohesion: 0.33
Nodes (6): CSS Specificity Tie Pitfalls, Live Deployment Verification (cache-bust, LF vs CRLF sizes), .instrow Instrument Row Two-Line Layout, Multi-Width Overflow Measurement Method, .strip.lead Headline Strip Layout, UI Full Review 2026-11-03

### Community 28 - "搬機交接"
Cohesion: 0.50
Nodes (3): etf2x-changelog.json (holdings backup outside repo), Machine Handover Guide (2026-11-09), Things git clone does not carry

## Knowledge Gaps
- **39 isolated node(s):** `Dark terminal style with green accent #3ddc97`, `Four views (#view-today/#view-hold/#view-set/#view-more)`, `git push rejected by heartbeat commits (pull --rebase)`, `CRLF line endings (online bytes = local bytes - CRLF count)`, `mars-etf 2x Allocation Desk` (+34 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 207 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **11 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `回測證據層級 (2015 起 18.3% / -34.5%)` connect `接手指引與參考研究` to `回測資料驗證腳本`?**
  _High betweenness centrality (0.079) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `live()` (e.g. with `engine.js` and `hasId()`) actually correct?**
  _`live()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Dark terminal style with green accent #3ddc97`, `Four views (#view-today/#view-hold/#view-set/#view-more)`, `git push rejected by heartbeat commits (pull --rebase)` to the rest of the system?**
  _39 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `接手指引與參考研究` be split into smaller, more focused modules?**
  _Cohesion score 0.06290471785383904 - nodes in this community are weakly interconnected._
- **Should `測試骨架與斷言` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._
- **Should `參數產生與 UI 回歸測試` be split into smaller, more focused modules?**
  _Cohesion score 0.05689900426742532 - nodes in this community are weakly interconnected._
- **Should `每日監控排程` be split into smaller, more focused modules?**
  _Cohesion score 0.06060606060606061 - nodes in this community are weakly interconnected._