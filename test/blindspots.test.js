"use strict";
/* 第三輪(2026-12-23)找到的盲點。前半是「拿掉這行、其他測試仍全過」的保險,後半是修正的重現。 */
const { describe, it } = require("./harness.js");
const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
const vm = require("vm");
const E = require("../engine/engine.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8").replace(/\r\n/g, "\n");
const P = E.PARAMS, ROOT = path.join(__dirname, "..");

const TODAY = "2026-12-23";
const INST = [{ id: "A", tgt: 0.5, src: "tw" }, { id: "B", tgt: 0.3, src: "tw" }];
const sig = o => Object.assign({ asof: { spx: "2026-12-22" }, spx: { last: 7349, sma12m: 7311, below: false },
  vix: { last: 17, above: false }, risk_flag: false }, o);
const ctxOf = o => Object.assign({ inst: INST, units: { A: 5000, B: 3000 }, prices: { A: 100, B: 100 }, fx: 33, cashTWD: 2e5, cashUSD: 0, prem: {} }, o);

describe("盲點 · 拿掉就沒人發現的保險", () => {
  /* 下面三道守的是「引擎自己算錯」,所以要拿壞掉的計畫去餵 */
  const ctx = ctxOf(), st = { V: 1e6, cash: 2e5, risk: false };
  const plan = o => Object.assign({ kind: "rebalance", orders: [], units: { A: 5000, B: 3000 }, cash: 2e5, targetCash: P.BASE }, o);
  it("對照組:沒有問題的計畫要通過", a => a.deepStrictEqual(E.checkInvariants(plan(), ctx, st), []));
  it("現金憑空多出來要攔下", a => a.match(E.checkInvariants(plan({ cash: 2.5e5 }), ctx, st).join(), /現金不守恆/));
  it("沒有訂單、持股卻變了要攔下", a =>
    a.match(E.checkInvariants(plan({ units: { A: 6000, B: 3000 }, cash: 1e5 }), ctx, st).join(), /無訂單卻變動持股:A/));
  it("目標現金超出階梯範圍要攔下", a => {
    a.match(E.checkInvariants(plan({ targetCash: 0.9 }), ctx, st).join(), /超出/);
    a.match(E.checkInvariants(plan({ targetCash: 0.01 }), ctx, st).join(), /超出/);
  });
  it("風險期一次賣超過一半要攔下", a => {
    const p = { kind: "trim", units: { A: 1000, B: 600 }, cash: 8.4e5, targetCash: P.DEF,
      orders: [{ id: "A", side: "sell", shares: 4000, amount: 4e5 }, { id: "B", side: "sell", shares: 2400, amount: 2.4e5 }] };
    a.match(E.checkInvariants(p, ctx, { V: 1e6, cash: 2e5, risk: true }).join(), /單次減碼/);
  });
  it("燈號:資料剛好 STALE 天還可信,多一天就不可信", a => {
    const day = n => new Date(Date.parse("2026-12-22") + n * 864e5).toISOString().slice(0, 10);
    a.strictEqual(E.signalDoubt(sig(), day(P.STALE)), "");
    a.match(E.signalDoubt(sig(), day(P.STALE + 1)), /過期/);
  });

  it("VIX 停在上個月:不可當成現在沒有恐慌", a => {
    const s = d => sig({ asof: { spx: "2026-12-22", vix: d } }), why = d => E.gateReasons(ctx, s(d), TODAY).join();
    a.match(why("2026-11-20"), /市場資料過期 33 天\(最新只到 2026-11-20\)/);
    a.match(E.signalDoubt(s("2026-11-20"), TODAY), /過期/, "燈號也不可顯示成正常期");
    a.match(why("壞掉的日期"), /無法判斷是否過期/);
    a.strictEqual(why("2026-12-23"), "", "VIX 比 S&P 500 新是盤中的常態");
    a.strictEqual(why(undefined), "", "來源沒給 VIX 日期時照舊");
    const r = require("../monitor/check.js").evaluate({ riskFlag: false, tripwireArmed: false }, { ok: true, at: "x", fx: 33, signal: s("2026-11-20") }, TODAY);
    a.deepStrictEqual(r.alerts.map(x => x.level), ["stale"], "監控也要通知");
    a.match(r.alerts[0].detail, /2026-11-20/);
  });

  /* 真的把監控程式跑起來。Worker 指到沒人聽的本機埠,不連外網 */
  const monitor = (heartbeat, env) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "mars-monitor-"));
    try {
      ["engine", "monitor"].forEach(n => fs.mkdirSync(path.join(d, n)));
      ["engine/engine.js", "monitor/check.js"].forEach(f => fs.copyFileSync(path.join(ROOT, f), path.join(d, f)));
      const hb = path.join(d, "monitor/heartbeat.json"), res = path.join(d, "monitor/result.json");
      fs.writeFileSync(hb, heartbeat);
      const r = spawnSync(process.execPath, [path.join(d, "monitor/check.js")],
        { encoding: "utf8", env: Object.assign({}, process.env, { ETF_WORKER: "http://127.0.0.1:9", ETF_RETRY_MS: "1" }, env) });
      return { code: r.status, err: r.stderr, hb: fs.readFileSync(hb, "utf8"), res: fs.existsSync(res) ? JSON.parse(fs.readFileSync(res, "utf8")) : null };
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  };
  it("心跳檔損毀時大聲失敗,不當成第一次執行,也不蓋掉壞檔", a => {
    const r = monitor("{壞掉", {});
    a.notStrictEqual(r.code, 0); a.match(r.err, /心跳檔無法讀取/); a.strictEqual(r.hb, "{壞掉");
  });
  it("連不上時契約檢查也會失敗:同一件事只通知一次", a => {
    const prev = JSON.stringify({ riskFlag: false, tripwireArmed: false });
    a.deepStrictEqual(monitor(prev, { CONTRACT_FAILED: "1" }).res.alerts.map(x => x.level), ["down"]);
  });
  it("監控跑完,已恢復的狀態要寫進關閉清單", a => {
    const closes = env => monitor(JSON.stringify({ riskFlag: false }), env).res.closes.map(x => x.title);
    a.deepStrictEqual(closes({ CONTRACT_FAILED: "0" }), ["上游資料契約檢查失敗", "引擎測試失敗,監控暫停"]);
    a.ok(!closes({ CONTRACT_FAILED: "1" }).includes("上游資料契約檢查失敗"));
  });
});

/* 從 index.html 取出真正上線的程式來執行。節點只做到測試用得到的程度 */
function cut(from, to) {
  const a = html.indexOf(from), b = html.indexOf(to, a + 1);
  if (a < 0 || b < 0) throw new Error("index.html 找不到片段:" + (a < 0 ? from : to));
  return html.slice(a, b);
}
function el(o) {
  return Object.assign({ textContent: "", innerHTML: "", value: "", className: "", disabled: false, hidden: false, style: {}, dataset: {}, on: {},
    addEventListener(t, f) { this.on[t] = f; }, querySelectorAll: () => [], replaceChildren() { this.innerHTML = ""; }, append() {},
    insertAdjacentHTML(w, h) { this.innerHTML += h; } }, o);
}
function page(extra) {
  const nodes = {}, said = [], $ = id => nodes[id] || (nodes[id] = el());
  return vm.createContext(Object.assign({ $, nodes, EG: E, P, fin: E.isPos, todayTPE: () => TODAY, esc: String, fmt: String, said, logs: [],
    toast(m) { said.push(m); }, log() {}, setTimeout, clearTimeout, console, dropPlan() {}, render() {}, save: () => true, syncTabs() {}, setVerdict() {} }, extra));
}

describe("盲點 · 標的清單改壞時不給建議", () => {
  it("同一代碼兩列:持股會算兩次、訂單列兩次,要擋下", a => {
    const inst = [{ id: "A", tgt: 0.25, src: "tw" }, { id: " a", tgt: 0.25, src: "tw" }, INST[1]];
    a.match(E.gateReasons(ctxOf({ inst, prices: { A: 100, " a": 100, B: 100 } }), sig(), TODAY).join(), /標的代碼重複:A/);
  });
  it("改了代碼、舊持股還掛著:總值少一半卻不是下跌,要擋下並說出是哪一檔幾股", a => {
    const c = ctxOf({ inst: [{ id: "C", tgt: 0.5, src: "tw" }, INST[1]], prices: { C: 100, B: 100 } });
    a.match(E.gateReasons(c, sig(), TODAY).join(), /不在標的清單裡:A 5000 股/);
    c.units.A = 0;
    a.deepStrictEqual(E.gateReasons(c, sig(), TODAY), [], "改成 0 就放行");
  });
  it("看不到的舊持股要出現在手動校正裡", a => {
    const c = page({ LIVE: () => [INST[1]], INST: [INST[1]], S: { units: { A: 5000, B: 3000, Z: 0 } } });
    vm.runInContext(cut("function renderUnits(){", "/* 把相對權重換算"), c); c.renderUnits();
    a.match(c.nodes.unitBox.innerHTML, /data-u="A" type="number" value="5000"/);
    a.ok(!/data-u="Z"/.test(c.nodes.unitBox.innerHTML), "0 股的不必列");
  });
  const del = (ids, at, yes) => {
    const inst = ids.map(id => ({ id })), btn = el({ dataset: { del: String(at) } }), asked = [];
    const c = page({ INST: inst, S: { units: { A: 5000 }, cost: { A: 1 } }, renderUnits() {}, renderLog() {}, renderWeights() {},
      confirm(m) { asked.push(m); return yes; } });
    c.nodes.instBox = el({ querySelectorAll: q => q === "[data-del]" ? [btn] : [] });
    vm.runInContext(cut("function initUI(){", "function readUI(){"), c); c.initUI(); btn.onclick();
    return { inst, S: c.S, asked: asked[0] };
  };
  it("刪掉重複的那一列,持股要留著", a => {
    const r = del(["A", "A"], 1, true);
    a.strictEqual(r.inst.length, 1); a.strictEqual(r.S.units.A, 5000);
  });
  it("只差大小寫的重複列:刪哪一列,持股都留在剩下的那一列", a => {
    const x = del(["A", "a"], 0, true); a.strictEqual(x.S.units.a, 5000); a.strictEqual(x.S.units.A, undefined); a.strictEqual(x.S.cost.a, 1);
    const z = del(["A", "a", "A"], 0, true); a.strictEqual(z.S.units.A, 5000, "還有一列完全相同的");
    const y = del(["A", "a"], 1, true); a.strictEqual(y.S.units.A, 5000);
  });
  it("刪除有持股的標的:先講會刪掉幾股;取消就什麼都不動", a => {
    a.match(del(["A"], 0, false).asked, /5000 股/);
    a.strictEqual(del(["A"], 0, false).S.units.A, 5000);
    a.strictEqual(del(["A"], 0, true).S.units.A, undefined);
  });
});

describe("盲點 · 入出金與分割不是漲跌", () => {
  const base = ctxOf(), seen = E.snapshot(base, "2026-11-25");
  const since = o => E.sinceLast(seen, ctxOf(o));

  it("什麼都沒變,或只有市場漲跌:不問", a => {
    a.strictEqual(since({}).flow, 0); a.strictEqual(since({}).ask, false);
    const r = since({ prices: { A: 70, B: 88 }, fx: 31 });
    a.ok(Math.abs(r.flow) < 1e-6); a.strictEqual(r.ask, false); a.deepStrictEqual(r.jumps, []);
  });
  it("沒有快照(舊存檔)或快照壞掉:當作沒有,不擋也不問", a => {
    [undefined, null, {}, { d: "x" }, Object.assign({}, seen, { pt: { A: "1" } }), Object.assign({}, seen, { cashTWD: -1 }), Object.assign({}, seen, { units: [1] })]
      .forEach(s => a.strictEqual(E.sinceLast(s, base), null));
    a.deepStrictEqual(E.gateReasons(base, sig(), TODAY), []);
  });
  it("市場沒跌、轉走 45 萬:要先問;說是轉帳,回撤維持 0,不會叫人加碼", a => {
    const c = { units: { A: 2750, B: 1650 }, cashTWD: 1.1e5 }, r = since(c);
    a.strictEqual(r.flow, -4.5e5); a.strictEqual(r.ask, true);
    const peak = E.peakAfterFlow(1e6, r), adv = E.advanceTier(5.5e5, { peak, tierTc: P.BASE });
    a.strictEqual(peak, 5.5e5); a.strictEqual(adv.tierTc, P.BASE);
    a.ok(E.advanceTier(5.5e5, { peak: 1e6, tierTc: P.BASE }).tierTc < P.BASE, "對照:不平移的話會動用現金加碼");
  });
  it("真的跌 42% 之後轉進 60 萬:回撤不可被洗掉", a => {
    const r = since({ prices: { A: 50, B: 40 }, cashTWD: 8e5 }), V = r.V1;
    a.strictEqual(r.flow, 6e5);
    const before = r.V0 / 1e6 - 1, after = V / E.peakAfterFlow(1e6, r) - 1;
    a.ok(Math.abs(before - after) < 1e-12, before + " vs " + after);
  });
  it("照建議換股、照單成交:不問", a => {
    a.strictEqual(since({ units: { A: 4000, B: 4000 } }).ask, false);
    a.strictEqual(since({ units: { A: 4000, B: 4000 }, cashTWD: 1.95e5 }).ask, false, "手續費等級的差額不問");
  });
  it("買了股票卻忘了扣現金:要問", a => a.strictEqual(since({ units: { A: 6000, B: 3000 } }).ask, true));
  it("分割而股數沒改:擋下;改好股數並說出 1 拆 4 才放行,而且不會誤認成入金", a => {
    const px = { A: 25, B: 100 };
    a.deepStrictEqual(since({ prices: px }).jumps, [{ id: "A", from: 100, to: 25, moved: false, guess: 4 }]);
    a.match(E.gateReasons(ctxOf({ prices: px, seen }), sig(), TODAY).join(), /A 的價格和上次檢查\(2026-11-25\)差太多:100 → 25/);
    const fixed = { prices: px, units: { A: 20000, B: 3000 }, seen };
    const j = since(fixed).jumps[0]; a.strictEqual(j.guess, 4); fixed.seen = E.answerJump(seen, j, 4);
    a.deepStrictEqual(E.gateReasons(ctxOf(fixed), sig(), TODAY), []);
    const d = E.sinceLast(fixed.seen, ctxOf(fixed)); a.strictEqual(d.ask, false); a.strictEqual(d.flow, 0);
  });
  it("反分割(併股)同樣擋下;一般大跌四成不擋", a => {
    a.strictEqual(since({ prices: { A: 500, B: 100 } }).jumps.length, 1);
    a.strictEqual(since({ prices: { A: 60, B: 60 } }).jumps.length, 0);
  });
  it("刪掉有持股的標的:少掉的那塊要問", a => {
    const r = E.sinceLast(seen, ctxOf({ inst: [INST[1]], units: { B: 3000 } }));
    a.strictEqual(r.flow, -5e5); a.strictEqual(r.ask, true);
  });
  it("分割後只多買 10 股:股數不是整數倍,一樣要擋下", a => {
    const r = since({ prices: { A: 25, B: 100 }, units: { A: 5010, B: 3000 } });
    a.deepStrictEqual(r.jumps, [{ id: "A", from: 100, to: 25, moved: true, guess: 4 }]);
  });
  it("分割(1 拆 4)又賣掉一部分轉走:回答有分割之後,轉走的錢仍要問", a => {
    const now = { prices: { A: 25, B: 100 }, units: { A: 12500, B: 3000 } }, j = since(now).jumps[0];
    const s = E.answerJump(seen, j, j.guess), r = E.sinceLast(s, ctxOf(now));
    a.deepStrictEqual(r.jumps, []); a.strictEqual(r.flow, -187500); a.strictEqual(r.ask, true);
    a.strictEqual(seen.units.A, 5000, "原本的快照不可被改動");
  });
  it("沒有分割、真的腰斬又用帳戶現金加碼:回答之後不可生出假的轉帳", a => {
    const now = { prices: { A: 50, B: 100 }, units: { A: 6000, B: 3000 }, cashTWD: 1.5e5 }, j = since(now).jumps[0];
    a.strictEqual(E.sinceLast(E.answerJump(seen, j, 1), ctxOf(now)).flow, 0);
  });
  it("每月 1.6% 的提領:單次不到門檻,累計超過就要問,而且最高點補足全部", a => {
    let s = seen, cash = 2e5, asked = 0;
    for (let m = 0; m < 2; m++) {
      cash -= 16000; const r = E.sinceLast(s, ctxOf({ cashTWD: cash }));
      if (r.ask) { asked = m + 1; a.ok(Math.abs(E.peakAfterFlow(1e6, r) - r.V1) < 1e-6, "" + E.peakAfterFlow(1e6, r)); }
      s = E.snapshot(ctxOf({ cashTWD: cash }), TODAY, r.flow);
    }
    a.strictEqual(asked, 2);
  });
  it("分割當月又跌 15%:倍數照股數推成 4,不是 5;整張加減也一律要問", a => {
    const now = { prices: { A: 21.25, B: 100 }, units: { A: 20010, B: 3000 }, cashTWD: 2e5 - 212.5 }, j = since(now).jumps[0];
    a.strictEqual(j.guess, 4); a.ok(Math.abs(E.sinceLast(E.answerJump(seen, j, 4), ctxOf(now)).flow) < 1e-6);
    a.strictEqual(since({ prices: { A: 25, B: 100 }, units: { A: 15000, B: 3000 } }).jumps.length, 1, "分割後賣 5 張");
    a.strictEqual(since({ prices: { A: 50, B: 100 }, units: { A: 10000, B: 3000 } }).jumps.length, 1, "腰斬後買 5 張");
    a.strictEqual(since({ prices: { A: 200, B: 100 }, units: { A: 2500, B: 3000 } }).jumps[0].guess, 0.5, "兩股併一股");
  });
  it("手動改成 0 股之後再買回:舊成本不可加回來", a =>
    a.deepStrictEqual(E.costAfter({ A: 200000 }, { A: 0 }, { units: { A: 1000 } }, ctxOf()), { A: 100000 }));
  it("備註又提到代碼:不可把市值加進股數", a => {
    const p = t => E.parseBrokerPaste(t, [INST[0]], { A: 200 }, 33); const g = t => (p(t).rows || p(t))[0];
    const x = g("甲 1,000 現股 A 200,000 -4.76% 備註 A"); a.strictEqual(x.units, 1000); a.strictEqual(x.value, 200000); a.strictEqual(x.sure, false);
  });
  it("同一頁不可以一邊說最新收盤、一邊說過期", a =>
    a.ok(E.openDaysBehind(sig({ asof: { spx: "2026-12-22", vix: "2026-11-20" } }), TODAY) > 20));
  it("備份檔:帶快照的讀得進來,壞的快照整份拒絕,舊備份沒有這些欄位照樣可用", a => {
    const old = { units: { A: 1 }, peak: 5, cashTWD: 0 };
    a.strictEqual(E.validateImport(old), null);
    a.strictEqual(E.validateImport(Object.assign({ seen, backupOn: "2026-12-01" }, old)), null);
    a.match(E.validateImport(Object.assign({ seen: { d: "2026-12-01" } }, old)), /快照/);
    a.match(E.validateImport(Object.assign({ backupOn: "<b>" }, old)), /日期/);
  });

  /* 真正上線的月檢流程,從按下按鈕跑到出建議 */
  const month = (S, prices) => {
    S = JSON.parse(JSON.stringify(S)); const c = page({ S: Object.assign({ cost: {}, prem: {}, log: [], cashTWD: 2e5, cashUSD: 0, tierTc: P.BASE, peak: 1e6 }, S), INST, LIVE: () => INST, Q: {}, marketLoadState: "idle",
      readUI() {}, renderHealth() {}, initUI() {}, go() {}, confirm: () => true, save: () => true, renderLog() {}, asks: 0 });
    c.log = m => c.logs.push(m); c.setVerdict = (b, s) => { c.big = b; c.sub = s; };
    c.fetchAll = async () => { c.Q = { sig: sig(), px: prices || { A: 100, B: 100 }, fx: 33 }; c.marketLoadState = "ready"; };
    c.totals = () => E.totals(c.engCtx()); c.pxTWD = i => E.priceTWD(i, c.Q.px, c.Q.fx);
    c.render = mutate => { const t = c.totals(); if (mutate) Object.assign(c.S, E.advanceTier(t.V, c.S)); return E.computeState(c.engCtx(), { peak: c.S.peak, tierTc: c.S.tierTc, signal: c.Q.sig }); };
    vm.runInContext(cut("function engCtx(){", "/* 「總投入金額」原本") + cut("/* 引擎回傳結構化訂單", '$("btnCheck").onclick=runCheck'), c);
    return c;
  };
  it("月檢:轉走錢之後先問,不給訂單、不動最高點;回答轉帳之後結論是無動作", async a => {
    const c = month({ units: { A: 2750, B: 1650 }, cashTWD: 1.1e5, seen });
    await c.runCheck();
    a.strictEqual(c.big, "先確認一件事"); a.match(c.sub, /少了約 450000 元/); a.ok(!/買入|賣出/.test(c.nodes.sugBox.innerHTML)); a.strictEqual(c.S.peak, 1e6);
    c.nodes.btnFlowYes.onclick(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.big, "本月無動作"); a.strictEqual(c.S.peak, 5.5e5); a.strictEqual(c.S.seen.d, TODAY);
  });
  it("月檢:回答不是轉帳,最高點不動,照原本的規則走", async a => {
    const c = month({ units: { A: 2750, B: 1650 }, cashTWD: 1.1e5, seen });
    await c.runCheck(); c.nodes.btnFlowNo.onclick(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.S.peak, 1e6); a.match(c.big, /本月要下/);
  });
  it("月檢:分割先擋;本人說股數沒錯才放行", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, seen }, { A: 25, B: 100 });
    await c.runCheck();
    a.strictEqual(c.big, "先確認有沒有分割"); a.strictEqual(c.S.peak, 1e6); a.strictEqual(c.S.tierTc, P.BASE);
    a.ok(!/btnJumpSplit/.test(c.nodes.sugBox.innerHTML), "股數沒改就不能說已改好");
    c.nodes.btnJumpOk.onclick(); await new Promise(r => setTimeout(r, 5));
    a.match(c.big, /本月要下/);
  });
  it("月檢:另一個分頁已經答過,最高點不可再調一次", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, cashTWD: 7e5, seen });
    await c.runCheck(); const old = c.nodes.btnFlowYes.onclick; old(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.S.peak, 1.5e6); old(); await new Promise(r => setTimeout(r, 5)); a.strictEqual(c.S.peak, 1.5e6);
  });
  it("月檢:有分割又有買賣,照本人填的倍數換算", async a => {
    const c = month({ units: { A: 12500, B: 3000 }, seen }, { A: 25, B: 100 });
    await c.runCheck(); a.match(c.nodes.sugBox.innerHTML, /value='4'/);
    c.$("jumpN").value = "1"; c.nodes.btnJumpSplit.onclick(); a.strictEqual(c.S.seen.units.A, 5000, "填 1 等於沒分割,不接受");
    c.nodes.jumpN.value = "4"; c.nodes.btnJumpSplit.onclick(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.S.seen.units.A, 20000); a.strictEqual(c.big, "先確認一件事"); a.match(c.sub, /少了約 187500 元/);
  });
  it("開頁先用舊持股算過一次,同一天改好持股後要重新算分層", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, seen: undefined, cost: {} }, { A: 56, B: 100 / 3 });
    await c.runCheck(); a.strictEqual(c.S.tierTc, 0.1, "舊持股算出跌 42%");
    c.S.units = { A: 1000, B: 1000 }; c.S.cashTWD = 540667; await c.runCheck();
    a.strictEqual(c.S.tierTc, P.BASE, "真正只跌 37%,還不到第一階"); a.strictEqual(c.S.peak, 1e6);
    await c.runCheck(); a.strictEqual(c.S.tierTc, P.BASE);
  });
  const auto = c => { c.INV = () => 0.8; c.sigBad = E.validateSignal; c.capNow = () => ({ v: c.totals().V });
    vm.runInContext(cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c); };
  const wait = () => new Promise(r => setTimeout(r, 5));
  const low = Object.assign({}, seen, { pt: { A: 80, B: 50 } });
  it("隔天才改好持股也要重新算;只是買賣(總值沒變)或過了三天就不退", async a => {
    const go = async (day, S, bounce) => { const px = { A: 56, B: 100 / 3 }, c = month({ units: { A: 5000, B: 3000 }, seen: low }, px);
      c.todayTPE = () => day; await c.runCheck(); a.strictEqual(c.S.tierTc, 0.1); c.todayTPE = () => TODAY;
      Object.assign(c.S, S); if (bounce) px.A = bounce; await c.runCheck(); return c; };
    const day = n => new Date(Date.parse(TODAY) - n * 864e5).toISOString().slice(0, 10), fixed = { units: { A: 1000, B: 1000 }, cashTWD: 540667 };
    const c = await go(day(1), fixed); a.strictEqual(c.big, "先確認一件事"); c.nodes.btnFlowNo.onclick(); await wait(); a.strictEqual(c.S.tierTc, P.BASE);
    a.strictEqual((await go(day(1), { units: { A: 4000, B: 3000 }, cashTWD: 255700 }, 63)).S.tierTc, 0.1, "反彈到跌 39%,第一階仍有效");
    a.strictEqual((await go(day(4), fixed)).S.tierTc, 0.1);
  });
  it("先答「不是轉帳」才想起現金沒改:改好之後不再問,最高點不膨脹", async a => {
    const c = month({ units: { A: 2000, B: 3000 }, seen });
    await c.runCheck(); a.strictEqual(c.big, "先確認一件事"); c.nodes.btnFlowNo.onclick(); await wait();
    c.S.cashTWD = 5e5; await c.runCheck(); a.notStrictEqual(c.big, "先確認一件事"); a.strictEqual(c.S.peak, 1e6);
  });
  it("自動分配:跌 41% 時同日改了現金,目標仍是 10%,不可退回 20%", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, seen: low }, { A: 56, B: 100 / 3 }); auto(c);
    await c.runCheck(); c.S.cashTWD = 205000; await c.nodes.btnAuto.onclick();
    a.match(c.nodes.sugBox.innerHTML, /約 10\.\d%/); a.strictEqual(c.S.peak, 1e6);
  });
  it("自動分配問完轉帳,接著列分配清單,不可變成「本月無動作」", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, cashTWD: 5e5, seen }); auto(c);
    await c.nodes.btnAuto.onclick(); a.strictEqual(c.big, "先確認一件事");
    c.nodes.btnFlowYes.onclick(); await wait(); a.strictEqual(c.big, "依目標重新分配"); a.match(c.nodes.sugBox.innerHTML, /btnApply/);
  });
  it("貼庫存:現金一起填好才套用,沒填就什麼都不改", async a => {
    let ran = 0; const S = { units: { A: 5000 }, cost: {}, cashTWD: 2e5, cashUSD: 0 };
    const c = page({ S, PARSED: [{ id: "A", units: 4000, cost: 1 }], PZERO: [], initUI() {}, go() {}, runCheck: async () => { ran++; a.strictEqual(S.cashTWD, 3e5); } });
    vm.runInContext(cut("async function applyParsed(){", "/* 請瀏覽器不要自動清掉"), c);
    c.$("pasteCash").value = ""; await c.applyParsed(); a.strictEqual(S.units.A, 5000); a.strictEqual(ran, 0);
    c.$("pasteCash").value = "30"; await c.applyParsed(); a.strictEqual(S.units.A, 4000); a.strictEqual(ran, 1);
  });
  it("備份檔裡的檢查前狀態壞掉就拒絕", a => {
    const ok = E.record({ peak: 1e6, tierTc: 0.2, seen }, ctxOf({}), TODAY); a.strictEqual(E.validateImport({ units: {}, seen: ok }), null);
    [{ peak: -1 }, { tierTc: 5 }, { d: "x" }, { seen: { d: "x" } }].forEach(b => a.ok(E.validateImport({ units: {}, seen: Object.assign({}, ok, { prev: Object.assign({}, ok.prev, b) }) }), JSON.stringify(b)));
  });
  it("S&P 500 的日期壞掉時算過期,不可被 VIX 的日期蓋過去", a => {
    const s = sig(); s.asof = { spx: "壞掉", vix: TODAY }; a.strictEqual(E.staleDays(s, TODAY), Infinity); a.ok(E.gateReasons(ctxOf({}), s, TODAY).length);
  });
  it("演練時就算剛好翻轉,也不關任何真的 Issue", a => {
    const m = fs.readFileSync(path.join(__dirname, "../monitor/check.js"), "utf8"); a.match(m, /if \(DRILL\) closes\.length = 0;\r?\n\s*else closes\.push/);
  });
  it("改了持股,「本月無動作」也要撤下;還沒檢查過就不動", a => {
    const c = page({}); let v = null; c.setVerdict = x => v = x; vm.runInContext(cut("function dropPlan(", "/* 溢價空白代表"), c);
    c.dropPlan(); a.strictEqual(v, null); c.$("verdict").textContent = "本月無動作"; c.dropPlan(); a.strictEqual(v, "持倉或設定已變更");
  });
  it("月檢:沒問的小額差額有留在存檔裡;問過之後歸零", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, cashTWD: 184000, seen });
    await c.runCheck(); a.notStrictEqual(c.big, "先確認一件事"); a.strictEqual(c.S.seen.carry, -16000);
    c.S.cashTWD = 168000; await c.runCheck(); a.strictEqual(c.big, "先確認一件事");
    c.nodes.btnFlowYes.onclick(); await new Promise(r => setTimeout(r, 5)); a.strictEqual(c.S.seen.carry, 0);
  });
  it("月檢:還有別的閘門沒過時,不給「沒有分割」的按鈕", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, seen }, { A: 25, B: null });
    await c.runCheck(); a.ok(!/btnJumpOk/.test(c.nodes.sugBox.innerHTML)); a.strictEqual(c.S.seen.pt.A, 100);
  });
  it("月檢:兩檔同時跳動,一次只放行一檔", async a => {
    const c = month({ units: { A: 5000, B: 3000 }, seen }, { A: 25, B: 50 });
    await c.runCheck(); c.nodes.btnJumpOk.onclick(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.big, "先確認有沒有分割"); a.strictEqual(c.S.seen.pt.A, 25); a.strictEqual(c.S.seen.pt.B, 100);
  });
  it("自動分配也要先問轉帳,不可從這條路繞過去", async a => {
    const c = month({ units: { A: 2750, B: 1650 }, cashTWD: 1.1e5, seen });
    c.INV = () => 0.8; c.sigBad = E.validateSignal; c.capNow = () => ({ v: 5.5e5 });
    vm.runInContext(cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c);
    c.nodes.btnAuto.onclick(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.big, "先確認一件事"); a.ok(!/btnApply/.test(c.nodes.sugBox.innerHTML)); a.strictEqual(c.S.seen.d, "2026-11-25");
  });
  it("月檢:舊存檔第一次照舊給建議,並記下快照", async a => {
    const c = month({ units: { A: 5000, B: 3000 } });
    await c.runCheck();
    a.strictEqual(c.big, "本月無動作"); a.deepStrictEqual(JSON.parse(JSON.stringify(c.S.seen)), Object.assign({}, seen, { d: TODAY, prev: { d: TODAY, peak: 1e6, tierTc: P.BASE, seen: null } }));
  });
  it("一鍵套用:股數、成本、現金照計畫寫入,再月檢一次不會被當成入出金", async a => {
    const c = month({ units: { A: 6500, B: 500 }, cost: { A: 65000, B: 5000 }, cashTWD: 3e5, seen: undefined });
    await c.runCheck();
    a.match(c.big, /本月要下 2 筆單/);
    c.nodes.btnApply.onclick(); await new Promise(r => setTimeout(r, 5));
    a.deepStrictEqual(Object.assign({}, c.S.units), { A: 5000, B: 3000 });
    a.strictEqual(c.S.cashTWD, 2e5); a.strictEqual(c.S.cost.A, 50000); a.strictEqual(c.S.cost.B, 255000);
    a.strictEqual(c.big, "本月無動作");
  });
  it("一鍵套用:套用前沒問過的小額差額要留到下個月", async a => {
    const c = month({ units: { A: 6500, B: 500 }, cashTWD: 3e5 }); await c.runCheck();
    c.S.seen.carry = 0; c.S.cashTWD = 284000; c.nodes.btnApply.onclick(); await new Promise(r => setTimeout(r, 5));
    a.strictEqual(c.S.seen.carry, 0 - 16000);
  });
  it("一鍵套用:美元現金超過計畫現金時整筆不寫入", async a => {
    const c = month({ units: { A: 6500, B: 500 }, cashTWD: 3e5 });
    await c.runCheck(); c.S.cashUSD = 1e5;
    c.nodes.btnApply.onclick(); await new Promise(r => setTimeout(r, 5));
    a.deepStrictEqual(Object.assign({}, c.S.units), { A: 6500, B: 500 }); a.strictEqual(c.S.cashTWD, 3e5);
  });
  it("月檢:引擎算出違反規則的計畫就不顯示訂單", async a => {
    const c = month({ units: { A: 6500, B: 500 }, cashTWD: 3e5 });
    c.EG = Object.assign({}, E, { checkInvariants: () => ["測試用的違規"] });
    await c.runCheck();
    a.match(c.sub, /已攔截不予顯示/); a.ok(!/買入|賣出|btnApply/.test(c.nodes.sugBox.innerHTML));
  });
});

describe("盲點 · 庫存、扳機、自動分配、歸零", () => {
  const px = { A: 200, B: 100 };
  it("同一檔分成整股與零股兩列:股數、市值、成本要加總,下一檔不受影響", a => {
    const r = E.parseBrokerPaste("甲 1,000 -10,000 現股 A 200,000 -4.76% 甲 350 -3,500 零股 A 70,000 -4.76% 乙 3,000 15,000 現股 B 300,000 5.26%", INST, px, 33).rows;
    a.deepStrictEqual(r.map(x => [x.id, x.units, x.value, x.sure]), [["A", 1350, 270000, true], ["B", 3000, 300000, true]]);
    a.ok(Math.abs(r[0].cost - 283494) < 5, "成本 " + r[0].cost); a.ok(r[0].pnlPct < 0);
  });
  it("第二列讀不齊:整檔標成需確認,不宣稱對上了", a => {
    const r = E.parseBrokerPaste("甲 1,000 現股 A 200,000 -4.76% 零股 A 70,000 -4.76%", INST, px, 33).rows;
    a.strictEqual(r.length, 1); a.strictEqual(r[0].sure, false);
  });
  it("只是又提到一次代碼,不算一列", a => {
    const r = E.parseBrokerPaste("A 甲 1,000 現股 A 200,000 -4.76%", INST, px, 33).rows;
    a.strictEqual(r.length, 1); a.strictEqual(r[0].units, 1000);
  });
  it("股數手動改成 0:不顯示賠光,也不計入總損益", a => {
    const c = ctxOf({ units: { A: 0, B: 3000 }, cost: { A: 2e5, B: 2.5e5 } });
    a.strictEqual(E.pnlOf(INST[0], c.units, c.cost, c.prices, 33).pnl, null);
    const t = E.pnlTotal(c); a.strictEqual(t.pnl, 5e4); a.strictEqual(t.missing, 0);
  });
  const row = (id, buy, trip, hb) => {
    const c = page({ Q: { sig: { tripwire: trip }, hb }, S: { prem: {} } });
    vm.runInContext(cut("/* 00653L 的出場條件現在", "/* 講人話。") + ";out=orderRow(" + JSON.stringify(id) + "," + buy + ",1,1,'')", c);
    return c.out;
  };
  it("扳機觸發時,00653L 的買單要附上警告;賣單、其他標的、未觸發都不附", a => {
    const on = { brent: 95, usdinr: 97, armed: true }, off = { brent: 80, usdinr: 90, armed: false };
    a.match(row("00653L", true, on), /先決定要不要出場/);
    a.match(row("00653L", true, { brent: 89, usdinr: 96.5, armed: false }, { tripwireArmed: true }), /先決定要不要出場/, "緩衝帶內仍算觸發");
    [row("00653L", false, on), row("00670L", true, on), row("00653L", true, off), row("00653L", true, undefined)].forEach(x => a.ok(!/出場/.test(x)));
  });
  it("大跌後現金目標已降到 10%:自動分配用同一個目標,套用後月檢不會叫人買回來", async a => {
    const inst = INST, S = { units: { A: 6000, B: 2250 }, cost: {}, prem: {}, cashTWD: 5.5e5, cashUSD: 0, peak: 1e7, tierTc: 0.1 };
    const c = page({ S, INST: inst, LIVE: () => inst, INV: () => 0.8, Q: { sig: sig(), px: { A: 550, B: 733 }, fx: 33 }, marketLoadState: "ready", readUI() {}, go() {}, setVerdict() {}, applyPlan() {}, fetchAll: async () => {}, sigBad: E.validateSignal });
    vm.runInContext(cut("function engCtx(){", "function tierTarget(") + cut("/* 00653L 的出場條件現在", "/* 講人話。") + cut("/* 按下去會蓋掉股數", "async function applyPlan(") + cut('$("btnAuto").onclick=async function(){', '$("btnAdd").onclick'), c);
    c.nodes.btnAuto.onclick.call(c.nodes.btnAuto); await new Promise(r => setTimeout(r, 5));
    const m = /約 ([\d.]+)%/.exec(c.nodes.sugBox.innerHTML);
    a.ok(m && Math.abs(+m[1] - 10) < 0.5, "目標現金 " + (m && m[1]));
  });
});

describe("盲點 · 資料不見之前要先說", () => {
  it("從沒備份、超過 35 天:提醒;最近備份過:安靜", a => {
    a.strictEqual(E.backupDue(undefined, TODAY), 0); a.strictEqual(E.backupDue("壞掉", TODAY), 0);
    a.strictEqual(E.backupDue("2026-11-18", TODAY), null); a.strictEqual(E.backupDue("2026-11-17", TODAY), 36);
  });
  it("今日頁:有持倉而且該備份才顯示;匯出後記下日期就消失", a => {
    const S = { units: { A: 1 }, log: [] };
    const c = page({ S, LIVE: () => INST, URL: { createObjectURL: () => "", revokeObjectURL() {} }, Blob: function (x) { c.file = x[0]; }, navigator: {},
      document: { createElement: () => (c.link = { click() {} }) } });
    vm.runInContext(cut("function showEmpty(){", "/* 00653L 的出場條件現在") + cut("/* 請瀏覽器不要自動清掉", '$("btnImport").onclick'), c);
    c.showEmpty(); a.strictEqual(c.nodes.bakNote.hidden, false); a.match(c.nodes.bakText.textContent, /還沒有備份過/);
    c.nodes.btnBak.onclick();
    a.strictEqual(c.nodes.bakNote.hidden, true); a.strictEqual(JSON.parse(c.file).backupOn, TODAY); a.strictEqual(c.link.download, "etf2x-" + TODAY + ".json");
    c.nodes.btnCheck.on.click(); // 瀏覽器不支援持久儲存時不可丟例外
    S.units = {}; delete S.backupOn; c.showEmpty(); a.strictEqual(c.nodes.bakNote.hidden, true, "沒有持倉就不必提醒");
  });
  it("欄位內容瀏覽器看不懂時放回原值,不可變成 0;清空仍然是 0", a => {
    const bad = v => ({ value: "", validity: { badInput: v } }), u = el(Object.assign({ dataset: { u: "A" } }, bad(true)));
    u.dataset = { u: "A" };
    const c = page({ S: { units: { A: 5000 }, cashTWD: 2e5, cashUSD: 7 }, document: { querySelectorAll: () => [u] } });
    c.nodes.cashTWD = el(bad(true)); c.nodes.cashUSD = el(bad(true));
    vm.runInContext(cut("function readUI(){", "async function j(p)"), c); c.readUI();
    a.deepStrictEqual([c.S.units.A, c.S.cashTWD, c.S.cashUSD, u.value, c.nodes.cashTWD.value], [5000, 2e5, 7, 5000, "20.0"]);
    a.ok(c.said.length);
    u.value = ""; u.validity.badInput = false; c.readUI(); a.strictEqual(c.S.units.A, 0);
  });
  it("監控停了網頁要講;週末與延到隔天不算", a => {
    a.strictEqual(E.monitorLag("2026-12-19 05:00", "2026-12-22"), 0); a.strictEqual(E.monitorLag("2026-12-19 05:00", "2026-12-23"), 0);
    a.strictEqual(E.monitorLag("2026-12-17 23:04", "2026-12-23"), 6); a.strictEqual(E.monitorLag(undefined, TODAY), 0);
    const seen = [], node = () => { const n = el(); seen.push(n); return n; };
    const c = page({ marketLoadState: "ready", Q: { sig: sig(), hb: { checkedAt: "2026-10-01 16:20" } }, engCtx: () => ctxOf(), sigBad: E.validateSignal, document: { createElement: node } });
    vm.runInContext(cut("function renderHealth(){", '$("btnPrivacy").onclick'), c); c.renderHealth();
    a.ok(seen.some(n => /已經 83 天沒有更新/.test(n.textContent) && n.className === "wn"), seen.map(n => n.textContent).join("|"));
  });
  it("截圖辨識的外部程式要有完整性指紋,而且版本釘死", a => {
    a.match(html, /const TESS_SRC="https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js@\d+\.\d+\.\d+\//);
    a.match(html, /const TESS_SRI="sha384-[A-Za-z0-9+/]{64}"/);
    const made = {}, c = page({ window: {}, tessLoading: null, document: { createElement: () => made, head: { appendChild() {} } } });
    vm.runInContext(cut("const TESS_SRC=", "/* 預設的自動分頁") + cut("function loadTesseract(){", "/* 券商 App 幾乎都是"), c); c.loadTesseract();
    a.match(made.integrity, /^sha384-/); a.strictEqual(made.crossOrigin, "anonymous");
  });
  it("機器人頁的欄位變更不可以傳到外層,否則會寫回真實持倉", a => {
    const robot = html.slice(html.indexOf("/* ── 模擬機器人:只負責畫面"));
    a.match(robot, /\n\s*\$\("view-robot"\)\.addEventListener\("change",function\(e\)\{e\.stopPropagation\(\)\}\);/);
  });
});

describe("盲點 · 監控自己的可靠度", () => {
  const M = require("../monitor/check.js"), wf = fs.readFileSync(path.join(ROOT, ".github/workflows/daily-monitor.yml"), "utf8").replace(/\r\n/g, "\n");
  const titles = (levels, ok) => M.recovered(levels.map(level => ({ level })), ok).map(x => x.title);
  it("恢復後自動關閉;沒有檢查到的不可以當成恢復", a => {
    a.deepStrictEqual(titles([], true), Object.values(M.STATUS).concat(M.WORKFLOW_TITLES));
    a.deepStrictEqual(titles(["down"], false), M.WORKFLOW_TITLES, "抓不到資料時什麼都不知道");
    a.deepStrictEqual(titles(["contract"], false), [M.STATUS.down].concat(M.WORKFLOW_TITLES));
    a.ok(!titles(["stale", "risk-on"], true).includes(M.STATUS.stale)); a.ok(!titles([], false).includes(M.STATUS["contract-test"]));
    a.ok(!titles([], true).some(t => /風險期|扳機|存活/.test(t)), "市場事件不歸這裡管");
  });
  it("週五那班延到週六凌晨才跑,仍算週五;週六手動跑也算上一班", a => {
    a.strictEqual(M.slotDay(new Date("2026-12-12T01:35:00Z")), "2026-12-11");
    a.strictEqual(M.slotDay(new Date("2026-12-11T01:38:00Z")), "2026-12-10", "週四那班不可冒充週五");
    a.strictEqual(M.slotDay(new Date("2026-12-14T08:17:00Z")), "2026-12-14"); a.strictEqual(M.slotDay(new Date("2026-12-14T08:16:00Z")), "2026-12-11");
    const [, m, h] = /- cron: "(\d+) (\d+) \* \* 1-5"/.exec(wf);
    a.deepStrictEqual(M.SLOT_UTC, [+h, +m], "排程改了,這裡也要跟著改");
  });
  /* 2026-12-08:契約檢查 10 項失敗,步驟卻顯示成功——管線的結果碼是最後一個指令(tee)的 */
  it("用 tee 留紀錄的步驟都要開 pipefail,否則失敗會被蓋成成功", a => {
    const steps = wf.split(/\n      - /).filter(x => /\| tee /.test(x));
    a.strictEqual(steps.length, 2);
    steps.forEach(x => a.match(x, /\n        shell: bash\n|set -euo pipefail/));
  });
  it("一則警報一個 Issue;沒被通知過的失敗也要開 Issue", a => {
    a.ok(!/\.alerts\[0\]/.test(wf.replace(/^\s*#.*$/gm, ""))); a.match(wf, /\.alerts\[\$k\]\.title/);
    a.match(wf, /if: failure\(\) && steps\.selftest\.outcome != 'failure'/);
    M.WORKFLOW_TITLES.forEach(t => a.ok(wf.includes('TITLE="' + t + '"'), "標題要一致才關得掉:" + t));
    const last = wf.indexOf("if: success() && !inputs.drill"); a.ok(last > wf.indexOf("git push"), "推送成功之後才算恢復");
    a.match(wf.slice(last), /監控執行失敗[\s\S]*gh issue close/);
  });
  it("旗標和指標互相矛盾時,不可宣布風險期結束、不關「開始」那則、心跳不改", a => {
    const s = sig({ risk_flag: false }); s.spx = Object.assign({}, s.spx, { last: s.spx.sma12m * 0.8, below: true });
    const r = M.evaluate({ riskFlag: true, tripwireArmed: false }, { ok: true, at: "x", fx: 33, signal: s }, TODAY);
    a.deepStrictEqual(r.alerts.map(x => x.level), ["mismatch"]); a.deepStrictEqual(r.closes, []); a.strictEqual(r.state.riskFlag, true);
  });
  it("關閉舊 Issue 失敗時,真正的警報仍要發出去", a => {
    const x = wf.slice(wf.indexOf("- name: 發出通知")); a.match(x.slice(0, 300), /if: \$\{\{ !cancelled\(\) && steps\.result\.outcome == 'success'/);
  });
  it("Worker 偶爾回 502:重試後照常完成;一直失敗才通知", async a => {
    const http = require("http"), { spawn } = require("child_process");
    let bad = 2; const srv = http.createServer((q, r) => {
      if (bad-- > 0) { r.writeHead(502); return r.end(); }
      r.end(JSON.stringify(q.url === "/fx" ? { last: ["x", 32] } : sig({ asof: { spx: new Date(Date.now() + 288e5).toISOString().slice(0, 10) } })));
    });
    await new Promise(r => srv.listen(0, "127.0.0.1", r));
    try {
      const run = env => new Promise(r => { let out = ""; const p = spawn(process.execPath, [path.join(ROOT, "monitor/check.js"), "--drill"],
        { env: Object.assign({}, process.env, { ETF_WORKER: "http://127.0.0.1:" + srv.address().port, ETF_RETRY_MS: "1" }, env) });
        p.stdout.on("data", x => out += x); p.on("exit", () => r(out)); });
      a.ok(!/Worker 無回應/.test(await run())); bad = 99; a.match(await run(), /Worker 無回應/);
      bad = 0; a.ok(!/上游資料契約檢查失敗/.test(await run({ CONTRACT_FAILED: "0" }))); a.match(await run({ CONTRACT_FAILED: "1" }), /上游資料契約檢查失敗/);
    } finally { srv.close(); }
  });
});

describe("盲點 · 機器人的攻防統計", () => {
  it("燈號出現的隔天才成交:那一天的漲跌仍算舊狀態的", a => {
    const day = (d, r, e, b) => ({ d, r, e, b, c: 0 });
    const s = require("../engine/robot.js").stats({ capital: 100, trades: [], days: [
      day("1", 0, 100, 100), day("2", 0, 110, 100), day("3", 1, 110, 100), day("4", 1, 99, 90), day("5", 1, 99, 45), day("6", 0, 99, 45), day("7", 0, 99, 90), day("8", 0, 198, 90)] });
    a.ok(Math.abs(s.on.e - (1.1 * 0.9 * 2 - 1)) < 1e-9, "第 4 天還是滿倉,跌 10% 要算進攻期:" + s.on.e);
    const t = require("../engine/robot.js").stats({ capital: 100, trades: [], days: [day("1", 0, 100, 100), day("2", 0, 100, 100), day("3", 1, 100, 100), day("4", null, 100, 100), day("5", 1, 90, 80)] });
    a.strictEqual(t.off.n, 1, "燈號缺一天,但前一天的單已經成交"); a.ok(Math.abs(t.off.e + 0.1) < 1e-9);
    a.strictEqual(s.on.n, 4); a.strictEqual(s.off.n, 3); a.strictEqual(s.off.e, 0); a.ok(Math.abs(s.off.b) < 1e-9);
  });
});
