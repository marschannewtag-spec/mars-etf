/**
 * 回測的測試(engine/backtest.js)。用 test/data/robot-prices.json 的真實歷史收盤價。
 * 重點只有一個:不失真。和機器人逐筆相同、不偷看未來、帳對得上、壞資料不給結果。
 */
"use strict";
const fs = require("fs"), path = require("path");
const assert = require("assert");
const { describe, it } = require("./harness.js");
const T = {
  true: (v, m) => assert.ok(v, m), false: (v, m) => assert.ok(!v, m || String(v)),
  eq: (a, b, m) => assert.deepStrictEqual(a, b, m), close: (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, (m || "") + " " + a + " 對 " + b)
};
const E = require("../engine/engine.js");
const R = require("../engine/robot.js");
const B = require("../engine/backtest.js");

const Z = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "robot-prices.json"), "utf8")).series;
const IDS = ["00631L", "00670L", "00647L", "00640L", "00653L", "00637L", "00708L", "00709", "QLD", "SOXL", "COPP", "SGOV", "EWY"];
const copy = x => JSON.parse(JSON.stringify(x));
const RAW = { px: {}, spx: Z["^GSPC"], vix: Z["^VIX"], brent: Z["BZ=F"], inr: Z["USDINR=X"], fx: Z["TWD=X"], gone: {} };
IDS.forEach(id => { RAW.px[id] = Z[id + ".TW"] || Z[id]; });
const FROM = "2024-12-02";
const opt = o => Object.assign({ capital: 1000000, cfg: R.defaults(), pool: IDS.map(id => ({ id, name: id })), on: FROM }, o || {});
const cut = (raw, d) => { const f = h => h.filter(r => r[0] <= d), o = { px: {}, gone: {} };
  for (const k in raw.px) o.px[k] = f(raw.px[k]);
  for (const k of ["spx", "vix", "brent", "inr", "fx"]) o[k] = f(raw[k]); return o; };
/* 指定日期之後(不含)的價格全部改掉 */
const twist = (raw, d, k) => { const f = h => h.map(r => r[0] > d ? [r[0], +(r[1] * k).toFixed(4)] : r), o = { px: {}, gone: {} };
  for (const i in raw.px) o.px[i] = f(raw.px[i]);
  for (const i of ["spx", "vix", "brent", "inr", "fx"]) o[i] = f(raw[i]); return o; };
const BASE = B.run(opt(), RAW);
const CAL = RAW.px["00631L"].map(r => r[0]);

describe("回測:和機器人是同一套策略", () => {
  it("沒有自己的選股、費用或風險判斷", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "engine", "backtest.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    T.false(/sma12m|monthSma|VIX_THRESHOLD|derivedRisk|decide|\.score\(|taxRate|minTrade/.test(src), "策略只能在 robot.js");
    T.false(/fetch\(|localStorage|document\.|Date\.now|new Date\(\)|Math\.random/.test(src), "回測是純函式");
  });
  it("每筆交易和直接跑機器人完全相同", () => {
    T.false(BASE.block, String(BASE.block));
    const r = R.advance(R.create(opt()), copy(RAW)).state;
    T.true(r.trades.length > 60, "交易太少,測不出東西");
    T.eq(BASE.state, r);
  });
  it("一天一天跑(機器人真正的運作方式)和一次跑完,逐筆相同", () => {
    let st = R.create(opt());
    for (const d of CAL.filter(d => d >= FROM)) { const r = R.advance(st, cut(RAW, d)); if (r.error) throw new Error(d + r.error); st = r.state; }
    T.eq(st.trades, BASE.state.trades); T.eq(st.days, BASE.state.days);
  });
  it("積極型也相同", () => {
    const c = R.defaults(); c.mode = "strong"; const o = opt({ cfg: c });
    T.eq(B.run(o, RAW).state, R.advance(R.create(o), RAW).state);
  });
  it("不改動傳進來的設定、標的與價格", () => {
    const o = opt(), a = JSON.stringify([o, RAW]); B.run(o, RAW); T.eq(JSON.stringify([o, RAW]), a);
  });
});

describe("回測:不偷看未來", () => {
  it("每個月任選一天,把那天之後的價格全部改掉,之前的決定、資產、基準都不變", () => {
    const seen = {}, days = BASE.days.filter((d, i) => { const m = d.slice(0, 7); if (seen[m]) return false; seen[m] = 1; return true; });
    T.true(days.length >= 20, "抽到 " + days.length + " 個月"); let orders = 0;
    for (const d of days) {
      const mk = [1.13, 0.88].map(k => B.load(opt(), twist(RAW, d, k)));
      for (const m of mk) {
        const st = R.advance(R.create(opt()), m.raw).state, i = BASE.days.indexOf(d);
        T.eq(st.trades.filter(x => x.d <= d), BASE.state.trades.filter(x => x.d <= d), d + " 之前的交易變了");
        T.eq(st.days.slice(0, i + 1), BASE.state.days.slice(0, i + 1), d + " 之前的資產變了");
        /* 每個月的第一個交易日就是換股日。只給到那一天的資料,和後面全部被改掉的資料,待成交的單要相同 */
        const pend = raw => { const s = R.advance(R.create(opt()), cut(raw, CAL[CAL.indexOf(d) + 1])).state; return s.days[s.days.length - 1].d === d ? s.pend : "?"; };
        const p = pend(m.raw); T.eq(p, pend(RAW), d + " 的買賣決定變了"); if (p && p.orders && p.orders.length) orders++;
        T.eq(B.basket(opt(), m, BASE.days).line.slice(0, i + 1), BASE.basket.v.slice(0, i + 1), d + " 之前的基準變了");
      }
    }
    T.true(orders >= 20, "真的比到買賣單的次數 " + orders);
  });
  it("美股與指數只用前一天以前的收盤", () => {
    const d = "2026-03-10", x = copy(RAW), to = { spx: 1, vix: 99, brent: 999, inr: 999 }; T.true(BASE.eps.some(e => !/^0/.test(e.id) && e.from < d && (!e.to || e.to > d)), "那天要持有美股才測得出來");
    for (const k in to) x[k] = x[k].map(r => r[0] === d ? [d, to[k]] : r); x.fx = x.fx.map(r => r[0] === d ? [d, r[1] * 1.1] : r);
    for (const k in x.px) if (!/^0/.test(k)) x.px[k] = x.px[k].map(r => r[0] === d ? [d, r[1] * 1.5] : r);
    const a = R.advance(R.create(opt()), x).state.days, i = BASE.days.indexOf(d);
    T.eq(a.slice(0, i + 1), BASE.state.days.slice(0, i + 1));
  });
});

describe("回測:帳對得上", () => {
  it("從成交明細重算,每天現金+持股=總資產,費用加總一致,沒有負現金與負持股", () => {
    let cash = 1000000, fee = 0; const u = {}, by = {}, C = R.defaults();
    BASE.state.trades.forEach(x => (by[x.d] = by[x.d] || []).push(x));
    const px = B.load(opt(), RAW).mkt.px, p = (id, d) => { const r = px[id].find(x => x[0] === d); return r && r[1]; };
    BASE.state.days.forEach(D => {
      (by[D.d] || []).forEach(x => {
        const us = /^[A-Z]/.test(x.id), s = x.side === "buy" ? 1 : -1;
        T.close(x.px, p(x.id, D.d), 1e-9, "成交價不是當天收盤");
        T.close(x.fill, x.px * (1 + s * C.slippage), 1e-3, "滑價");
        T.eq(x.gross, Math.round(x.q * x.fill)); T.eq(x.fee, Math.round(x.gross * (us ? C.usFeeRate : C.feeRate)));
        T.eq(x.tax, s < 0 && !us ? Math.round(x.gross * C.taxRate) : 0);
        cash += -s * x.gross - x.fee - x.tax; u[x.id] = (u[x.id] || 0) + s * x.q; fee += x.fee + x.tax;
        T.true(u[x.id] >= 0 && Number.isInteger(u[x.id]), "負持股"); T.eq(x.cash, -s * x.gross - x.fee - x.tax);
      });
      T.true(cash >= 0, D.d + " 現金是負的"); T.eq(D.c, cash, D.d + " 現金");
      const v = cash + Object.keys(u).reduce((a, id) => a + (u[id] ? Math.round(u[id] * p(id, D.d)) : 0), 0);
      T.eq(D.e, v, D.d + " 總資產");
    });
    T.eq(fee, BASE.fee); T.eq(BASE.trades, BASE.state.trades.length); T.eq(BASE.bot.end, BASE.state.days[BASE.state.days.length - 1].e);
  });
  it("各段損益加總 = 總損益;買進賣出成對;持有中的段落沒有出場日", () => {
    T.eq(BASE.eps.reduce((a, e) => a + e.pnl, 0), BASE.bot.end - 1000000);
    T.eq(BASE.eps.reduce((a, e) => a + e.trades.length, 0), BASE.trades);
    T.eq(BASE.eps.filter(e => !e.to).map(e => e.id).sort(), Object.keys(BASE.state.units).filter(k => BASE.state.units[k]).sort());
    BASE.eps.forEach(e => { T.eq(e.from, BASE.days[e.i]); if (e.to) T.eq(e.to, BASE.days[e.j]); });
  });
  it("每天的比重加總 + 現金比重 = 100%", () => {
    BASE.state.days.forEach((d, i) => {
      const w = BASE.eps.reduce((a, e) => a + (e.w[i - e.i] || 0), 0);
      T.close(w + d.c / d.e, 1, 1e-9, d.d);
    });
  });
  it("最大回撤用獨立算法重算相同;三條線同一天、同樣的錢起跑", () => {
    for (const k of ["bot", "bench", "basket"]) {
      const v = BASE[k].v; let low = 0;
      for (let i = 0; i < v.length; i++) for (let j = 0; j < i; j++) if (v[i] && v[j]) low = Math.min(low, v[i] / v[j] - 1);
      T.close(BASE[k].mdd, low, 1e-12, k); T.eq(v.length, BASE.days.length); T.eq(v[0], 1000000, k + " 起點");
    }
    T.close(BASE.bot.mdd, BASE.state.mdd, 1e-12);
  });
  it("平均買進的基準:同樣扣費、不生錢、晚來的標的等機器人也能買才買", () => {
    const m = B.load(opt(), RAW), k = BASE.basket, px = m.mkt.px, need = opt().cfg.longDays + 1;
    T.true(k.cash >= 0 && k.fee > 0); T.eq(k.first, IDS.filter(id => px[id].filter(r => r[0] <= BASE.days[0]).length >= need).length);
    k.late.forEach(b => { const i = BASE.days.indexOf(b.d), n = px[b.id].filter(r => r[0] <= BASE.days[i - 1]).length;
      T.true(n >= need, b.id + " 太早買"); T.true(b.d.slice(0, 7) !== BASE.days[i - 2].slice(0, 7) || i === 1, "只在月初"); });
    const v = k.cash + Object.keys(k.units).reduce((a, id) => a + Math.round(k.units[id] * px[id].find(r => r[0] === BASE.to)[1]), 0);
    T.eq(v, k.end);
  });
  it("標的清單的排列順序不影響任何結果", () => {
    const r = B.run(opt({ pool: opt().pool.slice().reverse() }), RAW);
    T.eq(r.state.trades, BASE.state.trades); T.eq(r.basket.v, BASE.basket.v); T.eq(r.bench.v, BASE.bench.v);
  });
  it("平均買進的基準:後來才有資料的標的用等比例挪錢,不讓基準抱著閒錢", () => {
    const x = copy(RAW); x.px.EWY = x.px.EWY.filter(r => r[0] >= "2025-01-02");
    const r = B.run(opt(), x); T.false(r.block, String(r.block)); T.eq(r.basket.first, IDS.length - 1); T.eq(r.basket.late.map(b => b.id), ["EWY"]);
    T.true(r.basket.cash < 1000000 * 0.05, "閒錢 " + r.basket.cash); T.eq(r.lim.first, BASE.lim.first, "晚來的標的不影響最早開始日");
    T.false(r.state.trades.some(z => z.id === "EWY" && z.d < r.basket.late[0].d), "基準和機器人同一天起才能買");
  });
});

describe("回測:最早可信的開始日", () => {
  it("由資料算出:均線與選股都湊滿,早一天就不行", () => {
    const L = BASE.lim, m = B.load(opt(), RAW), i = CAL.indexOf(L.first), need = opt().cfg.longDays + 1;
    const ok = d => R.marketAt(m.mkt, d).risk !== null && IDS.every(id => RAW.px[id][0][0] > "2024-01-10" || m.mkt.px[id].filter(r => r[0] <= d).length >= need);
    T.true(ok(L.first)); T.false(ok(CAL[i - 1]));
    T.true(/最早只能從/.test(B.run(opt({ on: CAL[i - 1] }), RAW).block[0]));
    T.false(B.run(opt({ on: L.first }), RAW).block);
  });
  it("資料起點往後移,最早開始日也跟著往後", () => {
    const x = copy(RAW), f = h => h.filter(r => r[0] >= "2024-06-03"); for (const k in x.px) x.px[k] = f(x.px[k]); for (const k of ["spx", "vix", "brent", "inr", "fx"]) x[k] = f(x[k]);
    const a = B.earliest(opt(), B.load(opt(), x)).first; T.true(a > "2025-04" && a < "2025-07", a);
  });
  it("太短、太近、還沒到、不是日期:都說明原因", () => {
    T.true(/太短/.test(B.run(opt(), cut(RAW, "2024-08-01")).block[0]));
    T.true(/太近/.test(B.run(opt({ on: CAL[CAL.length - 5] }), RAW).block[0]));
    ["", null, undefined, "abc", "2099-01-01"].forEach(on => T.true(B.run(opt({ on }), RAW).block.length > 0, String(on)));
  });
  it("開始日是假日:從下一個交易日算起,不往前推", () => { const r = B.run(opt({ on: "2024-12-07" }), RAW); T.eq(r.from, "2024-12-09"); });
  it("最新一天不算進結果", () => { T.eq(BASE.to, CAL[CAL.length - 2]); T.true(BASE.to < BASE.data.last); });
});

describe("回測:開始日的運氣", () => {
  it("超過一年用年化,都算到同一天,而且每個開始日都滿一年", () => {
    const L = BASE.luck; T.true(L.annual && L.n >= 10); T.true(L.worst.r <= L.mid.r && L.mid.r <= L.best.r);
    L.list.forEach(x => { T.eq(x.to, BASE.to); T.true((Date.parse(x.to) - Date.parse(x.on)) / 864e5 >= 365); });
    T.eq(L.list.filter(x => x.pick).map(x => x.on), [BASE.from]); T.close(L.list.find(x => x.pick).r, BASE.bot.year, 1e-12);
    const one = L.list[0], r = R.advance(R.create(opt({ on: one.on })), RAW).state.days, e = r[r.length - 1].e;
    T.close(one.r, Math.pow(e / 1e6, 365 / ((Date.parse(BASE.to) - Date.parse(one.on)) / 864e5)) - 1, 1e-12);
  });
  it("不到一年:不年化,改用同樣天數比較", () => {
    const r = B.run(opt({ on: "2026-07-01" }), RAW); T.eq(r.bot.year, null); T.false(r.luck.annual);
    r.luck.list.forEach(x => T.eq(CAL.indexOf(x.to) - CAL.indexOf(x.on), r.luck.days)); T.false(/年化/.test(r.say.limits.join()));
    T.close(r.luck.list.find(x => x.pick).r, r.bot.ret, 1e-12);
  });
});

describe("回測:結果固定", () => {
  it("同樣輸入跑兩次完全相同;動一個價格,指紋就不同", () => {
    T.eq(JSON.stringify(B.run(opt(), copy(RAW))), JSON.stringify(BASE));
    const x = copy(RAW); x.px.SGOV[300][1] += 0.01; T.true(B.run(opt(), x).print !== BASE.print);
    T.true(B.run(opt({ capital: 1000001 }), RAW).print !== BASE.print);
  });
});

const stop = (raw, re) => { const r = B.run(opt(), raw); T.true(r.block && re.test(r.block.join()), JSON.stringify(r.block || "沒擋")); T.false(r.bot || r.say || r.state); };

describe("回測:壞資料會擋下,而且不附任何績效數字", () => {
  it("缺一檔", () => { const x = copy(RAW); delete x.px.QLD; stop(x, /少了 QLD/); });
  it("來源說沒有這個代碼", () => { const x = copy(RAW); x.px.QLD = []; stop(x, /QLD 沒有任何歷史/); });
  it("斷線:什麼都沒有", () => stop({ px: {} }, /少了/));
  ["spx", "vix", "brent", "inr", "fx"].forEach(k => it("缺 " + k, () => { const x = copy(RAW); x[k] = null; stop(x, /少了/); }));
  it("沒有還原的分割(正向與反向)", () => {
    for (const k of [0.25, 4, 1 / 22]) { const x = copy(RAW); x.px["00670L"] = x.px["00670L"].map(r => r[0] >= "2025-09-01" ? [r[0], r[1] * k] : r); stop(x, /00670L 在 2025-09-01.*分割/); }
    const y = copy(RAW); y.px.SOXL = y.px.SOXL.map(r => r[0] >= "2025-09-02" ? [r[0], r[1] / 3] : r); stop(y, /SOXL 在 2025-09-02/);
  });
  it("匯率錯一筆:多一個零、偏一成", () => { for (const k of [10, 1.1]) { const x = copy(RAW); x.fx[500] = [x.fx[500][0], x.fx[500][1] * k]; stop(x, /美元匯率在/); } });
  it("指數錯一筆", () => { const x = copy(RAW); x.spx[500] = [x.spx[500][0], x.spx[500][1] / 10]; stop(x, /S&P 500在/); });
  it("價格是 0、負數、文字", () => { for (const v of [0, -5, "abc", null]) { const x = copy(RAW); x.px.QLD[400] = [x.px.QLD[400][0], v]; stop(x, /QLD 有 1 筆無效/); } });
  it("同一天兩個不同價格", () => { const x = copy(RAW); x.px.QLD.push([x.px.QLD[400][0], 1]); stop(x, /同一天有兩個/); });
  it("一檔缺很多天", () => { const x = copy(RAW); x.px.QLD = x.px.QLD.filter((r, i) => i < 400 || i > 410); stop(x, /QLD 缺了/); });
  it("整個台股漏掉很多天", () => { const x = copy(RAW), D = new Set(CAL.slice(300, 304)); for (const k in x.px) if (/^0/.test(k)) x.px[k] = x.px[k].filter(r => !D.has(r[0])); stop(x, /漏掉 \d+ 個台股交易日/); });
  it("壞掉的設定、資金、空清單", () => {
    T.true(B.run(opt({ capital: 5 }), RAW).block.length > 0); T.true(B.run(opt({ pool: [] }), RAW).block.length > 0);
    const c = R.defaults(); c.slippage = 9; T.true(B.run(opt({ cfg: c }), RAW).block.length > 0);
  });
});

describe("回測:審查找到的漏洞", () => {
  const drop = (k, a, b) => { const x = copy(RAW); x[k] = x[k].filter(r => r[0] < a || r[0] > b); return x; };
  it("匯率、原油、盧比整段缺漏:不給結果;缺幾天:說出來", () => {
    ["fx", "brent", "inr"].forEach(k => stop(drop(k, "2025-05-01", "2025-08-01"), /缺了|太多/));
    const x = copy(RAW); x.brent = [x.brent[0]]; stop(x, /原油/);
    T.true(B.run(opt(), drop("fx", "2025-06-02", "2025-06-06")).warn.some(w => /美元匯率/.test(w)));
    const tw = opt().pool.filter(p => /^0/.test(p.id) && p.id !== "00653L"); T.false(B.run(opt({ pool: tw }), drop("fx", "2025-05-01", "2025-08-01")).block, "沒有美股時匯率不影響結果");
  });
  it("平均買進也不准用決定前就公開的美股價成交(美國休市要順延)", () => {
    for (const on of ["2025-05-26", "2025-09-01"]) {
      const o = opt({ on, pool: opt().pool.filter(p => /QLD|SOXL|EWY/.test(p.id)) }), r = B.run(o, RAW), i = r.basket.v.findIndex(v => v !== o.capital);
      T.eq(r.days[i], { "2025-05-26": "2025-05-28", "2025-09-01": "2025-09-03" }[on], on + " 隔天的美股價還是休市前的,要再等一天"); T.true(r.state.trades[0].d >= r.days[i]);
    }
  });
  it("單段報酬率的分母是實際投入最多時的本金,賣出再買回不重複算", () => {
    const e = BASE.eps.filter(e => e.trades.filter(t => t.side === "buy").length > 1); T.true(e.length > 5, "要有加減碼的段落");
    BASE.eps.forEach(e => { let net = 0, top = 0; e.trades.forEach(t => { net -= t.cash; top = Math.max(top, net); }); T.close(e.ret, e.pnl / top, 1e-12, e.id + e.from); });
    T.true(e.some(e => e.pnl / e.paid !== e.ret), "至少一段和舊算法不同");
  });
  it("不存在的日期不可混進來", () => {
    ["2025-hello", "2025-99-99", "2025-02-30", "", null].forEach(on => { const r = B.run(opt({ on }), RAW); T.true(r.block, String(on)); T.false(r.bot); });
    const x = copy(RAW); x.px["00631L"].push(["2025-13-45", 10]); stop(x, /無效/); const y = copy(RAW); y.px.QLD[300] = [y.px.QLD[300][0], true]; stop(y, /無效/);
  });
  it("清單重複或不認得的代碼:不給結果", () => {
    T.true(/重複/.test(B.run(opt({ pool: [{ id: "00631L", name: "a" }, { id: "00631L", name: "a" }] }), RAW).block.join()));
    T.true(B.run(opt({ pool: [{ id: "2330", name: "x" }] }), RAW).block);
  });
  it("真的在證交所休市那天成交:不給結果;沒有成交只提醒", () => {
    const x = copy(RAW), D = "2025-04-03"; /* 4 月第 3 天休市;把 4/1、4/2 之後的第一筆放在休市日 */
    for (const k in x.px) if (/^0/.test(k)) { const h = x.px[k], i = h.findIndex(r => r[0] > D); h.splice(i, 0, [D, h[i - 1][1]]); }
    const r = B.run(opt({ on: "2025-04-02" }), x); T.true(r.block && /休市/.test(r.block.join()), JSON.stringify(r.block)); T.false(r.bot);
    T.false(B.run(opt({ on: "2025-05-05" }), x).block);
  });
  it("沒勾選 00631L 時,拿來比的 00631L 也要檢查跳動", () => {
    const x = copy(RAW), i = x.px["00631L"].findIndex(r => r[0] >= "2025-03-03"); x.px["00631L"] = x.px["00631L"].map((r, q) => q < i ? [r[0], r[1] * 22] : r);
    const r = B.run(opt({ pool: opt().pool.filter(p => p.id !== "00631L"), on: "2025-03-10" }), x); T.true(r.block && /00631L/.test(r.block.join()), JSON.stringify(r.block)); });
  it("S&P 500 或 VIX 缺一段:均線會悄悄抓錯月份,不給結果;缺一兩天要說", () => {
    const go = (k, a, z, on) => B.run(opt({ on }), drop(k, a, z));
    let r = go("spx", "2025-05-01", "2025-05-31", "2025-07-01"); T.true(r.block && /S&P 500/.test(r.block.join()), "只影響均線的缺口"); r = go("vix", "2025-08-01", "2025-08-20", "2025-07-01"); T.true(r.block && /VIX/.test(r.block.join()));
    const all = drop("spx", "2025-05-01", "2025-05-31"), out = h => h.filter(q => q[0] < "2025-05-01" || q[0] > "2025-05-31"); all.vix = out(all.vix); for (const k in all.px) if (!/^0/.test(k)) all.px[k] = out(all.px[k]);
    r = B.run(opt({ on: "2025-10-01", pool: opt().pool.filter(p => /^0/.test(p.id) && p.id !== "00653L") }), all); T.true(r.block && /S&P 500/.test(r.block.join()), "全部美股一起缺也要看得出來");
    const y = copy(RAW), odd = new Set(["2025-08-05", "2025-08-13", "2025-09-10", "2025-10-08", "2025-11-12", "2025-12-10"]); y.spx = y.spx.filter(q => !odd.has(q[0])); T.true((B.run(opt({ on: "2025-07-01" }), y).block || []).some(w => /S&P 500.*6 個交易日/.test(w)), "分散缺 6 天");
    r = go("spx", "2025-08-13", "2025-08-13", "2025-07-01"); T.false(r.block, String(r.block)); T.true(r.warn.some(w => /S&P 500.*2025-08-13/.test(w)), r.warn.join());
  });
  it("第一天的判斷用前一個美股收盤:月初開始時均線多用到前 12 個月,VIX 用前一天,缺了都要說", () => {
    let r = B.run(opt({ on: "2025-07-01" }), drop("spx", "2024-07-31", "2024-07-31")); T.true((r.warn || []).some(w => /S&P 500.*2024-07-31/.test(w)), String(r.block || r.warn));
    const x = copy(RAW); x.spx = x.spx.filter(q => q[0] < "2024-07-01" || q[0] > "2024-07-31" || q[0] === "2024-07-29"); T.true(/S&P 500/.test((B.run(opt({ on: "2025-07-01" }), x).block || []).join()));
    r = B.run(opt({ on: "2025-07-14" }), drop("vix", "2025-07-11", "2025-07-11")); T.true((r.warn || []).some(w => /VIX.*2025-07-11/.test(w)), String(r.block || r.warn));
  });
  it("買進剛好用停牌最後一天的美股收盤:也要提醒", () => {
    const e = BASE.eps.find(e => !/^0/.test(e.id) && e.i > 10), px = B.load(opt(), RAW).mkt.px[e.id], src = px.find(r => r[0] === e.from)[3], h = RAW.px[e.id], z = h.findIndex(r => r[0] === src);
    /* 停在買進那天的價,之前整段等比例接上,分數幾乎不變 */
    const p = h[z][1], k = p / h[z - 3][1], x = copy(RAW); x.px[e.id] = h.map((r, i) => i > z ? r : i >= z - 3 ? [r[0], p] : [r[0], r[1] * k]);
    const r = B.run(opt(), x); T.false(r.block, String(r.block)); T.true(r.eps.some(q => q.id === e.id && q.from === e.from), "還是同一天買進才測得到"); T.true(r.warn.some(w => w.startsWith(e.id + " 在 " + h[z - 3][0]) && /這段期間有成交/.test(w)), r.warn.join());
  });
  it("開始日運氣:判斷不了防守的日子太多,那個開始日不算", () => {
    const x = drop("vix", "2025-06-02", "2025-06-25"), r = B.run(opt({ on: "2025-07-01" }), x); T.false(r.block, String(r.block)); T.true(!r.luck || r.luck.list.every(z => z.on > "2025-06-19"), JSON.stringify(r.luck && r.luck.list.map(z => z.on)));
  });
  it("平均買進:決定那天匯率缺、隔天恢復,也不可用決定前的美股收盤成交", () => {
    const x = drop("fx", "2025-08-27", "2025-09-01"), i = CAL.indexOf("2025-09-01"), h = x.px["00647L"], from = CAL[i - opt().cfg.longDays]; x.px["00647L"] = h.filter(r => r[0] >= from);
    const r = B.run(opt({ on: "2024-12-02" }), x); T.false(r.block, String(r.block)); const b = r.basket.late.find(z => z.id === "00647L"); T.eq(b && b.d, "2025-09-03");
  });
  it("某一檔台股的歷史比 00631L 長:最早開始日不變", () => {
    const x = copy(RAW); x.px["00670L"] = [["2023-10-02", x.px["00670L"][0][1]]].concat(x.px["00670L"]); const l = B.earliest(opt(), B.load(opt(), x));
    T.eq(l.later, BASE.lim.later); T.eq(l.first, BASE.lim.first); T.eq(l.data, BASE.lim.data);
  });
  it("缺幾天時選股會往前多看幾天,那裡的跳動也要擋", () => {
    const c = CAL.indexOf("2025-10-01"), x = copy(RAW), D = CAL[c - 128], miss = [CAL[c - 50], CAL[c - 40], CAL[c - 30]]; x.px["00670L"] = x.px["00670L"].filter(r => !miss.includes(r[0])).map(r => r[0] < D ? [r[0], r[1] * 4] : r);
    const r = B.run(opt({ on: "2025-10-01" }), x); T.true(r.block && /00670L/.test(r.block.join()), JSON.stringify(r.block));
  });
  it("停牌有沒有成交:逐段判斷;美股看成交價來自哪一天", () => {
    const e = BASE.eps.find(e => !/^0/.test(e.id) && e.to && e.j - e.i > 14), h = RAW.px[e.id], sell = e.trades[e.trades.length - 1], src = B.load(opt(), RAW).mkt.px[e.id].find(r => r[0] === sell.d)[3], z = h.findIndex(r => r[0] === src);
    const flat = (g, q) => { const p = g[q][1], k = p / g[q + 3][1]; return g.map((r, i) => i < q ? r : i <= q + 3 ? [r[0], p] : [r[0], r[1] * k]); };
    const x = copy(RAW); x.px[e.id] = flat(h, z - 3); const r = B.run(opt(), x); T.false(r.block, String(r.block)); T.true(r.warn.some(w => w.startsWith(e.id + " 在 " + h[z - 3][0]) && /這段期間有成交/.test(w)), r.warn.filter(w => w.startsWith(e.id)).join());
  });
  it("歷史太短又沒選日期:說歷史太短;加倍成本看不出差別就不寫「只剩」", () => {
    T.true(/歷史資料太短/.test(B.run(opt({ on: "" }), cut(RAW, CAL[100])).block.join())); T.false(/只剩/.test(B.say(Object.assign({}, BASE, { dear: BASE.bot.end - 100 })).limits.join()));
  });
  it("開始日運氣:用到壞資料的開始日要剔除,不影響主結果", () => {
    const on = "2025-10-01", c = CAL.indexOf(on), x = copy(RAW), d = CAL[c - 127 - 8], i = x.px["00647L"].findIndex(r => r[0] === d);
    x.px["00647L"] = x.px["00647L"].map((r, q) => q < i ? [r[0], r[1] * 4] : r); const r = B.run(opt({ on }), x); T.false(r.block, String(r.block));
    T.true(r.luck.list.every(z => z.on > CAL[c - 12]), "最早的開始日 " + r.luck.list[0].on); T.true(B.run(opt({ on }), RAW).luck.n > r.luck.n);
  });
  it("某一檔美股的歷史較長:不可把其他標的誤判成晚來的,最早開始日不變", () => {
    const x = copy(RAW); x.px.QLD = [["2023-10-02", x.px.QLD[0][1]]].concat(x.px.QLD); const l = B.earliest(opt(), B.load(opt(), x));
    T.eq(l.later, BASE.lim.later); T.eq(l.first, BASE.lim.first); T.eq(l.data, BASE.lim.data);
  });
  it("平均買進:錢不夠買一股的先排除,剩下的平分,不抱一大筆閒錢", () => {
    const r = B.run(opt({ capital: 10000, pool: ["00631L", "00670L", "00647L", "SGOV"].map(id => ({ id, name: id })) }), RAW);
    T.eq(r.basket.none, ["SGOV"]); T.true(r.basket.cash < 500, "閒錢 " + r.basket.cash);
    const x = copy(RAW); x.px.EWY = x.px.EWY.filter(q => q[0] >= "2025-01-02"); for (const k in x.px) x.px[k] = x.px[k].filter(q => q[0] !== "2026-10-23"); const s = B.run(opt({ capital: 20000 }), x);
    T.true(s.basket.none.includes("EWY") && !s.basket.late.length, "買不起就不該先賣別的");
  });
  it("期間短時,比較的開始日至少重疊一半;輸贏用同一個 2% 門檻", () => {
    const r = B.run(opt({ on: "2026-10-28" }), RAW), L = r.luck, i = d => CAL.indexOf(d); T.false(r.block, String(r.block));
    L.list.forEach(x => T.true(i(x.to) - i(r.from) >= L.days / 2 - 1, x.on + "~" + x.to));
    [BASE.luck, L].forEach(q => { T.eq(q.win + q.tie + q.lose, q.n); T.eq(q.winAll + q.tieAll + q.loseAll, q.n); });
  });
  it("比不出開始日運氣時要明說,不可無聲消失", () => {
    const r = B.run(opt({ on: BASE.lim.first }), cut(RAW, CAL[CAL.indexOf(BASE.lim.first) + 40])); T.false(r.block, String(r.block)); T.eq(r.luck, null); T.true(r.say.limits.some(x => /開始日/.test(x) && /不知道|無法/.test(x)));
  });
  it("364 天不可寫成 12 個月;一定提到沒算進去的成本;小額差距不可寫成 0 萬", () => {
    const end = Date.parse(BASE.to), on = CAL.filter(d => end - Date.parse(d) < 365 * 864e5)[0], s = B.run(opt({ on }), RAW).say; T.true(!/12 個月/.test(s.limits.join()) && /不到 1 年/.test(s.limits.join()), s.limits.join());
    T.true(/加倍/.test(s.limits.join()) && /最低手續費/.test(s.limits.join()));
    const say = B.say(Object.assign({}, BASE, { capital: 10000, bot: Object.assign({}, BASE.bot, { end: 10400 }), bench: Object.assign({}, BASE.bench, { end: 10100 }) })); T.true(!/ 0 萬/.test(say.title) && /300 元/.test(say.title), say.title);
  });
  it("贏 00631L 卻輸給平均買進:結論那一句就要說", () => {
    const f = (a, b, c) => B.say(Object.assign({}, BASE, { bot: Object.assign({}, BASE.bot, { end: a }), bench: Object.assign({}, BASE.bench, { end: b }), basket: Object.assign({}, BASE.basket, { end: c }) }));
    T.true(/但輸給平均買進/.test(f(15e5, 12e5, 18e5).title)); T.false(/輸給/.test(f(15e5, 12e5, 13e5).title)); T.true(f(15e5, 12e5, 18e5).lost && !f(15e5, 12e5, 13e5).lost);
  });
});

describe("回測:門檻的邊界", () => {
  const each = (f, k) => { const x = copy(RAW); for (const i in x.px) if (E.isPos(+i[0]) || i[0] === "0") x.px[i] = f(x.px[i]); return x; };
  it("多出三個休市日的價格:不給結果", () => {
    const add = ["2025-02-28", "2025-04-03", "2025-05-30"], x = each(h => h.concat(add.map(d => [d, h.filter(r => r[0] < d).pop()[1]])).sort((a, b) => a[0] < b[0] ? -1 : 1));
    add.forEach(d => T.true(B.TW_SHUT.includes(d), d + " 要是官方休市日")); stop(x, /多出 [345] 個台股休市日/);
  });
  it("缺 VIX 太多天:判斷不了防守,不給結果", () => {
    const x = copy(RAW); x.vix = x.vix.filter(r => r[0] < "2025-06-02" || r[0] > "2025-06-25"); stop(x, /缺美股或 VIX/);
  });
  it("剛滿一年的開始日:比較用的每個開始日也都要滿一年", () => {
    const end = Date.parse(BASE.to), on = CAL.filter(d => end - Date.parse(d) >= 365 * 864e5).pop(), r = B.run(opt({ on }), RAW);
    T.true(r.bot.year !== null && r.luck.annual); r.luck.list.forEach(x => T.true(end - Date.parse(x.on) >= 365 * 864e5, x.on + " 不滿一年卻年化"));
  });
  it("可以選的最晚日子,不計最新一天;真的跑得出來", () => {
    T.eq(BASE.lim.last, CAL[CAL.length - 2]); T.eq(BASE.lim.latest, CAL[CAL.length - 2 - B.MIN_DAYS]);
    T.false(B.run(opt({ on: BASE.lim.latest }), RAW).block);
  });
  it("各段費用加總 = 總費用(含證交稅)", () => T.eq(BASE.eps.reduce((a, e) => a + e.fee, 0), BASE.fee));
  it("平均買進:後來加入的那天,新舊每檔金額按檔數分,不多拿也不少拿", () => {
    const x = copy(RAW), late = "00647L"; x.px[late] = x.px[late].filter(r => r[0] > "2024-08-01"); const r = B.run(opt({ capital: 1e8 }), x), L = r.basket.late[0];
    T.eq(L.id, late); const n = r.basket.first, i = r.days.indexOf(L.d), p = x.px[late].find(q => q[0] === L.d)[1];
    T.close(r.basket.units[late] * p / r.basket.v[i], 1 / (n + 1), 0.003, "新加入的比重");
  });
});

describe("回測:小問題要標出來,不補值", () => {
  it("資料來源漏掉一天台股:指出是哪一天", () => {
    const d = "2025-09-10", x = copy(RAW); for (const k in x.px) if (/^0/.test(k)) x.px[k] = x.px[k].filter(r => r[0] !== d);
    const r = B.run(opt(), x); T.false(r.block); T.true(r.warn.join().includes(d)); T.true(r.marks.some(m => m.d === d)); T.false(r.days.includes(d));
  });
  it("證交所休市日卻有價格(2026-10-23 真的發生過):指出來", () => {
    T.true(CAL.includes("2026-10-23"), "這份真實資料就有這個問題");
    T.true(BASE.warn.some(w => /2026-10-23 證交所休市/.test(w)));
  });
  it("國定假日與農曆年不會被說成漏資料", () => T.false(BASE.warn.some(w => /漏掉.*2025-01-2|2026-02-1/.test(w))));
  it("單一標的缺一天:說明,而且那天不交易", () => {
    const e = BASE.eps.find(e => !/^[A-Z]/.test(e.id) && e.id !== "00631L" && (e.j || BASE.days.length) - e.i > 10), d = BASE.days[e.i + 5], x = copy(RAW);
    x.px[e.id] = x.px[e.id].filter(r => r[0] !== d); const r = B.run(opt(), x);
    T.false(r.block, String(r.block)); T.true(r.warn.some(w => w.includes(e.id) && w.includes(d))); T.false(r.state.trades.some(q => q.id === e.id && q.d === d));
  });
  it("持有中連續同價:標成可能停牌(台股與美股)", () => {
    const flat = tw => { const e = BASE.eps.find(e => /^0/.test(e.id) === tw && (e.j || BASE.days.length) - e.i > 12), x = copy(RAW), h = x.px[e.id], i = h.findIndex(r => r[0] >= BASE.days[e.i + 3]);
      /* 停在同一價,之後整段等比例接上,不製造跳動 */
      const p = h[i][1], k = p / h[i + 4][1]; x.px[e.id] = h.map((r, q) => q < i ? r : q <= i + 4 ? [r[0], p] : [r[0], r[1] * k]);
      const r = B.run(opt(), x); T.false(r.block, String(r.block)); T.true(r.warn.some(w => w.includes(e.id) && /停牌/.test(w)), e.id + r.warn.join()); };
    flat(true); flat(false);
  });
});

describe("回測:文字說真話", () => {
  it("輸給基準就寫輸給;數字和結果一致", () => {
    const s = BASE.say, f = v => B.wan(v); T.true(s.head.includes(BASE.from) && s.head.includes(BASE.to) && s.head.includes(f(BASE.bot.end)));
    const lose = BASE.bot.end < BASE.bench.end * 0.98; T.eq(/^輸給「00631L/.test(s.vs), lose);
    [["2026-07-01"], ["2025-12-24"], ["2025-06-02"]].forEach(([on]) => { const r = B.run(opt({ on }), RAW), d = r.bot.end / r.basket.end - 1;
      const w = r.say.vs.split("；")[1]; T.true(d < -0.02 ? /輸給/.test(w) : d > 0.02 ? /贏過/.test(w) : /差不多/.test(w), on + w); });
  });
  it("一定說出清單是事後挑的;不用「準確」「保證」", () => {
    T.true(/現在挑的/.test(BASE.say.limits[0])); T.true(BASE.say.limits.length <= 3);
    T.false(/準確|保證|必定|一定會/.test(JSON.stringify([BASE.say, BASE.warn, B.LEFT])));
    B.LEFT.forEach(x => T.true(["偏高", "偏低", "不確定"].includes(x[1]))); T.true(B.LEFT.some(x => /配息/.test(x[0])) && B.LEFT.some(x => /最低手續費/.test(x[0])) && B.LEFT.some(x => /流動性/.test(x[0])));
  });
});

describe("回測:畫面只負責呈現", () => {
  const html = require("fs").readFileSync(require("path").join(__dirname, "..", "index.html"), "utf8").replace(/\r\n/g, "\n");
  const ui = html.slice(html.indexOf("/* ═══ 回測"), html.indexOf("  btForm();\n})();"));
  it("找得到回測那一段,而且載入 engine/backtest.js", () => {
    T.true(ui.length > 5000, "回測畫面程式"); T.true(html.includes('<script src="engine/backtest.js"></script>'), "script");
  });
  it("不寫任何存檔、不碰真實持倉", () => {
    T.false(/setItem|removeItem|\bstore\(|\bsave\(|\bchange\(/.test(ui), "寫入");
    T.false(/etf2x["']|\bS\.(units|cash|peak|hold)/.test(ui), "真實持倉");
    T.true(/JSON\.parse\(localStorage\.getItem\(KEY\)/.test(ui), "只讀機器人設定,而且是複本");
  });
  it("選股、成交、基準都來自引擎,畫面不自己算", () => {
    T.true(/BT\.run\(/.test(ui), "呼叫引擎");
    T.false(/slippage|feeRate|taxRate|minScore|monthSma|derivedRisk|R\.advance/.test(ui), "第二套策略");
  });
  it("機器人改了設定或清單,舊結果要撤下;抓價途中條件鎖住;缺一條就不當成抓過", () => {
    T.true(/function draw\(\)\{[\s\S]{0,120}\$\("btBox"\)\.sync\(\)/.test(html) && /bt\.sync=btSync/.test(ui) && /if\(T\.r\)btDrop\(/.test(ui), "同步");
    T.true(/\$\("btF"\)\.disabled=true/.test(ui) && /lack\.length\?"":k/.test(ui), "鎖住與快取");
  });
  it("被擋下時只顯示原因;可信度提示緊接在結論裡", () => {
    T.true(/if\(r\.block\)\{[\s\S]{0,400}?btSay\([\s\S]*?\}else\{T\.r=r/.test(ui), "擋下就不畫結果");
    const a = ui.indexOf("esc(o.title)"), b = ui.indexOf("o.limits.map"), c = ui.indexOf("strip lead");
    T.true(a > 0 && a < b && b < c, "結論 → 限制 → 數字");
  });
});

describe("回測:歷史收盤價和官方一致", () => {
  const O = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "official-closes.json"), "utf8")).px;
  it("抽樣的標的與官方收盤價相符(分割前的要還原)", () => {
    let n = 0, ids = 0;
    for (const k in O) {
      const id = k.replace("TV_", ""), h = RAW.px[id]; if (!h) continue; ids++;
      const m = new Map(h), last = h[h.length - 1][0];
      O[k].forEach(([d, p]) => { if (!m.has(d) || d >= last) return; n++; const q = k === "00631L" && d < "2026-03-25" ? p / 22 : p; T.true(Math.abs(m.get(d) / q - 1) < 1e-3, k + " " + d + " " + m.get(d) + " 對 " + q); });
    }
    T.true(ids >= 5 && n >= 60, ids + " 檔 " + n + " 筆");
  });
});
