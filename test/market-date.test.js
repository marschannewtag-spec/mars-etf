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
  it("提早收盤那天:台北 2:30 就定案", a => { is(a, "2026-12-25T02:29", "2026-12-23"); is(a, "2026-12-25T02:30", "2026-12-24"); is(a, "2026-11-28T02:30", "2026-11-27"); });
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
  it("連假後的凌晨,最新收盤本來就是 5 天前:不報上游停更;真的停更照報", a => {
    a.ok(!run(sig("2026-02-13", undefined, 7000), "2026-02-18T03:00").alerts.some(x => x.level === "stale")); a.ok(run(sig("2026-02-13", undefined, 7000), "2026-02-19T09:00").alerts.some(x => x.level === "stale"));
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
  const timer = o => {
    let f; const nodes = {}, $ = id => nodes[id] || (nodes[id] = { innerHTML: "", textContent: "", classList: { contains: () => false } }), hit = [];
    const c = vm.createContext(Object.assign({ $, EG: E, Date: { now: () => o.t }, setInterval(x) { f = x; }, start() { hit.push("start"); }, dropPlan() { hit.push("drop"); }, setVerdict() { hit.push("verdict"); },
      fetchAll: {}, go: {}, todayTPE: () => new Date(o.t + 288e5).toISOString().slice(0, 10), Q: { px: { A: 1 } }, marketLoadState: "ready", document: { hidden: false } }, o.ctx));
    vm.runInContext(html.slice(html.indexOf("const dayKey="), html.indexOf("async function start(){")).replace("const dayKey", "var dayKey"), c);
    c.start.day = c.todayTPE(); c.start.key = c.dayKey(); $("sugBox").innerHTML = "舊訂單";
    vm.runInContext(html.slice(html.indexOf("setInterval(function(){"), html.lastIndexOf('document.addEventListener("visibilitychange"')), c);
    return { go(t) { o.t = t; f(); return hit; }, nodes, c };
  };
  it("一直開著:沒有新收盤就不動;美股收盤或台北換日後撤單重抓", a => {
    const x = timer({ t: T("2026-12-24T01:00") }); a.deepStrictEqual(x.go(T("2026-12-24T05:20")), []);
    a.ok(x.go(T("2026-12-24T05:31")).includes("start")); a.strictEqual(x.nodes.sugBox.innerHTML, ""); a.strictEqual(Object.keys(x.c.Q.px).length, 0);
    a.ok(timer({ t: T("2026-12-24T23:50") }).go(T("2026-12-25T00:01")).includes("start"));
  });
  it("正在打字:先撤舊訂單,但不重抓、不蓋掉輸入", a => {
    const x = timer({ t: T("2026-12-24T01:00"), ctx: { document: { hidden: false, activeElement: { tagName: "INPUT" } } } });
    a.deepStrictEqual(x.go(T("2026-12-24T09:00")), ["verdict"]); a.strictEqual(x.nodes.sugBox.innerHTML, "");
  });
  it("切回來時也看美股收盤,不只看台北日期", a => a.match(html.slice(html.lastIndexOf('document.addEventListener("visibilitychange"')), /start\.key===dayKey\(\)/));
});
