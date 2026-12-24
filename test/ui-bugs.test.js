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
    const c = page({ fresh: {}, Q: {}, marketLoadState: "idle", LIVE: () => [{ id: "T" }], fetchHb: async () => null, fetchPx: async () => { n++; await wait(); return 5; },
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
    const c = page({ oldData: () => false, LIVE: () => [{ id: "A" }], Q: { px: { A: null }, fx: null }, INST: [{ id: "A" }], S: { units: {} }, PARSED: null, PZERO: null,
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
    const c = page({ syncTabs() {}, readUI() {}, INV: () => 0.5, LIVE: () => inst, INST: inst, Q: { sig: { risk_flag: false, asof: { spx: "2026-12-21" }, spx: { last: 7000, sma12m: 6500 }, vix: { last: 15 } }, px: { A: 10 }, fx: 32 }, S: { units: {}, cost: {} },
      engCtx: () => ({ inst, units: {}, prices: { A: 10 }, fx: 32, cashTWD: 100000, cashUSD: 0 }), fetchAll: async () => {}, sigBad: EG.validateSignal, capNow: () => ({ v: 100000 }), totals: () => ({ V: 100000, cash: 100000 }), marketLoadState: "ready", applyBtn: cut('const applyBtn="', '";').slice(16), pxTWD: () => 10, go() {}, setVerdict() {}, applyPlan: async () => { applied++; } });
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
    const c = page({ syncTabs() {}, readUI() {}, INV: () => 0.5, LIVE: () => inst, INST: inst, Q: { sig, px: { A: 10 }, fx: 32 }, S: { units: {}, cost: {} }, fetchAll: async () => {}, sigBad: EG.validateSignal,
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

/* ── 最後把關第一輪找到的(2026-12-23)── */
describe("把關 · 真實持倉", () => {
  const sig = x => Object.assign({ risk_flag: false, asof: { spx: "2026-12-21" }, spx: { last: 7400, sma12m: 7000, below: false }, vix: { last: 15, above: false } }, x);
  const ctx = { inst: [{ id: "A", tgt: 0.8 }], units: { A: 1 }, prices: { A: 10 }, fx: 32 };
  it("燈號說正常、指標卻說風險(或相反):不給建議", a => {
    a.deepStrictEqual(EG.gateReasons(ctx, sig(), "2026-12-22"), []);
    a.match(EG.gateReasons(ctx, sig({ vix: { last: 48 } }), "2026-12-22").join(), /不一致/);
    a.match(EG.gateReasons(ctx, sig({ risk_flag: true }), "2026-12-22").join(), /不一致/);
    a.match(EG.gateReasons(ctx, sig({ risk_flag: "false" }), "2026-12-22").join(), /風險旗標/);
  });
  it("帶日期的報價太舊就當缺價;民國日期也要看得懂", a => {
    a.strictEqual(EG.freshPrice(["115/12/22", 24.16], "2026-12-22"), 24.16);
    a.strictEqual(EG.freshPrice(["2026-12-20", "33.1"], "2026-12-22"), 33.1);
    [["115/12/01", 40], ["2026-12-01", 30.5], [null, 40], ["2026-12-22", 0], ["壞掉", 40], null, undefined].forEach(x =>
      a.strictEqual(EG.freshPrice(x, "2026-12-22"), null, JSON.stringify(x)));
  });
  it("盤中價拿不到時,過期的月資料與匯率都不可以拿來算訂單", async a => {
    const c = page({ j: async p => p.startsWith("/tw") ? { realtime: { price: null }, month_daily: [["115/12/01", 40]] } : {}, fin: x => typeof x === "number" && x > 0, sanad: x => x > 0 ? x : null });
    vm.runInContext(cut("async function fetchPx(i){", "/* 扳機遲滯要知道"), c);
    a.strictEqual(await c.fetchPx({ id: "A", src: "tw" }), null);
    a.ok(!/d\.last&&d\.last\[1\]/.test(html), "匯率要走同一個日期檢查");
  });
  it("壞掉的標的清單、紀錄、溢價、來源網址:匯入就拒絕", a => {
    const bad = o => a.ok(EG.validateImport(o), JSON.stringify(o));
    bad({ inst: [{ id: "A", tgt: -0.3 }] }); bad({ inst: [null, { id: "A", tgt: 0.5 }] }); bad({ inst: "x" }); bad({ inst: [{ id: 5, tgt: 0.5 }] });
    bad({ inst: [{ id: "A", tgt: 0.5, src: "hk" }] }); bad({ log: "broken" }); bad({ log: [1] }); bad({ prem: { A: "x" } }); bad({ prem: [] }); bad({ worker: "javascript:1" });
    a.strictEqual(EG.validateImport({ inst: [{ id: "A", tgt: 0.5, src: "tw", name: "甲" }, { id: "", name: "", tgt: 0 }], log: ["x"], prem: { A: -0.5, B: null }, worker: "https://a.example" }), null);
  });
  it("已經存進瀏覽器的壞資料也不可以讓整頁打不開", a => {
    const c = page({ DEFAULT_INST: [{ id: "D", tgt: 1 }] });
    vm.runInContext(cut("/* 儲存格式的預設欄位", "let S;"), c);
    const o = c.normalize({ inst: [null, { id: "A", tgt: 0.5 }], log: "broken", prem: [], units: "x" });
    a.strictEqual(o.inst.length, 1); a.ok(Array.isArray(o.log)); a.strictEqual(Object.keys(o.prem).length + Object.keys(o.units).length, 0);
  });
  it("別的分頁剛存檔、通知還沒到:按任何按鈕都先跟上,不拿舊表單蓋回去", a => {
    [["async function runCheck(){", '$("btnCheck").onclick=runCheck'], ['$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'], ['$("btnAdd").onclick=async function(){', "const today="]].forEach(x => {
      const s = cut(x[0], x[1]); a.ok(s.indexOf("syncTabs()") > 0 && s.indexOf("syncTabs()") < s.indexOf("readUI()"), x[0]);
    });
    const c = page({ syncTabs: () => true, S: { units: { A: 1 }, cost: {}, cashUSD: 0 }, Q: { fx: 32 }, save() { throw Error("不可寫入"); } });
    vm.runInContext(cut("async function applyPlan(plan,tag){", "async function runCheck(){"), c);
    return c.applyPlan({ units: { A: 9 }, cash: 1 }, "t").then(() => a.strictEqual(c.S.units.A, 1));
  });
  it("寬表格只在自己的框裡捲動,不撐開整頁", a => { a.match(html, /\.stack>\*,\.sec-row>\*\{min-width:0\}/); a.match(html, /\.prevBox\{overflow-x:auto\}/); });
  it("旗標不是是非值就是無效訊號", a => a.match(EG.validateSignal(sig({ risk_flag: "false" })), /是非值/));
  it("自動分配算出負股數時不顯示訂單,也沒有套用按鈕", async a => {
    const inst = [{ id: "A", tgt: -0.3, src: "tw" }, { id: "B", tgt: 0.8, src: "tw" }], prices = { A: 10, B: 10 };
    const c = page({ syncTabs() {}, readUI() {}, INV: () => 0.5, LIVE: () => inst, INST: inst, Q: { sig: sig(), px: prices, fx: 32 }, S: { units: { A: 100 }, cost: {} },
      engCtx: () => ({ inst, units: { A: 100 }, prices, fx: 32, cashTWD: 99000, cashUSD: 0 }), fetchAll: async () => {}, sigBad: EG.validateSignal, capNow: () => ({ v: 100000 }),
      totals: () => ({ V: 100000, cash: 99000 }), pxTWD: () => 10, go() {}, setVerdict() {}, applyPlan() {} });
    vm.runInContext(cut("const orderRow=", "function orderText(o){") + cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c);
    await c.$("btnAuto").onclick();
    a.match(c.$("sugBox").innerHTML, /股數為負/); a.ok(!/btnApply/.test(c.$("sugBox").innerHTML));
  });
});

describe("把關 · 機器人", () => {
  const day = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const cal = (n, f) => Array.from({ length: n }, (_, i) => [day("2026-01-01", i), f(i, day("2026-01-01", i))]);
  const base = (n, px) => ({ px: Object.assign({ "00631L": cal(n, () => 20) }, px), spx: Array.from({ length: n + 400 }, (_, i) => [day("2026-01-01", i - 400), 100]), vix: cal(n, () => 15), brent: cal(n, () => 70), inr: cal(n, () => 85), fx: cal(n, () => 32) });
  const make = (on, ids, cfg) => R.create({ capital: 1000000, cfg: Object.assign(R.defaults(), cfg), on, pool: ids.map(id => ({ id, name: "" })) });
  const up = (n, k) => cal(n, i => +(50 * Math.pow(k, i)).toFixed(4));

  it("要賣的那檔被暫停:買單一起順延,而且不把現金水位買空", a => {
    /* 七月換股:0050 落選(六月起轉弱)、0052 入選;成交日 0050 出現未還原的分割 */
    const n = 200, fall = cal(n, (i, d) => d < "2026-06-05" ? 50 * Math.pow(1.004, i) : d < "2026-07-02" ? 50 * Math.pow(1.004, 155) * Math.pow(0.985, i - 155) : 8);
    const late = cal(n, (i, d) => d < "2026-06-05" ? 50 : 50 * Math.pow(1.02, i - 155));
    const s = R.advance(make("2026-06-01", ["0050", "0051", "0053", "0056", "0052"]), base(n, { "0050": fall, "0051": up(n, 1.002), "0053": up(n, 1.002), "0056": up(n, 1.002), "0052": late })).state;
    a.ok(s.units["0050"] && s.susp["0050"], "0050 要還在而且暫停中 " + JSON.stringify([s.units, s.susp]));
    const july = s.days.filter(d => d.d >= "2026-07-01" && d.e);
    july.forEach(d => a.ok(d.c / d.e > 0.1, d.d + " 現金只剩 " + (d.c / d.e * 100).toFixed(1) + "%"));
  });
  it("美元匯率單日跳到十分之一是資料錯誤:不可以用它估值或交易", a => {
    const n = 200, m = base(n, { QLD: up(n, 1.002) }), good = R.advance(make("2026-06-01", ["QLD"]), base(n, { QLD: up(n, 1.002) })).state;
    [3.2, 320].forEach(bad => {
      m.fx = cal(n, (i, d) => d === "2026-06-20" ? bad : 32);
      const s = R.advance(make("2026-06-01", ["QLD"]), m).state;
      a.ok(Math.abs(s.mdd - good.mdd) < 0.01, "最大跌幅 " + s.mdd);
      a.ok(s.days.every(d => d.e == null || (d.e > 900000 && d.e < 1500000)), "總資產被假匯率放大或縮小");
    });
  });
  it("最小交易比例設 0:扳機賣掉 00653L 之後,不會天天交易", a => {
    const n = 200, m = base(n, { "00653L": up(n, 1.004), "0050": cal(n, i => 50 * Math.pow(1.002, i) * (1 + (i % 2) * 0.01)) });
    m.brent = cal(n, (i, d) => d < "2026-06-10" ? 70 : 95); m.inr = cal(n, () => 97);
    const s = R.advance(make("2026-06-01", ["00653L", "0050"], { minTrade: 0 }), m).state;
    a.ok(!s.units["00653L"]);
    const days = R.tradeDays(s).filter(g => g.d > "2026-06-13" && g.d < "2026-07-01").length;
    a.strictEqual(days, 0, "六月中之後還交易了 " + days + " 天");
  });
  it("反分割後不足一股:股數清掉換成現金,不留 0 股的幽靈持倉", a => {
    const n = 175, one = f => base(n, { "0050": cal(n, i => 45000 * Math.pow(1.001, i) * f) });
    let s = R.advance(make("2026-06-01", ["0050"], { maxWeight: 0.3 }), Object.assign(one(1))).state;
    a.ok(s.units["0050"] > 0 && s.units["0050"] < 10, "股數 " + s.units["0050"]);
    const m = base(n + 1, { "0050": cal(n + 1, i => 45000 * Math.pow(1.001, i) * 10) });
    s = R.advance(s, m).state;
    a.ok(!("0050" in s.units) || s.units["0050"] > 0, JSON.stringify(s.units)); a.strictEqual(s.halt, null); a.strictEqual(R.validateState(s), null);
  });
  it("備份的名單、日期、設定歷程、停止原因有任何一個壞掉都拒絕", a => {
    const n = 175, s0 = R.advance(make("2026-06-01", ["0050"]), base(n, { "0050": up(n, 1.002) })).state;
    a.strictEqual(R.validateState(s0), null);
    [s => { s.picks = "bad"; }, s => { s.halt = true; }, s => { s.halt = {}; }, s => { s.last = 12345; }, s => { s.startOn = "x"; }, s => { s.cfgs.unshift({ on: "2026-01-01", cfg: null }); },
      s => { s.days = [null]; }, s => { s.trades[0].why = 5; }].forEach((f, i) => {
      const s = JSON.parse(JSON.stringify(s0)); f(s); a.ok(R.readBackup(R.backup(s)).error, "第 " + i + " 種沒有擋下");
    });
  });
  it("上櫃 ETF 在 .TW 找不到時,改查 .TWO", a => a.match(cut("async function market(st){", "async function run(){"), /\.TWO/));
  it("頁面出錯時仍然留著還原備份的入口", a => a.match(html.slice(html.indexOf("機器人頁發生錯誤") - 200, html.indexOf("機器人頁發生錯誤")), /data-restore/));
});

/* ── 最後把關第三輪:以使用者的角度走一遍(2026-12-23)── */
describe("把關 · 使用者角度", () => {
  it("選錯別的 JSON 檔不可以清空持倉;寫入前要確認", a => {
    a.ok(EG.validateImport({ checkedAt: "x", riskFlag: false })); a.ok(EG.validateImport({ name: "x", icons: [] }));
    a.strictEqual(EG.validateImport({ units: { A: 1 } }), null); a.strictEqual(EG.validateImport({ cashTWD: 5 }), null);
    const imp = cut('$("impFile").onchange=function(){', '$("btnResetPeak").onclick');
    a.ok(imp.lastIndexOf("confirm(") > 0 && imp.lastIndexOf("confirm(") < imp.indexOf('localStorage.setItem("etf2x"'), "寫入前要問");
  });
  it("一鍵套用前要確認;按取消就完全不動", async a => {
    let asked = "";
    const c = page({ syncTabs: () => false, confirm: t => { asked = t; return false; }, S: { units: { A: 1 }, cost: {}, cashUSD: 0 }, Q: { fx: 32 }, save() { throw Error("不可寫入"); } });
    vm.runInContext(cut("async function applyPlan(plan,tag){", "async function runCheck(){"), c);
    await c.applyPlan({ units: { A: 9 }, cash: 1 }, "t");
    a.match(asked, /不會/); a.strictEqual(c.S.units.A, 1);
    a.match(html, /本工具不會代為下單/);
  });
  it("只有現金也要直接月檢", a => a.match(cut("async function start(){", "try{"), /cashTWD>0/));
  it("斷線時加碼試算與自動分配講白話", a => {
    a.match(cut('$("btnAdd").onclick=async function(){', "const today="), /連不上資料來源/);
    a.match(cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), /連不上資料來源/);
  });
  it("認得代碼但讀不出股數:不說成找不到代碼", async a => {
    const inst = [{ id: "A0", tgt: 0.5, src: "tw" }], c = page({ oldData: () => false, handleImage: {}, LIVE: () => inst, INST: inst, PARSED: null, PZERO: null, Q: { px: { A0: 50 }, fx: 32 }, EG: Object.assign({}, EG, { parseBrokerPaste: () => ({ rows: [{ id: "A0", units: null }], unknown: [] }) }) });
    vm.runInContext(cut("async function parsePaste(){", "/* ── 截圖 → 文字"), c);
    c.$("pasteBox").value = "A0 2,000"; await c.parsePaste();
    a.match(c.$("pasteOut").innerHTML, /讀不出股數/);
  });
  it("套用庫存後直接看到結果", a => a.match(cut("async function applyParsed(){", '$("btnExport").onclick'), /await runCheck\(\);\s*go\("today"\)/));
  const base = x => Object.assign(R.create({ capital: 1000000, cfg: R.defaults(), on: "2026-11-02", pool: [{ id: "0050", name: "" }] }), { last: "2026-12-02", picks: ["0050"] }, x);
  const tr = (side, why) => ({ n: 0, d: "2026-12-02", dec: "2026-12-01", id: "0050", side, q: 1, px: 1, fill: 1, gross: 1, fee: 0, tax: 0, cash: 1, why });
  it("月初只賣不買:不說買進入選的", a => {
    const b = R.brief(base({ risk: true, trades: [tr("sell", "每月汰弱留強:不在本月名單內,賣出")] }));
    a.ok(!/買進入選/.test(b.why), b.why); a.match(b.why, /沒有買進/);
  });
  it("沒交易又在防守期:不猜啟用時的狀態", a => a.ok(!/啟用時/.test(R.brief(base({ risk: true })).why)));
  it("有標的被暫停:結論卡要講,確認過就不再要求", a => {
    const x = { units: { "0050": 1 }, last_px: { "0050": 1 }, susp: { "0050": { d: "2026-12-01", jump: true, why: "單日 -45%" } } };
    a.match(R.brief(base(x)).next, /0050.*暫停/); a.strictEqual(R.allocation(base(x)).rows[0].acked, false);
    const ok = R.ackJump(base(x), "0050", "2026-12-01", "2026-12-02");
    a.ok(!/確認/.test(R.brief(ok).next)); a.strictEqual(R.allocation(ok).rows[0].acked, true);
  });
  it("移出水池但還沒賣:配置列標明", a => {
    const s = R.removePool(base({ units: { "0050": 1 }, last_px: { "0050": 1 } }), "0050", "2026-12-02");
    a.strictEqual(R.allocation(s).rows[0].out, true); a.match(R.brief(s).next, /移出水池/);
  });
});
