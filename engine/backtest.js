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
  var MAX_SHUT = 5;       /* 美股兩個交易日最多隔幾個日曆天。2024–2026 實際最多 4 天 */
  var FLAT = 4;           /* 連續幾天同一個收盤價,當成停牌 */
  /* 指標單日變動超過這個倍數就當成錯的資料。2024–2026 實際最大:
     美元匯率 5.0%、盧比 2.3%、S&P 500 9.5%、VIX 74%、原油 14.5% */
  var WILD = { fx: ["美元匯率", 1.08], inr: ["印度盧比匯率", 1.08], spx: ["S&P 500", 1.2], vix: ["VIX", 2.5], brent: ["布蘭特原油", 1.5] };

  /** 真的存在的日期。2025-02-30 這種字串會被字串比較放行 */
  function isDay(d) { var t = Date.parse(d + "T00:00:00Z"); return /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; }
  /** 輸贏的共同標準:差不到 2% 算差不多 */
  function versusOf(a, b) { var d = (a - b) / b; return Math.abs(d) < 0.02 ? 0 : d > 0 ? 1 : -1; }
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
    var need = o.cfg.longDays + 1, lo = null, cal = m.cal, wait = [], later = [];
    /* 從 00631L 的第一天起算:某一檔歷史比較長,會把其他標的都誤判成晚來的 */
    var from0 = cal.length ? cal[0][0] : "", hs = {};
    o.pool.forEach(function (p) { hs[p.id] = m.mkt.px[p.id].filter(function (r) { return r[0] >= from0; }); });
    var head = function (p) { return (hs[p.id][0] || [null])[0]; };
    o.pool.forEach(function (p) { var d = head(p); if (d && (lo === null || d < lo)) lo = d; });
    o.pool.forEach(function (p) {
      var h = hs[p.id], d = head(p);
      if (d && dayNo(d) - dayNo(lo) <= 10) wait.push(p.id);
      else later.push({ id: p.id, first: d, ready: h.length >= need ? h[need - 1][0] : null });
    });
    var last = cal.length > 1 ? cal[cal.length - 2][0] : null, first = null;
    for (var i = 0; i < cal.length - 1 && !first; i++) {
      var X = cal[i][0], ok = function (id) { return K.idx(hs[id], X) + 1 >= need; };
      if (R.marketAt(m.mkt, X).risk !== null && wait.length && wait.every(ok)) first = X;
    }
    var end = first ? K.idx(cal, last) - MIN_DAYS : -1;
    return { first: end >= 0 && cal[end][0] >= first ? first : null, latest: end >= 0 ? cal[end][0] : null, last: last, data: lo, later: later };
  }

  /** 每一筆價格本身有沒有問題。要在整理資料之前先查:日期壞掉會讓整理的程式直接出錯 */
  function rows(o, raw) {
    var block = [];
    var series = o.pool.map(function (p) { return [p.id, raw.px[p.id]]; })
      .concat([[BENCH, raw.px[BENCH]], ["S&P 500", raw.spx], ["VIX", raw.vix], ["布蘭特原油", raw.brent], ["印度盧比匯率", raw.inr], ["美元匯率", raw.fx]]);
    var seen = {};
    series.forEach(function (s) {
      if (seen[s[0]]) return; seen[s[0]] = 1;
      if (!s[1]) return;
      var days = {}, bad = 0, dup = 0;
      s[1].forEach(function (r) {
        if (!Array.isArray(r) || !isDay(r[0]) || typeof r[1] === "boolean" || !EG.isPos(+r[1])) { bad++; return; }
        if (days[r[0]] && days[r[0]] !== +r[1]) dup++;
        days[r[0]] = +r[1];
      });
      if (!s[1].length) block.push(s[0] + " 沒有任何歷史價格");
      if (bad) block.push(s[0] + " 有 " + bad + " 筆無效價格");
      if (dup) block.push(s[0] + " 同一天有兩個不同的價格");
    });
    return block;
  }

  /** 這段資料能不能用。block:不給結果;warn:給結果但要標出來 */
  function check(o, m, from, to) {
    var block = [], warn = [], raw = m.raw, cal = m.cal;
    if (m.lack.length) return {
      block: [m.lack.length > 5 ? "連不上資料來源，少了 " + m.lack.length + " 項價格。少一項都不計算，請稍後重試"
        : "少了 " + m.lack.join("、") + " 的資料。少一項都不計算，請稍後重試"], warn: [], marks: [] };
    /* 判斷用的資料往前多看一段暖身期。單檔最多准缺 MAX_LACK 天,選股就會多往前數那麼多天 */
    var a = Math.max(0, K.idx(cal, from) - o.cfg.longDays - 1 - MAX_LACK), lo = cal[a][0];
    var inside = function (d) { return d >= lo && d <= to; }, marks = [];

    /* 指標有錯值:機器人會丟掉或照用,回測直接不算 */
    Object.keys(WILD).forEach(function (k) {
      var h = K.clean(raw[k]);
      for (var i = 1; i < h.length; i++) if (K.factor(h[i][1] / h[i - 1][1] - 1) > WILD[k][1]) {
        block.push(WILD[k][0] + "在 " + h[i][0] + " 單日變動 " + pct(h[i][1] / h[i - 1][1] - 1) + "，超出合理範圍，是錯的資料"); return;
      }
    });

    /* 指標太舊的日子。匯率缺了,美股就沒有台幣價;原油或盧比缺了,00653L 的出場條件不會動 */
    var used = cal.filter(function (r) { return inside(r[0]); }).map(function (r) { return r[0]; });
    [["fx", o.pool.some(function (p) { return R.marketOf(p.id) === "us"; }), "那幾天美股換算不出台幣價，不交易也不估值"],
      ["brent", o.pool.some(function (p) { return p.id === "00653L"; }), "那幾天 00653L 的出場條件沿用前一次的判斷"],
      ["inr", o.pool.some(function (p) { return p.id === "00653L"; }), "那幾天 00653L 的出場條件沿用前一次的判斷"]].forEach(function (k) {
      if (!k[1]) return;
      var h = K.clean(raw[k[0]]), old = used.filter(function (X) {
        var i = K.idx(h, new Date((dayNo(X) - 1) * 864e5).toISOString().slice(0, 10));
        return i < 0 || dayNo(X) - dayNo(h[i][0]) > EG.PARAMS.STALE;
      }), name = WILD[k[0]][0];
      if (old.length > MAX_LACK) block.push(name + "缺了 " + old.length + " 個交易日的資料（從 " + old[0] + " 起），太多了");
      else if (old.length) warn.push(name + "在 " + old.join("、") + " 沒有夠新的資料，" + k[2] + "。");
    });

    /* 美股指標缺日。S&P 500 缺一個月,12 個月均線會悄悄往前多抓一個月來湊,所以均線用到的整段都要查
       (第一天看的是前一個美股收盤,月初開始時那是上個月,所以往前 12 個月)。
       哪天該有:其他美股資料那天有就該有(VIX 不算,它在美股休市日也有值);全部一起缺的,看前後隔了幾天 */
    var usDay = {}, y0 = new Date(Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1 - EG.PARAMS.SMA_MONTHS, 1)).toISOString().slice(0, 10);
    [raw.spx].concat(o.pool.filter(function (p) { return R.marketOf(p.id) === "us"; }).map(function (p) { return raw.px[p.id]; }))
      .forEach(function (h) { K.clean(h).forEach(function (r) { usDay[r[0]] = 1; }); });
    var prev = Object.keys(usDay).filter(function (x) { return x < from; }).sort().pop() || from;
    [["spx", y0, "均線與當天的判斷會用前一天的收盤"], ["vix", prev, "那天的判斷用前一天的收盤"]].forEach(function (k) {
      var h = K.clean(raw[k[0]]), own = {}, name = WILD[k[0]][0], miss, n;
      h.forEach(function (r) { own[r[0]] = 1; });
      for (n = 1; n < h.length; n++) if (h[n][0] >= k[1] && h[n - 1][0] < to && dayNo(h[n][0]) - dayNo(h[n - 1][0]) > MAX_SHUT) {
        block.push("缺美股或 VIX 資料：" + name + " 從 " + h[n - 1][0] + " 到 " + h[n][0] + " 中間沒有，算不出可信的防守判斷"); return;
      }
      name += " ";
      miss = Object.keys(usDay).filter(function (x) { return x >= k[1] && x < to && !own[x]; }).sort();
      if (miss.length > MAX_LACK) block.push(name + "缺了 " + miss.length + " 個交易日的資料（從 " + miss[0] + " 起），太多了");
      else if (miss.length) warn.push(name + "缺 " + miss.join("、") + " 的收盤，" + k[2] + "。");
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
    /* 拿來比的 00631L 沒勾選也要查;美股多看前幾天,因為換算時會用到前一個收盤 */
    var before = new Date((dayNo(lo) - 6) * 864e5).toISOString().slice(0, 10);
    o.pool.concat(o.pool.some(function (p) { return p.id === BENCH; }) ? [] : [{ id: BENCH }]).forEach(function (p) {
      var tw = R.marketOf(p.id) === "tw", h = K.clean(raw.px[p.id]), own = {}, lim = 1 / (1 - (tw ? o.cfg.jumpLimit : o.cfg.usJumpLimit)), k;
      h.forEach(function (r) { own[r[0]] = 1; });
      for (k = 1; k < h.length; k++) {
        if (!inside(h[k][0]) && (tw || h[k][0] < before || h[k][0] > to)) continue;
        var r = h[k][1] / h[k - 1][1] - 1;
        if (K.factor(r) > lim) { block.push(p.id + " 在 " + h[k][0] + " 單日 " + (r > 0 ? "+" : "") + pct(r) + "，可能是分割或錯誤資料。請先取消勾選這一檔"); break; }
      }
      var gap = Object.keys(tw ? has : us).filter(function (x) { return x > h[0][0] && x >= lo && (tw ? x <= to : x < to) && !own[x]; });
      if (gap.length > MAX_LACK) block.push(p.id + " 缺了 " + gap.length + " 天價格，太多了。請先取消勾選這一檔");
      else if (gap.length) warn.push(p.id + " 缺 " + gap.sort().join("、") + " 的價格，持有時那天不交易也不估值。");
      for (var n = 1, q = 1; q <= h.length; q++) {
        if (q < h.length && h[q][1] === h[q - 1][1]) { n++; continue; }
        if (n >= FLAT && h[q - 1][0] >= from && h[q - n][0] <= to) marks.push({ id: p.id, d: h[q - n][0], e: h[q - 1][0], t: "連續 " + n + " 天同一個價格，可能停牌" });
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
    var cash = o.capital, u = {}, need = o.cfg.longDays + 1, fee = 0, buys = [], none = [], todo = null, at = "", dealt = [];
    var able = function (X) { return o.pool.map(function (p) { return p.id; }).filter(function (id) {
      return u[id] == null && none.indexOf(id) < 0 && K.idx(m.mkt.px[id], X) + 1 >= need && K.at(m.mkt.px[id], X) != null; }).sort(); };
    var deal = function (id, side, q, px) { var t = K.quote(id, q, px, side, o.cfg); cash += t.cash; fee += t.fee + t.tax; u[id] = (u[id] || 0) + (side === "buy" ? q : -q); };
    /* 美股那一列的第 4 格是「這個價格來自哪一天的美股收盤」 */
    var shut = function (id, X) { var h = m.mkt.px[id], r = h[K.idx(h, X)]; return r ? r[3] : undefined; };
    var line = days.map(function (X, i) {
      var px = function (id) { return K.at(m.mkt.px[id], X); }, own = Object.keys(u).filter(function (id) { return u[id]; });
      /* 和機器人同一條規則:美股要用決定那天或之後的收盤,否則整批順延 */
      if (todo && todo.concat(own).every(function (id) { return px(id) != null && (R.marketOf(id) !== "us" || shut(id, X) >= at); })) {
        var late = own.length > 0, sells, share, poor;
        /* 平分後連一股都買不起的,從最貴的開始剔除再重分;全都買不起就不必先賣別的 */
        while (todo.length) {
          var k = todo.length, pot = cash;
          sells = own.map(function (id) { return [id, Math.floor(u[id] * k / (own.length + k))]; }).filter(function (s) { return s[1]; });
          sells.forEach(function (s) { pot += K.quote(s[0], s[1], px(s[0]), "sell", o.cfg).cash; });
          share = pot / k;
          poor = todo.filter(function (id) { return !K.affordable(id, Infinity, px(id), share, o.cfg); }).sort(function (x, y) { return px(y) - px(x); })[0];
          if (!poor) break;
          none.push(poor); todo.splice(todo.indexOf(poor), 1);
        }
        if (todo.length) {
          dealt.push(X);
          sells.forEach(function (s) { deal(s[0], "sell", s[1], px(s[0])); });
          todo.forEach(function (id, j) { deal(id, "buy", K.affordable(id, Infinity, px(id), cash / (todo.length - j), o.cfg), px(id)); buys.push({ id: id, d: X, late: late }); });
        }
        todo = null;
      }
      if (!todo && (!i || X.slice(0, 7) !== days[i - 1].slice(0, 7))) {
        var fit = able(X);
        if (fit.length) { todo = fit; at = X; }
      }
      var v = cash;
      for (var id in u) { if (!u[id]) continue; var p1 = px(id); if (p1 == null) return null; v += Math.round(u[id] * p1); }
      return v;
    });
    return { line: line, cash: cash, units: u, fee: fee, dealt: dealt, first: buys.filter(function (b) { return !b.late; }).length,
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
    var len = end - c;
    /* 期間短就少往前推,每一段至少和選定的那一段重疊一半 */
    for (i = c; i >= Math.max(lo, c - (whole ? NEAR : Math.min(2 * NEAR, Math.floor(len / 2)))); i -= STEP) set.unshift(i);
    for (i = c + STEP; i <= hi; i += STEP) set.push(i);
    set.forEach(function (i) {
      /* 每個開始日過同一套檢查:往前推會用到主結果沒看過的資料 */
      var q = check(o, m, cal[i][0], cal[whole ? end : i + len][0]);
      if (q.block.length) return;
      var r = one(o, m, cal[i][0]); if (r.error || dirty(r.state) || blindDays(r.state.days) > MAX_LACK) return;
      var D = r.state.days.slice(0, whole ? undefined : len + 1), d = D[D.length - 1], bk = basket(o, m, D.map(function (x) { return x.d; })), all = bk.line[D.length - 1];
      if (D.length < (whole ? 2 : len + 1) || d.e == null || d.b == null || all == null || onGhost(r.state, D, bk, q.marks).length) return;
      var n = dayNo(d.d) - dayNo(D[0].d), f = function (v) { return whole ? annual(v / o.capital - 1, n) : v / o.capital - 1; };
      out.push({ on: cal[i][0], to: d.d, r: f(d.e), b: f(d.b), a: f(all), vs: versusOf(d.e, d.b), vsAll: versusOf(d.e, all), pick: i === c });
    });
    if (out.length < 3) return null;
    var s = out.slice().sort(function (x, y) { return x.r - y.r; }), n = function (k, v) { return out.filter(function (x) { return x[k] === v; }).length; };
    return { annual: whole, days: whole ? null : len, n: out.length, worst: s[0], mid: s[(s.length - 1) >> 1], best: s[s.length - 1],
      win: n("vs", 1), tie: n("vs", 0), lose: n("vs", -1), winAll: n("vsAll", 1), tieAll: n("vsAll", 0), loseAll: n("vsAll", -1),
      from: out[0].on, to: out[out.length - 1].on, list: out };
  }

  /** 缺美股或 VIX,判斷不了該不該防守的天數 */
  function blindDays(D) { return D.filter(function (d) { return d.r === null; }).length; }
  /** 價格異常而被暫停或換算過股數:結果不可信 */
  function dirty(st) { return Object.keys(st.susp).length > 0 || st.adj.length > 0 || !!st.bench.jump; }
  /** 三邊有誰在證交所休市那天成交。00631L 固定在第二個交易日買 */
  function onGhost(st, D, bk, marks) {
    var to = D[D.length - 1].d, ds = st.trades.map(function (t) { return t.d; }).concat(bk.dealt, D[1] ? [D[1].d] : []);
    return marks.filter(function (k) { return k.ghost && k.d <= to && ds.indexOf(k.d) >= 0; }).map(function (k) { return k.d; });
  }

  /** 每檔標的的進出場:買進到賣光算一段。w 是每天佔總資產的比重;ret 的分母是投入最多時的本金(賣出再買回不重複算) */
  function episodes(st, m) {
    var open = {}, out = [], held = {}, by = {}, ix = {};
    st.days.forEach(function (d, i) { ix[d.d] = i; });
    st.trades.forEach(function (t) { (by[t.d] = by[t.d] || []).push(t); });
    st.days.forEach(function (d, i) {
      (by[d.d] || []).forEach(function (t) {
        var e = open[t.id];
        if (!e) { e = open[t.id] = { id: t.id, from: t.d, to: null, i: i, j: null, trades: [], w: [], fee: 0, paid: 0, got: 0, top: 0, q: 0 }; out.push(e); }
        e.trades.push(t); e.fee += t.fee + t.tax;
        if (t.side === "buy") { e.paid -= t.cash; e.q += t.q; } else { e.got += t.cash; e.q -= t.q; }
        e.top = Math.max(e.top, e.paid - e.got);
        if (!e.q) { e.to = t.d; e.j = i; e.v = 0; delete open[t.id]; }
      });
      for (var id in open) {
        var p = K.at(m.mkt.px[id], d.d), e2 = open[id];
        if (p != null) e2.v = Math.round(e2.q * p);
        e2.w[i - e2.i] = p == null || d.e == null ? null : e2.v / d.e;
      }
    });
    out.forEach(function (e) { e.pnl = e.got + (e.v || 0) - e.paid; e.ret = e.pnl / e.top; });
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
    var ids = o.pool.map(function (p) { return p.id; });
    if (!ids.every(R.codeOk)) return { block: ["清單裡有不認得的代碼"] };
    if (ids.some(function (id, i) { return ids.indexOf(id) !== i; })) return { block: ["清單裡有重複的標的"] };
    var bad = rows(o, raw);
    if (bad.length) return { block: bad };
    var m = load(o, raw);
    if (m.lack.length) return { block: check(o, m).block };
    var lim = earliest(o, m);
    if (!lim.first) return { block: ["歷史資料太短，湊不滿 12 個月均線與選股需要的天數"], lim: lim };
    if (!isDay(o.on)) return { block: ["開始日不是有效的日期"], lim: lim };
    if (!(o.on >= lim.first)) return { block: ["最早只能從 " + lim.first + " 開始：更早的日子，12 個月均線或選股分數還算不出來"], lim: lim };
    if (o.on > lim.latest) return { block: ["開始日太近。至少要有 " + MIN_DAYS + " 個交易日，最晚選 " + lim.latest], lim: lim };
    var q = check(o, m, o.on, lim.last);
    if (q.block.length) return { block: q.block, lim: lim };
    var r = one(o, m, o.on);
    if (r.error) return { block: [r.error], lim: lim };
    var st = r.state;
    if (dirty(st)) return { block: ["價格異常，有標的被暫停交易或換算過股數，結果不可信"], lim: lim };
    var D = st.days, days = D.map(function (d) { return d.d; }), last = D[D.length - 1];
    if (last.e == null || last.b == null) return { block: ["最後一天缺價，算不出總資產"], lim: lim };

    var bk = basket(o, m, days), E = D.map(function (d) { return d.e; }), B = D.map(function (d) { return d.b; });
    if (lastOf(bk.line) !== bk.line[bk.line.length - 1]) return { block: ["最後一天缺價，算不出基準"], lim: lim };
    var line = function (v) { var x = mddOf(v), e = v[v.length - 1], n = dayNo(last.d) - dayNo(days[0]);
      return { v: v, dd: x.dd, mdd: x.min, end: e, ret: e / o.capital - 1, year: n >= 365 ? annual(e / o.capital - 1, n) : null }; };
    var known = D.filter(function (d) { return d.r !== null; }), fee = 0;
    st.trades.forEach(function (t) { fee += t.fee + t.tax; });
    var eps = episodes(st, m), stuck = [];
    /* 美股用的是前一個收盤,要看成交價來自哪一天 */
    var srcOf = function (id, d) { var h = m.mkt.px[id]; return h[K.idx(h, d)][3] || d; };
    st.trades.forEach(function (t) {
      var src = srcOf(t.id, t.d);
      q.marks.forEach(function (k) { if (k.id === t.id && src >= k.d && src <= k.e) stuck.push(k); });
    });
    q.marks = q.marks.filter(function (k) { return !k.id || eps.some(function (e) { return e.id === k.id && srcOf(e.id, e.from) <= k.e && (!e.to || srcOf(e.id, e.to) >= k.d); }); });
    q.marks.forEach(function (k) { if (k.id) q.warn.push(k.id + " 在 " + k.d + " 到 " + k.e + " " + k.t + "。" + (stuck.indexOf(k) >= 0 ? "這段期間有成交，現實中買賣不到。" : "這段期間沒有成交，但估值沒有變動。")); });
    var fake = onGhost(st, D, bk, q.marks);
    if (fake.length) return { block: [fake.join("、") + " 證交所休市，資料來源卻有價格，而且剛好有成交。現實中買賣不到，請換一個開始日"], lim: lim };
    q.marks.forEach(function (k) { if (k.ghost) q.warn.push(k.d + " 證交所休市，資料來源卻有價格。那天沒有成交，但機器人多算了一個交易日。"); });
    var blind = blindDays(D);
    if (blind > MAX_LACK) return { block: ["有 " + blind + " 天缺美股或 VIX 資料，判斷不了該不該防守"], lim: lim };
    if (blind) q.warn.push("有 " + blind + " 天美股或 VIX 資料過期，那幾天機器人不做決定。");
    var blank = E.filter(function (v) { return v == null; }).length;
    var gap = bk.line.filter(function (v, i) { return v == null && E[i] != null; }).length;
    if (gap) q.warn.push("「平均買進放著」有 " + gap + " 天缺價，那幾天曲線留白，最大跌幅可能被低估。");
    if (blank) q.warn.push("有 " + blank + " 天缺價算不出總資產，曲線留白；如果剛好在低點，最大跌幅會被低估。");
    var out = { on: o.on, from: days[0], to: last.d, capital: o.capital, cfg: o.cfg, pool: o.pool, lim: lim, state: st, days: days, risk: D.map(function (d) { return d.r; }),
      bot: line(E), bench: line(B), basket: Object.assign(line(bk.line), { first: bk.first, late: bk.late, none: bk.none, wait: bk.wait, fee: bk.fee, units: bk.units, cash: bk.cash }),
      eps: eps, fee: fee, trades: st.trades.length, defend: known.length ? known.filter(function (d) { return d.r === 1; }).length / known.length : 0,
      warn: q.warn, marks: q.marks, luck: luck(o, m, o.on, lim), dear: dear(o, m), print: finger(o, raw, o.on), data: { from: lim.data, last: m.cal[m.cal.length - 1][0] } };
    out.say = say(out);
    return out;
  }

  /* ── 文字。固定規則產生,輸了就說輸了 ── */
  function versus(a, b, name) {
    var k = versusOf(a, b);
    return (k === 0 ? "和" + name + "差不多" : (k > 0 ? "贏過" : "輸給") + name) + "（" + wan(b) + "）";
  }
  function say(o) {
    var n = dayNo(o.to) - dayNo(o.from), L = [], k = o.luck, A = versusOf(o.bot.end, o.bench.end), C = versusOf(o.bot.end, o.basket.end);
    var vs = versus(o.bot.end, o.bench.end, "「00631L 買進放著」") + "；" + versus(o.bot.end, o.basket.end, "「同一批標的平均買進放著」") + "。";
    var head = "從 " + o.from + " 到 " + o.to + "，" + wan(o.capital) + "變成 " + wan(o.bot.end) + "，中途最多曾跌 " + pct(-o.bot.mdd) + "。";
    L.push("結果偏樂觀：這份標的清單是現在挑的，已經知道哪些活下來、哪些漲過。當時的你不會剛好選到它們，這個誤差無法消除。");
    L.push((k ? "開始日的運氣很大：換成 " + k.from + " 到 " + k.to + " 之間的 " + k.n + " 個開始日，"
      + (k.annual ? "年化報酬" : "同樣 " + k.days + " 個交易日的報酬") + "最差 " + pct(k.worst.r) + "、中間 " + pct(k.mid.r) + "、最好 " + pct(k.best.r) + "。"
      : "可以拿來比的開始日太少，無法檢驗開始日的運氣，不知道影響多大。")
      + "這次只涵蓋" + (n >= 365 ? " " + (n / 365).toFixed(1) + " 年" : "不到 1 年（" + n + " 天）") + "，沒有經歷過各種市場，不能當成未來的預期。");
    L.push("成本算少了：券商最低手續費、冷門標的的買賣價差都沒算進去。" + (o.dear == null || wan(o.dear) === wan(o.bot.end) ? "" : "光是手續費和滑價加倍，最後就只剩 " + wan(o.dear) + "。"));
    /* 一句話結論:輸贏先跟 00631L 比,差多少錢直接寫出來;贏了它卻輸給平均買進,同一句就要說 */
    var d = o.bot.end - o.bench.end;
    /* 差額用畫面上的數字相減,讀者自己減一次才對得起來;小到顯示成 0 就改用元 */
    var shown = Math.abs(Math.round(o.bot.end / 1000) - Math.round(o.bench.end / 1000)) * 1000;
    var title = wan(o.capital) + "變成 " + wan(o.bot.end) + "，" + (A === 0 ? "和放著 00631L 差不多" : (d > 0 ? "比放著 00631L 多 " : "比放著 00631L 少 ")
      + (shown ? wan(shown) : Math.round(Math.abs(d)).toLocaleString("en-US") + " 元")) + (A >= 0 && C < 0 ? "，但輸給平均買進" : "");
    return { title: title, head: head, vs: vs, win: A > 0, lost: A < 0 || C < 0 || o.bot.end < o.capital, limits: L };
  }

  /** 沒算到的項目與它讓結果偏向哪一邊 */
  var LEFT = [
    ["配息", "偏低", "價格只還原了分割，沒有還原配息，機器人和兩個比較對象都少算。SGOV 這類靠配息的標的，強勢分數也會偏低；00631L 不配息，所以和它比時策略略為吃虧。"],
    ["券商最低手續費", "偏高", "小額交易實際上會被收最低手續費，資金越小影響越大。"],
    ["流動性", "偏高", "假設任何數量都能用收盤價加固定滑價成交。冷門標的實際上會買得更貴、賣得更便宜。"],
    ["交割時間", "偏高", "賣台股的錢當天就拿去買美股。現實中要等兩個交易日，會錯過一段行情，也可能因此避開下跌，多半是偏高。"],
    ["已下市的標的", "偏高", "清單裡只有現在還在交易的標的，當時有、後來下市的沒有算進來。"]
  ];

  return { run: run, say: say, load: load, earliest: earliest, check: check, rows: rows, basket: basket, luck: luck, episodes: episodes, finger: finger, LEFT: LEFT,
    MIN_DAYS: MIN_DAYS, TW_SHUT: TW_SHUT, wan: wan };
});
