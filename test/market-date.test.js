/* 資料日期:美股收盤日、休市、夏令與冬令、盤中價、快取舊資料、頁面開著跨日 */
"use strict";
const { describe, it } = require("./harness"), fs = require("fs"), path = require("path"), vm = require("vm");
const E = require("../engine/engine.js"), M = require("../monitor/check.js"), P = E.PARAMS;
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8").replace(/\r\n/g, "\n");
const T = s => Date.parse(s + "+08:00"), Z = require("./data/robot-prices.json").series;
const sig = (spx, vix, last, o) => Object.assign({ risk_flag: (last || 7400) < 7311, asof: { spx, vix: vix === undefined ? spx : vix },
  spx: { last: last || 7400, sma12m: 7311, below: (last || 7400) < 7311 }, vix: { last: 16, threshold: 32, above: false } }, o);
/* 每個平日一筆、共 16 個月的假收盤價;over 可以換掉某幾天 */
const quotes = (to, over) => {
  const g = [], v = [];
  for (let d = Date.parse(to) - 480 * 864e5; d <= Date.parse(to); d += 864e5) {
    const x = new Date(d).toISOString().slice(0, 10); if (new Date(d).getUTCDay() % 6 === 0) continue;
    g.push([x, (over && over[x]) || 7300]); v.push([x, 16]);
  }
  return { "^GSPC": { history: g }, "^VIX": { history: v } };
};

describe("資料日期 · 現在應該有哪一天的美股收盤", () => {
  const is = (a, t, d, msg) => a.strictEqual(E.usClose(T(t)).d, d, t + " " + (msg || ""));
  it("冬令:台北清晨 5 點收盤,5:30 起才算定案", a => {
    is(a, "2026-12-23T04:59", "2026-12-21"); is(a, "2026-12-23T05:29", "2026-12-21"); is(a, "2026-12-23T05:30", "2026-12-22");
  });
  it("夏令:台北清晨 4 點收盤;切換前後各差一小時", a => {
    is(a, "2026-07-01T04:29", "2026-06-29"); is(a, "2026-07-01T04:30", "2026-06-30");
    is(a, "2026-10-31T04:30", "2026-10-30", "10/30 還是夏令"); is(a, "2026-11-03T04:30", "2026-10-30", "11/2 已是冬令"); is(a, "2026-11-03T05:30", "2026-11-02");
    is(a, "2027-03-13T04:30", "2027-03-11", "3/12 還是冬令"); is(a, "2027-03-16T04:30", "2027-03-15", "3/15 已是夏令");
  });
  it("提早收盤那天:台北 2:30 就定案", a => { is(a, "2026-12-25T02:29", "2026-12-23"); is(a, "2026-12-25T02:30", "2026-12-24"); is(a, "2026-11-28T02:30", "2026-11-27"); is(a, "2028-07-04T01:29", "2028-06-30", "夏令的提早收盤"); is(a, "2028-07-04T01:30", "2028-07-03"); });
  it("週一與休市日不會有新收盤,並說得出原因", a => {
    is(a, "2026-12-28T12:00", "2026-12-24"); a.strictEqual(E.usClose(T("2026-12-25T23:00")).shut, "聖誕節");
    a.strictEqual(E.usClose(T("2026-12-27T12:00")).shut, "週末"); a.strictEqual(E.usClose(T("2026-12-24T23:00")).shut, "");
  });
  it("官方休市表和 2026 年實際有成交的日子逐日相同", a => {
    const has = new Set(Z["^GSPC"].map(r => r[0])), end = Z["^GSPC"][Z["^GSPC"].length - 1][0]; let n = 0;
    for (let d = Date.parse("2026-01-02"); d < Date.parse(end); d += 864e5, n++) {
      const x = new Date(d).toISOString().slice(0, 10); a.strictEqual(E.usClose(d + 30 * 36e5).d === x, has.has(x), x);
    }
    a.ok(n > 300);
  });
  it("沒有官方休市表的年份要承認不知道", a => { a.strictEqual(E.usClose(T("2029-02-01T12:00")).known, false); a.strictEqual(E.usClose(T("2028-12-20T12:00")).known, true); });
});

describe("資料日期 · 最新、休市、落後三種狀態", () => {
  const k = (s, t) => { const f = E.freshness(s, T(t)); return [f.kind, f.n, f.lacks.join()]; };
  it("台北清晨美股還沒收盤,手上是前一天的收盤:不算落後", a => {
    a.deepStrictEqual(k(sig("2026-12-22"), "2026-12-24T03:00"), ["latest", 0, ""]); a.deepStrictEqual(k(sig("2026-12-22"), "2026-12-24T09:00"), ["behind", 1, "S&P 500,VIX"]);
  });
  it("實際發生的情況:12-24 看到 12-21,少兩天", a => a.deepStrictEqual(k(sig("2026-12-21"), "2026-12-24T09:00"), ["behind", 2, "S&P 500,VIX"]));
  it("聖誕連假週一看週四的收盤:是最新", a => {
    a.strictEqual(k(sig("2026-12-24"), "2026-12-28T12:00")[0], "shut"); a.strictEqual(k(sig("2026-12-24"), "2026-12-28T23:00")[0], "latest");
    a.strictEqual(E.openDaysBehind(sig("2026-11-25"), T("2026-11-27T12:00")), 0, "感恩節不算一個交易日");
  });
  it("只有 VIX 舊:只說缺 VIX", a => a.deepStrictEqual(k(sig("2026-12-23", "2026-12-21"), "2026-12-24T09:00"), ["behind", 2, "VIX"]));
  it("沒有日期:不可說成最新", a => { a.strictEqual(E.freshness(null, T("2026-12-24T09:00")).kind, "none"); a.strictEqual(E.freshness(sig("壞掉"), T("2026-12-24T09:00")).kind, "none"); });
});

describe("資料日期 · 盤中價與舊快取換成收盤價", () => {
  it("2026-12-05 實例:盤中在均線上、收盤跌破,要判成風險期", a => {
    const q = { "^GSPC": { history: Z["^GSPC"].filter(r => r[0] <= "2026-12-04") }, "^VIX": { history: Z["^VIX"] } };
    const r = E.settleSignal(sig("2026-12-04", undefined, 7332.07), q, T("2026-12-05T06:00"));
    a.strictEqual(r.spx.last, 7297.0698); a.strictEqual(r.risk_flag, true); a.strictEqual(E.riskAgrees(r), true);
  });
  it("美股盤中:用前一天的收盤,日期照實寫前一天;盤前的 VIX 也不用", a => {
    const r = E.settleSignal(sig("2026-12-23", "2026-12-23", 7100), quotes("2026-12-23", { "2026-12-23": 7100, "2026-12-22": 7350 }), T("2026-12-24T01:00"));
    a.deepStrictEqual(r.asof, { spx: "2026-12-22", vix: "2026-12-22" }); a.strictEqual(r.spx.last, 7350); a.strictEqual(r.risk_flag, false);
    a.strictEqual(E.settleSignal(sig("2026-12-23", "2026-12-24"), quotes("2026-12-24"), T("2026-12-24T18:00")).asof.vix, "2026-12-23");
  });
  it("拿到前一天的舊快取:換成最新收盤", a => a.strictEqual(E.settleSignal(sig("2026-12-21"), quotes("2026-12-23"), T("2026-12-24T09:00")).asof.spx, "2026-12-23"));
  it("盤中又抓不到收盤價:不給建議", a => {
    const r = E.settleSignal(sig("2026-12-23"), null, T("2026-12-24T01:00"));
    a.strictEqual(r.live, true); a.match(E.gateReasons({ inst: [{ id: "A", tgt: 1 }], units: {}, prices: { A: 1 }, fx: 32 }, r, "2026-12-24").join(), /還沒收盤/);
    a.ok(!E.settleSignal(sig("2026-12-22"), null, T("2026-12-24T01:00")).live, "已收盤的那天可以用");
  });
  it("收盤價資料比訊號舊、太短或格式壞掉:不可拿來換", a => {
    const s = sig("2026-12-23"), t = T("2026-12-24T09:00");
    [quotes("2026-12-22"), {}, { "^GSPC": { history: [["2026-12-23", 1]] }, "^VIX": { history: [["2026-12-23", 1]] } }, { "^GSPC": { history: "x" } }].forEach(q => a.strictEqual(E.settleSignal(s, q, t), s));
  });
  it("歷史收盤的 VIX 比訊號裡已收盤的 VIX 還舊:不可用舊的蓋掉,把風險期翻回正常期", a => {
    const s = sig("2026-12-23", undefined, 7400, { risk_flag: true, vix: { last: 38, threshold: 32, above: true } }), q = quotes("2026-12-23"), t = T("2026-12-24T09:00");
    q["^VIX"].history = q["^VIX"].history.filter(r => r[0] <= "2026-12-21");
    const r = E.settleSignal(s, q, t); a.strictEqual(r.asof.vix, "2026-12-23"); a.strictEqual(r.vix.last, 38); a.strictEqual(r.risk_flag, true);
    s.asof.vix = undefined; a.strictEqual(E.settleSignal(s, q, t).risk_flag, true, "沒給 VIX 日期時當成和 S&P 同一天");
  });
  it("日期格式壞掉:不可默默修好;重算後不留盤中價的標記", a => {
    const t = T("2026-12-24T09:00"), s = sig("壞掉"); a.strictEqual(E.settleSignal(s, quotes("2026-12-23"), t), s);
    a.ok(!E.settleSignal(sig("2026-12-22", undefined, 7400, { live: true }), quotes("2026-12-23"), t).live);
    a.strictEqual(E.usClose(null).d, null); a.strictEqual(E.freshness(sig("2026-12-23"), null).kind, "none");
  });
  it("VIX 的日期壞掉也不可默默修好;真的不存在的日期當成看不懂", a => {
    const t = T("2026-12-24T09:00"); ["壞掉", "", "2026-02-30", "2026/12/21", "2026-12-23T00:00:00Z"].forEach(d => { const s = sig("2026-12-23", d); a.strictEqual(E.settleSignal(s, quotes("2026-12-23"), t), s, d); a.strictEqual(E.freshness(s, t).kind, "none", d); a.strictEqual(E.openDaysBehind(s, t), Infinity, d);
      a.ok(E.gateReasons({ inst: [{ id: "A", tgt: 1 }], units: {}, prices: { A: 1 }, fx: 32 }, s, "2026-12-24").length, d + " 要被閘門擋下"); });
    a.strictEqual(E.freshness(sig("2026/12/21"), t).kind, "none");
  });
  it("歷史收盤沒照日期排也要取到最新的;盤中標記每次重新判斷", a => {
    const q = quotes("2026-12-23", { "2026-12-23": 7123 }); q["^GSPC"].history.reverse(); q["^VIX"].history.reverse(); a.strictEqual(E.settleSignal(sig("2026-12-22"), q, T("2026-12-24T09:00")).spx.last, 7123);
    a.ok(!E.settleSignal(sig("2026-12-22", undefined, 7400, { live: true }), null, T("2026-12-24T09:00")).live);
  });
  it("只有盤中價時,燈號不可顯示成正常期", a => a.match(E.signalDoubt(sig("2026-12-23", undefined, 7400, { live: true }), "2026-12-24"), /還沒收盤/));
  it("旗標和指標原本就矛盾、訊號缺欄位:原樣留給閘門擋", a => {
    const s = sig("2026-12-22", undefined, 7000, { risk_flag: false }), t = T("2026-12-24T09:00");
    a.strictEqual(E.settleSignal(s, quotes("2026-12-23"), t), s); const x = { asof: {} }; a.strictEqual(E.settleSignal(x, quotes("2026-12-23"), t), x);
  });
});

describe("資料日期 · 監控", () => {
  const run = (s, t) => M.evaluate({ riskFlag: true, tripwireArmed: false }, { ok: true, at: "x", fx: 33, signal: s, now: T(t) }, t.slice(0, 10));
  it("盤中價不宣布風險期結束;收盤價才宣布", a => {
    const r = run(sig("2026-12-23", undefined, 7400, { live: true }), "2026-12-24T01:00"); a.deepStrictEqual(r.alerts, []); a.strictEqual(r.state.riskFlag, true);
    a.deepStrictEqual(run(sig("2026-12-22"), "2026-12-23T09:00").alerts.map(x => x.level), ["risk-off"]);
  });
  it("只有盤中價:心跳的市場數字全部沿用上一次,不關任何 Issue,首次執行不建立基準", a => {
    const prev = { checkedAt: "舊", asof: "2026-12-22", riskFlag: true, spxLast: 7200, spxSma12m: 7311, spxBelow: true, vixLast: 20, vixAbove: false, tripwireArmed: false };
    const go = (p, day) => M.evaluate(p, { ok: true, at: "新", fx: 33, signal: sig("2026-12-23", undefined, 7400, { live: true }), now: T(day + "T01:00") }, day);
    const r = go(prev, "2026-12-24"); a.deepStrictEqual(r.state, Object.assign({}, prev, { checkedAt: "新" })); a.deepStrictEqual(r.alerts, []);
    a.deepStrictEqual(M.recovered(r.alerts, true, r.live).map(x => x.title).filter(x => x === M.STATUS.stale || x === M.STATUS.mismatch), []);
    a.ok(M.recovered([], true).map(x => x.title).includes(M.STATUS.stale), "正常時照舊會關");
    a.strictEqual(go(null, "2026-12-24").state, null);
    a.ok(!M.recovered([], true, true).map(x => x.title).includes(M.STATUS.fx), "匯率那則也不關"); a.match(fs.readFileSync(path.join(__dirname, "../monitor/check.js"), "utf8"), /recovered\([^)]*live\)/);
    a.deepStrictEqual(go(prev, "2026-12-30").alerts.map(x => x.level), ["stale"], "連續多天拿不到收盤價要說");
  });
  it("連假後的凌晨,最新收盤本來就是 5 天前:不報上游停更;真的停更照報", a => {
    a.ok(!run(sig("2026-02-13", undefined, 7000), "2026-02-18T03:00").alerts.some(x => x.level === "stale")); a.ok(run(sig("2026-02-13", undefined, 7000), "2026-02-19T09:00").alerts.some(x => x.level === "stale"));
  });
  it("日期格式不對:報資料過期,不可靜默;抓資料前就記時間", a => {
    ["2026-12-23T00:00:00Z", "2026/12/23"].forEach(d => [sig(d, "2026-12-23"), sig("2026-12-23", d)].forEach(s => a.ok(run(s, "2026-12-24T09:00").alerts.some(x => x.level === "stale" && !/Infinity/.test(x.detail)), d)));
    const src = fs.readFileSync(path.join(__dirname, "../monitor/check.js"), "utf8"), o = src.slice(src.indexOf("async function observe()")); a.ok(o.indexOf("now: Date.now()") > 0 && o.indexOf("now: Date.now()") < o.indexOf("await get("));
  });
  it("每次請求的網址都不同,繞過中間節點一整天的快取;並抓收盤價校正", a => {
    const src = fs.readFileSync(path.join(__dirname, "../monitor/check.js"), "utf8"); a.match(src, /"v=" \+ Date\.now\(\)/); a.match(src, /E\.settleSignal\(obs\.signal, closes, obs\.now\)/);
  });
});

describe("資料日期 · 網頁", () => {
  it("同一份回應最多用 5 分鐘:網址帶會換的參數", a => {
    const c = vm.createContext({ Date: { now: () => c.t }, t: 3e5 * 10 }); vm.runInContext(html.slice(html.indexOf("const fresh="), html.indexOf("async function j(p)")).replace("const fresh", "var fresh"), c);
    a.strictEqual(c.fresh("/signal"), "/signal?v=10"); a.strictEqual(c.fresh("/tw?no=1"), "/tw?no=1&v=10"); c.t += 3e5; a.strictEqual(c.fresh("/signal"), "/signal?v=11");
    a.match(html, /fetch\(S\.worker\+fresh\(p\)/);
  });
  it("兩個載入入口都要校正成收盤價", a => a.strictEqual(html.split("Q.sig=EG.settleSignal(").length - 1, 2));
  /* 真的執行網頁裡「跨日與切回來」那一段 */
  const watch = o => {
    let f, vis, apply, check; const hit = [], nodes = {}, caps = {}, on = { sugBox: h => { apply = h; }, btnCheck: h => { check = h; } };
    const $ = id => nodes[id] || (nodes[id] = { innerHTML: "", textContent: "", classList: { contains: () => false }, click() { hit.push("check"); }, addEventListener(n, h, first) { caps[id] = first; on[id] && on[id](h); } });
    const c = vm.createContext(Object.assign({ $, EG: E, Date: { now: () => o.t }, setInterval(x) { f = x; }, dropPlan() { hit.push("drop"); }, setVerdict() { hit.push("verdict"); }, toast() {}, syncTabs() {}, fresh: {},
      fetchAll: {}, go: {}, todayTPE: x => new Date((x === undefined ? o.t : x) + 288e5).toISOString().slice(0, 10), Q: { px: { A: 1 }, at: o.t }, marketLoadState: "ready" }, { document: Object.assign({ hidden: false, addEventListener(n, h) { vis = h; } }, o.doc) }));
    vm.runInContext(html.slice(html.indexOf("const dayKey="), html.indexOf("async function start(){")).replace("const dayKey", "var dayKey"), c);
    c.start = () => { hit.push("start"); }; c.start.tried = c.dayKey(); $("sugBox").innerHTML = "舊訂單"; $("addOut").innerHTML = "舊加碼";
    vm.runInContext(html.slice(html.indexOf("/* 手機常把頁面留在背景好幾天"), html.indexOf("</script></body>")), c);
    const at = (t, g) => { hit.length = 0; o.t = t; g(); return hit.slice(); };
    return { caps, go: t => at(t, f), back: t => at(t, vis), nodes, c, check: () => check(), apply: t => { let stop = 0; at(t, () => apply({ target: { id: "btnApply" }, stopImmediatePropagation() { stop++; } })); return stop; } };
  };
  it("一直開著:沒有新收盤就不動;美股收盤或台北換日後撤單重抓", a => {
    const x = watch({ t: T("2026-12-24T01:00") }); a.deepStrictEqual(x.go(T("2026-12-24T05:20")), []);
    a.ok(x.go(T("2026-12-24T05:31")).includes("start")); a.strictEqual(x.nodes.sugBox.innerHTML, ""); a.strictEqual(Object.keys(x.c.Q.px).length, 0);
    a.ok(watch({ t: T("2026-12-24T23:50") }).go(T("2026-12-25T00:01")).includes("start"));
  });
  it("切回來時也看美股收盤,不只看台北日期", a => {
    a.deepStrictEqual(watch({ t: T("2026-12-24T01:00") }).back(T("2026-12-24T05:20")), []); a.ok(watch({ t: T("2026-12-24T01:00") }).back(T("2026-12-24T05:31")).includes("start"));
  });
  it("正在打字或正在確認貼上的庫存:先撤舊訂單與加碼建議,但不重抓、不清掉確認表;切回來也一樣", a => {
    ["go", "back"].forEach(k => {
      const x = watch({ t: T("2026-12-24T01:00"), doc: { activeElement: { tagName: "INPUT" } } });
      a.deepStrictEqual(x[k](T("2026-12-24T09:00")), ["verdict"]); a.strictEqual(x.nodes.sugBox.innerHTML, ""); a.strictEqual(x.nodes.addOut.innerHTML, "");
      const y = watch({ t: T("2026-12-24T01:00") }); y.c.$("pasteOut").innerHTML = "確認表"; a.ok(!y[k](T("2026-12-24T09:00")).includes("drop"));
    });
  });
  it("抓失敗:同一天不每分鐘重試,切回來會再試,有新收盤時會自己再試", a => {
    const x = watch({ t: T("2026-12-24T06:00") }); x.c.Q = { px: {} };
    a.deepStrictEqual(x.go(T("2026-12-24T06:01")), []); a.ok(x.go(T("2026-12-25T02:31")).includes("start")); 
    const y = watch({ t: T("2026-12-24T06:00") }); y.c.Q = { px: {} }; a.ok(y.back(T("2026-12-24T06:01")).includes("start"));
  });
  it("按下套用時:用舊收盤算的攔下來;不管從哪個入口更新的,資料是新的就放行", a => {
    const x = watch({ t: T("2026-12-24T01:00") }); a.strictEqual(x.apply(T("2026-12-24T05:20")), 0); a.strictEqual(x.apply(T("2026-12-24T05:31")), 1);
    a.strictEqual(x.caps.sugBox, true, "要排在寫入持倉之前"); a.strictEqual(x.caps.btnCheck, true, "要排在月檢開始抓之前");
    x.c.Q = { at: T("2026-12-24T05:32") }; a.strictEqual(x.apply(T("2026-12-24T05:33")), 0);
    a.match(html.slice(html.indexOf("async function fetchOnce(){"), html.indexOf("function engCtx()")), /marketLoadState="ready";Q\.at=at;/, "每個抓價入口共用的地方記錄時間");
  });
  it("自己按「執行月度檢查」:一定拿新的,不沿用 5 分鐘內那份", a => {
    const x = watch({ t: T("2026-12-24T01:00") }); x.check(); a.strictEqual(x.c.fresh.n, T("2026-12-24T01:00"));
    const c = vm.createContext({ Date: { now: () => 3e6 } }); vm.runInContext(html.slice(html.indexOf("const fresh="), html.indexOf("async function j(p)")).replace("const fresh", "var fresh"), c);
    c.fresh.n = 7; a.strictEqual(c.fresh("/signal"), "/signal?v=10.7");
  });
  /* 真的執行兩個抓價入口。請求發出是 05:29:58,回來已經 05:30:01 */
  const load = async (fn, o) => {
    const n = {}, said = [], q = quotes("2026-12-22"); let now = T("2026-12-24T05:29:58");
    const c = vm.createContext(Object.assign({ $: id => n[id] || (n[id] = { replaceChildren() {}, textContent: "" }), EG: E, Date: { now: () => now }, fresh: {}, Q: {}, S: { units: {}, cashTWD: 0, cashUSD: 0 }, LIVE: () => [{ id: "A" }], runCheck: async () => { said.push("runCheck"); },
      todayTPE: x => new Date((x === undefined ? now : x) + 288e5).toISOString().slice(0, 10), marketLoadState: "idle", renderHealth() {}, render() {}, setVerdict: x => said.push(x), sigBad: E.validateSignal, fetchHb: async () => null, fetchPx: async () => 1,
      j: async p => { now = T("2026-12-24T05:30:01"); if (o && o.wait) o.wait(c); if (/signal/.test(p)) { if (o && o.fail) throw "x"; return sig("2026-12-23"); } return /fx/.test(p) ? { last: ["2026-12-23", 32] } : q; } }));
    vm.runInContext(html.slice(html.indexOf("const dayKey="), html.indexOf("async function start(){")).replace("const dayKey", "var dayKey"), c);
    vm.runInContext(html.slice(html.indexOf("async function fetchOnce(){"), html.indexOf("function engCtx()")) + html.slice(html.indexOf("async function start(){"), html.indexOf("\nstart();\n")), c);
    await c[fn]().catch(() => {}); return { c, said };
  };
  it("抓價途中剛好跨過收盤時間:用請求發出的時刻判斷,未定案的價格不可當成收盤價", async a => {
    for (const fn of ["fetchOnce", "start"]) { const r = await load(fn); a.strictEqual(r.c.Q.sig.asof.spx, "2026-12-22", fn); a.strictEqual(r.c.Q.at, T("2026-12-24T05:29:58"), fn); a.ok(r.c.fresh.n, fn + " 要拿新的"); }
  });
  it("抓失敗不留時間;等待時使用者已填持倉,不可寫成還沒有持股", async a => {
    for (const fn of ["fetchOnce", "start"]) a.ok(!(await load(fn, { fail: true })).c.Q.at, fn);
    const r = await load("start", { wait: c => { c.S.cashTWD = 5; } }); a.ok(!r.said.includes("還沒有持股")); a.deepStrictEqual(r.said, ["runCheck"]);
  });
  it("加碼試算與貼上庫存:手上的報價是上一個收盤日的就先重抓", a => {
    const c = vm.createContext({ Q: {}, EG: E, Date: { now: () => T("2026-12-24T05:31") }, todayTPE: x => new Date((x || T("2026-12-24T05:31")) + 288e5).toISOString().slice(0, 10) });
    vm.runInContext(html.slice(html.indexOf("const dayKey="), html.indexOf("async function start(){")).replace(/const (dayKey|oldData)/g, "var $1"), c);
    a.strictEqual(c.oldData(), true); c.Q.at = T("2026-12-24T05:20"); a.strictEqual(c.oldData(), true); c.Q.at = T("2026-12-24T05:30:30"); a.strictEqual(c.oldData(), false);
    a.match(html, /if\(oldData\(\)\|\|!Q\.sig\|\|!fin\(Q\.fx\)/); a.strictEqual(html.split("(oldData()||LIVE().some(").length - 1, 2);
  });
  /* 日期那幾行字:真的跑出來看 */
  const words = (s, t) => {
    const n = {}, c = vm.createContext({ EG: E, P, s, $: id => n[id] || (n[id] = {}), todayTPE: () => new Date(T(t) + 288e5).toISOString().slice(0, 10), Date: { now: () => T(t) }, sigBad: E.validateSignal, marketLoadState: "ready" });
    vm.runInContext(html.slice(html.indexOf("const risk=s.risk_flag,sigErr"), html.indexOf("stamp.title=")), c); return [n.heroAsof.textContent, n.heroWhy.hidden ? "" : n.heroWhy.textContent, n.lampPill.textContent];
  };
  it("畫面上的話:最新、休市、落後、盤中價、日期壞掉", a => {
    a.deepStrictEqual(words(sig("2026-12-23"), "2026-12-24T09:00").slice(0, 2), ["美股收盤 2026-12-23 · 已是最新", ""]);
    a.deepStrictEqual(words(sig("2026-12-24"), "2026-12-28T10:00").slice(0, 2), ["美股收盤 2026-12-24 · 已是最新（美股週末休市）", ""]);
    let w = words(sig("2026-12-23", "2026-12-21"), "2026-12-24T09:00"); a.match(w[0], /只到 2026-12-21 · 少 2 個交易日/); a.match(w[1], /^缺VIX：.*建議照給.*下一步/);
    w = words(sig("2026-12-22", "2026-12-24", 7400, { live: true }), "2026-12-24T18:00"); a.ok(!/照給|已是最新/.test(w.join())); a.match(w[1], /先不給建議/); a.match(w[2], /不可依此操作/);
    w = words(sig("2026-12-22", undefined, 7000, { risk_flag: false }), "2026-12-24T09:00"); a.match(w[2], /不可依此操作/); a.ok(!/照給/.test(w[1]), w[1]);
    w = words(sig("2026-12-23", ""), "2026-12-24T09:00"); a.match(w[0], /看不懂/);
    w = words(sig("壞掉"), "2026-12-24T09:00"); a.ok(!/Infinity|已是最新/.test(w.join()), w.join()); a.match(w[1], /先不給建議/);
  });
});
