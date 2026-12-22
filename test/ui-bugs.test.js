"use strict";
/* 第二輪除錯(2026-12-22)的重現測試:從 index.html 取出真正上線的函式來執行,不另抄一份。 */
const { describe, it } = require("./harness.js");
const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8").replace(/\r\n/g, "\n");
const EG = require("../engine/engine.js");
const R = require("../engine/robot.js");

function cut(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a + 1);
  if (a < 0 || b < 0) throw new Error("index.html 找不到片段:" + (a < 0 ? from : to));
  return html.slice(a, b);
}
function el() {
  return { textContent: "", innerHTML: "", value: "", className: "", disabled: false, hidden: false, style: {},
    dataset: {}, replaceChildren() { this.innerHTML = ""; }, insertAdjacentHTML(w, h) { this.innerHTML += h; } };
}
function page(extra) {
  const nodes = {}, $ = id => nodes[id] || (nodes[id] = el());
  const c = Object.assign({ $, nodes, EG, P: EG.PARAMS, fin: EG.isPos, sanad: x => EG.isPos(x) ? x : null,
    todayTPE: () => "2026-12-22", esc: String, fmt: String, toast(m) { c.said.push(m); }, said: [], log() {}, setTimeout, clearTimeout,
    encodeURIComponent, console }, extra);
  return vm.createContext(c);
}
const wait = () => new Promise(r => setTimeout(r, 0));

describe("抓價 · 備援與共用請求", () => {
  const src = () => cut("async function fetchPx(i){", "/* 扳機遲滯要知道");
  const run = (reply, item) => {
    const asked = [], c = page({ j: async p => { asked.push(p); const r = reply(p); if (r instanceof Error) throw r; return r; } });
    vm.runInContext(src(), c);
    return c.fetchPx(item || { id: "00631L", src: "tw" }).then(p => ({ p, asked }), e => ({ e, asked }));
  };
  it("/tw 回 502 時改用 /quotes,不是直接判定缺價", async a => {
    const r = await run(p => p.startsWith("/tw") ? new Error("/tw 502") : { "00631L.TW": { last: ["2026-12-22", 24.16] } });
    a.strictEqual(r.p, 24.16);
  });
  it("備援報價太舊就不用:寧可缺價擋下,不拿舊價算訂單", async a => {
    const r = await run(p => p.startsWith("/tw") ? new Error("502") : { "00631L.TW": { last: ["2026-12-10", 24.57] } });
    a.strictEqual(r.p, null);
  });
  it("備援回傳錯誤格式時當成缺價,不丟例外", async a => {
    const r = await run(p => p.startsWith("/tw") ? new Error("502") : { "00631L.TW": { error: "no map" } });
    a.strictEqual(r.e, undefined); a.strictEqual(r.p, null);
  });
  it("/tw 正常時不多抓一次備援", async a => {
    const r = await run(() => ({ realtime: { price: 25 } }));
    a.strictEqual(r.p, 25); a.strictEqual(r.asked.length, 1);
  });
  it("兩個入口同時更新只抓一次,拿到同一份資料", async a => {
    let n = 0;
    const c = page({ Q: {}, marketLoadState: "idle", LIVE: () => [{ id: "T" }], fetchHb: async () => null, fetchPx: async () => { n++; await wait(); return 5; },
      j: async p => p === "/signal" ? { ok: 1 } : { last: ["x", 33] }, render() {}, renderHealth() {}, setVerdict() {} });
    vm.runInContext(cut("async function fetchAll(){", "/* 以下皆為共用引擎"), c);
    await Promise.all([c.fetchAll(), c.fetchAll()]);
    a.strictEqual(n, 1); a.strictEqual(c.Q.px.T, 5);
    await c.fetchAll();
    a.strictEqual(n, 2, "前一次結束之後要能重新抓");
  });
});

describe("截圖辨識 · 缺價時不重複抓", () => {
  it("一張圖最多抓一次報價,即使仍有標的缺價", async a => {
    let n = 0;
    const c = page({ LIVE: () => [{ id: "A" }], Q: { px: { A: null }, fx: null }, INST: [{ id: "A" }], S: { units: {} }, PARSED: null, PZERO: null,
      fetchAll: async () => { n++; }, engCtx: () => ({}), document: { querySelectorAll: () => [] },
      loadTesseract: async () => ({ createWorker: async () => ({ setParameters: async () => {}, recognize: async () => ({ data: { text: "A 100" } }), terminate: async () => {} }) }),
      prepVariants: async () => [1, 2], ocrScore: () => ({ sure: 0, cost: 0, n: 1 }), TESS_CFG: {}, applyParsed() {} });
    c.EG = Object.assign({}, EG, { fixOcrCodes: t => t, parseBrokerPaste: () => ({ rows: [], unknown: [] }) });
    vm.runInContext(cut("async function parsePaste(", "/* ── 截圖 → 文字") + cut("async function handleImage(file){", '$("btnPickImg").onclick'), c);
    c.$("btnParse").onclick = c.parsePaste;
    await c.handleImage({});
    a.strictEqual(n, 1);
  });
});

describe("儲存與提示", () => {
  const saveSrc = () => cut("/* 儲存格式的預設欄位", "let S;") + cut("let savedText=", "const log=function");
  it("容量滿時說清楚沒存到,而且不丟例外", a => {
    const c = page({ S: { units: { A: 1 } }, localStorage: { getItem: () => null, setItem() { throw new Error("QuotaExceededError"); } } });
    vm.runInContext(saveSrc() + ";globalThis.save=save", c);
    a.strictEqual(c.save(), false);
    a.strictEqual(c.$("saveWarn").hidden, false);
  });
  it("另一個分頁改過持倉:讀進最新的,不拿舊資料蓋回去,也不留舊訂單", a => {
    let store = JSON.stringify({ units: { A: 1 }, inst: [{ id: "A" }] }), wrote = 0, gone = 0;
    const S = JSON.parse(store);
    const c = page({ S, INST: S.inst, localStorage: { getItem: () => store, setItem(k, v) { wrote++; store = v; } }, initUI() {}, renderLog() {}, render() {}, dropPlan() { gone++; } });
    vm.runInContext(saveSrc(), c);
    store = JSON.stringify({ units: { A: 9 }, inst: [{ id: "A" }, { id: "B" }] });
    c.syncTabs();
    a.strictEqual(c.S.units.A, 9);
    a.strictEqual(c.INST.length, 2, "標的清單是同一個陣列,也要換新");
    a.strictEqual(gone, 1);
    a.strictEqual(wrote, 0, "同步時不可寫入,否則兩個分頁會互相觸發");
  });
  it("連續兩則提示,第二則不會被第一則的計時器提早關掉", a => {
    const timers = new Map(); let id = 0;
    const c = page({ setTimeout: f => { timers.set(++id, f); return id; }, clearTimeout: i => timers.delete(i) });
    delete c.toast;
    vm.runInContext(cut("function toast(m)", "let savedText="), c);
    c.toast("一"); c.toast("二");
    a.strictEqual(timers.size, 1);
  });
  it("溢價清空代表未知,不可存成 0;亂填也不存", a => {
    const c = page({ S: { prem: { A: 5 } }, save() {} });
    vm.runInContext(cut("function setPrem(", "function render(mutate){"), c);
    c.setPrem("A", ""); a.ok(!("A" in c.S.prem));
    c.setPrem("A", "1.5"); a.strictEqual(c.S.prem.A, 1.5);
    c.setPrem("A", "abc"); a.ok(!("A" in c.S.prem));
    c.setPrem("A", "0"); a.strictEqual(c.S.prem.A, 0);
  });
});

describe("舊訂單 · 持倉一改就作廢", () => {
  it("改了持倉或目標之後,畫面上的訂單與套用按鈕撤下", a => {
    let said = "";
    const c = page({ setVerdict(t, s) { said = t + s; }, marketLoadState: "ready" });
    vm.runInContext(cut("function dropPlan(", "function setPrem("), c);
    c.$("sugBox").innerHTML = "<button id='btnApply'>套用</button>";
    c.dropPlan();
    a.strictEqual(c.$("sugBox").innerHTML, "");
    a.match(said, /重新/);
  });
  it("沒有訂單時改設定,不打擾結論", a => {
    let said = "";
    const c = page({ setVerdict(t) { said = t; }, marketLoadState: "ready" });
    vm.runInContext(cut("function dropPlan(", "function setPrem("), c);
    c.dropPlan();
    a.strictEqual(said, "");
  });
  it("自動分配只列清單,按下套用之前不寫入持倉", async a => {
    let applied = 0;
    const inst = [{ id: "A", tgt: 0.5, src: "tw" }];
    const c = page({ readUI() {}, INV: () => 0.5, LIVE: () => inst, INST: inst, Q: { sig: { risk_flag: false, asof: { spx: "2026-12-21" }, spx: { last: 7000, sma12m: 6500 }, vix: { last: 15 } }, px: { A: 10 }, fx: 32 }, S: { units: {}, cost: {} },
      engCtx: () => ({ inst, units: {}, prices: { A: 10 }, fx: 32, cashTWD: 100000, cashUSD: 0 }), fetchAll: async () => {}, sigBad: EG.validateSignal, capNow: () => ({ v: 100000 }), pxTWD: () => 10, go() {}, setVerdict() {}, applyPlan: async () => { applied++; } });
    vm.runInContext(cut("const orderRow=", "function orderText(o){") + cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c);
    await c.$("btnAuto").onclick();
    a.strictEqual(applied, 0);
    a.strictEqual(Object.keys(c.S.units).length, 0);
    a.ok(/btnApply/.test(c.$("sugBox").innerHTML), "要有成交後才按的套用按鈕");
    await c.$("btnApply").onclick();
    a.strictEqual(applied, 1);
  });
});

describe("機器人 · 資料來源已經沒有這一檔", () => {
  const day = (d, n) => { const t = new Date(Date.parse(d) + n * 864e5); return t.toISOString().slice(0, 10); };
  const line = p => Array.from({ length: 200 }, (_, i) => [day("2026-01-01", i), p]);
  const raw = () => ({ px: { "00631L": line(20), "0050": line(100) }, spx: line(100), vix: line(15), brent: line(70), inr: line(85), fx: line(32) });
  const make = () => R.create({ capital: 1000000, cfg: R.defaults(), on: "2026-06-01", pool: [{ id: "0050", name: "" }, { id: "GONE", name: "" }] });
  it("還在水池裡就停下並指名;移出後可以繼續,不會永遠卡住", a => {
    const m = Object.assign(raw(), { gone: { GONE: 1 } });
    const r1 = R.advance(make(), m);
    a.strictEqual(r1.ran.length, 0); a.match(r1.error, /GONE/);
    const r2 = R.advance(R.removePool(make(), "GONE", "2026-06-20"), m);
    a.strictEqual(r2.error, null); a.ok(r2.ran.length > 5);
    a.strictEqual(R.audit(r2.state), null);
  });
  it("只是這次連線失敗(來源沒有說不存在):移出後仍然不推進", a => {
    const r = R.advance(R.removePool(make(), "GONE", "2026-06-20"), raw());
    a.strictEqual(r.ran.length, 0); a.match(r.error, /GONE/);
  });
});

/* ── 獨立複查找到的(2026-12-22)── */
describe("複查 · 多分頁與換日", () => {
  const src = () => cut("/* 儲存格式的預設欄位", "let S;") + cut("let savedText=", "const log=function");
  const two = other => {
    let store = JSON.stringify({ units: { A: 1 }, inst: [{ id: "A" }], log: [] }), gone = 0, forms = 0;
    const S = JSON.parse(store);
    const c = page({ S, INST: S.inst, DEFAULT_INST: [{ id: "D", tgt: 1 }], localStorage: { getItem: () => store, setItem(k, v) { store = v; } },
      initUI() { forms++; c.S.log.slice(0); Object.keys(c.S.prem); }, renderLog() {}, render() {}, dropPlan() { gone++; } });
    vm.runInContext(src(), c); c.normalize(c.S);
    store = JSON.stringify(other); c.syncTabs();
    return { c, gone, forms };
  };
  it("另一個分頁匯入了缺欄位的合法備份:補齊預設值,不丟例外", a => {
    const r = two({ units: { A: 9 }, inst: [{ id: "A" }] });
    a.strictEqual(r.c.S.units.A, 9); a.ok(Array.isArray(r.c.S.log)); a.ok(r.c.S.worker);
  });
  it("備份沒有標的清單時也要換成最新的,不可留著舊持倉", a => {
    const r = two({ units: { A: 9 } });
    a.strictEqual(r.c.S.units.A, 9); a.strictEqual(r.c.INST[0].id, "D");
  });
  it("另一個分頁只多了一行紀錄:不撤訂單、不重建表單", a => {
    const r = two({ units: { A: 1 }, inst: [{ id: "A" }], log: ["x"] });
    a.strictEqual(r.gone, 0); a.strictEqual(r.forms, 0); a.strictEqual(r.c.S.log[0], "x", "紀錄要跟上,否則下次存檔會洗掉它");
  });
  it("另一個分頁重設了最高點或分層變了:舊訂單的現金目標已經失效,要撤掉", a => {
    a.strictEqual(two({ units: { A: 1 }, inst: [{ id: "A" }], peak: 0, tierTc: 0.05 }).gone, 1);
    a.strictEqual(two({ units: { A: 1 }, inst: [{ id: "A" }], peak: -1 }).gone, 1, "最高點變低就是重設過");
  });
  it("換日回來:先撤掉昨天的報價與訂單,再重新開始", a => {
    let started = 0, gone = 0, h;
    const c = page({ Q: { px: { A: 1 } }, marketLoadState: "ready", syncTabs() {}, dropPlan() { gone++; }, fetchAll: {}, start() { started++; },
      document: { hidden: false, addEventListener(n, f) { h = f; } } });
    c.start.day = "2026-12-01";
    vm.runInContext(html.slice(html.lastIndexOf('document.addEventListener("visibilitychange"'), html.indexOf("</script></body>")), c);
    h();
    a.strictEqual(started, 1); a.strictEqual(gone, 1); a.strictEqual(Object.keys(c.Q.px).length, 0);
  });
});

describe("複查 · 自動分配與輸入", () => {
  it("市場資料過期時,自動分配和月檢一樣要擋下", async a => {
    const inst = [{ id: "A", tgt: 0.5, src: "tw" }], sig = { risk_flag: false, asof: { spx: "2026-12-10" }, spx: { last: 7000, sma12m: 6500, below: false },
      vix: { last: 15, threshold: 32, above: false }, tripwire: { brent: 70, usdinr: 85, armed: false } };
    const c = page({ readUI() {}, INV: () => 0.5, LIVE: () => inst, INST: inst, Q: { sig, px: { A: 10 }, fx: 32 }, S: { units: {}, cost: {} }, fetchAll: async () => {}, sigBad: EG.validateSignal,
      engCtx: () => ({ inst, units: {}, prices: { A: 10 }, fx: 32, cashTWD: 1e6, cashUSD: 0 }), capNow: () => ({ v: 1000000 }), pxTWD: () => 10, go() {}, setVerdict() {} });
    vm.runInContext(cut("const orderRow=", "function orderText(o){") + cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c);
    await c.$("btnAuto").onclick();
    a.ok(!/btnApply/.test(c.$("sugBox").innerHTML)); a.match(c.$("sugBox").innerHTML, /sug block/);
  });
  it("現金填負數不可存成負值", a => {
    const c = page({ S: { units: {} }, save() {}, document: { querySelectorAll: () => [] } });
    vm.runInContext(cut("function readUI(){", "async function j(p)"), c);
    c.$("cfgW").value = "x"; c.$("cashTWD").value = "-5"; c.$("cashUSD").value = "-3"; c.readUI();
    a.strictEqual(c.S.cashTWD, 0); a.strictEqual(c.S.cashUSD, 0);
  });
});

describe("複查 · 機器人", () => {
  const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const cal = (n, f) => Array.from({ length: n }, (_, i) => [day("2026-01-01", i), f(i, day("2026-01-01", i))]);
  const base = (n, px) => ({ px: Object.assign({ "00631L": cal(n, () => 20) }, px), spx: Array.from({ length: n + 400 }, (_, i) => [day("2026-01-01", i - 400), 100]), vix: cal(n, () => 15), brent: cal(n, () => 70), inr: cal(n, () => 85), fx: cal(n, () => 32) });
  const make = (on, ids) => R.create({ capital: 1000000, cfg: R.defaults(), on, pool: ids.map(id => ({ id, name: "" })) });

  it("持有中的標的來源消失:說明要重置,不可叫人移出水池(移出也沒有價格可賣)", a => {
    const up = i => 50 + i * 0.1;
    let s = R.advance(make("2026-06-01", ["0050"]), base(170, { "0050": cal(170, up) })).state;
    a.ok(s.units["0050"] > 0);
    s = R.removePool(s, "0050", day("2026-01-01", 169));
    const r = R.advance(s, Object.assign(base(175, {}), { gone: { "0050": 1 } }));
    a.match(r.error, /重置/); a.ok(!/移出水池就會繼續/.test(r.error));
  });
  it("已排定、還沒成交時遇到分割:股數跟著換算,清倉要真的清完", a => {
    const n = 170, up = i => 50 + i * 0.1;
    /* 移除會產生整筆賣單;這裡直接放一張依分割前股數算的賣單 */
    let s = R.advance(make("2026-06-01", ["0050"]), base(n, { "0050": cal(n, up) })).state;
    const q = s.units["0050"], T = s.last;
    s.pend = { d: T, orders: [{ id: "0050", side: "sell", q, p: s.last_px["0050"], why: "每月汰弱留強:測試,換掉" }] };
    const after = R.advance(s, base(n + 1, { "0050": cal(n + 1, i => up(i) / 5) })).state;
    a.strictEqual(after.trades[after.trades.length - 1].q, q * 5); a.ok(!after.units["0050"]); a.strictEqual(R.audit(after), null);
  });
  it("決定時的價格跟著訂單存下來", a => {
    const up = i => 50 + i * 0.1, s = R.advance(make("2026-06-01", ["0050"]), base(153, { "0050": cal(153, up) })).state;
    a.ok(s.pend && s.pend.orders[0].p > 0);
  });
  it("防守期月初要賣的落選標的,隔天缺價順延之後仍然要賣", a => {
    /* A 先強後弱、B 先弱後強;7/1 換股時 A 落選,7/2 沒有 A 的價格 */
    const n = 200, cut2 = "2026-06-20", A = (i, d) => d < cut2 ? 50 + i * 0.2 : 60 - (i - 170) * 0.4, m = base(n, { "0050": cal(n, A), "0056": cal(n, (i) => 30 + i * 0.05) });
    const risk = d => d >= "2026-06-25";
    m.spx = Array.from({ length: 500 }, (_, i) => { const d = day("2025-03-01", i); return [d, risk(d) ? 80 : 100]; }).filter(r => r[0] <= m.px["00631L"][n - 1][0]);
    const cfg = R.defaults(); cfg.balancedMax = 1; cfg.minScore = 0; cfg.riskCash = 0.2;
    const go = miss => { const x = Object.assign({}, m, { px: Object.assign({}, m.px, { "0050": m.px["0050"].filter(r => r[0] !== miss) }) });
      return R.advance(R.create({ capital: 1000000, cfg, on: "2026-06-01", pool: [{ id: "0050", name: "" }, { id: "0056", name: "" }] }), x).state; };
    const ok = go(null), late = go("2026-07-02");
    a.ok(ok.trades.some(t => t.side === "sell" && t.d === "2026-07-02"), "對照組:沒缺價時 7/2 賣出 " + JSON.stringify(ok.trades.map(t => [t.d, t.id, t.side])));
    a.ok(!late.units["0050"], "缺價順延之後也要賣掉");
  });
  it("存檔缺了必要欄位要隔離,不可讓頁面打不開", a => {
    ["trip", "susp", "last_px", "refs", "startOn", "peak", "mdd"].forEach(k => {
      const s = make("2026-06-01", ["0050"]); a.strictEqual(R.validateState(JSON.parse(JSON.stringify(s))), null);
      delete s[k]; a.ok(R.validateState(s), "缺 " + k + " 應該擋下");
    });
  });
  it("對照線在第二天就遇到還沒還原的分割:等還原後才起算,不會放大五倍", a => {
    const on = "2026-06-01", px = (d, fixed) => fixed ? 4 : d <= on ? 20 : 4;
    const run = (s, n, fixed) => { const m = base(n, {}); m.px["00631L"] = cal(n, (i, d) => px(d, fixed)); return R.advance(s, m).state; };
    let s = run(make(on, []), 156, false); s = run(s, 160, true);
    const b = s.days[s.days.length - 1].b;
    a.ok(b > 900000 && b < 1100000, "對照線 " + b);
  });
  it("對照線第二天的報價是錯的、之後更正:不拿錯的價格起算", a => {
    const on = "2026-06-01", next = day(on, 1);
    const run = (s, n, bad) => { const m = base(n, {}); m.px["00631L"] = cal(n, (i, d) => bad && d >= next ? 4 : 20); return R.advance(s, m).state; };
    const s = run(run(make(on, []), 156, true), 160, false);
    const b = s.days[s.days.length - 1].b;
    a.ok(b > 900000 && b < 1100000, "對照線 " + b);
  });
});

describe("複審 · 機器人", () => {
  const Z = require("./data/robot-prices.json").series, px = {};
  for (const k in Z) { const id = k.replace(".TW", ""); if (R.codeOk(id)) px[id] = Z[k]; }
  const raw = { px, spx: Z["^GSPC"], vix: Z["^VIX"], brent: Z["BZ=F"], inr: Z["USDINR=X"], fx: Z["TWD=X"] };
  const run = on => R.advance(R.create({ capital: 1000000, cfg: R.defaults(), on, pool: Object.keys(px).map(id => ({ id, name: "" })) }), raw).state;

  it("週末啟用:從下一個交易日開始,不用啟用前就公開的收盤價成交", a => {
    const s = run("2026-06-07"), mon = run("2026-06-08");            // 週日與隔天週一
    a.strictEqual(s.days[0].d, "2026-06-08");
    a.deepStrictEqual(s.trades, mon.trades, "週日啟用等於週一啟用");
  });
  it("平日啟用不變:從當天開始", a => a.strictEqual(run("2026-06-04").days[0].d, "2026-06-04"));
  it("存檔的待執行清單是空的,要當成損壞", a => {
    const s = run("2026-06-04"); s.pend = { d: "2026-06-04", orders: [] };
    a.ok(R.validateState(s));
  });
  it("第一次抓價就失敗:水池列表仍然要看得到", a => {
    a.match(html, /if\(q\.length\)order=q/);
    a.strictEqual(R.poolStatus(R.create({ capital: 1000000, cfg: R.defaults(), on: "2026-06-04", pool: [{ id: "0050", name: "" }] }), { px: {} }).length, 0);
  });
});
