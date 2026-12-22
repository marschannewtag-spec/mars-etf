/**
 * 模擬機器人的測試(engine/robot.js)。
 * 兩種資料:自己造的市場(情境可控),與 test/data/robot-prices.json 的真實歷史收盤價。
 */
"use strict";
const fs = require("fs"), path = require("path");
const { describe, it } = require("./harness.js");
const E = require("../engine/engine.js");
const R = require("../engine/robot.js");

/* ── 造市場 ─────────────────────────────────────────────────────── */
const day = t => new Date(t).toISOString().slice(0, 10);
const DATES = [];
for (let t = Date.parse("2024-01-01"); t < Date.parse("2026-07-01"); t += 864e5) {
  const w = new Date(t).getUTCDay();
  if (w && w < 6) DATES.push(day(t));
}
const at = d => { const i = DATES.indexOf(d); if (i < 0) throw new Error("不是測試交易日 " + d); return i; };
const next = (d, n) => DATES[at(d) + (n || 1)];
const line = (p0, g) => DATES.map((d, i) => [d, +(p0 * Math.pow(1 + g, i)).toFixed(4)]);
const flat = v => DATES.map(d => [d, v]);
const START = "2025-06-10";

function market(over) {
  return Object.assign({
    px: { "00631L": line(20, 0.0010), "0050": line(50, 0.0008), "00670L": line(80, 0.0006), "00647L": line(40, 0.0004),
      "00640L": line(30, 0.0002), "00653L": line(25, -0.0005) },
    spx: line(5000, 0.0003), vix: flat(15), brent: flat(80), inr: flat(85), fx: flat(32)
  }, over || {});
}
const IDS = ["00631L", "0050", "00670L", "00647L", "00640L", "00653L"];
const make = (o) => R.create(Object.assign({ capital: 1000000, cfg: R.defaults(), on: START, pool: IDS.map(id => ({ id })) }, o || {}));
const cfg = o => Object.assign(R.defaults(), o);
/* 今天是 d、當日收盤還沒確定時看得到的資料:每條序列都只到 d */
function until(raw, d) {
  const cut = h => h.filter(r => r[0] <= d), o = { px: {} };
  for (const k in raw.px) o.px[k] = cut(raw.px[k]);
  for (const k of ["spx", "vix", "brent", "inr", "fx"]) o[k] = cut(raw[k]);
  return o;
}
const set = (h, from, f) => h.map(r => r[0] >= from ? [r[0], +f(r[1], r[0]).toFixed(4)] : r);
const go = (st, raw, d) => { const r = R.advance(st, d ? until(raw, d) : raw); if (r.error) throw new Error(r.error); return r.state; };
const dayOf = (s, d) => s.days.find(x => x.d === d);
const on = (s, d) => s.trades.filter(t => t.d === d);
const noted = (s, k) => s.notes.filter(n => n.k.startsWith(k));

const REAL = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "robot-prices.json"), "utf8")).series;
const real = { px: {}, spx: REAL["^GSPC"], vix: REAL["^VIX"], brent: REAL["BZ=F"], inr: REAL["USDINR=X"], fx: REAL["TWD=X"] };
Object.keys(REAL).forEach(k => { const id = k.replace(".TW", ""); if (R.codeOk(id)) real.px[id] = REAL[k]; });
const realState = (mode, from) => R.create({ capital: 1000000, cfg: cfg({ mode }), on: from || "2024-12-02",
  pool: Object.keys(real.px).map(id => ({ id })) });

/** 不信任模擬自己的帳:只用成交紀錄與價格重算每一天 */
function recheck(a, s, raw) {
  const m = {};
  let n = 0, cash = s.capital;
  const u = {};
  s.days.forEach(d => {
    s.trades.filter(t => t.d === d.d).forEach(t => {
      n++;
      a.ok(Number.isInteger(t.q) && t.q > 0, "股數必須是正整數");
      cash += t.side === "buy" ? -(t.gross + t.fee) : t.gross - t.fee - t.tax;
      u[t.id] = (u[t.id] || 0) + (t.side === "buy" ? t.q : -t.q);
      a.ok(u[t.id] >= 0, t.id + " 賣超過持有");
      m[t.id] = t.px;
    });
    a.strictEqual(cash, d.c, d.d + " 現金");
    a.ok(cash >= 0, d.d + " 現金為負 " + cash);
    if (d.e == null) return;
    const hold = Object.keys(u).filter(id => u[id] && R.marketOf(id) === "tw")
      .reduce((v, id) => v + Math.round(u[id] * raw.px[id].find(r => r[0] === d.d)[1]), 0);
    const us = Object.keys(u).some(id => u[id] && R.marketOf(id) === "us");
    if (!us) a.strictEqual(cash + hold, d.e, d.d + " 現金＋持股市值");
    else a.ok(d.e >= cash + hold, d.d + " 總資產少於現金＋台股市值");
  });
  a.strictEqual(n, s.trades.length, "每筆成交都屬於某個已入帳的日子");
}

describe("機器人 · 真實歷史價格", () => {
  for (const mode of ["balanced", "strong"]) {
    it(mode + ":連續跑超過 12 個月,沒有負現金,每天的帳都平", a => {
      const s = go(realState(mode), real);
      a.ok(s.days.length > 252, "只跑了 " + s.days.length + " 天");
      a.strictEqual(s.halt, null);
      a.ok(s.trades.length > 20, "幾乎沒有交易,代表測不到東西");
      a.ok(s.trades.some(t => R.marketOf(t.id) === "us") && s.trades.some(t => R.marketOf(t.id) === "tw"), "台股與美股都要交易到");
      a.strictEqual(R.audit(s), null);
      recheck(a, s, real);
    });
  }

  it("逐日執行、隔 30 天補算、一次補完,結果完全相同", a => {
    const cal = real.px["00631L"].map(r => r[0]).filter(d => d >= "2025-06-02");
    let daily = realState("balanced", "2025-06-02"), monthly = daily;
    cal.forEach((d, i) => {
      daily = go(daily, real, d);
      if (i % 30 === 0) monthly = go(monthly, real, d);
    });
    const once = go(realState("balanced", "2025-06-02"), real);
    a.ok(once.trades.length > 20);
    a.deepStrictEqual(daily, once);
    a.deepStrictEqual(go(monthly, real), once);
  });

  it("刪掉某日之後的資料再跑,該日以前的決定完全不變", a => {
    const full = go(realState("balanced"), real);
    for (const d of ["2025-04-08", "2025-09-15", "2026-03-02", "2026-11-24"]) {
      const s = go(realState("balanced"), real, d);
      a.ok(s.last < d, "最後一列不可入帳");
      a.deepStrictEqual(s.days, full.days.filter(x => x.d <= s.last));
      a.deepStrictEqual(s.trades, full.trades.filter(x => x.d <= s.last));
    }
  });

  it("12 月均線與風險判斷用的是 engine.js 的規則", a => {
    const h = real.spx, i = h.findIndex(r => r[0] === "2026-12-21");
    const byMonth = {};
    h.slice(0, i + 1).forEach(r => { byMonth[r[0].slice(0, 7)] = r[1]; });
    const v = Object.values(byMonth).slice(-12);
    a.ok(Math.abs(R.monthSma(h, i) - v.reduce((x, y) => x + y, 0) / 12) < 1e-6);
    a.strictEqual(R.monthSma(h, 5), null, "不滿 12 個月不可硬算");
  });
});

describe("機器人 · 時間與成交", () => {
  it("第 T 日決定,下一個交易日收盤價成交;啟用當天不成交", a => {
    const s = go(make(), market(), next(START, 3));
    a.deepStrictEqual(s.days.map(d => d.d), [START, next(START), next(START, 2)]);
    a.strictEqual(on(s, START).length, 0);
    const t = on(s, next(START));
    a.ok(t.length > 0);
    t.forEach(x => {
      a.strictEqual(x.dec, START);
      a.strictEqual(x.px, market().px[x.id].find(r => r[0] === next(START))[1]);
      a.ok(x.fill > x.px, "買進要加滑價");
    });
  });

  it("最後一列永遠不入帳(可能是盤中價)", a => {
    const raw = market(), d = next(START, 5);
    const s = go(make(), raw, d);
    a.strictEqual(s.last, next(START, 4));
    raw.px["00631L"] = set(raw.px["00631L"], d, p => p * 1.1);
    a.deepStrictEqual(go(make(), raw, d), s, "盤中價怎麼跳都不可影響已入帳的日子");
    a.strictEqual(R.preview(s, until(raw, d)).d, d);
  });

  it("台股 T 日的決定看不到 T 日的美股", a => {
    const raw = market(), T = next(START, 4);
    raw.vix = set(raw.vix, T, () => 60);
    a.strictEqual(R.marketAt(raw, T).risk, false);
    a.strictEqual(R.marketAt(raw, next(T)).risk, true);
    a.strictEqual(R.marketAt(raw, T).asof, next(START, 3));
  });

  it("同一天重複執行不會重複交易", a => {
    const raw = market(), s = go(make(), raw, next(START, 30));
    a.deepStrictEqual(go(s, raw, next(START, 30)), s);
  });

  it("先賣後買,而且不改動傳入的狀態", a => {
    const s = go(realState("balanced"), real);
    const by = {};
    s.trades.forEach(t => (by[t.d] = by[t.d] || []).push(t.side));
    Object.values(by).forEach(v => a.ok(v.lastIndexOf("sell") < (v.indexOf("buy") + 1 || Infinity), v.join()));
    const st = make(), copy = JSON.stringify(st);
    go(st, market(), next(START, 20));
    a.strictEqual(JSON.stringify(st), copy);
  });

  it("手續費、證交稅與滑價照設定計算;美股不收證交稅", a => {
    const c = R.defaults(), s = go(realState("balanced"), real);
    s.trades.forEach(t => {
      const us = R.marketOf(t.id) === "us";
      a.strictEqual(t.fee, Math.round(t.gross * (us ? c.usFeeRate : c.feeRate)));
      a.strictEqual(t.tax, t.side === "sell" && !us ? Math.round(t.gross * c.taxRate) : 0);
      a.ok(t.side === "buy" ? t.fill >= t.px : t.fill <= t.px);
      a.ok(t.why && t.why.length > 4, "每筆都要有白話原因");
    });
  });

  it("對照線:同一天、同樣資金與費用全部買進 00631L 放著", a => {
    const raw = market(), s = go(make(), raw, next(START, 40));
    a.strictEqual(s.bench.start, next(START));
    const p = raw.px["00631L"].find(r => r[0] === s.last)[1];
    a.strictEqual(dayOf(s, s.last).b, s.bench.cash + Math.round(s.bench.q * p));
    a.ok(s.bench.cash >= 0 && s.bench.cash < p * 2, "應該幾乎買滿");
  });
});

describe("機器人 · 策略", () => {
  it("每月第一個交易日依分數選股,最多 4 檔,分數不大於 0 的不買", a => {
    const s = go(make(), market(), next(START, 3));
    a.deepStrictEqual(s.picks, ["00631L", "0050", "00670L", "00647L"]);
    const d = dayOf(s, next(START));
    Object.keys(s.units).forEach(id => {
      const w = s.units[id] * s.last_px[id] / d.e;
      a.ok(Math.abs(w - 0.2) < 0.01, id + " 比重 " + w);
    });
    a.ok(Math.abs(d.c / d.e - 0.2) < 0.01);
  });

  it("強勢型最多 2 檔;只有 1 檔合格時單檔不超過 50%,其餘留現金", a => {
    const two = go(make({ cfg: cfg({ mode: "strong" }) }), market(), next(START, 3));
    a.deepStrictEqual(two.picks, ["00631L", "0050"]);
    const raw = market();
    IDS.slice(1).forEach(id => { raw.px[id] = line(50, -0.001); });
    const one = go(make({ cfg: cfg({ mode: "strong" }) }), raw, next(START, 3)), d = dayOf(one, next(START));
    a.deepStrictEqual(one.picks, ["00631L"]);
    a.ok(d.c / d.e >= 0.49, "單檔上限 50%");
  });

  it("汰弱留強:排名掉下去的在下個月第一個交易日換掉,月中不換", a => {
    const raw = market();
    raw.px["00647L"] = set(raw.px["00647L"], next(START, 2), (p, d) => p * Math.pow(0.99, Math.min(20, at(d) - at(START) - 1)));
    raw.px["00640L"] = set(raw.px["00640L"], next(START, 2), (p, d) => p * Math.pow(1.01, Math.min(20, at(d) - at(START) - 1)));
    const s = go(make(), raw, "2025-07-10");
    const sold = s.trades.find(t => t.id === "00647L" && t.side === "sell" && /汰弱留強/.test(t.why));
    a.strictEqual(sold.dec, "2025-07-01");
    a.strictEqual(sold.d, "2025-07-02");
    a.ok(on(s, "2025-07-02").some(t => t.id === "00640L" && t.side === "buy"));
    a.ok(!s.units["00647L"]);
    a.strictEqual(noted(s, "選股").length, 2, "一個月只選一次");
  });

  it("月初那天資料過期就不選,隔天補選,不會整個月跳過", a => {
    const raw = market();
    const hole = h => h.filter(r => r[0] < "2025-06-24" || r[0] >= "2025-07-02");
    raw.spx = hole(raw.spx);
    const s = go(make(), raw, "2025-07-10");
    a.ok(noted(s, "不交易").length > 0);
    a.strictEqual(on(s, "2025-07-02").length, 0);
    a.strictEqual(noted(s, "選股")[1].d, "2025-07-03", "07-02 的美股要到 07-03 才看得到");
  });

  it("進入風險期減碼到現金至少 50%,期間不加碼;解除後恢復正常配置", a => {
    const raw = market(), hit = "2025-06-18", ok = "2025-07-15";
    raw.vix = raw.vix.map(r => [r[0], r[0] >= hit && r[0] < ok ? 45 : 15]);
    const s = go(make(), raw, "2025-07-25");
    const sell = next(hit, 2);
    a.ok(on(s, sell).length > 0 && on(s, sell).every(t => t.side === "sell"));
    a.ok(dayOf(s, sell).c / dayOf(s, sell).e >= 0.5);
    const inside = s.days.filter(d => d.r === 1);
    a.ok(inside.length > 10);
    a.ok(!s.trades.some(t => t.side === "buy" && inside.some(d => d.d === t.dec)), "防守期間不可買進");
    const back = on(s, next(ok, 2));
    a.ok(back.some(t => t.side === "buy" && /風險解除/.test(t.why)));
    a.ok(Math.abs(dayOf(s, next(ok, 2)).c / dayOf(s, next(ok, 2)).e - 0.2) < 0.02);
  });

  it("偏離目標比重超過 25% 自動再平衡,沒超過不動", a => {
    const jump = g => {
      const raw = market(), d = next(START, 4);
      raw.px["00631L"] = set(raw.px["00631L"], d, p => p * g);
      return go(make(), raw, next(START, 7)).trades.filter(t => t.d === next(d));
    };
    const big = jump(1.5);
    a.ok(big.some(t => t.id === "00631L" && t.side === "sell"));
    a.match(big[0].why, /比重/);
    a.strictEqual(jump(1.1).length, 0);
  });

  it("單筆低於總資產 0.5% 不交易", a => {
    const s = go(realState("balanced"), real);
    s.trades.forEach(t => {
      const e = dayOf(s, t.dec).e;
      if (/移出水池/.test(t.why)) return;
      /* 下單量以決定日的價格計;成交日價格會變、買單可能被現金截短,所以給三成寬容 */
      a.ok(t.gross > e * 0.005 * 0.7, t.d + " " + t.id + " " + t.gross);
    });
    const strict = go(make({ cfg: cfg({ minTrade: 0.2 }) }), market(), next(START, 5));
    a.strictEqual(strict.trades.length, 0, "20% 門檻時每筆 20% 的建倉都不該成交");
  });

  it("00653L 扳機:條件成立就賣出並排除;沒有資料時標示未套用,不猜", a => {
    const raw = market();
    raw.px["00653L"] = line(25, 0.002);
    const hold = go(make(), raw, next(START, 5));
    a.ok(hold.units["00653L"] > 0 && hold.trip.applied);
    const hit = next(START, 3), hot = Object.assign({}, raw, { brent: set(raw.brent, hit, () => 95), inr: set(raw.inr, hit, () => 97) });
    const s = go(make(), hot, next(START, 8));
    a.ok(!s.units["00653L"] && s.trip.armed);
    a.match(s.trades.filter(t => t.id === "00653L").pop().why, /出場條件/);
    const none = go(make(), Object.assign({}, hot, { brent: [], inr: [] }), next(START, 8));
    a.strictEqual(none.trip.applied, false);
    a.ok(none.units["00653L"] > 0);
  });
});

describe("機器人 · 資料異常", () => {
  it("持有的標的缺價:當天不交易、總資產留白、記下原因,之後補做", a => {
    const raw = market(), d = "2025-07-02";
    raw.px["0050"] = raw.px["0050"].filter(r => r[0] !== d);
    raw.px["00640L"] = set(raw.px["00640L"], "2025-06-12", p => p * 1.4);
    const s = go(make(), raw, "2025-07-10");
    a.strictEqual(on(s, d).length, 0);
    a.strictEqual(dayOf(s, d).e, null);
    a.ok(noted(s, "缺價").some(n => n.d === d));
    a.ok(on(s, "2025-07-04").length > 0, "順延後要補做");
    a.ok(s.units["00640L"] > 0);
  });

  it("美股過期:不交易並記下原因", a => {
    const raw = market();
    raw.spx = raw.spx.filter(r => r[0] <= START);
    const s = go(make(), raw, next(START, 12));
    a.ok(noted(s, "不交易").length > 0);
    a.strictEqual(dayOf(s, s.last).r, null);
  });

  it("這次連線少抓一條:完全不推進,不把連線失敗記成缺價", a => {
    const raw = until(market(), next(START, 5)), st = make();
    delete raw.px["0050"];
    const r = R.advance(st, raw);
    a.match(r.error, /0050/);
    a.deepStrictEqual(r.state, st);
  });

  const split = (raw, id, d, k) => { raw.px[id] = set(raw.px[id], d, p => p / k); return raw; };

  it("分割當天的原始價:暫停該檔,不當成暴跌", a => {
    const d = next(START, 6), s = go(make(), split(market(), "0050", d, 4), next(d, 3));
    a.ok(s.susp["0050"], "應暫停");
    a.ok(Math.abs(dayOf(s, d).e / dayOf(s, next(START, 5)).e - 1) < 0.02, "總資產不可憑空消失");
    a.ok(!s.trades.some(t => t.id === "0050" && t.d >= d));
    a.ok(s.mdd > -0.05);
  });

  it("來源之後把整段歷史還原:自動換算股數並恢復交易", a => {
    const d = next(START, 6), s1 = go(make(), split(market(), "0050", d, 4), next(d, 3)), q = s1.units["0050"];
    const fixed = market();
    fixed.px["0050"] = fixed.px["0050"].map(r => [r[0], r[1] / 4]);
    const s2 = go(s1, fixed, next(d, 6));
    a.strictEqual(s2.units["0050"], q * 4);
    a.ok(!s2.susp["0050"]);
    a.strictEqual(R.audit(s2), null);
    a.ok(Math.abs(dayOf(s2, s2.last).e / dayOf(s1, s1.last).e - 1) < 0.02);
    a.strictEqual(noted(s2, "分割").length, 1);
  });

  it("歷史只有一部分被改寫:無法確認,暫停", a => {
    const s1 = go(make(), market(), next(START, 6)), odd = market();
    odd.px["0050"] = odd.px["0050"].map((r, i) => [r[0], r[1] * (i % 2 ? 0.5 : 0.8)]);
    a.ok(go(s1, odd, next(START, 8)).susp["0050"]);
  });

  it("你確認是真的漲跌之後才恢復,而且只影響之後的交易日", a => {
    const d = next(START, 6), raw = split(market(), "0050", d, 4), s1 = go(make(), raw, next(d, 3));
    const s2 = go(R.ackJump(s1, "0050", s1.susp["0050"].d, next(d, 3)), raw, next(d, 6));
    a.ok(!s2.susp["0050"]);
    a.deepStrictEqual(s2.days.slice(0, s1.days.length), s1.days);
    a.ok(dayOf(s2, s2.last).e < dayOf(s1, s1.last).e * 0.9);
  });

  it("帳對不上就停止並說明原因,之後不再推進", a => {
    const raw = market(), s = go(make(), raw, next(START, 4));
    s.cash += 1;
    const r = go(s, raw, next(START, 8));
    a.match(r.halt.why, /現金對不上/);
    a.strictEqual(R.advance(r, raw).ran.length, 0);
    a.match(R.validateState(s), /現金對不上/);
  });

  it("太久沒打開、資料接不上時停下,不猜", a => {
    const raw = market(), s = go(make(), raw, next(START, 4));
    raw.px["00631L"] = raw.px["00631L"].filter(r => r[0] > next(START, 10));
    a.match(R.advance(s, raw).error, /接不上/);
  });
});

describe("機器人 · 美股 ETF", () => {
  const withUS = over => {
    const m = market(over);
    m.px.QLD = line(60, 0.002);
    return m;
  };
  const us = () => make({ pool: IDS.concat("QLD").map(id => ({ id })) });

  it("換算成台幣,而且只用 T−1 以前的美股與匯率", a => {
    const raw = withUS({ fx: line(30, 0.0001) }), s = go(us(), raw, next(START, 3)), t = s.trades.find(x => x.id === "QLD");
    a.strictEqual(t.d, next(START));
    const p = raw.px.QLD.find(r => r[0] === START)[1], f = raw.fx.find(r => r[0] === START)[1];
    a.ok(Math.abs(t.px - p * f) < 1e-3, "用決定當晚(" + START + ")的美股收盤與匯率");
  });

  it("美股當晚休市:整批順延,不會只買不賣", a => {
    const raw = withUS();
    raw.px.QLD = raw.px.QLD.filter(r => r[0] !== START);
    const s = go(us(), raw, next(START, 4));
    a.strictEqual(on(s, next(START)).length, 0);
    a.ok(noted(s, "美股休市").length === 1);
    a.ok(on(s, next(START, 2)).some(t => t.id === "QLD"));
    s.days.forEach(d => a.ok(d.c / d.e > 0.15, "現金不可被買穿 " + d.c));
  });

  it("3 倍 ETF 單日真的漲 55% 不誤判;1 拆 2 仍會暫停", a => {
    const d = next(START, 5), up = withUS();
    up.px.QLD = set(up.px.QLD, d, p => p * 1.55);
    a.ok(!go(us(), up, next(d, 4)).susp.QLD);
    const cut = withUS();
    cut.px.QLD = set(cut.px.QLD, d, p => p / 2);
    a.ok(go(us(), cut, next(d, 4)).susp.QLD);
  });

  it("缺匯率時不推進", a => {
    a.match(R.advance(us(), withUS({ fx: [] })).error, /美元匯率/);
  });
});

describe("機器人 · 使用者操作", () => {
  it("新增標的:資料不足先不買;資料夠了下次選股才買", a => {
    const raw = market();
    raw.px["00988A"] = line(10, 0.003).slice(at("2025-02-03"));
    let s = go(make(), raw, next(START, 4));
    const cut = s.last;
    s = R.addPool(s, { id: "00988A", name: "新標的" }, next(START, 4));
    a.throws(() => R.addPool(s, { id: "00988A" }, next(START, 4)), /已經在/);
    const st = R.poolStatus(s, until(raw, next(START, 4))).find(x => x.id === "00988A");
    a.strictEqual(st.why, "wait");
    a.ok(st.have < st.need);
    const later = go(s, raw, "2025-09-10"), buy = later.trades.find(t => t.id === "00988A");
    a.ok(buy, "資料夠了應該買得到");
    a.ok(at(buy.dec) - at("2025-02-03") >= 126);
    a.ok(buy.d > cut);
  });

  it("移除標的:下一個交易日全部賣出,之後不再買", a => {
    const raw = market(), now = next(START, 6);
    let s = go(make(), raw, now);
    a.ok(s.units["0050"] > 0);
    s = go(R.removePool(s, "0050", now), raw, "2025-08-15");
    const t = s.trades.filter(x => x.id === "0050" && x.d > START);
    const last = t[t.length - 1];
    a.strictEqual(last.d, next(now), "操作當天的收盤價已經看得到,不可用它成交");
    a.match(last.why, /移出水池/);
    a.ok(!s.units["0050"]);
  });

  it("移除後再加回來可以重新買進", a => {
    const raw = market(), now = next(START, 6);
    let s = go(R.removePool(go(make(), raw, now), "0050", now), raw, next(now, 3));
    s = go(R.addPool(s, { id: "0050" }, next(now, 3)), raw, "2025-07-10");
    a.ok(s.units["0050"] > 0);
  });

  it("中途改設定:只影響之後的交易日,已發生的不改寫,並記下生效日", a => {
    const raw = market(), now = "2025-06-25", s1 = go(make(), raw, now);
    const s2 = R.changeCfg(s1, cfg({ mode: "strong" }), now);
    a.deepStrictEqual(s2.days, s1.days);
    a.deepStrictEqual(s2.trades, s1.trades);
    a.deepStrictEqual(s2.cfgs.map(c => [c.on, c.cfg.mode]), [[START, "balanced"], [now, "strong"]]);
    const s3 = go(s2, raw, "2025-07-10"), base = go(s1, raw, "2025-07-10");
    a.deepStrictEqual(s3.days.filter(d => d.d <= now), base.days.filter(d => d.d <= now));
    a.strictEqual(s3.picks.length, 2);
    a.strictEqual(base.picks.length, 4);
    a.throws(() => R.changeCfg(s1, cfg({ drift: -1 }), now), /再平衡/);
  });

  it("改設定當天收盤的成交仍用舊設定,隔天才換新的", a => {
    const raw = market(), now = next(START);
    raw.px["00631L"] = set(raw.px["00631L"], "2025-06-20", p => p * 1.5);
    const s1 = go(make(), raw, now);
    a.strictEqual(s1.last, START);
    const s = go(R.changeCfg(s1, cfg({ feeRate: 0.01 }), now), raw, "2025-07-10");
    on(s, now).forEach(t => a.strictEqual(t.fee, Math.round(t.gross * R.defaults().feeRate)));
    a.ok(on(s, now).length > 0);
    const later = s.trades.filter(t => t.d > now);
    a.ok(later.length > 0);
    later.forEach(t => a.strictEqual(t.fee, Math.round(t.gross * 0.01)));
  });

  it("改設定後,逐日與一次補算仍然相同", a => {
    const raw = market(), now = "2025-06-25";
    const s = R.removePool(R.changeCfg(go(make(), raw, now), cfg({ mode: "strong" }), now), "0050", now);
    let d = s;
    DATES.filter(x => x > now && x <= "2025-09-10").forEach(x => { d = go(d, raw, x); });
    a.deepStrictEqual(go(s, raw, "2025-09-10"), d);
  });

  it("重置:用新的資金與設定重新開始,上一輪留一行紀錄", a => {
    const raw = market(), s = go(make(), raw, "2025-07-10");
    const r = R.reset(s, { capital: 500000, cfg: cfg({ mode: "strong" }), on: "2025-07-10" });
    a.strictEqual(r.cash, 500000);
    a.strictEqual(r.trades.length + r.days.length + Object.keys(r.units).length, 0);
    a.strictEqual(r.rounds.length, 1);
    const x = r.rounds[0];
    a.deepStrictEqual([x.from, x.to, x.mdd], [START, s.last, s.mdd]);
    a.ok(Math.abs(x.ret - (dayOf(s, s.last).e / 1000000 - 1)) < 1e-12);
    a.deepStrictEqual(r.pool.map(p => p.id), IDS);
    const late = R.reset(R.changeCfg(s, cfg({ mode: "strong" }), "2025-07-10"), { capital: 500000, cfg: cfg(), on: "2025-07-10" });
    a.strictEqual(late.rounds[0].mode, "balanced", "還沒生效的模式不可以記成上一輪用的");
    a.strictEqual(R.reset(r, { capital: 1000000, cfg: cfg(), on: "2025-07-11" }).rounds.length, 2);
  });

  it("從原本設定複製標的:只帶代碼與名稱,不帶任何持倉", a => {
    const inst = [{ id: "00631L", name: "甲", tgt: 0.3, src: "tw", units: 9 }, { id: "QLD", name: "乙", src: "us" }, { id: "2330", name: "個股", src: "tw" }, { id: "" }];
    const p = R.poolFrom(inst);
    a.deepStrictEqual(p.use, [{ id: "00631L", name: "甲" }, { id: "QLD", name: "乙" }]);
    a.deepStrictEqual(p.skip, ["2330"]);
  });

  it("下次汰弱留強日避開週末與元旦", a => {
    a.strictEqual(R.nextRebalance({ last: "2026-12-18" }), "2027-01-04");
    a.strictEqual(R.nextRebalance({ last: "2026-07-31" }), "2026-08-03");
  });

  it("候選名單的代碼都合法且不重複", a => {
    a.strictEqual(new Set(R.STARTER.map(x => x.id)).size, R.STARTER.length);
    R.STARTER.forEach(x => a.ok(R.codeOk(x.id) && x.name, x.id));
  });
});

describe("機器人 · 防線", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "engine", "robot.js"), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("純函式:不碰網路、儲存、畫面,也不看現在時間", a => {
    a.ok(!/\bfetch\(|localStorage|document\.|window\.|Date\.now|new Date\(\)|Math\.random/.test(code));
  });

  it("風險、扳機、容忍帶呼叫 engine.js,不在這裡重寫門檻", a => {
    ["derivedRisk", "tripwireHeld", "offBand", "staleDays"].forEach(f => a.ok(code.includes("EG." + f + "("), f));
    const P = E.PARAMS;
    [P.TRIP_BRENT, P.TRIP_USDINR].forEach(n => a.ok(!new RegExp("[<>]=?\\s*" + n + "\\b").test(code), "寫死門檻 " + n));
  });

  it("每個策略數字都有中文說明,預設值通過檢查", a => {
    a.strictEqual(R.validateCfg(R.defaults()), null);
    R.SPEC.forEach(s => a.ok(s.label && s.note && /[\u4e00-\u9fff]/.test(s.note), s.key));
    a.deepStrictEqual(R.SPEC.filter(s => s.verified === true).map(s => /^https:\/\//.test(s.source)), [true, true], "標示已查證的都要附連結");
    a.match(R.validateCfg(cfg({ balancedMax: 2.5 })), /整數/);
    a.match(R.validateCfg(cfg({ feeRate: "0.1" })), /數字/);
    a.match(R.validateCfg(cfg({ shortDays: 200 })), /天數/);
  });

  it("載入 robot.js 不改動 engine.js 的 PARAMS", a => {
    const spec = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "engine", "engine.json"), "utf8")).params;
    go(realState("strong"), real);
    a.deepStrictEqual(JSON.parse(JSON.stringify(E.PARAMS)), spec);
  });
});

/* ── 給畫面用的整理:摘要、配置對照、攻防統計、交易分組 ── */
describe("機器人 · 白話摘要與統計", () => {
  const Z = require("./data/robot-prices.json").series, px = {};
  for (const k in Z) { const id = k.replace(".TW", ""); if (R.codeOk(id)) px[id] = Z[k]; }
  const all = { px, spx: Z["^GSPC"], vix: Z["^VIX"], brent: Z["BZ=F"], inr: Z["USDINR=X"], fx: Z["TWD=X"] };
  const until = d => { const f = h => h.filter(r => r[0] <= d), o = { px: {} }; for (const k in all) if (k === "px") for (const i in px) o.px[i] = f(px[i]); else o[k] = f(all[k]); return o; };
  const fresh = () => R.create({ capital: 1000000, cfg: R.defaults(), on: "2025-06-02", pool: Object.keys(px).map(id => ({ id, name: "" })) });
  const full = R.advance(fresh(), all).state;

  it("每一筆真實交易的原因都分得出種類,日期由新到舊,一筆不漏", a => {
    const G = R.tradeDays(full);
    a.strictEqual(G.reduce((n, g) => n + g.list.length, 0), full.trades.length);
    G.forEach((g, i) => { if (i) a.ok(G[i - 1].d > g.d); a.ok(R.kindText(g.kind).length > 3); a.strictEqual(g.buy + g.sell, g.list.length); });
    const seen = {}; G.forEach(g => { seen[g.kind] = 1; });
    ["start", "month", "trim", "release"].forEach(k => a.ok(seen[k], "真實價格應該出現 " + k));
  });
  it("篩選只留符合的買賣與標的", a => {
    const id = full.trades[0].id;
    R.tradeDays(full, { side: "sell", id }).forEach(g => g.list.forEach(t => { a.strictEqual(t.side, "sell"); a.strictEqual(t.id, id); }));
    a.strictEqual(R.tradeDays(full, { side: "buy", id: "NONE" }).length, 0);
  });
  it("一句話摘要:每一天都講得出動作、原因、接下來,而且和狀態一致", a => {
    let s = fresh(), b = R.brief(s);
    a.match(b.title, /等待第一個交易日/);
    for (const d of px["00631L"].map(r => r[0]).filter(d => d > "2025-06-02").filter((_, i) => i % 7 === 0)) {
      s = R.advance(s, until(d)).state; b = R.brief(s);
      [b.title, b.why, b.next].forEach(x => a.ok(typeof x === "string" && x.length > 3 && !/undefined|NaN|null/.test(x), d + " " + x));
      if (s.pend) { a.match(b.title, /收盤後決定/); a.match(b.next, /下一個交易日/); }
      else if (s.risk) a.match(b.next, /防守中/); else a.match(b.next, /下次換股預計 20\d\d-/);
    }
    s.halt = { d: "2026-01-02", why: "現金對不上" };
    a.strictEqual(R.brief(s).tone, "bad"); a.match(R.brief(s).next, /重置/);
  });
  it("配置對照:目前比重加上現金等於 100%,目標和選股一致", a => {
    const x = R.allocation(full), sum = x.rows.reduce((n, r) => n + r.w, x.cash.w);
    a.ok(Math.abs(sum - 1) < 1e-9, "合計 " + sum);
    full.picks.forEach(id => a.ok(x.rows.some(r => r.id === id), id + " 入選就要列出來"));
  });
  it("攻防分開算:兩段相乘等於整段報酬,費用等於逐筆加總", a => {
    const s = R.stats(full), D = full.days.filter(d => d.e != null && d.b != null);
    a.ok(Math.abs((1 + s.on.e) * (1 + s.off.e) - D[D.length - 1].e / D[0].e) < 1e-9);
    a.ok(Math.abs((1 + s.on.b) * (1 + s.off.b) - D[D.length - 1].b / D[0].b) < 1e-9);
    a.strictEqual(s.on.n + s.off.n, D.length - 1);
    a.strictEqual(s.fee, full.trades.reduce((n, t) => n + t.fee + t.tax, 0));
  });
});

describe("機器人 · 備份與還原", () => {
  const E = require("../engine/engine.js");
  const Z = require("./data/robot-prices.json").series, px = {};
  for (const k in Z) { const id = k.replace(".TW", ""); if (R.codeOk(id)) px[id] = Z[k]; }
  const st = R.advance(R.create({ capital: 1000000, cfg: R.defaults(), on: "2025-06-02", pool: Object.keys(px).map(id => ({ id, name: "S&P <測試>" })) }),
    { px, spx: Z["^GSPC"], vix: Z["^VIX"], brent: Z["BZ=F"], inr: Z["USDINR=X"], fx: Z["TWD=X"] }).state;
  const edit = f => { const s = JSON.parse(JSON.stringify(st)); f(s); return R.readBackup(R.backup(s)).error; };

  it("匯出再還原,內容完全一樣", a => { a.deepStrictEqual(R.readBackup(R.backup(st)).state, st); });
  it("真實持倉和機器人的備份互相拒收", a => {
    a.match(E.validateImport(JSON.parse(R.backup(st))), /機器人/);
    a.match(R.readBackup(JSON.stringify({ units: { A: 1 }, inst: [] })).error, /真實持倉/);
  });
  it("被改過或損壞的檔案整份拒絕", a => {
    a.ok(R.readBackup("{").error); a.ok(R.readBackup("null").error); a.ok(R.readBackup('{"kind":"etf2x.robot"}').error);
    a.match(edit(s => { s.cash += 1; }), /現金對不上/);
    a.match(edit(s => { s.days[0].d = "<img src=x>"; }), /不允許的字元/);
    a.match(edit(s => { s.pool[0].sym = "OTHER"; }), /代碼/);
    a.ok(edit(s => { s.pool = [null]; }));
  });
});
