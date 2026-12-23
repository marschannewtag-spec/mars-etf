/**
 * 模擬機器人 — 策略與模擬核心(只用虛擬資金)
 *
 * 純函式:不碰 DOM、不發網路請求、不讀 localStorage、不看現在時間。
 * 同樣的價格、設定與操作紀錄,不管分幾次跑,結果都一樣。
 * 風險旗標、扳機、容忍帶、過期天數一律呼叫 engine.js,這裡不重寫公式。
 *
 * ## 時間規則(整支程式最重要的一段)
 *
 *   第 T 日收盤後做決定 → 用下一個交易日的收盤價成交。
 *   第 T 日的決定只能看 T 日以前的台股收盤,以及 T−1 以前的美股、油價、匯率
 *   (台股 T 日收盤時,美股 T 日還沒開盤)。
 *
 *   「已確定」的交易日:資料裡已經出現更晚的一天。最後一列永遠不入帳——
 *   它可能是盤中價;而且資料來源會漏日(2026-12-21 就缺),等下一天出現
 *   才入帳,今天打開和下個月打開看到的交易日曆才會相同。
 *
 *   美股 ETF:每個台股交易日換算成台幣價 = 當時已收盤的最新美股價 × 美元匯率
 *   (兩者都只看 T−1 以前)。T 日的決定因此會用「T 日當晚的美股收盤」成交,
 *   在下一個台股交易日入帳;那晚美股休市就不成交,隔天重新判斷。
 *
 *   使用者的操作(改設定、增減標的、確認跳動)記的是操作當天的日期,
 *   只對「嚴格晚於那一天」的交易日生效,不可能影響已經收盤的價格。
 *
 * 瀏覽器:<script src> 載入後掛在 window.ETFRobot(要先載入 engine.js)
 * Node  :require("./engine/robot.js")
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./engine.js"));
  else root.ETFRobot = factory(root.ETFEngine);
})(typeof globalThis !== "undefined" ? globalThis : this, function (EG) {
  "use strict";
  if (!EG) throw new Error("robot.js 需要先載入 engine/engine.js");
  var isPos = EG.isPos;

  /* ── 策略設定 ────────────────────────────────────────────────────────
     所有可調的策略數字都在這裡,每一項附中文說明。畫面的設定表由這份產生。
     改預設值只影響之後新開的一輪;進行中的那一輪用自己存下來的設定。
     標示取自 EG.PARAMS 的三項,預設值與原本四頁的策略相同。
     pct:畫面以百分比輸入。verified:費率是否查過官方來源。 */
  var SPEC = [
    { key: "mode", label: "模式", def: "balanced", options: [["balanced", "均衡型"], ["strong", "強勢型"]],
      note: "均衡型分散到較多檔、現金較多;強勢型集中在最強的幾檔。" },
    { key: "balancedMax", label: "均衡型最多幾檔", def: 4, min: 1, max: 20, int: true, note: "均衡型每月最多選出幾檔。" },
    { key: "balancedCash", label: "均衡型現金比例", def: 0.20, min: 0, max: 0.95, pct: true, note: "均衡型平常保留的現金。" },
    { key: "strongMax", label: "強勢型最多幾檔", def: 2, min: 1, max: 20, int: true, note: "強勢型每月最多選出幾檔。" },
    { key: "strongCash", label: "強勢型現金比例", def: 0.10, min: 0, max: 0.95, pct: true, note: "強勢型平常保留的現金。" },
    { key: "shortDays", label: "短期報酬天數", def: 63, min: 5, max: 250, int: true, note: "約 3 個月。強勢分數是短期與長期報酬率的平均。" },
    { key: "longDays", label: "長期報酬天數", def: 126, min: 5, max: 250, int: true, note: "約 6 個月。資料不滿這個天數的標的先不買,顯示「資料累積中」。" },
    { key: "minScore", label: "最低強勢分數", def: 0, min: -1, max: 1, pct: true, note: "分數小於或等於這個值就不買,空出的部分留現金。" },
    { key: "maxWeight", label: "單一標的上限", def: 0.50, min: 0.01, max: 1, pct: true, note: "一檔最多佔總資產多少,超過的部分留現金。" },
    { key: "riskCash", label: "防守時現金至少", def: EG.PARAMS.DEF, min: 0, max: 1, pct: true, note: "進入風險期就減碼到現金至少這個比例,期間不加碼。" },
    { key: "drift", label: "再平衡容忍帶", def: EG.PARAMS.DRIFT, min: 0.01, max: 5, pct: true, note: "任一標的偏離目標比重超過這個相對比例,就調回目標。" },
    { key: "minTrade", label: "最小交易比例", def: EG.PARAMS.MIN_TRADE_FRACTION, min: 0, max: 0.2, pct: true, note: "單筆金額低於總資產這個比例就不交易,避免碎單。" },
    { key: "feeRate", label: "手續費率", def: 0.001425, min: 0, max: 0.05, pct: true, note: "買賣都收。0.1425% 是券商超過就必須事先告知客戶的門檻,多數券商會打折。未計最低手續費。",
      source: "https://law.fsc.gov.tw/LawContent.aspx?id=FE065637", verified: true },
    { key: "taxRate", label: "ETF 證交稅率", def: 0.001, min: 0, max: 0.05, pct: true, note: "只有賣出收 0.1%。",
      source: "https://www.twse.com.tw/zh/products/securities/etf/overview/rules.html", verified: true },
    { key: "usFeeRate", label: "美股手續費率", def: 0.0025, min: 0, max: 0.05, pct: true, note: "複委託買美股的手續費與換匯成本估計值,各券商不同。", verified: false },
    { key: "slippage", label: "滑價", def: 0.001, min: 0, max: 0.05, pct: true, note: "買貴一點、賣便宜一點的估計值,沒有官方數字。", verified: false },
    { key: "jumpLimit", label: "異常跳動門檻", def: 0.35, min: 0.1, max: 0.9, pct: true, note: "台股 ETF 單日跌超過這個幅度(或等比例的上漲),先當成分割或資料錯誤,暫停該檔交易。" },
    { key: "usJumpLimit", label: "美股異常跳動門檻", def: 0.43, min: 0.1, max: 0.9, pct: true, note: "美股沒有漲跌幅限制,3 倍 ETF 單日真的會動 50% 以上,所以放寬;1 拆 2 是 -50%,仍抓得到。" }
  ];
  /* 啟用時和原本設定的標的一起放進水池,之後可自行增減。只是候選名單,不是持倉 */
  var STARTER = [
    ["00631L", "元大台灣50正2"], ["00670L", "富邦NASDAQ正2"], ["00640L", "富邦日本正2"], ["00647L", "元大S&P500正2"],
    ["00653L", "富邦印度正2"], ["00665L", "富邦恒生國企正2"], ["00637L", "元大滬深300正2"], ["00708L", "期元大S&P黃金正2"],
    ["00897", "富邦基因免疫生技"], ["00709", "富邦歐洲"],
    ["VT", "全球股市"], ["ARKK", "創新科技"], ["SPUU", "S&P 500 2倍"], ["QLD", "NASDAQ 100 2倍"], ["SSO", "S&P 500 2倍"],
    ["USD", "半導體 2倍"], ["SKYU", "雲端運算 2倍"], ["COPP", "銅礦"], ["URAA", "鈾礦 2倍"], ["INDL", "印度 2倍"],
    ["EET", "新興市場 2倍"], ["UGE", "民生消費 2倍"], ["LIT", "鋰電池"], ["ERX", "能源 2倍"], ["DIG", "能源 2倍"],
    ["EWY", "南韓"], ["SGOV", "美國短期國債"], ["FNGG", "大型科技 2倍"], ["SOXL", "半導體 3倍"], ["TQQQ", "NASDAQ 100 3倍"],
    ["MUU", "美光單一個股 2倍"]
  ].map(function (x) { return { id: x[0], name: x[1] }; });
  var DEFAULT_CAPITAL = 1000000;
  var BENCH = "00631L";
  var TRIP_ID = "00653L";
  var VERSION = 1;
  var REFS = 5;          /* 留幾筆已入帳收盤價,用來辨認「整段歷史被等比例改寫」 */
  var SAME = 0.005;      /* 比例相差 0.5% 以內視為同一個換算倍率 */
  var REWRITE = 0.02;    /* 歷史價格與入帳時相差 2% 以上才算被改寫,以下是四捨五入 */

  function defaults() {
    var c = {};
    SPEC.forEach(function (s) { c[s.key] = s.def; });
    return c;
  }

  /** 設定檢查。回傳 null 代表通過,否則是原因字串。不自動修正,和 validateImport 同一個原則 */
  function validateCfg(c) {
    if (!c || typeof c !== "object") return "設定格式錯誤";
    for (var k = 0; k < SPEC.length; k++) {
      var s = SPEC[k], v = c[s.key];
      if (s.options) {
        if (!s.options.some(function (o) { return o[0] === v; })) return s.label + "不是可用的選項";
        continue;
      }
      if (typeof v !== "number" || !Number.isFinite(v)) return s.label + "必須是數字";
      if (v < s.min || v > s.max) {
        var u = s.pct ? 100 : 1;
        return s.label + "必須在 " + +(s.min * u).toFixed(4) + " 到 " + +(s.max * u).toFixed(4) + (s.pct ? "%" : "") + " 之間";
      }
      if (s.int && !Number.isInteger(v)) return s.label + "必須是整數";
    }
    if (c.shortDays > c.longDays) return "短期報酬天數不可大於長期報酬天數";
    return null;
  }

  function capitalOk(x) { return Number.isInteger(x) && x >= 10000 && x <= 1e12; }

  /** 市場別:台股 ETF 代碼是 00 開頭(個股的證交稅率不同,不收);1–5 個英文字母視為美股 */
  function marketOf(id) {
    id = String(id || "");
    return /^00\d{2,4}[A-Z]?$/.test(id) ? "tw" : /^[A-Z]{1,5}$/.test(id) ? "us" : null;
  }
  function codeOk(id) { return marketOf(id) !== null; }

  /* ── 建立、重置與使用者操作 ───────────────────────────────────── */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function poolItem(x, on) {
    return { id: x.id, name: String(x.name || ""), sym: x.sym || (marketOf(x.id) === "us" ? x.id : x.id + ".TW"), on: on, off: null };
  }

  /** 從原本設定複製標的清單。只取代碼與名稱,絕不帶持股、成本或現金 */
  function poolFrom(inst) {
    var seen = {}, use = [], skip = [];
    EG.live(inst).forEach(function (i) {
      var id = String(i.id).trim().toUpperCase();
      if (seen[id]) return;
      seen[id] = 1;
      if (marketOf(id) !== (i.src === "us" ? "us" : "tw")) skip.push(id);
      else use.push({ id: id, name: i.name });
    });
    return { use: use, skip: skip };
  }

  /** o = {capital, pool:[{id,name,sym}], cfg, on:"YYYY-MM-DD"(台北) } */
  function create(o) {
    var err = validateCfg(o.cfg);
    if (err) throw new Error(err);
    if (!capitalOk(o.capital)) throw new Error("初始資金必須是 10,000 元以上的整數");
    return {
      v: VERSION, capital: o.capital, startOn: o.on, last: null, halt: null,
      cfgs: [{ on: o.on, cfg: clone(o.cfg) }],
      pool: o.pool.map(function (x) { return poolItem(x, null); }),
      acks: [],                       /* [{id, date, on}] 使用者確認「這次跳動是真的」 */
      cash: o.capital, units: {}, last_px: {}, refs: {}, susp: {}, adj: [],
      pend: null, picks: null, pickMonth: null, redo: false, risk: false, posture: false, asof: null, trip: { armed: false, applied: false },
      trades: [], days: [], notes: [], peak: o.capital, mdd: 0,
      bench: { q: 0, cash: o.capital, start: null, jump: null },
      rounds: []
    };
  }

  function activePool(st) { return st.pool.filter(function (p) { return !p.off; }); }

  function addPool(st, item, on) {
    var s = clone(st);
    if (!codeOk(item.id)) throw new Error("只支援台股 ETF(00 開頭)或美股 ETF 代碼(1–5 個英文字母)");
    if (activePool(s).some(function (p) { return p.id === item.id; })) throw new Error(item.id + " 已經在水池裡");
    s.pool.push(poolItem(item, on));
    return s;
  }

  function removePool(st, id, on) {
    var s = clone(st);
    s.pool.forEach(function (p) { if (p.id === id && !p.off) p.off = on; });
    return s;
  }

  /** 改設定。只對晚於 on 的交易日生效;同一天改好幾次只留最後一次 */
  function changeCfg(st, cfg, on) {
    var err = validateCfg(cfg);
    if (err) throw new Error(err);
    var s = clone(st), top = s.cfgs[s.cfgs.length - 1];
    if (top.on === on && (s.cfgs.length > 1 || !s.last)) top.cfg = clone(cfg);
    else s.cfgs.push({ on: on, cfg: clone(cfg) });
    return s;
  }

  function ackJump(st, id, date, on) {
    var s = clone(st);
    s.acks.push({ id: id, date: date, on: on });
    /* 「歷史前後對不上」的暫停沒有跳動日可比,確認後改用新的歷史重新留底 */
    if (s.susp[id] && !s.susp[id].jump) s.refs[id] = [];
    return s;
  }

  function currentCfg(st) { return st.cfgs[st.cfgs.length - 1].cfg; }

  /** 上一輪的一行紀錄 */
  function summary(st) {
    var eq = lastEquity(st);
    return { from: st.days.length ? st.days[0].d : st.startOn, to: st.last || st.startOn, capital: st.capital,
      equity: eq, ret: eq / st.capital - 1, mdd: st.mdd, mode: cfgAt(st, st.last || st.startOn).mode };
  }

  /** 重新開始。水池沿用目前還在的標的,上一輪留一行紀錄 */
  function reset(st, o) {
    var s = create({ capital: o.capital, cfg: o.cfg, on: o.on, pool: activePool(st) });
    s.rounds = clone(st.rounds).concat([summary(st)]);
    return s;
  }

  function lastEquity(st) {
    for (var i = st.days.length - 1; i >= 0; i--) if (st.days[i].e != null) return st.days[i].e;
    return st.capital;
  }

  /** 操作在 X 這個交易日是否已生效 */
  function inPool(st, id, X) {
    return st.pool.some(function (p) { return p.id === id && (p.on == null || p.on < X) && !(p.off && p.off < X); });
  }
  function cfgAt(st, X) {
    var c = st.cfgs[0].cfg;
    st.cfgs.forEach(function (e, i) { if (i && e.on < X) c = e.cfg; });
    return c;
  }
  function acked(st, id, date, X) {
    return st.acks.some(function (a) { return a.id === id && a.date === date && a.on < X; });
  }

  /* ── 市場資料 ───────────────────────────────────────────────────
     raw = { px:{代碼:[[日期,收盤],…]}, spx, vix, brent, inr, fx(美元兌台幣),
             gone:{代碼:1}  來源有回應、但說沒有這個代碼(和連線失敗不同) }
     prepare 之後 px 一律是「台股交易日 → 台幣價」,後面的程式不必分市場 */

  /** 整理一條序列:去掉無效值、排序、同日取最後一筆 */
  function clean(h) {
    var m = {};
    (Array.isArray(h) ? h : []).forEach(function (r) {
      if (Array.isArray(r) && /^\d{4}-\d\d-\d\d$/.test(r[0]) && isPos(+r[1])) m[r[0]] = +r[1];
    });
    return Object.keys(m).sort().map(function (d) { return [d, m[d]]; });
  }

  /** 最後一筆日期 ≤ d 的索引,沒有回 -1 */
  function idx(h, d) {
    var lo = 0, hi = h.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (h[mid][0] <= d) lo = mid + 1; else hi = mid; }
    return lo - 1;
  }
  function at(h, d) { var i = h ? idx(h, d) : -1; return i >= 0 && h[i][0] === d ? h[i][1] : null; }
  function dayBefore(d) { return new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10); }

  /**
   * 美股序列換算到台股交易日:[日期, 台幣價, 期間內最大的單日原幣漲跌, 用到的美股日期]。
   * 美股或匯率過期的日子不產生那一列 → 後面自然當成缺價。
   */
  function toTWD(h, fx, cal) {
    var out = [], before = -1;
    cal.forEach(function (c) {
      var cut = dayBefore(c[0]), i = idx(h, cut), f = idx(fx, cut);
      if (i < 0 || f < 0) return;
      if (EG.staleDays({ asof: { spx: h[i][0] } }, c[0]) > EG.PARAMS.STALE
        || EG.staleDays({ asof: { spx: fx[f][0] } }, c[0]) > EG.PARAMS.STALE) return;
      var big = 0;
      for (var k = Math.max(1, before + 1); before >= 0 && k <= i; k++) {
        var r = h[k][1] / h[k - 1][1] - 1;
        if (factor(r) > factor(big)) big = r;
      }
      before = i;
      out.push([c[0], Math.round(h[i][1] * fx[f][1] * 1e4) / 1e4, big, h[i][0]]);
    });
    return out;
  }
  /** 台幣匯率單日變動超過兩成一定是資料錯誤:丟掉那一筆,沿用前一筆;連續丟到過期就變成缺價 */
  var FX_JUMP = 1.2;
  function cleanFx(h) {
    var ok = function (a, b) { return factor(b[1] / a[1] - 1) <= FX_JUMP; };
    var i = 0, out = [];
    while (i < h.length - 1 && !ok(h[i], h[i + 1])) i++;
    for (; i < h.length; i++) if (!out.length || ok(out[out.length - 1], h[i])) out.push(h[i]);
    return out;
  }
  /** 漲跌換成倍率,漲跌兩邊對稱:-50% 與 +100% 都是 2 倍 */
  function factor(r) { return r >= 0 ? 1 + r : 1 / (1 + r); }

  /** 已移出、手上也沒有,而且來源明說沒有這個代碼(raw.gone):不讓它永遠卡住整個模擬 */
  function dropped(st, k, raw) {
    return k !== BENCH && !!(raw && raw.gone && raw.gone[k]) && !st.units[k]
      && !activePool(st).some(function (p) { return p.id === k; });
  }

  /** 整理成模擬用的市場資料。lack = 缺了哪些 */
  function prepare(st, raw) {
    var need = needed(st), lack = [], m = { px: {}, lack: lack }, k, us = false;
    ["spx", "vix", "brent", "inr", "fx"].forEach(function (n) { m[n] = clean(raw && raw[n]); });
    m.fx = cleanFx(m.fx);
    for (k in need) {
      m.px[k] = clean(raw && raw.px && raw.px[k]);
      /* 空陣列 = 確實還沒有歷史(剛上市);沒有這個鍵 = 這次沒抓到 */
      if (Array.isArray(raw && raw.px && raw.px[k]) ? k === BENCH && !m.px[k].length : !dropped(st, k, raw)) lack.push(k);
    }
    for (k in need) if (marketOf(k) === "us") { us = true; m.px[k] = toTWD(m.px[k], m.fx, m.px[BENCH]); }
    if (!(raw && Array.isArray(raw.brent))) lack.push("布蘭特原油");
    if (!(raw && Array.isArray(raw.inr))) lack.push("印度盧比匯率");
    if (!m.spx.length) lack.push("S&P 500");
    if (!m.vix.length) lack.push("VIX");
    if (us && !m.fx.length) lack.push("美元匯率");
    return m;
  }

  /** SPX 12 月均線:最近 SMA_MONTHS 個月的月底收盤平均,含當月最新一筆。
      與 Worker /signal 的 sma12m 同一個算法(2026-12-21 對出 7311.35)。資料不足回 null */
  function monthSma(h, i) {
    var sum = 0, n = 0, m = "";
    for (; i >= 0 && n < EG.PARAMS.SMA_MONTHS; i--) {
      var k = h[i][0].slice(0, 7);
      if (k !== m) { m = k; sum += h[i][1]; n++; }
    }
    return n === EG.PARAMS.SMA_MONTHS ? sum / n : null;
  }

  /**
   * 台股 T 日收盤時看得到的市場狀態,組成 /signal 的格式交給 engine.js 判斷。
   * risk_flag 先放 false 只是為了通過格式檢查:derivedRisk 不看它,會自己重算。
   * 回傳 {risk: true|false|null, why, asof, trip: 訊號|null}。null = 無法判斷
   */
  function marketAt(mkt, T) {
    var cut = dayBefore(T), P = EG.PARAMS;
    function pick(h) { var i = idx(h, cut); return i < 0 ? null : { i: i, d: h[i][0], p: h[i][1] }; }
    function old(x) { return !x || EG.staleDays({ asof: { spx: x.d } }, T) > P.STALE; }
    var s = pick(mkt.spx), v = pick(mkt.vix), b = pick(mkt.brent), u = pick(mkt.inr);
    var out = { risk: null, why: "", asof: s ? s.d : null, trip: null };
    if (!old(b) && !old(u)) out.trip = { tripwire: { brent: b.p, usdinr: u.p } };
    if (old(s) || old(v)) { out.why = "美股或 VIX 資料過期"; return out; }
    var sig = { risk_flag: false, asof: { spx: s.d }, spx: { last: s.p, sma12m: monthSma(mkt.spx, s.i) },
      vix: { last: v.p } };
    out.risk = EG.derivedRisk(sig);
    if (out.risk === null) { out.why = EG.validateSignal(sig) || "風險資料不足"; return out; }
    var w = [];
    if (s.p < sig.spx.sma12m) w.push("美股 S&P 500 跌破 12 個月均線");
    if (v.p > P.VIX_THRESHOLD) w.push("恐慌指數 VIX 超過 " + P.VIX_THRESHOLD);
    out.why = w.join(",");
    return out;
  }

  /** (from, to] 之間第一個還沒確認的異常跳動,沒有回 null */
  function findJump(st, id, h, from, to, cfg, X) {
    for (var i = Math.max(1, from + 1); i <= to; i++) {
      var us = h[i].length > 2, r = us ? h[i][2] : h[i][1] / h[i - 1][1] - 1;
      if (factor(r) > 1 / (1 - (us ? cfg.usJumpLimit : cfg.jumpLimit)) && !acked(st, id, h[i][0], X)) return { d: h[i][0], r: r, good: h[i - 1] };
    }
    return null;
  }

  /** 強勢分數。回傳 {s} 或 {why, have, need} */
  function score(st, id, h, X, cfg) {
    var i = h ? idx(h, X) : -1, need = cfg.longDays + 1;
    if (i < 0) return { why: "wait", have: 0, need: need };
    if (h[i][0] !== X) return { why: "missing" };
    if (i + 1 < need) return { why: "wait", have: i + 1, need: need };
    var j = findJump(st, id, h, i - cfg.longDays, i, cfg, X);
    if (j) return { why: "jump", jump: j };
    var p = h[i][1];
    return { s: ((p / h[i - cfg.shortDays][1] - 1) + (p / h[i - cfg.longDays][1] - 1)) / 2 };
  }

  /** 水池裡每一檔在 X 日的排名(分數高到低;同分依代碼,保證每次順序相同) */
  function ranking(st, mkt, X, cfg) {
    var ids = {};
    st.pool.forEach(function (p) { if (inPool(st, p.id, X)) ids[p.id] = p.name; });
    return Object.keys(ids).map(function (id) {
      return Object.assign({ id: id, name: ids[id] }, score(st, id, mkt.px[id], X, cfg));
    }).sort(function (a, b) {
      var x = a.s == null ? -Infinity : a.s, y = b.s == null ? -Infinity : b.s;
      return x === y ? (a.id < b.id ? -1 : 1) : y - x;
    });
  }

  /* ── 交易 ─────────────────────────────────────────────────────── */

  function pctText(x) { return (x >= 0 ? "+" : "") + (x * 100).toFixed(1) + "%"; }

  /** 這一檔適用的費率。美股沒有台灣的證交稅 */
  function rate(id, cfg) { return marketOf(id) === "us" ? { fee: cfg.usFeeRate, tax: 0 } : { fee: cfg.feeRate, tax: cfg.taxRate }; }

  function quote(id, q, p, side, cfg) {
    var c = rate(id, cfg);
    var fill = Math.round(p * (side === "buy" ? 1 + cfg.slippage : 1 - cfg.slippage) * 1e4) / 1e4;
    var gross = Math.round(q * fill), fee = Math.round(gross * c.fee);
    var tax = side === "sell" ? Math.round(gross * c.tax) : 0;
    return { fill: fill, gross: gross, fee: fee, tax: tax, cash: side === "buy" ? -(gross + fee) : gross - fee - tax };
  }

  /** 現金買得起的最多股數 */
  function affordable(id, q, p, cash, cfg) {
    q = Math.min(q, Math.floor(cash / (p * (1 + cfg.slippage) * (1 + rate(id, cfg).fee))));
    while (q > 0 && quote(id, q, p, "buy", cfg).cash + cash < 0) q--;
    return Math.max(0, q);
  }

  function note(st, d, text) {
    var last = null;
    for (var i = st.notes.length - 1; i >= 0 && !last; i--) if (st.notes[i].k === text.split(":")[0]) last = st.notes[i];
    /* 連續好幾天同一件事只記第一天,到期日往後延 */
    if (last && last.t === text && last.to === st.last) { last.to = d; return; }
    st.notes.push({ d: d, to: d, k: text.split(":")[0], t: text });
  }

  /** 歷史被等比例改寫(分割後的還原價)→ 換算股數;比例不一致 → 無法確認 */
  function rescale(st, id, h, qty) {
    var refs = st.refs[id];
    if (!refs || !refs.length) return null;
    var rs = refs.map(function (r) { var p = at(h, r[0]); return p == null ? null : p / r[1]; })
      .filter(function (x) { return x != null; });
    if (!rs.length) return { bad: true };
    var k = rs[rs.length - 1];
    if (rs.every(function (x) { return Math.abs(x - 1) < REWRITE; })) return null;
    if (rs.length < 2 && refs.length > 1) return { bad: true };
    if (!rs.every(function (x) { return Math.abs(x / k - 1) < SAME; })) return { bad: true };
    var exact = qty / k, near = Math.round(exact);
    var q = Math.abs(exact - near) < 1e-3 * Math.max(1, near) && Math.abs(exact - near) < 0.5 ? near : Math.floor(exact);
    var p = at(h, refs[refs.length - 1][0]) || refs[refs.length - 1][1] * k;
    return { k: k, q: q, cash: Math.max(0, Math.round((exact - q) * p)) };
  }

  /** 從頭用交易紀錄重算現金與股數,和逐日累計的結果互相對帳 */
  function audit(st) {
    var cash = st.capital, u = {};
    var ev = st.trades.map(function (t, i) { return { n: t.n, i: i, t: t }; })
      .concat(st.adj.map(function (a) { return { n: a.n, a: a }; }))
      .sort(function (x, y) { return x.n - y.n; });
    ev.forEach(function (e) {
      if (e.t) {
        cash += e.t.cash;
        u[e.t.id] = (u[e.t.id] || 0) + (e.t.side === "buy" ? e.t.q : -e.t.q);
      } else { cash += e.a.cash; u[e.a.id] = e.a.q; }
    });
    if (cash !== st.cash) return "現金對不上:紀錄重算 " + cash + ",帳上 " + st.cash;
    if (st.cash < 0) return "現金為負:" + st.cash;
    var ids = Object.keys(Object.assign({}, u, st.units));
    for (var i = 0; i < ids.length; i++) {
      var q = st.units[ids[i]] || 0;
      if (!Number.isInteger(q) || q < 0) return ids[i] + " 股數不是非負整數:" + q;
      if ((u[ids[i]] || 0) !== q) return ids[i] + " 股數對不上:紀錄重算 " + (u[ids[i]] || 0) + ",帳上 " + q;
    }
    return null;
  }

  /* ── 逐日模擬 ─────────────────────────────────────────────────── */

  /** 補算需要哪些代碼的價格:水池裡的、還持有的、對照線 */
  function needed(st) {
    var m = {}; m[BENCH] = BENCH + ".TW";
    /* 移除的標的要抓到「入帳日超過移除日」為止:在那之前的日子還會用到它的價格 */
    st.pool.forEach(function (p) { if (!p.off || st.units[p.id] || !(st.last > p.off)) m[p.id] = p.sym; });
    return m;
  }

  /**
   * 把上次之後每個已確定的交易日依序補算完。純函式,不改動傳入的 st。
   * 回傳 {state, ran:[日期], error}。error 代表這次完全沒有推進,可以稍後重試。
   */
  function advance(st0, raw) {
    var st = clone(st0);
    if (st.halt) return { state: st, ran: [], error: null };
    var mkt = prepare(st, raw), lack = mkt.lack;
    /* 少抓一條就硬跑,會把「這次連線失敗」永久記成「那天缺價」,
       和每天打開的結果就不一樣了。整批不動,下次再試。 */
    if (lack.length) {
      var gone = lack.filter(function (k) { return raw && raw.gone && raw.gone[k] && k !== BENCH; });
      var stuck = gone.filter(function (k) { return st.units[k]; });
      return { state: st0, ran: [], lack: lack, gone: gone, error: stuck.length
        ? "資料來源找不到 " + stuck.join("、") + ",而機器人還持有它。沒有價格就無法估值或賣出,所以停在上一個交易日,紀錄不受影響。若確定已經下市,請重置後重新開始"
        : gone.length ? "資料來源找不到 " + gone.join("、") + ",可能下市或改了代碼。沒有推進任何一天,紀錄不受影響。若之後仍然找不到,把它移出水池就會繼續"
        : "這次抓不到:" + lack.join("、") + "。沒有推進任何一天,紀錄不受影響,稍後再試" };
    }

    var cal = mkt.px[BENCH];
    if (st.last && cal[0][0] > st.last) {
      return { state: st0, ran: [], error: "太久沒有打開,資料來源最早只到 " + cal[0][0] + ",接不上 " + st.last + "。請重置後重新開始" };
    }
    var i = st.last ? idx(cal, st.last) + 1 : idx(cal, st.startOn);
    if (i < 0) i = 0;
    /* 週末或假日啟用:從之後第一個交易日開始。用前一個交易日決定的話,
       美股會用「啟用前就已經公開」的收盤價成交,現實中買不到那個價格 */
    else if (!st.last && cal[i][0] < st.startOn) i++;

    /* 分割或歷史回溯:入帳過的收盤價被整段改寫。補算前先換算一次 */
    var was = clone(st.units);
    Object.keys(st.units).forEach(function (id) {
      var r = rescale(st, id, mkt.px[id], st.units[id]);
      if (!r) return;
      if (r.bad) { st.susp[id] = { d: st.last, why: "歷史價格前後對不上" }; return; }
      st.adj.push({ n: st.trades.length + st.adj.length, d: st.last, id: id, from: st.units[id], q: r.q, cash: r.cash, k: r.k });
      st.notes.push({ d: st.last, to: st.last, k: "分割", t: "分割:" + id + " 歷史價格整段改為 " + +r.k.toFixed(4) + " 倍,股數 " + st.units[id] + " → " + r.q });
      st.units[id] = r.q; st.cash += r.cash;
      /* 反分割後不足一股:全部換成現金,和賣光一樣把這一檔清掉 */
      if (!r.q) { delete st.units[id]; delete st.susp[id]; delete st.refs[id]; delete st.last_px[id]; return; }
      st.last_px[id] = st.last_px[id] * r.k;
      st.refs[id] = st.refs[id].map(function (x) { return [x[0], at(mkt.px[id], x[0]) || x[1] * r.k]; });
      delete st.susp[id];
    });
    /* 已排定還沒成交的股數也是照舊價格算的,要一起換算;整筆清倉就換成新的全部股數 */
    if (st.pend) st.pend.orders.forEach(function (o) {
      var now = at(mkt.px[o.id], st.pend.d);
      if (!o.p || now == null || Math.abs(now / o.p - 1) < REWRITE) return;
      o.q = o.side === "sell" && was[o.id] === o.q ? st.units[o.id] || 0 : Math.floor(o.q * o.p / now);
      o.p = now;
    });
    if (st.pend) {
      st.pend.orders = st.pend.orders.filter(function (o) { return o.q > 0; });
      if (!st.pend.orders.length) st.pend = null;
    }
    var bq = st.bench.q && rescale(st, "#bench", cal, st.bench.q);
    if (bq && !bq.bad) {
      st.bench.q = bq.q; st.bench.cash += bq.cash;
      st.refs["#bench"] = st.refs["#bench"].map(function (x) { return [x[0], at(cal, x[0]) || x[1] * bq.k]; });
    }

    var ran = [];
    for (; i < cal.length - 1 && !st.halt; i++) { step(st, mkt, cal[i][0], i ? cal[i - 1][0] : null); ran.push(cal[i][0]); }
    return { state: st, ran: ran, error: null };
  }

  function step(st, mkt, X, prev) {
    var cfg = cfgAt(st, X), first = !st.last, px = {}, id;

    /* 1. 今天可用的價格。暫停中的標的用跳動前最後一個可信價估值,不交易 */
    var frozen = {}, missing = [];
    Object.keys(st.units).forEach(function (h) {
      var s = mkt.px[h], i = idx(s, X), p = at(s, X);
      var from = st.last ? idx(s, st.last) : i, j = findJump(st, h, s, from, i, cfg, X);
      var held = st.susp[h];
      /* 已暫停:跳動還在資料裡就維持,被還原或你確認過才解除 */
      if (held && held.jump) {
        var a = idx(s, held.d);
        if (acked(st, h, held.d, X) || !findJump(st, h, s, a - 1, a, cfg, X)) delete st.susp[h];
      } else if (held && acked(st, h, held.d, X)) delete st.susp[h];
      if (!st.susp[h] && j) st.susp[h] = { d: j.d, jump: true, why: "單日 " + pctText(j.r) + ",疑似分割或資料錯誤" };
      if (st.susp[h]) { frozen[h] = 1; px[h] = st.last_px[h]; note(st, X, "暫停 " + h + ":" + st.susp[h].why); }
      else if (p == null) missing.push(h);
      else px[h] = p;
    });

    /* 2. 成交昨天的決定:先賣後買 */
    var orders = !first && st.pend ? st.pend.orders.slice() : [];
    Object.keys(st.units).forEach(function (h) {
      if (inPool(st, h, X)) return;
      orders = orders.filter(function (o) { return o.id !== h; });
      var off = st.pool.reduce(function (a, p) { return p.id === h && p.off > a ? p.off : a; }, "");
      /* 美股要等移除之後才收盤的那一晚:用到的美股日期不可早於移除日 */
      orders.unshift({ id: h, side: "sell", q: st.units[h], seen: dayBefore(off), why: "你把它移出水池,全部賣出" });
    });
    orders = orders.filter(function (o) { return o.side === "sell" || inPool(st, o.id, X); });
    /* 整批一起成交或一起順延。只成交一部分會出事:賣單沒成交、買單照買,現金會被買光 */
    var gone = missing.concat(orders.filter(function (o) { return !frozen[o.id] && at(mkt.px[o.id], X) == null; })
      .map(function (o) { return o.id; })).filter(function (x, i, a) { return a.indexOf(x) === i; });
    var shut = orders.filter(function (o) {
      var r = mkt.px[o.id][idx(mkt.px[o.id], X)];
      return !frozen[o.id] && r && r.length > 2 && !(r[3] > o.seen);
    });
    if (orders.length && (gone.length || shut.length)) {
      note(st, X, gone.length ? "缺價:" + gone.join("、") + " 沒有當日收盤價,當天不交易,整批順延"
        : "美股休市:沒有新的美股收盤價,整批順延到下一個交易日");
      orders = []; st.redo = true;
    }
    /* 昨天決定要賣的那檔今天才被暫停:買單原本要用那筆錢,一起順延重新算 */
    var held0 = orders.length ? st.pend ? st.pend.orders.filter(function (o) { return o.side === "sell" && frozen[o.id]; }) : [] : [];
    if (held0.length && orders.some(function (o) { return o.side === "buy"; })) {
      note(st, X, "暫停中不能賣:" + held0.map(function (o) { return o.id; }).join("、") + ",同一批買單一起順延");
      orders = []; st.redo = true;
    }
    orders.sort(function (a, b) { return a.side === b.side ? 0 : a.side === "sell" ? -1 : 1; });
    orders.forEach(function (o) {
      if (frozen[o.id]) return;
      var p = at(mkt.px[o.id], X), q = o.q;
      if (o.side === "buy") {
        var h = mkt.px[o.id], i = idx(h, X);
        if (findJump(st, o.id, h, i - 1, i, cfg, X)) { note(st, X, "暫停 " + o.id + ":價格跳動異常,取消買進"); return; }
        q = affordable(o.id, q, p, st.cash, cfg);
      } else q = Math.min(q, st.units[o.id] || 0);
      if (q <= 0) return;
      var t = quote(o.id, q, p, o.side, cfg);
      st.cash += t.cash;
      st.units[o.id] = (st.units[o.id] || 0) + (o.side === "buy" ? q : -q);
      if (!st.units[o.id]) { delete st.units[o.id]; delete st.susp[o.id]; delete st.refs[o.id]; delete st.last_px[o.id]; }
      else px[o.id] = p;
      st.trades.push({ n: st.trades.length + st.adj.length, d: X, dec: st.pend ? st.pend.d : prev, id: o.id, side: o.side, q: q, px: p, fill: t.fill,
        gross: t.gross, fee: t.fee, tax: t.tax, cash: t.cash, why: o.why });
    });
    st.pend = null;

    /* 對照線自己的跳動檢查:還原或確認之前留白,不畫假的暴漲暴跌 */
    var ci = idx(mkt.px[BENCH], X), bj = st.last && findJump(st, BENCH, mkt.px[BENCH], idx(mkt.px[BENCH], st.last), ci, cfg, X);
    if (st.bench.jump) {
      var bi = idx(mkt.px[BENCH], st.bench.jump);
      if (!findJump(st, BENCH, mkt.px[BENCH], bi - 1, bi, cfg, X)) st.bench.jump = null;
    }
    if (bj && !st.bench.jump) st.bench.jump = bj.d;

    /* 對照線:第一個可成交日,同樣資金扣同樣費用全部買進 00631L 放著 */
    var bp = at(mkt.px[BENCH], X);
    if (!first && !st.bench.start && !st.bench.jump) {
      st.bench.q = affordable(BENCH, Infinity, bp, st.bench.cash, cfg);
      st.bench.cash += quote(BENCH, st.bench.q, bp, "buy", cfg).cash;
      st.bench.start = X;
    }

    /* 3. 估值與對帳。持有的標的缺價時總資產算不出來,那天留白,不拿舊價湊 */
    var val = {}, V = st.cash;
    Object.keys(st.units).forEach(function (h) {
      if (px[h] != null) { val[h] = Math.round(st.units[h] * px[h]); V += val[h]; }
    });
    var lost = Object.keys(st.units).filter(function (h) { return px[h] == null; });
    var bad = audit(st);
    if (!bad && !lost.length) {
      var again = Object.keys(st.units).reduce(function (a, h) { return a + Math.round(st.units[h] * px[h]); }, 0);
      if (st.cash + again !== V) bad = "現金＋持股市值不等於總資產";
    }
    if (bad) { st.halt = { d: X, why: bad }; st.last = X; return; }

    /* 4. 今天收盤後做決定,下一個交易日成交 */
    var m = marketAt(mkt, X), was = st.risk, held = EG.tripwireHeld(st.trip.armed, m.trip);
    st.trip = { armed: held === null ? st.trip.armed : held, applied: held !== null };
    st.asof = m.asof;
    if (m.risk === null) note(st, X, "不交易:" + m.why);
    else if (lost.length) { st.risk = m.risk; note(st, X, "缺價:" + lost.join("、") + " 沒有當日收盤價,當天不做決定"); }
    else {
      st.risk = m.risk;
      if (m.risk !== was || first) note(st, X, m.risk ? "防守:" + m.why : "進攻:風險條件都沒有觸發");
      decide(st, mkt, X, cfg, { V: V, val: val, px: px, frozen: frozen, why: m.why });
    }

    /* 5. 入帳 */
    if (!lost.length) {
      if (V > st.peak) st.peak = V;
      st.mdd = Math.min(st.mdd, V / st.peak - 1);
    }
    st.days.push({ d: X, e: lost.length ? null : V, c: st.cash, r: m.risk === null ? null : m.risk ? 1 : 0,
      b: st.bench.jump ? null : st.bench.cash + Math.round(st.bench.q * bp) });
    for (id in st.units) {
      if (st.susp[id] || px[id] == null) continue;
      st.last_px[id] = px[id];
      st.refs[id] = (st.refs[id] || []).concat([[X, px[id]]]).slice(-REFS);
    }
    if (st.bench.start && !st.bench.jump) st.refs["#bench"] = (st.refs["#bench"] || []).concat([[X, bp]]).slice(-REFS);
    st.last = X;
  }

  /** 平常的目標比重:入選標的平均分配,單檔有上限,剩下的留現金 */
  function targetsOf(st, cfg) {
    var n = (st.picks || []).length, t = {};
    if (!n) return t;
    var w = Math.min((1 - (cfg.mode === "strong" ? cfg.strongCash : cfg.balancedCash)) / n, cfg.maxWeight);
    st.picks.forEach(function (id) { t[id] = st.trip.armed && id === TRIP_ID ? 0 : w; });
    return t;
  }

  function decide(st, mkt, X, cfg, c) {
    var orders = [], V = c.V, min = V * cfg.minTrade, id;
    /* seen:做決定時看到的最後一個美股收盤日,成交價必須比它新。p:當時的價格,分割時用來換算股數 */
    function keep() {
      orders.forEach(function (o) { var h = mkt.px[o.id], r = h[idx(h, X)]; o.p = r ? r[1] : null; if (r && r.length > 2) o.seen = r[3]; });
      if (orders.length) st.pend = { d: X, orders: orders };
    }
    function sell(h, amount, why) {
      if (c.frozen[h]) return;
      var q = amount == null ? st.units[h] : Math.min(st.units[h], Math.ceil(amount / c.px[h]));
      if (q > 0 && q * c.px[h] >= min) orders.push({ id: h, side: "sell", q: q, why: why });
    }

    /* 每月第一個交易日選股。防守期間照樣更新名單,但只賣不買;解除後照名單補回 */
    /* 用「這個月選過了沒」判斷,不是「今天是不是月初」:月初那天缺價或資料過期時,
       隔天要補選,不能整個月都不選 */
    var newMonth = st.picks !== null && st.pickMonth !== X.slice(0, 7);
    var kind = st.picks === null ? "start" : newMonth ? "month" : st.posture && !st.risk ? "release" : st.redo ? "redo" : null;
    st.posture = st.risk; st.pickMonth = X.slice(0, 7); st.redo = false;
    var why = {};
    if (st.picks) st.picks = st.picks.filter(function (p) { return inPool(st, p, X); });
    if (st.picks === null || newMonth) {
      var max = cfg.mode === "strong" ? cfg.strongMax : cfg.balancedMax;
      var rank = ranking(st, mkt, X, cfg);
      rank.forEach(function (r, i) { why[r.id] = { n: i + 1, s: r.s }; });
      st.picks = rank.filter(function (r) { return r.s != null && r.s > cfg.minScore && !(r.id === TRIP_ID && st.trip.armed); })
        .slice(0, max).map(function (r) { return r.id; });
      note(st, X, "選股:" + (st.picks.length ? st.picks.join("、") : "沒有分數大於門檻的標的,全部留現金"));
    }
    var head = kind === "month" ? "每月汰弱留強:" : kind === "release" ? "風險解除,恢復正常配置:" : kind === "start" ? "開始建倉:" : kind === "redo" ? "前一天沒成交,重新執行:" : "";
    function dropWhy(h) {
      var r = why[h];
      if (h === TRIP_ID && st.trip.armed) return "00653L 出場條件成立(油價與印度盧比都超過門檻)";
      if (!r) return head + "不在本月名單內,賣出";
      return head + (r.s == null ? "目前無法評分,先賣出" : r.s <= cfg.minScore ? "強勢分數 " + pctText(r.s) + " 太低,換掉"
        : "強勢分數排第 " + r.n + ",沒有入選,換掉");
    }

    if (st.risk) {
      /* 防守:只減不加 */
      var cash = st.cash, rest = {}, hold = 0;
      for (id in st.units) {
        if (c.frozen[id]) continue;
        if ((id === TRIP_ID && st.trip.armed) || ((newMonth || kind === "redo") && st.picks.indexOf(id) < 0)) { sell(id, null, dropWhy(id)); cash += c.val[id]; }
        else { rest[id] = c.val[id]; hold += c.val[id]; }
      }
      var lackCash = cfg.riskCash * V - cash;
      if (hold > 0 && lackCash > EG.PARAMS.CASH_EPS * V) {
        /* 賣出要付費用,多賣一點點才真的到得了目標 */
        var f = Math.min(1, lackCash / (hold * (1 - cfg.slippage) * (1 - Math.max(cfg.feeRate + cfg.taxRate, cfg.usFeeRate))));
        for (id in rest) sell(id, rest[id] * f, c.why + ",減碼讓現金回到至少 " + Math.round(cfg.riskCash * 100) + "%");
      }
      keep();
      return;
    }

    var tg = targetsOf(st, cfg), all = Object.assign({}, st.units, tg), off = !!kind;
    for (id in all) {
      if (c.frozen[id]) continue;
      var w = (c.val[id] || 0) / V;
      if (tg[id] ? EG.offBand(w, tg[id], { DRIFT: cfg.drift }) : w > 0 && w >= cfg.minTrade) off = true;
    }
    if (!off) return;

    Object.keys(all).sort().forEach(function (id) {
      if (c.frozen[id]) return;
      var t = tg[id] || 0, gap = t * V - (c.val[id] || 0), r = why[id];
      var goal = Math.round(t * 1000) / 10 + "%", now = ((c.val[id] || 0) / V * 100).toFixed(1) + "%";
      if (!t) {
        if (!st.units[id]) return;
        sell(id, null, dropWhy(id));
      } else if (gap < 0) {
        sell(id, -gap, head + "比重 " + now + " 高於目標 " + goal + ",賣掉多的部分");
      } else {
        var p = at(mkt.px[id], X);
        if (p == null) { note(st, X, "缺價:" + id + " 沒有當日收盤價,當天不決定買進"); return; }
        if (findJump(st, id, mkt.px[id], idx(mkt.px[id], X) - 1, idx(mkt.px[id], X), cfg, X)) return;
        var q = Math.floor(gap / (p * (1 + cfg.slippage) * (1 + rate(id, cfg).fee)));
        if (q > 0 && q * p >= min) orders.push({ id: id, side: "buy", q: q, why: head + (st.units[id] || !r
          ? "比重 " + now + " 低於目標 " + goal + ",補到目標"
          : "強勢分數 " + pctText(r.s) + ",排第 " + r.n + ",買到 " + goal) });
      }
    });
    /* 有持股被暫停時,它佔著的錢拿不出來:買單只能用「現金＋這批賣得的錢－該留的現金」,不夠就等比例縮小 */
    if (Object.keys(st.units).some(function (h) { return c.frozen[h]; })) {
      var cost = 0, room = st.cash - V;
      for (id in tg) room += tg[id] * V;
      orders.forEach(function (o) {
        var v = o.q * at(mkt.px[o.id], X);
        if (o.side === "buy") cost += v; else room += v;
      });
      if (cost > room) orders = orders.filter(function (o) {
        if (o.side === "sell") return true;
        o.q = Math.floor(o.q * Math.max(0, room) / cost);
        return o.q > 0 && o.q * at(mkt.px[o.id], X) >= min;
      });
    }
    keep();
  }

  /* ── 給畫面用的整理 ───────────────────────────────────────────── */

  /** 最新一天的暫估:只重新估值,不成交、不入帳。沒有新資料回 null */
  function preview(st, raw) {
    var mkt = prepare(st, raw), cal = mkt.px[BENCH], top = cal[cal.length - 1], cfg = currentCfg(st);
    if (!top || !st.last || top[0] <= st.last || st.halt) return null;
    var V = st.cash, id;
    for (id in st.units) {
      var h = mkt.px[id], p = st.susp[id] ? st.last_px[id] : at(h, top[0]);
      if (p == null || (!st.susp[id] && findJump(st, id, h, idx(h, st.last), idx(h, top[0]), cfg, top[0]))) return null;
      V += Math.round(st.units[id] * p);
    }
    return { d: top[0], e: V };
  }

  /** 每一檔目前的狀態與分數,以最後入帳日為準;還沒入帳過就用最後一個已確定日 */
  function poolStatus(st, raw) {
    var mkt = prepare(st, raw), cfg = currentCfg(st);
    var cal = mkt.px[BENCH] || [];
    var X = st.last || (cal.length > 1 ? cal[cal.length - 2][0] : null);
    if (!X) return [];
    var view = clone(st);
    view.pool = activePool(st).map(function (p) { return Object.assign({}, p, { on: null }); });
    return ranking(view, mkt, X, cfg);
  }

  /** 下一次汰弱留強:下個月第一個交易日。國定假日查不到,只給預計日期 */
  function nextRebalance(st) {
    var d = st.last || st.startOn, y = +d.slice(0, 4), m = +d.slice(5, 7);
    var t = new Date(Date.UTC(y, m, 1));
    /* 元旦是唯一固定落在月初第一天的休市日 */
    while (t.getUTCDay() === 0 || t.getUTCDay() === 6 || (t.getUTCMonth() === 0 && t.getUTCDate() === 1)) t = new Date(t.getTime() + 864e5);
    return t.toISOString().slice(0, 10);
  }

  /** 一筆交易屬於哪一種動作。原因字串由這支程式自己寫,所以從開頭或關鍵字分辨 */
  var KINDS = [["start", "開始建倉"], ["month", "每月汰弱留強"], ["release", "風險解除"], ["redo", "前一天沒成交"],
    ["trim", "減碼讓現金"], ["removed", "移出水池"], ["trip", TRIP_ID + " 出場條件"], ["drift", "比重 "]];
  function kindOf(why) {
    for (var i = 0; i < KINDS.length; i++) if (why.indexOf(KINDS[i][1]) >= 0) return KINDS[i][0];
    return "month";
  }

  /** 同一天的交易合成一組,新的在前。f = {side, id} 篩選,省略代表全部 */
  function tradeDays(st, f) {
    var out = [], g = null;
    for (var i = st.trades.length - 1; i >= 0; i--) {
      var t = st.trades[i];
      if (f && ((f.side && t.side !== f.side) || (f.id && t.id !== f.id))) continue;
      if (!g || g.d !== t.d) { g = { d: t.d, dec: t.dec, buy: 0, sell: 0, list: [] }; out.push(g); }
      g[t.side]++; g.list.push(t);
    }
    /* 一天可能有好幾種原因:先講影響最大的那一種 */
    out.forEach(function (x) { x.kind = topKind(x.list); });
    return out;
  }
  function topKind(list) {
    var ks = list.map(function (t) { return kindOf(t.why); });
    return KINDS.map(function (k) { return k[0]; }).filter(function (k) { return ks.indexOf(k) >= 0; })[0];
  }

  var SAY = {
    start: ["開始建倉", "依強勢分數選出最強的幾檔，買到目標比重。"],
    month: ["每月換股", "每月第一個交易日重新排名：賣掉落選的，買進入選的。"],
    release: ["風險解除，恢復配置", "防守條件都沒有觸發了，所以照名單補回目標比重。"],
    redo: ["補做前一天沒成交的交易", "前一天缺價或美股休市，整批順延到有完整價格的這一天。"],
    trim: ["防守減碼", ""],
    removed: ["賣出你移出水池的標的", "你把它移出水池，所以在下一個交易日全部賣出。"],
    trip: [TRIP_ID + " 出場", "油價與印度盧比同時超過門檻。"],
    drift: ["調回目標比重", "有標的偏離目標太多，賣高買低拉回目標。"]
  };
  function kindText(k) { return SAY[k][0]; }
  function md(d) { return +d.slice(5, 7) + "/" + +d.slice(8); }
  function countText(g) {
    return [g.sell ? "賣出 " + g.sell + " 檔" : "", g.buy ? "買進 " + g.buy + " 檔" : ""].filter(Boolean).join("、");
  }

  /** 這一批為什麼買賣。後半句依情況:trim 要接上減碼的結果 */
  function sayWhy(k, list, tail) {
    var cut = list.filter(function (t) { return kindOf(t.why) === "trim"; })[0];
    if (k === "trim") return cut.why.split(",減碼")[0] + tail;
    if (k === "month" && !list.some(function (t) { return t.side === "buy"; })) {
      return "每月第一個交易日重新排名：賣掉落選的，這次沒有買進。" + (cut ? "另外減碼，讓現金回到安全水位。" : "");
    }
    return SAY[k][1];
  }
  /** 這次暫停,本人是不是已經按過確認(下一個交易日才會真的恢復) */
  function ackedNow(st, id) {
    return !!st.susp[id] && st.acks.some(function (a) { return a.id === id && a.date === st.susp[id].d; });
  }
  function leaving(st, id) { return !!st.units[id] && !activePool(st).some(function (p) { return p.id === id; }); }

  /** 一句話:機器人最近做了什麼、為什麼、接下來等什麼。固定規則產生,不接任何 AI 服務 */
  function brief(st) {
    if (st.halt) return { tone: "bad", title: "已停止", why: md(st.halt.d) + " " + st.halt.why + "。", next: "請重置後重新開始。" };
    if (!st.last) return { tone: "", title: "已啟用，等待第一個交易日",
      why: "啟用日是 " + st.startOn + "。要等隔一個交易日出現，才能確定當天的收盤價；假日啟用就從下一個交易日算起。", next: "確定後自動選股建倉，不需要你操作。" };
    var g = tradeDays(st)[0], p = st.pend, risk = st.risk, title, why;
    if (p) {
      var c = { buy: 0, sell: 0 };
      p.orders.forEach(function (o) { c[o.side]++; });
      title = md(p.d) + " 收盤後決定：" + countText(c);
      why = sayWhy(topKind(p.orders), p.orders, "，所以減碼防守。");
    } else if (g) {
      title = md(g.d) + " " + SAY[g.kind][0] + "：" + countText(g);
      why = sayWhy(g.kind, g.list, "，所以賣掉一部分，讓現金回到安全水位。");
    } else {
      title = "還沒有買進任何標的";
      why = risk ? "目前在防守期，只能減碼不能買進。" : "目前沒有標的的強勢分數高於門檻，所以全部留現金。";
    }
    var held = Object.keys(st.units), stop = held.filter(function (h) { return st.susp[h] && !ackedNow(st, h); });
    var out = held.filter(function (h) { return leaving(st, h) && !st.susp[h]; });
    return { tone: risk ? "warn" : "", title: title, why: why.replace(/,/g, "、"),
      next: (stop.length ? stop.join("、") + " 的價格異常，已暫停交易，請到下面的「配置」確認。" : "")
        + (out.length ? out.join("、") + " 已移出水池，下一個交易日賣出。" : "") + (p ? "下一個交易日用收盤價成交。" : risk ? "防守中：不加碼，等風險條件解除再補回。"
        : (out.length ? "" : "沒有待執行的交易。") + "下次換股預計 " + nextRebalance(st) + "。") };
  }

  /** 每一檔的目前比重與目標比重,含入選但還沒買的;最後一列是現金 */
  function allocation(st) {
    var cfg = currentCfg(st), t = targetsOf(st, cfg), eq = lastEquity(st), names = {}, sum = 0;
    st.pool.forEach(function (p) { names[p.id] = p.name; });
    var rows = Object.keys(Object.assign({}, t, st.units)).map(function (id) {
      var q = st.units[id] || 0, v = Math.round(q * (st.last_px[id] || 0)), tg = t[id] || 0, w = eq > 0 ? v / eq : 0;
      sum += tg;
      return { id: id, name: names[id] || "", q: q, px: st.last_px[id] || null, v: v, w: w, t: tg,
        off: tg ? EG.offBand(w, tg, { DRIFT: cfg.drift }) : w > 0 && w >= cfg.minTrade, susp: st.susp[id] || null, acked: ackedNow(st, id), out: leaving(st, id) };
    }).sort(function (a, b) { return b.w - a.w || b.t - a.t || (a.id < b.id ? -1 : 1); });
    return { rows: rows, risk: !!st.risk, cash: { v: st.cash, w: eq > 0 ? st.cash / eq : 0, t: st.risk ? Math.max(cfg.riskCash, 1 - sum) : 1 - sum } };
  }

  /**
   * 進攻與防守期間分開算報酬,和對照線比;另外合計付出的費用。
   * 第 T 日收盤後看到燈號,第 T+1 日收盤才成交,所以 T+1 日的漲跌仍是舊部位的,
   * 從 T+2 日起才算進新的狀態。剛開始還沒有兩天的燈號時,用手上有的那一天。
   */
  function stats(st) {
    var o = { fee: 0, on: { n: 0, e: 1, b: 1 }, off: { n: 0, e: 1, b: 1 } }, p = null, held = null, next = null;
    st.trades.forEach(function (t) { o.fee += t.fee + t.tax; });
    st.days.forEach(function (d) {
      if (d.e != null && d.b != null) {
        if (p && next !== null) {
          var x = (held !== null ? held : next) ? o.off : o.on;
          x.n++; x.e *= d.e / p.e; x.b *= d.b / p.b;
        }
        p = d;
      }
      /* 當天缺價:沒有成交也沒有做決定,狀態不動 */
      if (d.e != null) { held = next; if (d.r !== null) next = d.r === 1; }
    });
    [o.on, o.off].forEach(function (x) { x.e -= 1; x.b -= 1; });
    o.feeRate = o.fee / st.capital;
    return o;
  }

  /** 讀回存檔時的基本檢查。回傳 null 代表可用 */
  function validateState(s) {
    if (!s || typeof s !== "object" || s.v !== VERSION) return "版本不符";
    if (!capitalOk(s.capital) || !Number.isFinite(s.cash) || !Array.isArray(s.cfgs) || !s.cfgs.length) return "欄位缺漏";
    if (!Array.isArray(s.pool) || !Array.isArray(s.trades) || !Array.isArray(s.days) || !Array.isArray(s.adj)
      || !Array.isArray(s.rounds) || !Array.isArray(s.notes) || !Array.isArray(s.acks)) return "欄位缺漏";
    if (["units", "bench", "trip", "susp", "last_px", "refs"].some(function (k) { return !s[k] || typeof s[k] !== "object" || Array.isArray(s[k]); })
      || typeof s.startOn !== "string" || !Number.isFinite(s.peak) || !Number.isFinite(s.mdd)
      || Object.keys(s.units).some(function (k) { return !isPos(s.last_px[k]); })
      || (s.pend && (typeof s.pend.d !== "string" || !Array.isArray(s.pend.orders) || !s.pend.orders.length))) return "欄位缺漏";
    /* 畫面會直接拿來用的欄位:形狀不對就會讓整頁打不開,連還原的按鈕都看不到 */
    var day = function (x) { return typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x); }, str = function (x) { return typeof x === "string"; };
    var bad = function (list, ok) { return !list.every(function (x) { return !!x && typeof x === "object" && ok(x); }); };
    if (!day(s.startOn) || (s.last !== null && !day(s.last)) || (s.picks !== null && !(Array.isArray(s.picks) && s.picks.every(str)))
      || (s.halt && !(day(s.halt.d) && str(s.halt.why)))
      || bad(s.pool, function (p) { return str(p.id) && str(p.sym) && str(p.name); })
      || bad(s.days, function (d) { return day(d.d) && Number.isFinite(d.c); })
      || bad(s.trades, function (t) { return day(t.d) && str(t.id) && str(t.why) && (t.side === "buy" || t.side === "sell")
        && ["q", "px", "fill", "gross", "fee", "tax", "cash"].every(function (k) { return Number.isFinite(t[k]); }); })
      || bad(s.notes, function (n) { return str(n.d) && str(n.to) && str(n.t) && str(n.k); })
      || bad(s.rounds, function (r) { return Number.isFinite(r.capital) && Number.isFinite(r.ret) && Number.isFinite(r.mdd); })
      || (s.pend && bad(s.pend.orders, function (o) { return str(o.id) && str(o.why) && Number.isFinite(o.q); }))) return "欄位格式不正確";
    if (bad(s.cfgs, function (c) { return day(c.on) && !!c.cfg && !validateCfg(c.cfg); })) return "設定無效";
    return s.halt ? null : audit(s);
  }

  /* ── 備份:獨立的檔案格式,和真實持倉的備份互不相通 ── */
  var KIND = "etf2x.robot";
  function backup(st) { return JSON.stringify({ kind: KIND, state: st }); }
  /** 這些欄位是給人看的文字,畫面會跳脫;其餘的字串不該出現角括號 */
  var FREE = { name: 1, why: 1, t: 1 };
  function hasMarkup(x, k) {
    if (typeof x === "string") return !FREE[k] && /[<>]/.test(x);
    return !!x && typeof x === "object" && Object.keys(x).some(function (n) { return /[<>]/.test(n) || hasMarkup(x[n], n); });
  }
  /** 讀備份檔。回傳 {state} 或 {error};檔案有問題就整份拒絕,不自動修正 */
  function readBackup(text) {
    var o = null;
    try { o = JSON.parse(text); } catch (e) { return { error: "檔案不是有效的 JSON" }; }
    if (!o || o.kind !== KIND) return { error: o && (o.units || o.inst) ? "這是真實持倉的備份,不是機器人的" : "這不是機器人的備份檔" };
    var why;
    try {
      why = (hasMarkup(o.state) ? "內容含有不允許的字元" : null) || validateState(o.state)
        || (o.state.pool.some(function (p) { return !p || !codeOk(p.id) || [p.id, p.id + ".TW", p.id + ".TWO"].indexOf(p.sym) < 0; }) ? "標的代碼不正確" : null);
    } catch (e) { why = "欄位缺漏"; }
    return why ? { error: why } : { state: o.state };
  }

  return {
    SPEC: SPEC, DEFAULT_CAPITAL: DEFAULT_CAPITAL, BENCH: BENCH, TRIP_ID: TRIP_ID, VERSION: VERSION,
    defaults: defaults, validateCfg: validateCfg, capitalOk: capitalOk, codeOk: codeOk, marketOf: marketOf, STARTER: STARTER, poolFrom: poolFrom,
    create: create, reset: reset, addPool: addPool, removePool: removePool, changeCfg: changeCfg, ackJump: ackJump,
    activePool: activePool, currentCfg: currentCfg, summary: summary, lastEquity: lastEquity, needed: needed,
    advance: advance, preview: preview, poolStatus: poolStatus, nextRebalance: nextRebalance,
    brief: brief, allocation: allocation, stats: stats, tradeDays: tradeDays, kindText: kindText, countText: countText,
    marketAt: marketAt, monthSma: monthSma, clean: clean, audit: audit, validateState: validateState, backup: backup, readBackup: readBackup
  };
});
