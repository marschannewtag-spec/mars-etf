# Graph Report - mars-etf  (2026-11-30)

## Corpus Check
- Corpus is ~35,781 words - fits in a single context window. You may not need a graph.

## Summary
- 478 nodes · 741 edges · 37 communities (31 shown, 6 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 84 edges (avg confidence: 0.85)
- Token cost: 118,863 input · 0 output

## Community Hubs (Navigation)
- 測試骨架與斷言
- 每日監控排程
- 凍結的平價參照
- 參數產生與資料集測試
- 監控程式與測試
- 網頁流程與閘門
- CI 工作流
- 回測資料驗證腳本
- 引擎決策與估值
- 平價測試機制
- 紅線與安全防線
- 券商貼上與截圖 OCR
- 狀態模型與心跳迴路
- 決策流程與稽核缺陷
- 每日監控與 Issue 閉環
- 測試拓撲與頁面重整
- Codex 契約與版面規矩
- 參數、閘門與決策路徑
- 2026-10 稽核總覽
- 加碼閘門與資料新鮮度
- 呈現層渲染
- 外部相依與已知限制
- 專案定位與維護規則
- 監控排程缺陷
- 匯入匯出與資料來源
- 模擬、估值與快取
- OCR 修補與解析
- 版面量測與 CSS 陷阱
- 訊號驗證與扳機
- 現金與套用
- 搬機交接
- CRLF 行尾

## God Nodes (most connected - your core abstractions)
1. `render() dashboard + holdings` - 18 edges
2. `live()` - 14 edges
3. `runCheck()` - 13 edges
4. `render()` - 12 edges
5. `Daily Monitor` - 10 edges
6. `runCheck() monthly check` - 10 edges
7. `steps` - 9 edges
8. `priceTWD()` - 9 edges
9. `LIVE()` - 9 edges
10. `describe()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `Auto-allocate handler (btnAuto)` --calls--> `targetWeight()`  [EXTRACTED]
  index.html → engine/engine.js
- `render() dashboard + holdings` --calls--> `targetWeight()`  [EXTRACTED]
  index.html → engine/engine.js
- `renderWeights()` --calls--> `targetWeight()`  [EXTRACTED]
  index.html → engine/engine.js
- `totals() wrapper` --calls--> `totals()`  [EXTRACTED]
  index.html → engine/engine.js
- `render() dashboard + holdings` --calls--> `pnlTotal()`  [EXTRACTED]
  index.html → engine/engine.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Engine Safety Defense Layers (fail closed, gates, invariants, guards)** — claude_fail_closed_signal_validation, claude_gates_do_not_advance_state, claude_invariant_interception, claude_three_sided_guards, claude_reject_not_autocorrect_import, claude_no_partial_apply, claude_engine_absent_halts [EXTRACTED 1.00]
- **Daily Monitor Issue Lifecycle Policy** — claude_weekly_alive_report, claude_resolve_by_closing, claude_risk_flip_closes_opposite, docs_architecture_notification_matrix, docs_pickup_risk_period_issues_16_17 [INFERRED 0.85]
- **Tripwire Hysteresis State Flow via Public Heartbeat** — claude_tripwire_hysteresis, docs_architecture_heartbeat_loop, docs_architecture_heartbeat_json, claude_daily_monitor, claude_cloudflare_worker [EXTRACTED 1.00]
- **Interception layer must guard entry, orders and weights** — docs_audit_2026_10_14_checkinvariants, docs_audit_2026_10_14_orders_units_consistency, docs_audit_2026_10_14_input_validation_gap, docs_audit_2026_10_14_zero_target_weights [INFERRED 0.85]
- **Daily monitor notification trustworthiness defects** — docs_audit_2026_10_14_tripwire_no_hysteresis, docs_audit_2026_10_14_cron_delay, docs_audit_2026_10_14_notification_loop, docs_audit_2026_10_14_dead_mans_switch, docs_audit_2026_10_14_stale_alert_dedup, docs_audit_2026_10_14_heartbeat_push_no_pull [EXTRACTED 1.00]
- **Broker screenshot OCR to holdings pipeline** — docs_ui_review_2026_11_03_tesseract_ocr, docs_ui_review_2026_11_03_round2_ocr_dual_preprocessing, docs_ui_review_2026_11_03_fixocrcodes, docs_ui_review_2026_11_03_parsebrokerpaste, docs_ui_review_2026_11_03_round2_cost_from_buy_price [INFERRED 0.85]
- **Monthly check flow: fetch, gate, render, plan, apply** — index_runcheck, index_fetchall, engine_engine_gatereasons, index_render, index_makeplan, index_applyplan, index_setverdict [EXTRACTED 1.00]
- **Broker holdings ingest: screenshot OCR, parse, diff preview, apply** — index_handleimage, index_prepvariants, index_ocrscore, index_btnparse_onclick, index_applyparsed, engine_engine_parsebrokerpaste, engine_engine_diffholdings [EXTRACTED 1.00]
- **Fail-closed safeguards in presentation layer** — index_fail_closed_lamp, index_gates_no_state_advance, index_engine_missing_guard, index_import_worker_confirm, index_paste_is_full_inventory [INFERRED 0.85]

## Communities (37 total, 6 thin omitted)

### Community 0 - "測試骨架與斷言"
Cohesion: 0.08
Nodes (19): INST, okSignal(), PRICES, scenario(), FS, INST, okSignal(), PATH (+11 more)

### Community 1 - "每日監控排程"
Cohesion: 0.06
Nodes (32): runs-on, steps, concurrency, cancel-in-progress, group, default, description, type (+24 more)

### Community 2 - "凍結的平價參照"
Cohesion: 0.17
Nodes (32): applyPlan(), D_RETS, DEFAULT_INST, esc(), ESC_MAP, fetchAll(), fetchPx(), fin() (+24 more)

### Community 3 - "參數產生與資料集測試"
Cohesion: 0.08
Nodes (18): fs, out, path, payload, fs, path, R, { execSync } (+10 more)

### Community 4 - "監控程式與測試"
Cohesion: 0.10
Nodes (22): aliveAlert(), contractAlert(), DRILL, DRY, evaluate(), fs, get(), HEARTBEAT (+14 more)

### Community 5 - "網頁流程與閘門"
Cohesion: 0.12
Nodes (19): gateReasons(), openDaysBehind(), staleDays(), Startup IIFE (initial signal load), Add-cash simulation handler (btnAdd), Auto-allocate handler (btnAuto), Drawdown tier ladder (0/-30/-40/-50/-60), fetchAll() parallel market fetch (+11 more)

### Community 6 - "CI 工作流"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, test, name, on, pull_request (+14 more)

### Community 7 - "回測資料驗證腳本"
Cohesion: 0.11
Nodes (15): all, cagr(), fs, hi, lo, lossProb(), path, path2000 (+7 more)

### Community 8 - "引擎決策與估值"
Cohesion: 0.27
Nodes (18): advanceTier(), allocateCash(), auditWeights(), checkInvariants(), costAfter(), diffHoldings(), hasId(), live() (+10 more)

### Community 9 - "平價測試機制"
Cohesion: 0.15
Nodes (12): el(), fs, LEGACY, legacyPlan(), loadLegacy(), makeSandbox(), path, vm (+4 more)

### Community 10 - "紅線與安全防線"
Cohesion: 0.18
Nodes (4): CI Four Gates, GitHub Pages Deployment from main, .nojekyll File, Test Architecture (7 Test Files, 282 Cases)

### Community 11 - "券商貼上與截圖 OCR"
Cohesion: 0.15
Nodes (11): fixOcrCodes(), parseBrokerPaste(), sameOcrGroup(), applyParsed(), Broker paste parse + diff preview (btnParse), handleImage() screenshot OCR, loadTesseract(), ocrScore() (+3 more)

### Community 12 - "狀態模型與心跳迴路"
Cohesion: 0.16
Nodes (10): CRLF Local vs LF Served Line Endings, monitor/heartbeat.json Market State, Heartbeat Feedback Loop (Monitor -> heartbeat.json -> Web Page), index.html Thin Wrappers over EG, localStorage etf2x Holdings State, Daily Monitor Self-Pushes Heartbeat Commits, Q In-Memory Market Data, Three-Part State Model (+2 more)

### Community 13 - "決策流程與稽核缺陷"
Cohesion: 0.19
Nodes (12): checkInvariants Interception Layer, P3 2.13 Import Can Replace Worker URL, P1 2.2 Zero Input Validation (validateContext), makePlan Three Decision Paths, Monthly Check Data Flow, P2 2.7 Notification Loop Not Closed, Persistent State S.peak / S.tierTc, Tier Ladder with REARM Hysteresis (+4 more)

### Community 14 - "每日監控與 Issue 閉環"
Cohesion: 0.21
Nodes (7): git push rejected by heartbeat commits (pull --rebase), Daily Monitor, monitor/check.js 11 Functions, Notification Matrix, Known unfinished work (real iPhone/Safari testing), Current State Snapshot (2026-11-30), Risk Period Issues #16 / #17 (2026-11)

### Community 15 - "測試拓撲與頁面重整"
Cohesion: 0.17
Nodes (13): P3 2.11 applyPlan Cash Rounding and Silent Zero Floor, CI Four Gates (contract test deliberately excluded), D_RETS Monthly Returns Dataset, P3 2.10 index.html Glue Has Zero Tests, P3 2.9 index.html Reimplements Engine Formulas, Parity Test vs Frozen Legacy Engine 4916c0a, P3 2.17 Pruning Candidates (engine.json, D_RETS, parity, stress claims), Test Topology (golden / invariant / parity / monitor / dataset / contract) (+5 more)

### Community 16 - "Codex 契約與版面規矩"
Cohesion: 0.20
Nodes (5): AGENTS.md Codex Work Contract, Dark terminal style with green accent #3ddc97, Pre-delivery checklist, Four views (#view-today/#view-hold/#view-set/#view-more), engine.json Machine-Readable Spec

### Community 17 - "參數、閘門與決策路徑"
Cohesion: 0.22
Nodes (4): Engine PARAMS (BASE, DEF, CAP, T30, DRIFT, STALE, LADDER, REARM, TRIP_*), Three Decision Paths (Risk / Normal-Rebalance / Hold), engine.js 37 Functions in Seven Layers, Five Gates (gateReasons)

### Community 18 - "2026-10 稽核總覽"
Cohesion: 0.22
Nodes (10): mars-etf Full Audit 2026-10-14, Cloudflare Worker (risk_flag / armed source), Layered Architecture (presentation / decision / monitor / test), P3 2.14 Offline Failure Regression (no service worker), P1 2.1 Invariants Do Not Check Orders vs Units, PARAMS (single source of strategy parameters), Four-Phase Remediation Plan, Strategy Logic Scattered Across Four Places (+2 more)

### Community 19 - "加碼閘門與資料新鮮度"
Cohesion: 0.20
Nodes (7): allocateCash, Add-Funds Calculator Had No Gate (btnAdd), EG.gateReasons Five Gates, OCR Lost P&L Sign, Cost via Three-Number Cross-Derivation (PR #12), Cost From Buy Price x Shares, openDaysBehind (trading-day staleness display), UI Review Round 2 2026-11-03

### Community 20 - "呈現層渲染"
Cohesion: 0.27
Nodes (9): esc(), initUI(), log(), makePlan() presentation wrapper, orderText(), renderAudit(), renderLog(), renderUnits() (+1 more)

### Community 21 - "外部相依與已知限制"
Cohesion: 0.25
Nodes (6): Cloudflare Worker (/signal /fx /tw /quotes), Codex Collaboration Plan (Not Implemented), D_RETS Backtest Dataset (432 Monthly Returns), Lost STEP 3b Python Backtest Engine, Known Limitations Table, Candidate Next Work (Not Todos)

### Community 22 - "專案定位與維護規則"
Cohesion: 0.25
Nodes (5): Local Work Journal (.notes/JOURNAL.md), mars-etf 2x Allocation Desk, Four Runtime Environments (Browser, Actions, Worker, Node Tests), Division of Labor Among Handover Documents, Knowledge Graph Rebuild 2026-11-30 (465 Nodes)

### Community 23 - "監控排程缺陷"
Cohesion: 0.25
Nodes (8): P2 2.6 Cron Delay (median 5h, top-of-hour congestion), Daily Monitor Workflow (issue-on-exception), P2 2.8 Silence Indistinguishable (Dead Man's Switch), P3 2.15 Heartbeat Push Without Pull, MIN_TRADE_FRACTION (0.5% vs bare 0.2%), 2.18 Self-Refuted Hypotheses, P3 2.12 Inaccurate 'No Trade After Rounding' Message, P3 2.16 Stale Alert Title Changes Daily (dedup fails)

### Community 24 - "匯入匯出與資料來源"
Cohesion: 0.25
Nodes (7): validateImport(), Export JSON backup handler, Reset peak / tier handler, Cloudflare Worker data source (/signal /fx /tw /quotes), DEFAULT_INST, Import JSON backup handler, S (etf2x localStorage state)

### Community 25 - "模擬、估值與快取"
Cohesion: 0.25
Nodes (7): 4-year Monte Carlo block bootstrap (btnMC), capNow() actual portfolio value, dRets(), engCtx(), Q (quote/signal cache), totals() wrapper, Worst-case backtest table (CAGR 15.2%, MaxDD -62.6%)

### Community 26 - "OCR 修補與解析"
Cohesion: 0.33
Nodes (6): fixOcrCodes (L/1 confusion repair), parseBrokerPaste (shares x price ~ value check), OCR psm6 + Dual Preprocessing, Parser Picks Winner, OCR Period-for-L Confusion (00647.), Pasted Holdings Are Complete (diffHoldings / applyParsed), Tesseract.js On-Demand OCR for Broker Screenshots

### Community 27 - "版面量測與 CSS 陷阱"
Cohesion: 0.33
Nodes (6): CSS Specificity Tie Pitfalls, Live Deployment Verification (cache-bust, LF vs CRLF sizes), .instrow Instrument Row Two-Line Layout, Multi-Width Overflow Measurement Method, .strip.lead Headline Strip Layout, UI Full Review 2026-11-03

### Community 28 - "訊號驗證與扳機"
Cohesion: 0.40
Nodes (6): derivedRisk(), numOk(), riskAgrees(), tripwireArmed(), tripwireHeld(), validateSignal()

### Community 29 - "現金與套用"
Cohesion: 0.50
Nodes (5): cashTWDAfter(), computeState(), isPos(), totals(), applyPlan() one-click apply

### Community 30 - "搬機交接"
Cohesion: 0.50
Nodes (3): etf2x-changelog.json (holdings backup outside repo), Machine Handover Guide (2026-11-09), Things git clone does not carry

## Knowledge Gaps
- **29 isolated node(s):** `Dark terminal style with green accent #3ddc97`, `Four views (#view-today/#view-hold/#view-set/#view-more)`, `git push rejected by heartbeat commits (pull --rebase)`, `CRLF line endings (online bytes = local bytes - CRLF count)`, `Local Work Journal (.notes/JOURNAL.md)` (+24 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 180 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `render() dashboard + holdings` connect `網頁流程與閘門` to `引擎決策與估值`, `模擬、估值與快取`, `訊號驗證與扳機`, `現金與套用`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `live()` (e.g. with `engine.js` and `hasId()`) actually correct?**
  _`live()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Dark terminal style with green accent #3ddc97`, `Four views (#view-today/#view-hold/#view-set/#view-more)`, `git push rejected by heartbeat commits (pull --rebase)` to the rest of the system?**
  _29 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `測試骨架與斷言` be split into smaller, more focused modules?**
  _Cohesion score 0.0784313725490196 - nodes in this community are weakly interconnected._
- **Why does `targetWeight()` connect `引擎決策與估值` to `呈現層渲染`, `網頁流程與閘門`?**
  _High betweenness centrality (0.013) - this node is a cross-community bridge._
- **Should `每日監控排程` be split into smaller, more focused modules?**
  _Cohesion score 0.06060606060606061 - nodes in this community are weakly interconnected._
- **Why does `fetchAll() parallel market fetch` connect `網頁流程與閘門` to `模擬、估值與快取`, `券商貼上與截圖 OCR`?**
  _High betweenness centrality (0.010) - this node is a cross-community bridge._