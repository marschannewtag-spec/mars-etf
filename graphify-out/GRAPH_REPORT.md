# Graph Report - mars-etf  (2026-12-24)

## Corpus Check
- 43 files · ~71,963 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 953 nodes · 2006 edges · 53 communities (46 shown, 7 thin omitted)
- Extraction: 89% EXTRACTED · 11% INFERRED · 0% AMBIGUOUS · INFERRED: 229 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- 引擎：計畫與估值
- 網頁狀態與存檔
- 回測計算與畫面
- 每日監控 workflow
- 凍結的舊引擎
- 第三輪盲點測試
- 11-30 改善研究
- 機器人核心推進
- 測試框架
- 網頁行為測試
- 接手指引與多分頁
- CI 流程
- 平價測試
- 監控程式 check.js
- 外部資料與已知限制
- 模擬機器人規則
- 機器人頁操作
- 機器人測試
- 回測資料複核
- 文件分工與紀錄規則
- 機器人存檔與查帳
- 資料日期測試
- 凍結舊碼工具
- 參數與決策路徑
- 監控通知規則
- 版面測試
- 機器人畫面說明
- 回測測試
- 稽核：月檢資料流
- 機器人水池與抓價
- 作業契約與紅線
- 稽核：網頁重複邏輯
- 監控測試
- 今日頁與視覺規範
- 防線與測試架構
- 換機交接
- 稽核：策略分散
- 介面檢討第二輪
- 產生規格與資料集
- 稽核：監控
- 持倉安全設計
- 貼庫存與辨識檢討
- 00653L 扳機與心跳
- 多寬度量測
- 跨收盤重抓與日誌
- 存活回報與延遲
- 歷次接續紀錄
- 機器人測試工具
- 版面斷點
- 分享模式
- 配色

## God Nodes (most connected - your core abstractions)
1. `CLAUDE.md：mars-etf 2x 配置台` - 36 edges
2. `render() main redraw` - 36 edges
3. `run()` - 23 edges
4. `runCheck() monthly check` - 22 edges
5. `btnAuto handler (auto allocate by target)` - 21 edges
6. `gateReasons()` - 20 edges
7. `模擬機器人（只用虛擬資金）` - 20 edges
8. `build()（啟用後骨架與按鈕）` - 20 edges
9. `live()` - 19 edges
10. `ARCHITECTURE.md：mars-etf 架構全圖` - 19 edges

## Surprising Connections (you probably didn't know these)
- `normalize()` --semantically_similar_to--> `validateState()`  [INFERRED] [semantically similar]
  index.html → engine/robot.js
- `valTWD()` --calls--> `valueTWD()`  [EXTRACTED]
  index.html → engine/engine.js
- `旗標和指標矛盾時只通知矛盾，心跳沿用上次旗標` --references--> `riskAgrees()`  [EXTRACTED]
  CLAUDE.md → engine/engine.js
- `成本優先用「買入價 × 股數」` --references--> `parseBrokerPaste()`  [EXTRACTED]
  CLAUDE.md → engine/engine.js
- `目標配置修正值用最大餘數法（0.1 個百分點）` --references--> `auditWeights()`  [EXTRACTED]
  CLAUDE.md → engine/engine.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **本輪三項額外改善** — docs_review_2026_11_30_data_health_summary, docs_review_2026_11_30_share_mode, docs_review_2026_11_30_monthly_check_checklist [EXTRACTED 1.00]
- **六個參考開源專案 (只借鑑設計原則)** — docs_review_2026_11_30_ghostfolio, docs_review_2026_11_30_wealthfolio, docs_review_2026_11_30_portfolio_performance, docs_review_2026_11_30_openbb, docs_review_2026_11_30_quantstats, docs_review_2026_11_30_riskfolio_lib [EXTRACTED 1.00]
- **Daily monitor notification trustworthiness defects** — docs_audit_2026_10_14_tripwire_no_hysteresis, docs_audit_2026_10_14_cron_delay, docs_audit_2026_10_14_notification_loop, docs_audit_2026_10_14_dead_mans_switch, docs_audit_2026_10_14_stale_alert_dedup, docs_audit_2026_10_14_heartbeat_push_no_pull [EXTRACTED 1.00]
- **Broker screenshot OCR to holdings pipeline** — docs_ui_review_2026_11_03_tesseract_ocr, docs_ui_review_2026_11_03_round2_ocr_dual_preprocessing, docs_ui_review_2026_11_03_fixocrcodes, docs_ui_review_2026_11_03_parsebrokerpaste, docs_ui_review_2026_11_03_round2_cost_from_buy_price [INFERRED 0.85]
- **上游資料限制與備援 (本輪不擴大)** — docs_review_2026_11_30_month_daily_empty_array, docs_review_2026_11_30_worker_tw_http_502, docs_review_2026_11_30_quotes_fallback, docs_review_2026_11_30_ocr_duplicate_fetch [INFERRED 0.85]
- **Interception layer must guard entry, orders and weights** — docs_audit_2026_10_14_checkinvariants, docs_audit_2026_10_14_orders_units_consistency, docs_audit_2026_10_14_input_validation_gap, docs_audit_2026_10_14_zero_target_weights [INFERRED 0.85]
- **美股資料日期處理：收盤日、休市表、收盤重組、跨收盤重抓** — claude_us_close_date, claude_us_holiday_table, claude_settle_signal, claude_recheck_across_close, claude_trading_vs_calendar_days [EXTRACTED 1.00]
- **回測可信度規則** — claude_backtest_single_strategy, claude_backtest_refuse_doubtful_data, claude_backtest_earliest_start, claude_backtest_last_confirmed_day, claude_backtest_benchmarks, claude_backtest_start_luck, claude_backtest_residual_distortions [EXTRACTED 1.00]
- **四份互不覆蓋的狀態** — docs_architecture_localstorage_etf2x, docs_architecture_q_market_data, docs_architecture_heartbeat_json, docs_architecture_localstorage_etf2x_robot [EXTRACTED 1.00]
- **月檢流程：抓價、閘門、先問、計畫、套用** — index_runcheck, index_fetchall, index_render, index_askjump, index_askflow, index_makeplan, index_applyplan [EXTRACTED 1.00]
- **回測流程：條件、抓價、可信日期、計算、呈現** — index_btopt, index_btload, index_btlim, index_btgo, index_btshow, index_btdraw, index_bttime, index_bttrades [EXTRACTED 1.00]
- **美股收盤換日的過期偵測與撤單** — index_daykey, index_olddata, index_recheck, index_sugbox_apply_guard, index_day_rollover_restart, index_boot [EXTRACTED 1.00]

## Communities (53 total, 7 thin omitted)

### Community 0 - "引擎：計畫與估值"
Cohesion: 0.06
Nodes (56): 美股休市表（engine.js，每年要補）, engine.js 的函式分層（工具、權重、估值、訊號、狀態、決策、匯入）, 四個執行環境（瀏覽器、Actions、Worker、本機 Node）, 模組地圖, addDay(), advanceTier(), allocateCash(), answerJump() (+48 more)

### Community 1 - "網頁狀態與存檔"
Cohesion: 0.07
Nodes (70): snapshot(), answered()（另一分頁已答過就重新檢查）, applyParsed() apply parsed broker holdings, applyPlan() one-click apply holdings, askFlow()（先問是不是轉帳）, askJump()（先問是不是分割）, badNum()（無效數字放回原值）, start() boot (monthly check, or signal/fx/heartbeat when empty) (+62 more)

### Community 2 - "回測計算與畫面"
Cohesion: 0.07
Nodes (51): 回測（機器人頁下方，不讀寫真實持倉與機器人存檔）, 已知資料缺口：漏 2026-12-21 台股收盤、多出 2026-10-23, 台股休市表 TW_SHUT（每年要補）, 2026-12-24 第四輪：修正資料日期、機器人頁加入回測, annual(), basket(), blindDays(), check() (+43 more)

### Community 3 - "每日監控 workflow"
Cohesion: 0.06
Nodes (33): runs-on, steps, concurrency, cancel-in-progress, group, default, description, type (+25 more)

### Community 4 - "凍結的舊引擎"
Cohesion: 0.17
Nodes (32): applyPlan(), D_RETS, DEFAULT_INST, esc(), ESC_MAP, fetchAll(), fetchPx(), fin() (+24 more)

### Community 5 - "第三輪盲點測試"
Cohesion: 0.07
Nodes (10): el(), fs, html, INST, os, page(), path, ROOT (+2 more)

### Community 6 - "11-30 改善研究"
Cohesion: 0.10
Nodes (24): REVIEW-2026-11-30 配置台改善與參考研究, 回測證據層級 (2015起 18.3% / -34.5%), Claude Code 兩輪獨立審查, 連網資料契約測試, 獨立日頻資料來源, 資料健康摘要, Chrome 擴充套件主控台錯誤 (推測來源), fetchAll (抓價入口) (+16 more)

### Community 7 - "機器人核心推進"
Cohesion: 0.14
Nodes (24): acked(), affordable(), at(), cleanFx(), dayBefore(), decide(), dropWhy(), keep() (+16 more)

### Community 8 - "測試框架"
Cohesion: 0.13
Nodes (14): get(), once(), INST, okSignal(), PRICES, scenario(), assert, C (+6 more)

### Community 9 - "網頁行為測試"
Cohesion: 0.09
Nodes (6): el(), fs, html, page(), path, vm

### Community 10 - "接手指引與多分頁"
Cohesion: 0.11
Nodes (10): 陷阱二：行尾是 CRLF, 陷阱一：git push 被心跳 commit 拒絕（pull --rebase）, ③ monitor/heartbeat.json：市場狀態，絕不含持倉, ① localStorage etf2x：真實持倉，只在本機, ② Q：記憶體內的市場資料, 狀態模型（各自住在不同地方，互不覆蓋）, PICKUP.md 接手指引, 持倉只在瀏覽器 localStorage (+2 more)

### Community 11 - "CI 流程"
Cohesion: 0.09
Nodes (22): concurrency, cancel-in-progress, group, jobs, test, name, on, pull_request (+14 more)

### Community 12 - "平價測試"
Cohesion: 0.13
Nodes (12): el(), fs, LEGACY, legacyPlan(), loadLegacy(), makeSandbox(), path, vm (+4 more)

### Community 13 - "監控程式 check.js"
Cohesion: 0.14
Nodes (19): aliveAlert(), contractAlert(), DRILL, DRY, fs, get(), HEARTBEAT, isFriday() (+11 more)

### Community 14 - "外部資料與已知限制"
Cohesion: 0.11
Nodes (11): Cloudflare Worker（/signal、/fx、/tw、/quotes）, 與 Codex 協作的設計（尚未實施）, /quotes 一次最多 10 檔，多的直接少給, 減碼會略微超過 50% 上限, Worker 歷史深度只到 2023-08, Worker 網址存在 localStorage，改預設值不影響已在用的裝置, 已知限制, Known unfinished work (real iPhone/Safari testing) (+3 more)

### Community 15 - "模擬機器人規則"
Cohesion: 0.13
Nodes (8): 模擬機器人（只用虛擬資金）, ④ localStorage etf2x.robot：模擬機器人狀態，只在本機, ackJump(), advance(), needed(), rescale(), history()（單一代碼歷史價，重試三次）, market()（機器人抓價，六路並行）

### Community 16 - "機器人頁操作"
Cohesion: 0.22
Nodes (19): countText(), kindText(), bindChart()（走勢圖指標與鍵盤操作）, build()（啟用後骨架與按鈕）, change()（機器人操作：重讀存檔再改）, draw()（機器人頁重畫）, drawChart(), drawStart()（啟用前畫面） (+11 more)

### Community 17 - "機器人測試"
Cohesion: 0.12
Nodes (11): at(), cfg(), DATES, fs, go(), IDS, next(), path (+3 more)

### Community 18 - "回測資料複核"
Cohesion: 0.11
Nodes (15): all, cagr(), fs, hi, lo, lossProb(), path, path2000 (+7 more)

### Community 19 - "文件分工與紀錄規則"
Cohesion: 0.12
Nodes (6): CLAUDE.md：mars-etf 2x 配置台, ARCHITECTURE.md：mars-etf 架構全圖, 給接手 LLM 的閱讀指引, 四份文件的分工（CLAUDE／ARCHITECTURE／HANDOVER／AGENTS）, 知識圖譜 graphify-out, backupDue()

### Community 20 - "機器人存檔與查帳"
Cohesion: 0.20
Nodes (16): audit(), backup(), capitalOk(), cfgAt(), changeCfg(), clone(), create(), hasMarkup() (+8 more)

### Community 21 - "資料日期測試"
Cohesion: 0.11
Nodes (4): fs, html, path, vm

### Community 22 - "凍結舊碼工具"
Cohesion: 0.12
Nodes (11): { execSync }, fs, html, m, OUT, path, fs, http (+3 more)

### Community 23 - "參數與決策路徑"
Cohesion: 0.16
Nodes (9): 🟡 黃區：滿足條件才可以動, engine.json 機器可讀規格, 已佚失的 STEP 3b Python 回測引擎, 引擎參數 PARAMS（BASE、DEF、CAP、T30、DRIFT、STALE、LADDER、REARM、TRIP_*）, PARAMS 完整參數表（唯一真相）, fs, out, path (+1 more)

### Community 24 - "監控通知規則"
Cohesion: 0.14
Nodes (6): 每日監控, monitor/check.js 的函式, 通知矩陣（會通知／不通知）, monitorLag(), evaluate(), reasonText()

### Community 25 - "版面測試"
Cohesion: 0.12
Nodes (6): end, fs, html, path, start, vm

### Community 26 - "機器人畫面說明"
Cohesion: 0.18
Nodes (14): ackedNow(), allocation(), brief(), kindOf(), leaving(), md(), nextRebalance(), sayWhy() (+6 more)

### Community 27 - "回測測試"
Cohesion: 0.14
Nodes (10): assert, BASE, CAL, fs, IDS, opt(), path, RAW (+2 more)

### Community 28 - "稽核：月檢資料流"
Cohesion: 0.19
Nodes (12): checkInvariants Interception Layer, P3 2.13 Import Can Replace Worker URL, P1 2.2 Zero Input Validation (validateContext), makePlan Three Decision Paths, Monthly Check Data Flow, P2 2.7 Notification Loop Not Closed, Persistent State S.peak / S.tierTc, Tier Ladder with REARM Hysteresis (+4 more)

### Community 29 - "機器人水池與抓價"
Cohesion: 0.24
Nodes (14): activePool(), addPool(), clean(), codeOk(), currentCfg(), dropped(), marketOf(), poolFrom() (+6 more)

### Community 30 - "作業契約與紅線"
Cohesion: 0.22
Nodes (7): AGENTS.md：給 Codex 的作業契約, 交付前檢查清單, 🟢 綠區：可以放手做（CSS、版面、文案、無障礙、效能、文件）, 🔴 紅線：絕對不要動, GitHub Pages 部署（main 分支根目錄）, .nojekyll, 四頁四寬版面量測 (360/390/768/1440)

### Community 31 - "稽核：網頁重複邏輯"
Cohesion: 0.17
Nodes (13): P3 2.11 applyPlan Cash Rounding and Silent Zero Floor, CI Four Gates (contract test deliberately excluded), D_RETS Monthly Returns Dataset, P3 2.10 index.html Glue Has Zero Tests, P3 2.9 index.html Reimplements Engine Formulas, Parity Test vs Frozen Legacy Engine 4916c0a, P3 2.17 Pruning Candidates (engine.json, D_RETS, parity, stress claims), Test Topology (golden / invariant / parity / monitor / dataset / contract) (+5 more)

### Community 32 - "監控測試"
Cohesion: 0.17
Nodes (5): FS, PATH, ROOT, src, wfCode

### Community 33 - "今日頁與視覺規範"
Cohesion: 0.18
Nodes (8): 四個頁面的職責不要混（today／hold／set／more）, 陷阱三：index.html 不是單一檔案, index.html 頁面職責（today／hold／robot／set／more）, index.html (2x 配置台 PWA), :root 設計代幣（顏色、字級、間距）, 持倉（#view-hold）, 備份與進階（#view-more）, 設定（#view-set）

### Community 34 - "防線與測試架構"
Cohesion: 0.20
Nodes (7): 測試架構, FS, INST, okSignal(), PATH, PRICES, scenario()

### Community 35 - "換機交接"
Cohesion: 0.20
Nodes (3): etf2x-changelog.json (holdings backup outside repo), Machine Handover Guide (2026-11-09), Things git clone does not carry

### Community 36 - "稽核：策略分散"
Cohesion: 0.22
Nodes (10): mars-etf Full Audit 2026-10-14, Cloudflare Worker (risk_flag / armed source), Layered Architecture (presentation / decision / monitor / test), P3 2.14 Offline Failure Regression (no service worker), P1 2.1 Invariants Do Not Check Orders vs Units, PARAMS (single source of strategy parameters), Four-Phase Remediation Plan, Strategy Logic Scattered Across Four Places (+2 more)

### Community 37 - "介面檢討第二輪"
Cohesion: 0.20
Nodes (7): allocateCash, Add-Funds Calculator Had No Gate (btnAdd), EG.gateReasons Five Gates, OCR Lost P&L Sign, Cost via Three-Number Cross-Derivation (PR #12), Cost From Buy Price x Shares, openDaysBehind (trading-day staleness display), UI Review Round 2 2026-11-03

### Community 38 - "產生規格與資料集"
Cohesion: 0.28
Nodes (6): 回測資料 D_RETS（432 筆月報酬）, 「最壞情況」有宣稱無法由 D_RETS 重現, D_RETS：三項宣稱無法重現, fs, path, R

### Community 39 - "稽核：監控"
Cohesion: 0.25
Nodes (8): P2 2.6 Cron Delay (median 5h, top-of-hour congestion), Daily Monitor Workflow (issue-on-exception), P2 2.8 Silence Indistinguishable (Dead Man's Switch), P3 2.15 Heartbeat Push Without Pull, MIN_TRADE_FRACTION (0.5% vs bare 0.2%), 2.18 Self-Refuted Hypotheses, P3 2.12 Inaccurate 'No Trade After Rounding' Message, P3 2.16 Stale Alert Title Changes Daily (dedup fails)

### Community 41 - "貼庫存與辨識檢討"
Cohesion: 0.33
Nodes (6): fixOcrCodes (L/1 confusion repair), parseBrokerPaste (shares x price ~ value check), OCR psm6 + Dual Preprocessing, Parser Picks Winner, OCR Period-for-L Confusion (00647.), Pasted Holdings Are Complete (diffHoldings / applyParsed), Tesseract.js On-Demand OCR for Broker Screenshots

### Community 42 - "00653L 扳機與心跳"
Cohesion: 0.60
Nodes (3): numOk(), tripwireArmed(), tripwireHeld()

### Community 43 - "多寬度量測"
Cohesion: 0.33
Nodes (6): CSS Specificity Tie Pitfalls, Live Deployment Verification (cache-bust, LF vs CRLF sizes), .instrow Instrument Row Two-Line Layout, Multi-Width Overflow Measurement Method, .strip.lead Headline Strip Layout, UI Full Review 2026-11-03

### Community 44 - "跨收盤重抓與日誌"
Cohesion: 0.40
Nodes (3): 本機工作日誌（.notes/JOURNAL.md）, 前一次接續 2026-12-01：資料健康、分享遮蔽、月檢檢核清單, .notes/ 本機工作紀錄

### Community 46 - "歷次接續紀錄"
Cohesion: 0.67
Nodes (3): 2026-12-23 第三輪：修正轉帳與分割、VIX 過期、代碼重複、監控警報等盲點, 最新接續 2026-12-22：新增模擬機器人頁, 同日第二輪：備援報價、多分頁、換日、分割、假日啟用修正與五頁統一資訊階層

### Community 47 - "機器人測試工具"
Cohesion: 0.67
Nodes (3): flat(), line(), market()

## Ambiguous Edges - Review These
- `美股休市表（engine.js，每年要補）` → `已知限制`  [AMBIGUOUS]
  docs/ARCHITECTURE.md · relation: conceptually_related_to

## Knowledge Gaps
- **37 isolated node(s):** `陷阱二：行尾是 CRLF`, `陷阱一：git push 被心跳 commit 拒絕（pull --rebase）`, `P2 2.7 Notification Loop Not Closed`, `auditWeights + Largest-Remainder Fix to 100%`, `#view-more Page (backup and advanced)` (+32 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 300 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `CLAUDE.md：mars-etf 2x 配置台` connect `文件分工與紀錄規則` to `引擎：計畫與估值`, `換機交接`, `產生規格與資料集`, `持倉安全設計`, `接手指引與多分頁`, `跨收盤重抓與日誌`, `外部資料與已知限制`, `模擬機器人規則`, `參數與決策路徑`, `監控通知規則`, `作業契約與紅線`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **What connects `陷阱二：行尾是 CRLF`, `陷阱一：git push 被心跳 commit 拒絕（pull --rebase）`, `P2 2.7 Notification Loop Not Closed` to the rest of the system?**
  _37 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `引擎：計畫與估值` be split into smaller, more focused modules?**
  _Cohesion score 0.05720122574055159 - nodes in this community are weakly interconnected._
- **Why does `交付前檢查清單` connect `作業契約與紅線` to `凍結舊碼工具`, `參數與決策路徑`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `網頁狀態與存檔` be split into smaller, more focused modules?**
  _Cohesion score 0.06728395061728396 - nodes in this community are weakly interconnected._
- **Why does `四頁四寬版面量測 (360/390/768/1440)` connect `作業契約與紅線` to `11-30 改善研究`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `美股休市表（engine.js，每年要補）` and `已知限制`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._