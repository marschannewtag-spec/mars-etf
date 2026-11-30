# Graph Report - mars-etf  (2026-11-30)

## Corpus Check
- 32 files · ~35,523 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 465 nodes · 740 edges · 31 communities (25 shown, 6 thin omitted)
- Extraction: 88% EXTRACTED · 12% INFERRED · 0% AMBIGUOUS · INFERRED: 86 edges (avg confidence: 0.84)
- Token cost: 406,538 input · 0 output

## Community Hubs (Navigation)
- 引擎核心與網頁呼叫
- 測試骨架與斷言
- 每日監控排程
- 凍結的平價參照
- 參數產生與資料集測試
- 監控程式與測試
- CI 工作流
- 回測資料驗證腳本
- 平價測試機制
- 文件分工與交付規矩
- 決策流程與稽核缺陷
- 已知限制與外部相依
- 測試拓撲與頁面重整
- 每日監控與心跳迴路
- 防線與測試方法
- 2026-10 稽核總覽
- 加碼閘門與資料新鮮度
- 截圖 OCR 管線
- 呈現層規矩與貼上庫存
- 監控排程缺陷
- 匯入匯出與資料來源
- 券商貼上解析
- 部署與停機防線
- 版面量測與 CSS 陷阱
- 紅線
- 版面風格規矩
- 三層引擎與參數

## God Nodes (most connected - your core abstractions)
1. `render() dashboard + holdings` - 18 edges
2. `live()` - 14 edges
3. `runCheck()` - 13 edges
4. `render()` - 12 edges
5. `AGENTS.md Codex Work Contract` - 11 edges
6. `runCheck() monthly check` - 10 edges
7. `steps` - 9 edges
8. `priceTWD()` - 9 edges
9. `LIVE()` - 9 edges
10. `describe()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `Pickup Guide (where things stand, 2026-11-24)` --semantically_similar_to--> `Do not change tests to make them green`  [INFERRED] [semantically similar]
  docs/PICKUP.md → AGENTS.md
- `Pickup Guide (where things stand, 2026-11-24)` --semantically_similar_to--> `git push rejected by heartbeat commits (pull --rebase)`  [INFERRED] [semantically similar]
  docs/PICKUP.md → AGENTS.md
- `mars-etf Architecture Map` --semantically_similar_to--> `CRLF line endings (online bytes = local bytes - CRLF count)`  [INFERRED] [semantically similar]
  docs/ARCHITECTURE.md → AGENTS.md
- `Pickup Guide (where things stand, 2026-11-24)` --semantically_similar_to--> `Zero-failure acceptance (no test counts as thresholds)`  [INFERRED] [semantically similar]
  docs/PICKUP.md → AGENTS.md
- `render() dashboard + holdings` --calls--> `openDaysBehind()`  [EXTRACTED]
  index.html → engine/engine.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Monthly check flow: fetch, gate, render, plan, apply** — index_runcheck, index_fetchall, engine_engine_gatereasons, index_render, index_makeplan, index_applyplan, index_setverdict [EXTRACTED 1.00]
- **Broker holdings ingest: screenshot OCR, parse, diff preview, apply** — index_handleimage, index_prepvariants, index_ocrscore, index_btnparse_onclick, index_applyparsed, engine_engine_parsebrokerpaste, engine_engine_diffholdings [EXTRACTED 1.00]
- **Fail-closed safeguards in presentation layer** — index_fail_closed_lamp, index_gates_no_state_advance, index_engine_missing_guard, index_import_worker_confirm, index_paste_is_full_inventory [INFERRED 0.85]
- **Interception layer must guard entry, orders and weights** — docs_audit_2026_10_14_checkinvariants, docs_audit_2026_10_14_orders_units_consistency, docs_audit_2026_10_14_input_validation_gap, docs_audit_2026_10_14_zero_target_weights [INFERRED 0.85]
- **Broker screenshot OCR to holdings pipeline** — docs_ui_review_2026_11_03_tesseract_ocr, docs_ui_review_2026_11_03_round2_ocr_dual_preprocessing, docs_ui_review_2026_11_03_fixocrcodes, docs_ui_review_2026_11_03_parsebrokerpaste, docs_ui_review_2026_11_03_round2_cost_from_buy_price [INFERRED 0.85]
- **Daily monitor notification trustworthiness defects** — docs_audit_2026_10_14_tripwire_no_hysteresis, docs_audit_2026_10_14_cron_delay, docs_audit_2026_10_14_notification_loop, docs_audit_2026_10_14_dead_mans_switch, docs_audit_2026_10_14_stale_alert_dedup, docs_audit_2026_10_14_heartbeat_push_no_pull [EXTRACTED 1.00]
- **Safety design principles (fail closed, guard everything, never half-apply)** — claude_fail_closed_signal_validation, claude_invariant_interception, claude_three_sided_guard, claude_import_reject_not_fix, claude_gates, claude_no_decision_in_presentation, claude_no_partial_apply, claude_worker_address_import_confirm, claude_engine_absent_halt, claude_never_auto_order [EXTRACTED 1.00]
- **Handoff documentation set** — claude_mars_etf_project, docs_architecture_architecture_map, docs_handover_machine_handover, agents_codex_work_contract, docs_pickup_pickup_guide [EXTRACTED 1.00]
- **Tripwire hysteresis state loop via heartbeat** — claude_daily_monitor, docs_architecture_heartbeat_loop, claude_tripwire_hysteresis, docs_architecture_state_model, claude_public_repo [INFERRED 0.85]

## Communities (31 total, 6 thin omitted)

### Community 0 - "引擎核心與網頁呼叫"
Cohesion: 0.05
Nodes (67): advanceTier(), allocateCash(), auditWeights(), cashTWDAfter(), checkInvariants(), computeState(), costAfter(), derivedRisk() (+59 more)

### Community 1 - "測試骨架與斷言"
Cohesion: 0.08
Nodes (19): INST, okSignal(), PRICES, scenario(), FS, INST, okSignal(), PATH (+11 more)

### Community 2 - "每日監控排程"
Cohesion: 0.06
Nodes (32): runs-on, steps, concurrency, cancel-in-progress, group, default, description, type (+24 more)

### Community 3 - "凍結的平價參照"
Cohesion: 0.17
Nodes (32): applyPlan(), D_RETS, DEFAULT_INST, esc(), ESC_MAP, fetchAll(), fetchPx(), fin() (+24 more)

### Community 4 - "參數產生與資料集測試"
Cohesion: 0.08
Nodes (18): fs, out, path, payload, fs, path, R, { execSync } (+10 more)

### Community 5 - "監控程式與測試"
Cohesion: 0.11
Nodes (22): aliveAlert(), contractAlert(), DRILL, DRY, evaluate(), fs, get(), HEARTBEAT (+14 more)

### Community 6 - "CI 工作流"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, test, name, on, pull_request (+14 more)

### Community 7 - "回測資料驗證腳本"
Cohesion: 0.11
Nodes (15): all, cagr(), fs, hi, lo, lossProb(), path, path2000 (+7 more)

### Community 8 - "平價測試機制"
Cohesion: 0.15
Nodes (12): el(), fs, LEGACY, legacyPlan(), loadLegacy(), makeSandbox(), path, vm (+4 more)

### Community 9 - "文件分工與交付規矩"
Cohesion: 0.20
Nodes (10): AGENTS.md Codex Work Contract, CRLF line endings (online bytes = local bytes - CRLF count), Pre-delivery checklist, git push rejected by heartbeat commits (pull --rebase), engine.json machine-readable spec, mars-etf 2x Allocation Desk (CLAUDE.md spec), mars-etf Architecture Map, Machine Handover Guide (2026-11-09) (+2 more)

### Community 10 - "決策流程與稽核缺陷"
Cohesion: 0.19
Nodes (12): checkInvariants Interception Layer, P3 2.13 Import Can Replace Worker URL, P1 2.2 Zero Input Validation (validateContext), makePlan Three Decision Paths, Monthly Check Data Flow, P2 2.7 Notification Loop Not Closed, Persistent State S.peak / S.tierTc, Tier Ladder with REARM Hysteresis (+4 more)

### Community 11 - "已知限制與外部相依"
Cohesion: 0.24
Nodes (8): Cloudflare Worker endpoints (/signal, /fx, /tw, /quotes), D_RETS backtest data (432 monthly returns), 00653L tripwire hysteresis (Brent 88 / INR 95.5 release), D_RETS three unreproducible claims, Known limitations table, Known unfinished work (real iPhone/Safari testing), Candidate next steps (not a todo list), Knowledge graph known gaps

### Community 12 - "測試拓撲與頁面重整"
Cohesion: 0.17
Nodes (13): P3 2.11 applyPlan Cash Rounding and Silent Zero Floor, CI Four Gates (contract test deliberately excluded), D_RETS Monthly Returns Dataset, P3 2.10 index.html Glue Has Zero Tests, P3 2.9 index.html Reimplements Engine Formulas, Parity Test vs Frozen Legacy Engine 4916c0a, P3 2.17 Pruning Candidates (engine.json, D_RETS, parity, stress claims), Test Topology (golden / invariant / parity / monitor / dataset / contract) (+5 more)

### Community 13 - "每日監控與心跳迴路"
Cohesion: 0.21
Nodes (6): Daily monitor (silent unless action needed), Heartbeat read-back loop, monitor/check.js 11 functions, Notification matrix (market-driven vs holdings-dependent), Three state stores (localStorage etf2x, Q, heartbeat.json), Current state: risk period (Issue #16 open)

### Community 14 - "防線與測試方法"
Cohesion: 0.22
Nodes (4): dd exactly -35% hysteresis releases one step early (IEEE754), Four execution environments (browser, Actions, Worker, local Node), indexOf -1 trap (assert >= 0 before ordering), Test architecture (7 test files, harness, legacy vm sandbox)

### Community 15 - "2026-10 稽核總覽"
Cohesion: 0.22
Nodes (10): mars-etf Full Audit 2026-10-14, Cloudflare Worker (risk_flag / armed source), Layered Architecture (presentation / decision / monitor / test), P3 2.14 Offline Failure Regression (no service worker), P1 2.1 Invariants Do Not Check Orders vs Units, PARAMS (single source of strategy parameters), Four-Phase Remediation Plan, Strategy Logic Scattered Across Four Places (+2 more)

### Community 16 - "加碼閘門與資料新鮮度"
Cohesion: 0.20
Nodes (7): allocateCash, Add-Funds Calculator Had No Gate (btnAdd), EG.gateReasons Five Gates, OCR Lost P&L Sign, Cost via Three-Number Cross-Derivation (PR #12), Cost From Buy Price x Shares, openDaysBehind (trading-day staleness display), UI Review Round 2 2026-11-03

### Community 17 - "截圖 OCR 管線"
Cohesion: 0.22
Nodes (8): fixOcrCodes(), sameOcrGroup(), handleImage() screenshot OCR, loadTesseract(), ocrScore(), prepVariants() gray/binarized OCR images, TESS_CFG Tesseract config, tesseract.js 7.0.0 (CDN)

### Community 18 - "呈現層規矩與貼上庫存"
Cohesion: 0.29
Nodes (4): Four views (#view-today/#view-hold/#view-set/#view-more), Gates (abort without advancing peak/tier), Display uses trading days, gate uses calendar days, index.html thin wrappers over EG

### Community 19 - "監控排程缺陷"
Cohesion: 0.25
Nodes (8): P2 2.6 Cron Delay (median 5h, top-of-hour congestion), Daily Monitor Workflow (issue-on-exception), P2 2.8 Silence Indistinguishable (Dead Man's Switch), P3 2.15 Heartbeat Push Without Pull, MIN_TRADE_FRACTION (0.5% vs bare 0.2%), 2.18 Self-Refuted Hypotheses, P3 2.12 Inaccurate 'No Trade After Rounding' Message, P3 2.16 Stale Alert Title Changes Daily (dedup fails)

### Community 20 - "匯入匯出與資料來源"
Cohesion: 0.25
Nodes (7): validateImport(), Export JSON backup handler, Reset peak / tier handler, Cloudflare Worker data source (/signal /fx /tw /quotes), DEFAULT_INST, Import JSON backup handler, S (etf2x localStorage state)

### Community 21 - "券商貼上解析"
Cohesion: 0.33
Nodes (6): fixOcrCodes (L/1 confusion repair), parseBrokerPaste (shares x price ~ value check), OCR psm6 + Dual Preprocessing, Parser Picks Winner, OCR Period-for-L Confusion (00647.), Pasted Holdings Are Complete (diffHoldings / applyParsed), Tesseract.js On-Demand OCR for Broker Screenshots

### Community 22 - "部署與停機防線"
Cohesion: 0.40
Nodes (4): CI four gates, GitHub Pages deployment (push = live), .nojekyll, Web data flow (load to verdict via runCheck)

### Community 23 - "版面量測與 CSS 陷阱"
Cohesion: 0.33
Nodes (6): CSS Specificity Tie Pitfalls, Live Deployment Verification (cache-bust, LF vs CRLF sizes), .instrow Instrument Row Two-Line Layout, Multi-Width Overflow Measurement Method, .strip.lead Headline Strip Layout, UI Full Review 2026-11-03

### Community 26 - "三層引擎與參數"
Cohesion: 0.67
Nodes (4): PARAMS (strategy single source of truth), Three decision paths (risk period / rebalance / hold), Three-layer engine: trend (SPX vs 12m SMA) x volatility (VIX 32) x tiered dip-buying, engine.js 37 functions in layers (utility, weight, valuation, signal, state, decision, import)

## Knowledge Gaps
- **25 isolated node(s):** `DEFAULT_INST`, `go() view switcher`, `TESS_CFG Tesseract config`, `prepVariants() gray/binarized OCR images`, `Export JSON backup handler` (+20 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 168 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `fetchAll() parallel market fetch` connect `引擎核心與網頁呼叫` to `截圖 OCR 管線`?**
  _High betweenness centrality (0.011) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `live()` (e.g. with `engine.js` and `hasId()`) actually correct?**
  _`live()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `DEFAULT_INST`, `go() view switcher`, `TESS_CFG Tesseract config` to the rest of the system?**
  _25 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `引擎核心與網頁呼叫` be split into smaller, more focused modules?**
  _Cohesion score 0.05443037974683544 - nodes in this community are weakly interconnected._
- **Should `測試骨架與斷言` be split into smaller, more focused modules?**
  _Cohesion score 0.0784313725490196 - nodes in this community are weakly interconnected._
- **Should `每日監控排程` be split into smaller, more focused modules?**
  _Cohesion score 0.06060606060606061 - nodes in this community are weakly interconnected._
- **Should `參數產生與資料集測試` be split into smaller, more focused modules?**
  _Cohesion score 0.07635467980295567 - nodes in this community are weakly interconnected._