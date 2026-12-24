/**
 * 機器人回測 — 只負責「檢查資料、跑既有的機器人、整理結果」,沒有自己的策略。
 *
 * 選股、進出、費用、風險判斷全部是 robot.js 的 create / advance:
 * 同樣的開始日、標的、設定與價格,回測和真正的機器人逐筆相同。
 * 純函式:不碰 DOM、不發網路請求、不讀寫 localStorage、不看現在時間。
 *
 * 原則:資料有疑問就不給結果(block),小問題標出來(warn),不補值、不猜。
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./engine.js"), require("./robot.js"));
  else root.ETFBacktest = factory(root.ETFEngine, root.ETFRobot);
})(typeof globalThis !== "undefined" ? globalThis : this, function (EG, R) {
  "use strict";
  if (!EG || !R) throw new Error("backtest.js 需要先載入 engine.js 與 robot.js");
  var K = R.kit, BENCH = R.BENCH;

  /* 台股平日休市日,用來分辨「休市」、「資料來源漏掉一天」和「資料來源多出一天」。
     到 TW_ASOF 為止由證交所每月成交統計的日期反推(含颱風):
     https://www.twse.com.tw/zh/trading/historical/fmtqik.html
     之後取自證交所公布的開休市日期:https://www.twse.com.tw/zh/trading/holiday.html
     (都在 2026-12-24 查)。TW_ASOF 之後的颱風停市不會在表裡,只能說「無法分辨」。 */
  var TW_SHUT = (
    "2024-01-01 2024-02-06 2024-02-07 2024-02-08 2024-02-09 2024-02-12 2024-02-13 2024-02-14 2024-02-28 2024-04-04 2024-04-05 2024-05-01 "
    + "2024-06-10 2024-07-24 2024-07-25 2024-09-17 2024-10-02 2024-10-03 2024-10-10 2024-10-31 2025-01-01 2025-01-23 2025-01-24 2025-01-27 "
    + "2025-01-28 2025-01-29 2025-01-30 2025-01-31 2025-02-28 2025-04-03 2025-04-04 2025-05-01 2025-05-30 2025-09-29 2025-10-06 2025-10-10 "
    + "2025-10-24 2025-12-25 2026-01-01 2026-02-12 2026-02-13 2026-02-16 2026-02-17 2026-02-18 2026-02-19 2026-02-20 2026-02-27 2026-04-03 "
    + "2026-04-06 2026-05-01 2026-06-19 2026-07-10 2026-09-25 2026-09-28 2026-10-09 2026-10-23 2026-10-26 2026-12-25 2027-01-01 2027-02-02 "
    + "2027-02-03 2027-02-04 2027-02-05 2027-02-08 2027-02-09 2027-02-10 2027-03-01 2027-04-05 2027-04-06 2027-04-30 2027-06-09 2027-09-15 "
    + "2027-09-28 2027-10-11 2027-10-25 2027-12-24 2027-12-31").split(" ");
  var TW_ASOF = "2026-12-24", TW_FROM = "2024-01-01";

  var MIN_DAYS = 21;      /* 至少約一個月才有東西可看 */
  var NEAR = 20;          /* 開始日運氣:前後各看幾個交易日 */
  var STEP = 2;           /* 每隔幾個交易日取一個開始日 */
  var MAX_LACK = 5;       /* 單一標的缺超過這麼多天就不算 */
  var MAX_HOLE = 2;       /* 整個台股確定漏掉超過這麼多天就不算 */
  var FLAT = 4;           /* 連續幾天同一個收盤價,當成停牌 */
  /* 指標單日變動超過這個倍數就當成錯的資料。2024–2026 實際最大:
     美元匯率 5.0%、盧比 2.3%、S&P 500 9.5%、VIX 74%、原油 14.5% */
  var WILD = { fx: ["美元匯率", 1.08], inr: ["印度盧比匯率", 1.08], spx: ["S&P 500", 1.2], vix: ["VIX", 2.5], brent: ["布蘭特原油", 1.5] };

  function dayNo(d) { return Math.round(Date.parse(d) / 864e5); }
  function wan(v) { return (Math.round(v / 1000) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " 萬"; }
  function pct(x) { return (x * 100).toFixed(1) + "%"; }

  function start0(o, on) { return R.create({ capital: o.capital, cfg: o.cfg, pool: o.pool, on: on }); }

  /** 資料整理一次,多個開始日共用 */
  function load(o, raw) {
    var st = start0(o, "1970-01-01"), mkt = K.prepare(st, raw);
    return { raw: raw, mkt: mkt, cal: mkt.px[BENCH] || [], lack: mkt.lack };
  }

  /**
   * 最早可信的開始日:風險判斷要 12 個月均線,選股要 longDays 個交易日。
   * 資料一開始就在的標的都要湊滿;後來才有資料的(later)不擋,那段期間機器人本來就不能買。
   */
  function earliest(o, m) {
    var need = o.cfg.longDays + 1, firsts = {}, lo = null, cal = m.cal;
    o.pool.forEach(function (p) {
      var h = K.clean(m.raw.px[p.id]); firsts[p.id] = h.length ? h[0][0] : null;
      if (h.length && (lo === null || h[0][0] < lo)) lo = h[0][0];
    });
    var old = [], later = [];
    o.pool.forEach(function (p) {
      var h = m.mkt.px[p.id], ready = h.length >= need ? h[need - 1][0] : null;
      if (firsts[p.id] && dayNo(firsts[p.id]) - dayNo(lo) <= 10) old.push(p.id);
      else later.push({ id: p.id, first: firsts[p.id], ready: ready });
    });
    /* 每一檔的歷史都太短(整份水池都是新的):等到至少一檔可以評分 */
    var wait = old.length ? old : later.map(function (x) { return x.id; });
    var last = cal.length > 1 ? cal[cal.length - 2][0] : null, first = null;
    for (var i = 0; i < cal.length - 1 && !first; i++) {
      var X = cal[i][0], ok = function (id) { return K.idx(m.mkt.px[id], X) + 1 >= need; };
      if (R.marketAt(m.mkt, X).risk !== null && (old.length ? wait.every(ok) : wait.some(ok))) first = X;
    }
    var end = first ? K.idx(cal, last) - MIN_DAYS : -1;
    return { first: end >= 0 && cal[end][0] >= first ? first : null, latest: end >= 0 ? cal[end][0] : null, last: last, data: lo, later: later };
  }

  /** 這段資料能不能用。block:不給結果;warn:給結果但要標出來 */
  function check(o, m, from, to) {
    var block = [], warn = [], raw = m.raw, cal = m.cal;
    if (m.lack.length) return {
      block: [m.lack.length > 5 ? "連不上資料來源，少了 " + m.lack.length + " 項價格。少一項都不計算，請稍後重試"
        : "少了 " + m.lack.join("、") + " 的資料。少一項都不計算，請稍後重試"], warn: [], marks: [] };
    var series = o.pool.map(function (p) { return [p.id, raw.px[p.id]]; })
      .concat([[BENCH, raw.px[BENCH]], ["S&P 500", raw.spx], ["VIX", raw.vix], ["布蘭特原油", raw.brent], ["印度盧比匯率", raw.inr], ["美元匯率", raw.fx]]);
    var seen = {};
    series.forEach(function (s) {
      if (seen[s[0]]) return; seen[s[0]] = 1;
      if (!s[1]) return;
      var days = {}, bad = 0, dup = 0;
      s[1].forEach(function (r) {
        if (!Array.isArray(r) || !/^\d{4}-\d\d-\d\d$/.test(r[0]) || !EG.isPos(+r[1])) { bad++; return; }
        if (days[r[0]] && days[r[0]] !== +r[1]) dup++;
        days[r[0]] = +r[1];
      });
      if (!s[1].length) block.push(s[0] + " 沒有任何歷史價格");
      if (bad) block.push(s[0] + " 有 " + bad + " 筆無效價格");
      if (dup) block.push(s[0] + " 同一天有兩個不同的價格");
    });
    if (block.length) return { block: block, warn: warn, marks: [] };

    /* 判斷用的資料往前多看一段暖身期 */
    var a = Math.max(0, K.idx(cal, from) - o.cfg.longDays - 1), lo = cal[a][0];
    var inside = function (d) { return d >= lo && d <= to; }, marks = [];

    /* 指標有錯值:機器人會丟掉或照用,回測直接不算 */
    Object.keys(WILD).forEach(function (k) {
      var h = K.clean(raw[k]);
      for (var i = 1; i < h.length; i++) if (K.factor(h[i][1] / h[i - 1][1] - 1) > WILD[k][1]) {
        block.push(WILD[k][0] + "在 " + h[i][0] + " 單日變動 " + pct(h[i][1] / h[i - 1][1] - 1) + "，超出合理範圍，是錯的資料"); return;
      }
    });

    /* 整個台股少一天 */
    var has = {}, hole = [], ask = [], ghost = [];
    cal.forEach(function (r) {
      has[r[0]] = 1;
      if (inside(r[0]) && (TW_SHUT.indexOf(r[0]) >= 0 || new Date(r[0]).getUTCDay() % 6 === 0)) ghost.push(r[0]);
    });
    for (var t = dayNo(lo); t < dayNo(to); t++) {
      var d = new Date(t * 864e5), x = d.toISOString().slice(0, 10);
      if (d.getUTCDay() % 6 === 0 || has[x]) continue;
      if (TW_SHUT.indexOf(x) >= 0) continue;
      if (x < TW_FROM || x > TW_ASOF) ask.push(x); else hole.push(x);
    }
    if (hole.length > MAX_HOLE) block.push("資料來源漏掉 " + hole.length + " 個台股交易日(" + hole.slice(0, 5).join("、") + (hole.length > 5 ? "…" : "") + ")，太多了");
    else if (hole.length) warn.push("資料來源漏掉 " + hole.join("、") + " 的台股收盤。那天沒有補值，原本該在那天的交易會晚一天。");
    hole.forEach(function (x) { marks.push({ d: x, t: "資料來源漏掉這一天" }); });
    if (ghost.length > MAX_HOLE) block.push("資料來源多出 " + ghost.length + " 個台股休市日的價格(" + ghost.slice(0, 5).join("、") + ")，太多了");
    ghost.forEach(function (x) { marks.push({ d: x, ghost: 1, t: "證交所這天休市，資料來源卻有價格" }); });
    if (ask.length) warn.push(ask.slice(0, 5).join("、") + (ask.length > 5 ? " 等 " + ask.length + " 天" : "") + " 沒有台股資料，可能是颱風停市或漏資料，程式無法分辨。");

    /* 各標的:跳動、缺日、停牌 */
    var us = {}; K.clean(raw.spx).forEach(function (r) { us[r[0]] = 1; });
    o.pool.forEach(function (p) {
      var tw = R.marketOf(p.id) === "tw", h = K.clean(raw.px[p.id]), own = {}, lim = 1 / (1 - (tw ? o.cfg.jumpLimit : o.cfg.usJumpLimit)), k;
      h.forEach(function (r) { own[r[0]] = 1; });
      for (k = 1; k < h.length; k++) {
        if (!inside(h[k][0])) continue;
        var r = h[k][1] / h[k - 1][1] - 1;
        if (K.factor(r) > lim) { block.push(p.id + " 在 " + h[k][0] + " 單日 " + (r > 0 ? "+" : "") + pct(r) + "，可能是分割或錯誤資料。請先取消勾選這一檔"); break; }
      }
      var gap = Object.keys(tw ? has : us).filter(function (x) { return x > h[0][0] && x >= lo && x < to && !own[x]; });
      if (gap.length > MAX_LACK) block.push(p.id + " 缺了 " + gap.length + " 天價格，太多了。請先取消勾選這一檔");
      else if (gap.length) warn.push(p.id + " 缺 " + gap.sort().join("、") + " 的價格，持有時那天不交易也不估值。");
      if (!tw) return;
      for (var n = 1, q = 1; q <= h.length; q++) {
        if (q < h.length && h[q][1] === h[q - 1][1]) { n++; continue; }
        if (n >= FLAT && h[q - 1][0] >= from && h[q - n + 1][0] <= to) marks.push({ id: p.id, d: h[q - n + 1][0], e: h[q - 1][0], t: "連續 " + n + " 天同一個價格，可能停牌" });
        n = 1;
      }
    });
    return { block: block, warn: warn, marks: marks };
  }

  /**
   * 基準二:同一批標的平均買進後放著,不看風險、不再平衡。
   * 只買機器人當時也能買的(歷史滿 longDays + 1 天)。後來才夠格的 k 檔,在下一個月初由原有的
   * N 檔各賣 k/(N+k) 挪錢買進——機器人也是月初才換股。原有持股彼此的比重不動,不留閒錢也不憑空生錢。
   * (試過「先替它留一份現金」:多頭時基準抱著閒錢,會讓機器人白白好看。)
   */
  function basket(o, m, days) {
    var cash = o.capital, u = {}, need = o.cfg.longDays + 1, fee = 0, buys = [], none = [], todo = null;
    var able = function (X) { return o.pool.map(function (p) { return p.id; }).filter(function (id) {
      return u[id] == null && none.indexOf(id) < 0 && K.idx(m.mkt.px[id], X) + 1 >= need && K.at(m.mkt.px[id], X) != null; }).sort(); };
    var deal = function (id, side, q, px) { var t = K.quote(id, q, px, side, o.cfg); cash += t.cash; fee += t.fee + t.tax; u[id] = (u[id] || 0) + (side === "buy" ? q : -q); };
    var line = days.map(function (X, i) {
      var px = function (id) { return K.at(m.mkt.px[id], X); }, own = Object.keys(u), k;
      if (todo && todo.concat(own).every(function (id) { return px(id) != null; })) {
        k = todo.length;
        own.forEach(function (id) { var q = Math.floor(u[id] * k / (own.length + k)); if (q) deal(id, "sell", q, px(id)); });
        todo.forEach(function (id, j) {
          var q = K.affordable(id, Infinity, px(id), cash / (k - j), o.cfg);
          if (q) { deal(id, "buy", q, px(id)); buys.push({ id: id, d: X, late: own.length > 0 }); } else none.push(id);
        });
        todo = null;
      }
      if (!todo && (!i || X.slice(0, 7) !== days[i - 1].slice(0, 7))) { k = able(X); if (k.length) todo = k; }
      var v = cash;
      for (var id in u) { if (!u[id]) continue; var p1 = px(id); if (p1 == null) return null; v += Math.round(u[id] * p1); }
      return v;
    });
    return { line: line, cash: cash, units: u, fee: fee, first: buys.filter(function (b) { return !b.late; }).length,
      late: buys.filter(function (b) { return b.late; }), none: none, wait: o.pool.filter(function (p) { return u[p.id] == null && none.indexOf(p.id) < 0; }).map(function (p) { return p.id; }) };
  }

  function mddOf(line) {
    var top = 0, low = 0;
    return { dd: line.map(function (v) { if (v == null) return null; if (v > top) top = v; var x = v / top - 1; if (x < low) low = x; return x; }), min: low };
  }
  function lastOf(line) { for (var i = line.length - 1; i >= 0; i--) if (line[i] != null) return line[i]; return null; }
  function annual(ret, days) { return Math.pow(1 + ret, 365 / days) - 1; }

  /** 只跑一個開始日。upto 之後的資料一概不看 */
  function one(o, m, on) {
    var r = R.advance(start0(o, on), m.raw, m.mkt);
    if (r.error) return { error: r.error };
    if (r.state.halt) return { error: "帳對不上，停在 " + r.state.halt.d + ":" + r.state.halt.why };
    if (R.audit(r.state)) return { error: R.audit(r.state) };
    return { state: r.state };
  }

  /** 交易成本加倍會剩多少。手續費與滑價沒有實測過,這是用來看結果有多依賴它們 */
  function dear(o, m) {
    var c = JSON.parse(JSON.stringify(o.cfg));
    ["feeRate", "usFeeRate", "slippage"].forEach(function (k) { c[k] = c[k] * 2; });
    if (R.validateCfg(c)) return null;
    var r = one({ capital: o.capital, pool: o.pool, cfg: c }, m, o.on);
    return r.error ? null : r.state.days[r.state.days.length - 1].e;
  }

  /**
   * 開始日運氣:同一套設定,換前後不同的開始日。
   * 全部都滿一年 → 都算到最後一天,換成年化比較;
   * 否則改用「一樣長的天數」:只取選定日與更早的開始日,各看相同的交易日數,不年化。
   */
  function luck(o, m, on, lim) {
    var cal = m.cal, end = cal.length - 2, c = K.idx(cal, on), lo = K.idx(cal, lim.first), i, set = [], out = [];
    if (cal[c][0] < on) c++;
    var yr = function (i) { return dayNo(cal[end][0]) - dayNo(cal[i][0]) >= 365; };
    var hi = Math.min(c + NEAR, end), whole = yr(c);
    if (whole) while (!yr(hi)) hi--;
    else hi = c;
    for (i = c; i >= Math.max(lo, c - (whole ? NEAR : 2 * NEAR)); i -= STEP) set.unshift(i);
    for (i = c + STEP; i <= hi; i += STEP) set.push(i);
    var len = end - c;
    set.forEach(function (i) {
      var r = one(o, m, cal[i][0]); if (r.error) return;
      var D = r.state.days, k = whole ? D.length - 1 : len, d = D[k];
      if (!d || d.e == null || d.b == null) return;
      var n = dayNo(d.d) - dayNo(D[0].d), f = function (v) { return whole ? annual(v / o.capital - 1, n) : v / o.capital - 1; };
      out.push({ on: cal[i][0], to: d.d, r: f(d.e), b: f(d.b), pick: i === c });
    });
    if (out.length < 3) return null;
    var s = out.slice().sort(function (x, y) { return x.r - y.r; });
    return { annual: whole, days: whole ? null : len, n: out.length, worst: s[0], mid: s[(s.length - 1) >> 1], best: s[s.length - 1],
      win: out.filter(function (x) { return x.r > x.b; }).length, from: out[0].on, to: out[out.length - 1].on, list: out };
  }

  /** 每檔標的的進出場:買進到賣光算一段。w 是每天佔總資產的比重 */
  function episodes(st, m) {
    var open = {}, out = [], held = {}, by = {}, ix = {};
    st.days.forEach(function (d, i) { ix[d.d] = i; });
    st.trades.forEach(function (t) { (by[t.d] = by[t.d] || []).push(t); });
    st.days.forEach(function (d, i) {
      (by[d.d] || []).forEach(function (t) {
        var e = open[t.id];
        if (!e) { e = open[t.id] = { id: t.id, from: t.d, to: null, i: i, j: null, trades: [], w: [], fee: 0, paid: 0, got: 0, q: 0 }; out.push(e); }
        e.trades.push(t); e.fee += t.fee + t.tax;
        if (t.side === "buy") { e.paid -= t.cash; e.q += t.q; } else { e.got += t.cash; e.q -= t.q; }
        if (!e.q) { e.to = t.d; e.j = i; e.v = 0; delete open[t.id]; }
      });
      for (var id in open) {
        var p = K.at(m.mkt.px[id], d.d), e2 = open[id];
        if (p != null) e2.v = Math.round(e2.q * p);
        e2.w[i - e2.i] = p == null || d.e == null ? null : e2.v / d.e;
      }
    });
    out.forEach(function (e) { e.pnl = e.got + (e.v || 0) - e.paid; e.ret = e.pnl / e.paid; });
    return out;
  }

  /** 輸入的指紋:資料或設定有一個數字不同,指紋就不同 */
  function finger(o, raw, on) {
    var h = 2166136261, add = function (s) { for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } };
    add(JSON.stringify([on, o.capital, o.cfg, o.pool.map(function (p) { return p.id; })]));
    ["spx", "vix", "brent", "inr", "fx"].forEach(function (k) { add(k + JSON.stringify(raw[k])); });
    Object.keys(raw.px).sort().forEach(function (k) { add(k + JSON.stringify(raw.px[k])); });
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  /**
   * 跑一次回測。o = {capital, cfg, pool:[{id,name,sym}], on}
   * 回傳 {block:[原因]} 或完整結果。block 時絕不附帶任何績效數字。
   */
  function run(o, raw) {
    var err = R.validateCfg(o.cfg);
    if (err) return { block: [err] };
    if (!R.capitalOk(o.capital)) return { block: ["初始資金必須是 10,000 元以上的整數"] };
    if (!o.pool.length) return { block: ["至少要勾選一檔標的"] };
    var m = load(o, raw);
    if (m.lack.length) return { block: check(o, m).block };
    var lim = earliest(o, m);
    if (!lim.first) return { block: ["歷史資料太短，湊不滿 12 個月均線與選股需要的天數"], lim: lim };
    if (!(o.on >= lim.first)) return { block: ["最早只能從 " + lim.first + " 開始：更早的日子,12 個月均線或選股分數還算不出來"], lim: lim };
    if (o.on > lim.latest) return { block: ["開始日太近。至少要有 " + MIN_DAYS + " 個交易日，最晚選 " + lim.latest], lim: lim };
    var q = check(o, m, o.on, lim.last);
    if (q.block.length) return { block: q.block, lim: lim };
    var r = one(o, m, o.on);
    if (r.error) return { block: [r.error], lim: lim };
    var st = r.state;
    if (Object.keys(st.susp).length || st.adj.length || st.bench.jump) return { block: ["價格異常，有標的被暫停交易或換算過股數，結果不可信"], lim: lim };
    var D = st.days, days = D.map(function (d) { return d.d; }), last = D[D.length - 1];
    if (last.e == null || last.b == null) return { block: ["最後一天缺價，算不出總資產"], lim: lim };

    var bk = basket(o, m, days), E = D.map(function (d) { return d.e; }), B = D.map(function (d) { return d.b; });
    if (lastOf(bk.line) !== bk.line[bk.line.length - 1]) return { block: ["最後一天缺價，算不出基準"], lim: lim };
    var line = function (v) { var x = mddOf(v), e = v[v.length - 1], n = dayNo(last.d) - dayNo(days[0]);
      return { v: v, dd: x.dd, mdd: x.min, end: e, ret: e / o.capital - 1, year: n >= 365 ? annual(e / o.capital - 1, n) : null }; };
    var known = D.filter(function (d) { return d.r !== null; }), fee = 0;
    st.trades.forEach(function (t) { fee += t.fee + t.tax; });
    var eps = episodes(st, m), stuck = [];
    st.trades.forEach(function (t) { q.marks.forEach(function (k) { if (k.id === t.id && t.d >= k.d && t.d <= k.e) stuck.push(t); }); });
    q.marks = q.marks.filter(function (k) { return !k.id || eps.some(function (e) { return e.id === k.id && e.from <= k.e && (!e.to || e.to >= k.d); }); });
    q.marks.forEach(function (k) { if (k.id) q.warn.push(k.id + " 在 " + k.d + " 到 " + k.e + " " + k.t + "。" + (stuck.some(function (t) { return t.id === k.id; }) ? "這段期間有成交，現實中買賣不到。" : "這段期間沒有成交，但估值沒有變動。")); });
    q.marks.forEach(function (k) {
      if (!k.ghost) return;
      var n = st.trades.filter(function (t) { return t.d === k.d; }).length;
      q.warn.push(k.d + " 證交所休市，資料來源卻有價格。" + (n ? "回測在那天有 " + n + " 筆成交，現實中不會發生。" : "那天沒有成交，但機器人多算了一個交易日。"));
    });
    var blind = D.filter(function (d) { return d.r === null; }).length;
    if (blind > MAX_LACK) return { block: ["有 " + blind + " 天缺美股或 VIX 資料，判斷不了該不該防守"], lim: lim };
    if (blind) q.warn.push("有 " + blind + " 天美股或 VIX 資料過期，那幾天機器人不做決定。");
    var blank = E.filter(function (v) { return v == null; }).length;
    if (blank) q.warn.push("有 " + blank + " 天缺價算不出總資產，曲線留白；如果剛好在低點，最大回撤會被低估。");
    var out = { on: o.on, from: days[0], to: last.d, capital: o.capital, cfg: o.cfg, pool: o.pool, lim: lim, state: st, days: days, risk: D.map(function (d) { return d.r; }),
      bot: line(E), bench: line(B), basket: Object.assign(line(bk.line), { first: bk.first, late: bk.late, none: bk.none, wait: bk.wait, fee: bk.fee, units: bk.units, cash: bk.cash }),
      eps: eps, fee: fee, trades: st.trades.length, defend: known.length ? known.filter(function (d) { return d.r === 1; }).length / known.length : 0,
      warn: q.warn, marks: q.marks, luck: luck(o, m, o.on, lim), dear: dear(o, m), print: finger(o, raw, o.on), data: { from: lim.data, last: m.cal[m.cal.length - 1][0] } };
    out.say = say(out);
    return out;
  }

  /* ── 文字。固定規則產生,輸了就說輸了 ── */
  function versus(a, b, name) {
    var d = (a - b) / b;
    return (Math.abs(d) < 0.02 ? "和" + name + "差不多" : (d > 0 ? "贏過" : "輸給") + name) + "（" + wan(b) + "）";
  }
  function say(o) {
    var y = (dayNo(o.to) - dayNo(o.from)) / 365, L = [];
    var head = "從 " + o.from + " 到 " + o.to + "," + wan(o.capital) + " 變成 " + wan(o.bot.end) + "，最多曾跌 " + pct(-o.bot.mdd) + "。";
    var vs = versus(o.bot.end, o.bench.end, "「00631L 買進放著」") + "；" + versus(o.bot.end, o.basket.end, "「同一批標的平均買進放著」") + "。";
    L.push("結果偏樂觀：這份標的清單是現在挑的，已經知道哪些活下來、哪些漲過。當時的你不會剛好選到它們，這個誤差無法消除。");
    if (o.luck) L.push("開始日的運氣很大：換成 " + o.luck.from + " 到 " + o.luck.to + " 之間的 " + o.luck.n + " 個開始日，"
      + (o.luck.annual ? "年化報酬" : "同樣 " + o.luck.days + " 個交易日的報酬") + "最差 " + pct(o.luck.worst.r) + "、中間 " + pct(o.luck.mid.r) + "、最好 " + pct(o.luck.best.r) + "。");
    L.push("只有 " + (y >= 1 ? y.toFixed(1) + " 年" : Math.round(y * 12) + " 個月") + "的歷史，沒有經歷過各種市場，不能當成未來的預期。");
    /* 一句話結論:輸贏先跟 00631L 比,差多少錢直接寫出來 */
    var d = o.bot.end - o.bench.end, near = Math.abs(d) < 0.02 * o.bench.end;
    /* 差額用畫面上的數字相減,讀者自己減一次才對得起來 */
    var shown = (Math.round(o.bot.end / 1000) - Math.round(o.bench.end / 1000)) * 1000;
    var title = wan(o.capital) + "變成 " + wan(o.bot.end) + "，" + (near ? "和放著 00631L 差不多" : (d > 0 ? "比放著 00631L 多 " : "比放著 00631L 少 ") + wan(Math.abs(shown)));
    return { title: title, head: head, vs: vs, win: o.bot.end > o.bench.end * 1.02, limits: L };
  }

  /** 沒算到的項目與它讓結果偏向哪一邊 */
  var LEFT = [
    ["配息", "偏低", "價格只還原了分割，沒有還原配息，機器人與兩個基準都少算。SGOV 這類靠配息的標的，強勢分數也會偏低；00631L 不配息，所以和它比時策略略為吃虧。"],
    ["券商最低手續費", "偏高", "小額交易實際上會被收最低手續費，資金越小影響越大。"],
    ["流動性", "偏高", "假設任何數量都能用收盤價加固定滑價成交。冷門標的實際上會買得更貴、賣得更便宜。"],
    ["交割時間", "偏高", "賣台股的錢當天就拿去買美股。現實中要等兩個交易日，會錯過一段行情，也可能因此避開下跌，多半是偏高。"],
    ["已下市的標的", "偏高", "清單裡只有現在還在交易的標的，當時有、後來下市的沒有算進來。"]
  ];

  return { run: run, load: load, earliest: earliest, check: check, basket: basket, luck: luck, episodes: episodes, finger: finger, LEFT: LEFT,
    MIN_DAYS: MIN_DAYS, TW_SHUT: TW_SHUT, wan: wan };
});
