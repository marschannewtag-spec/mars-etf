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
  const saveSrc = () => cut("let savedText=", "const log=function");
  it("容量滿時說清楚沒存到,而且不丟例外", a => {
    const c = page({ S: { units: { A: 1 } }, localStorage: { getItem: () => null, setItem() { throw new Error("QuotaExceededError"); } } });
    vm.runInContext(saveSrc() + ";globalThis.save=save", c);
    a.strictEqual(c.save(), false);
    a.strictEqual(c.$("saveWarn").hidden, false);
  });
  it("另一個分頁改過持倉:讀進最新的,不拿舊資料蓋回去,也不留舊訂單", a => {
    let store = JSON.stringify({ units: { A: 1 }, inst: [{ id: "A" }] }), wrote = 0, gone = 0;
    const S = JSON.parse(store);
    const c = page({ S, INST: S.inst, localStorage: { getItem: () => store, setItem(k, v) { wrote++; store = v; } }, initUI() {}, render() {}, dropPlan() { gone++; } });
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
    const c = page({ readUI() {}, INV: () => 0.5, LIVE: () => inst, INST: inst, Q: { sig: { risk_flag: false }, px: { A: 10 }, fx: 32 }, S: { units: {}, cost: {} },
      fetchAll: async () => {}, sigBad: () => null, capNow: () => ({ v: 100000 }), pxTWD: () => 10, go() {}, setVerdict() {}, applyPlan: async () => { applied++; } });
    vm.runInContext(cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c);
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
