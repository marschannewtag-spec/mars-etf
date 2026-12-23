"use strict";
/* 第三輪(2026-12-23)找到的盲點。前半是「拿掉這行、其他測試仍全過」的保險,後半是修正的重現。 */
const { describe, it } = require("./harness.js");
const fs = require("fs"), os = require("os"), path = require("path"), { spawnSync } = require("child_process");
const E = require("../engine/engine.js");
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
  it("契約檢查失敗要變成通知;沒有失敗就不說", a => {
    const prev = JSON.stringify({ riskFlag: false, tripwireArmed: false });
    const levels = env => monitor(prev, env).res.alerts.map(x => x.level);
    a.deepStrictEqual(levels({ CONTRACT_FAILED: "1" }), ["down", "contract-test"]);
    a.deepStrictEqual(levels({ CONTRACT_FAILED: "0" }), ["down"]);
  });
});
