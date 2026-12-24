/**
 * 三層攻守引擎 — 共用決策核心(單一真相)
 *
 * 這個模組是純函式:不碰 DOM、不發網路請求、不讀 localStorage。
 * 三個消費端共用同一份邏輯:
 *   1. PWA (index.html)      — 使用者操作介面
 *   2. 每日監控 (GitHub Actions) — 例外才通知
 *   3. 測試套件 (test/)       — 驗證前兩者
 *
 * 參數以本檔的 PARAMS 為唯一真相;engine.json 由 dump-params.js 產生,
 * 供非 JavaScript 的消費端(回測 Python)讀取,請勿手動編輯該檔。
 *
 * 瀏覽器:以 <script src> 載入後掛在 window.ETFEngine
 * Node  :require("./engine/engine.js")
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ETFEngine = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /* ── 參數 ────────────────────────────────────────────────────────────
     BASE  基準現金水位
     DEF   風險期防禦現金水位
     CAP   單次減碼上限(佔持股比例)
     T30   首撥門檻(回撤)
     DRIFT 容忍帶(相對目標權重)
     PREM  溢價警告門檻 %
     STALE 市場資料可接受的最大延遲天數
     LADDER 分層抄底階梯 [[回撤門檻, 現金目標], ...] 必須由深到淺排列
     REARM  回補遲滯:回升需超過門檻 + REARM 才鬆綁,避免在門檻上來回跳
     VIX_THRESHOLD / SMA_MONTHS 風險旗標的判定條件,
       與 Worker 的 /signal 一致,用於獨立複核伺服器端的判斷
     TRIP_BRENT / TRIP_USDINR 00653L 出場扳機的兩個門檻,同樣用於複核
  ─────────────────────────────────────────────────────────────────── */
  var PARAMS = {
    BASE: 0.20,
    DEF: 0.50,
    CAP: 0.50,
    T30: -0.30,
    DRIFT: 0.25,
    PREM: 1.0,
    STALE: 4,
    LADDER: [[-0.50, 0.05], [-0.40, 0.10]],
    REARM: 0.05,
    VIX_THRESHOLD: 32,
    SMA_MONTHS: 12,
    /* 00653L 扳機門檻。權威計算在 Worker(原始碼不在本 repo),
       這裡放一份是為了讓三個顯示處不再各自寫死數字;
       兩邊是否一致由 contract.test.js 以 tripwireArmed 複核,不一致即紅燈。 */
    TRIP_BRENT: 90,
    TRIP_USDINR: 96,
    /* 扳機的解除門檻(遲滯)。觸發仍是兩條件同時嚴格大於上面那組;
       觸發之後要任一條件跌破這組才算解除,而不是一掉回 96 就解除。
       2026-10 INR 在 96 上下來回(10-09 96.72 → 10-12 95.76),
       沒有遲滯就是一天觸發、隔幾天解除、再一天又觸發。
       遲滯只在本 repo 這一側(監控與網頁),Worker 的 armed 仍是無狀態的,
       contract.test.js 照舊以 tripwireArmed 複核觸發條件。 */
    TRIP_BRENT_OFF: 88,
    TRIP_USDINR_OFF: 95.5,
    /* 再平衡下單門檻:變動金額低於總值這個比例就不動(避免碎單) */
    MIN_TRADE_FRACTION: 0.005,
    /* 現金偏離判定時給的容差,對應 makePlan 的 cf < DEF - EPS */
    CASH_EPS: 0.001
  };

  /* ── 基礎判斷 ─────────────────────────────────────────────────── */

  /** 正數且有限。價格、匯率一律用這個把關 */
  function isPos(x) { return Number.isFinite(x) && x > 0; }

  /** null 與 "" 用 + 轉型都會變成 0 並通過 Number.isFinite,必須先擋掉 */
  function numOk(x) { return x != null && x !== "" && Number.isFinite(+x); }

  /** 有填代碼才算一檔真實標的。空白列不抓價、不佔權重、不擋月檢 */
  function hasId(x) { return !!(x && x.id && String(x.id).trim()); }

  /** 從標的清單取出有效標的 */
  function live(inst) { return (Array.isArray(inst) ? inst : []).filter(hasId); }

  /**
   * 目標權重總和。標的的 tgt 是「相對權重」,實際目標需除以此總和正規化。
   * 空白列不計入——否則真實標的會被等比稀釋,等於有資金被永遠買不到的標的佔住。
   *
   * 可能回傳 0(全部權重為 0)。呼叫端必須先擋下,不可直接當分母——
   * 原本這裡退回預設值 0.8 以免除以零,但那只是讓每檔目標都算成 0,
   * 結果是「建議清倉」且所有不變量都通過。掩蓋錯誤比爆掉更危險。
   */
  function weightSum(inst) {
    var t = 0;
    live(inst).forEach(function (i) { t += (+i.tgt || 0); });
    return t;
  }

  /** 單一標的的目標權重(佔總資產),已扣除現金水位並正規化 */
  function targetWeight(i, tc, inst) {
    return (1 - tc) * (+i.tgt || 0) / weightSum(inst);
  }

  /**
   * 權重是否超出容忍帶。makePlan 的動作判定與 PWA 持倉卡的 ⚠ 標記
   * 必須是同一條規則——原本兩邊各寫一次,改 DRIFT 只會改到一邊。
   */
  function offBand(w, tg, P) {
    P = P || PARAMS;
    return Math.abs(w - tg) > P.DRIFT * tg;
  }

  /* ── 估值 ─────────────────────────────────────────────────────── */

  /** 標的報價換算為台幣。美股標的需要匯率,取不到即視為無報價 */
  function priceTWD(i, prices, fx) {
    var p = prices ? prices[i.id] : null;
    if (!isPos(p)) return null;
    return i.src === "us" ? (isPos(fx) ? p * fx : null) : p;
  }

  /** 標的持倉市值(台幣) */
  function valueTWD(i, units, prices, fx) {
    var pt = priceTWD(i, prices, fx);
    if (pt == null) return null;
    var r = ((units && units[i.id]) || 0) * pt;
    return Number.isFinite(r) ? r : null;
  }

  /**
   * 組合估值。
   * miss 為真代表「有持股但拿不到報價」——此時所有金額都不可信,
   * 呼叫端必須中止,不可更新峰值與分層狀態。
   */
  function totals(ctx) {
    var units = ctx.units || {}, inv = 0, miss = false;
    live(ctx.inst).forEach(function (i) {
      var v = valueTWD(i, units, ctx.prices, ctx.fx);
      if (v == null) { if ((units[i.id] || 0) > 0) miss = true; return; }
      inv += v;
    });
    var cash = (ctx.cashTWD || 0) + ((ctx.cashUSD || 0) * (isPos(ctx.fx) ? ctx.fx : 0));
    return { inv: inv, cash: cash, V: inv + cash, miss: miss };
  }

  /* ── OCR 代碼修補 ─────────────────────────────────────────────
     截圖辨識把代碼結尾的 L 認成 1 的機率極高(00647L → 006471),而台股
     槓桿 ETF 每一檔都以 L 結尾。代碼對不上的那一列不會進解析表,也不會
     被列進 unknown——整列無聲消失,畫面上沒有任何線索,比認錯更糟。

     修補規則刻意很窄,因為這是在決定「這一列的錢屬於哪一檔」:
       1. 只比對設定頁裡實際存在的代碼(封閉集合,不是開放式猜測)
       2. 長度必須相同,且只准差一個字元
       3. 那個字元必須與目標字元同屬一個已知的互混群組
       4. 符合條件的目標必須唯一;兩個都像就不改
     修完仍要過 parseBrokerPaste 的「股數 × 現價 ≈ 市值」才會標成確定。

     parseBrokerPaste 刻意不呼叫這個函式:打字打錯的 006471 不該被悄悄
     改成 00647L。只有 OCR 的輸出才走這一條,由呼叫端決定。
  ─────────────────────────────────────────────────────────────── */

  /* 互混是雙向的:OCR 可能把 1 看成 l,也可能把 L 看成 1,所以用群組不用對照表 */
  /* 「.」跟 L 同一組是實測逼出來的:合成截圖裡 00647L 被認成 00647.,
     而代碼對不上的那一列會整列消失——現在「貼上的就是完整庫存」,
     消失等於那個部位被歸零。句點只跟豎筆那一組混,不跟數字混。 */
  var OCR_GROUPS = ["1lI|L.", "0OoDQ", "5S", "8B", "2Z", "6G", "9g"];

  function sameOcrGroup(a, b) {
    for (var i = 0; i < OCR_GROUPS.length; i++) {
      if (OCR_GROUPS[i].indexOf(a) >= 0 && OCR_GROUPS[i].indexOf(b) >= 0) return true;
    }
    return false;
  }

  /**
   * 把 OCR 文字裡「差一個易混字元就等於某個已設定代碼」的 token 修回去。
   * @param text 辨識出來的整段文字
   * @param inst 設定頁的標的清單
   * @returns 修補後的文字(沒有命中就原樣回傳)
   */
  function fixOcrCodes(text, inst) {
    var ids = (inst || []).map(function (i) { return String(i && i.id); })
      .filter(function (x) { return /^[0-9A-Za-z]{3,10}$/.test(x); });
    if (!ids.length) return String(text == null ? "" : text);
    /* token 要含「.」,否則 00647. 會在句點處斷成 00647(長度 5),
       跟長度 6 的代碼永遠對不上,修補根本輪不到上場。
       只准換一個字元、且必須唯一命中,所以 184.85 這種價格不會被
       改成代碼——跟任何代碼都差超過一個字元。 */
    return String(text == null ? "" : text).replace(/[0-9A-Za-z|.]{3,10}/g, function (tok) {
      if (ids.indexOf(tok) >= 0) return tok;
      var hit = null;
      for (var n = 0; n < ids.length; n++) {
        var id = ids[n];
        if (id.length !== tok.length) continue;
        var diff = -1, ok = true;
        for (var k = 0; k < id.length; k++) {
          if (tok[k] === id[k]) continue;
          if (diff >= 0 || !sameOcrGroup(tok[k], id[k])) { ok = false; break; }
          diff = k;
        }
        if (!ok || diff < 0) continue;
        /* 兩個代碼都只差一個字元時無從選擇,寧可不改也不要改錯一檔 */
        if (hit) return tok;
        hit = id;
      }
      return hit || tok;
    });
  }

  /* ── 成本與損益 ───────────────────────────────────────────────
     cost 是「這一檔的總成本(台幣)」,與券商畫面的「平均成本」帳務模式一致。
     null 代表「不知道成本」——不知道就說不知道,不要用現價倒推一個假的。
  ─────────────────────────────────────────────────────────────── */

  /**
   * 單一標的的未實現損益。
   * @returns {cost, value, pnl, pct} 任何一項算不出來即為 null
   */
  function pnlOf(i, units, cost, prices, fx) {
    var v = valueTWD(i, units, prices, fx);
    var c = (cost && cost[i.id] != null) ? +cost[i.id] : null;
    /* 0 股就沒有「未實現」損益。手動把股數改成 0 時成本還留著,不可算成賠光 */
    if (!((units && units[i.id]) > 0)) c = null;
    if (v == null || c == null || !Number.isFinite(c)) {
      return { cost: Number.isFinite(c) ? c : null, value: v, pnl: null, pct: null };
    }
    return { cost: c, value: v, pnl: v - c, pct: c > 0 ? v / c - 1 : null };
  }

  /** 整個組合的成本與未實現損益。只計入成本已知且報價取得到的標的 */
  function pnlTotal(ctx) {
    var cost = 0, value = 0, missing = 0;
    live(ctx.inst).forEach(function (i) {
      var r = pnlOf(i, ctx.units, ctx.cost, ctx.prices, ctx.fx);
      if (r.pnl == null) { if ((ctx.units && ctx.units[i.id]) > 0) missing++; return; }
      cost += r.cost; value += r.value;
    });
    return {
      cost: cost, value: value, pnl: value - cost,
      pct: cost > 0 ? value / cost - 1 : null,
      missing: missing
    };
  }

  /**
   * 計畫執行後的成本(平均成本法)。
   *
   * 買進把成交金額加進成本;賣出按比例扣成本,剩下的股數平均成本不變。
   * 本來就不知道成本的標的仍然回傳 null——執行一次買賣不會讓它變成已知。
   * 不維護這份成本的話,下個月的損益就是錯的,比不顯示損益更糟。
   */
  function costAfter(cost0, units0, plan, ctx) {
    var out = {}, c0 = cost0 || {}, u0 = units0 || {};
    var byId = {};
    live(ctx.inst).forEach(function (i) { byId[i.id] = i; });
    Object.keys(plan.units || {}).forEach(function (id) {
      var before = u0[id] || 0, after = plan.units[id];
      var c = (c0[id] == null || !Number.isFinite(+c0[id])) ? null : +c0[id];
      if (c === null && !(before === 0 && after > 0)) { out[id] = null; return; }
      /* 從 0 股買進時成本就是這次的成交金額——這一檔的成本從此已知。
         手動改成 0 股時舊成本可能還留著,不可以加回來 */
      if (before === 0) c = 0;
      if (after === before) { out[id] = c; return; }
      if (after < before) { out[id] = before > 0 ? c * (after / before) : 0; return; }
      var pt = byId[id] ? priceTWD(byId[id], ctx.prices, ctx.fx) : null;
      out[id] = pt == null ? null : c + (after - before) * pt;
    });
    return out;
  }

  /* ── 分層抄底階梯 ─────────────────────────────────────────────── */

  /**
   * 依回撤決定目標現金水位,含回補遲滯。
   * @param dd   目前回撤(負值,例如 -0.42)
   * @param prev 上一次的目標現金水位
   */
  function tierTarget(dd, prev, P) {
    P = P || PARAMS;
    var want = P.BASE;
    for (var k = 0; k < P.LADDER.length; k++) {
      if (dd <= P.LADDER[k][0]) { want = P.LADDER[k][1]; break; }
    }
    /* want > prev 代表要「鬆綁」回較高的現金水位。
       此時要求回撤必須明顯改善(超過原門檻 + REARM)才放行,
       否則在門檻上下抖動會造成反覆進出。 */
    if (want > prev) {
      var cur = null;
      for (var j = 0; j < P.LADDER.length; j++) {
        if (P.LADDER[j][1] === prev) { cur = P.LADDER[j]; break; }
      }
      if (cur && dd <= cur[0] + P.REARM) return prev;
    }
    return want;
  }

  /* ── Worker 訊號驗證 ──────────────────────────────────────────── */

  /**
   * 驗證 /signal 回應。回傳 null 代表通過,否則回傳原因字串。
   *
   * 整套策略的安全性都掛在 risk_flag 上。欄位缺漏時絕不可當成「沒有風險」,
   * 一律 fail closed:實測缺 risk_flag 的回應會讓 SPX 破線 + VIX 48 的
   * 崩盤盤面顯示成正常期,並建議加碼。
   */
  function validateSignal(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return "Worker /signal 回應格式錯誤";
    if (s.risk_flag == null) return "回應缺少風險旗標 risk_flag";
    /* 字串 "false" 會被當成 true、0 會被當成 false:不猜,只收是非值 */
    if (typeof s.risk_flag !== "boolean") return "風險旗標 risk_flag 不是是非值";
    if (!s.spx || !numOk(s.spx.last) || !numOk(s.spx.sma12m) || +s.spx.sma12m <= 0) return "SPX 資料缺漏或無效";
    if (!s.vix || !numOk(s.vix.last)) return "VIX 資料缺漏或無效";
    if (!s.asof || !s.asof.spx) return "回應缺少資料日期 asof.spx";
    return null;
  }

  /**
   * 由原始指標獨立重算風險旗標,不看 s.risk_flag。
   * 用於複核 Worker 的伺服器端判斷——兩者不一致代表某一邊有問題。
   */
  function derivedRisk(s, P) {
    P = P || PARAMS;
    if (validateSignal(s)) return null;          // 資料不足以判斷
    return (+s.spx.last < +s.spx.sma12m) || (+s.vix.last > P.VIX_THRESHOLD);
  }

  /** Worker 的 risk_flag 與本地重算是否相符 */
  function riskAgrees(s, P) {
    var d = derivedRisk(s, P);
    if (d === null) return null;
    return !!s.risk_flag === d;
  }

  /**
   * 由原始油價與匯率獨立重算 00653L 扳機,不看 s.tripwire.armed。
   * 回傳 null 代表資料不足以判斷。與 derivedRisk 同一個用途:
   * 門檻搬進 PARAMS 之後,必須有人盯著 Worker 有沒有跟著一致。
   */
  function tripwireArmed(s, P) {
    P = P || PARAMS;
    var t = s && s.tripwire;
    if (!t || !numOk(t.brent) || !numOk(t.usdinr)) return null;
    return +t.brent > P.TRIP_BRENT && +t.usdinr > P.TRIP_USDINR;
  }

  /**
   * 含遲滯的扳機狀態。wasArmed 是上一次的結果(每日監控的心跳)。
   *
   * 觸發:以 Worker 的 armed 為準(它是權威計算);armed 不是布林時退回本地重算。
   * 維持:先前已觸發、且 Brent ≥ TRIP_BRENT_OFF 且 INR ≥ TRIP_USDINR_OFF。
   * 也就是任一條件「跌破」解除門檻才解除。
   *
   * 回傳 null 代表資料不足以判斷——呼叫端必須保留前次狀態,不可當成解除:
   * 拿不到資料就把扳機關掉,等於在最需要它的時候把它關掉。
   */
  function tripwireHeld(wasArmed, s, P) {
    P = P || PARAMS;
    var t = s && s.tripwire;
    if (!t) return null;
    var entry = typeof t.armed === "boolean" ? t.armed : tripwireArmed(s, P);
    if (entry === true) return true;
    if (!wasArmed) return entry;
    if (!numOk(t.brent) || !numOk(t.usdinr)) return null;
    return +t.brent >= P.TRIP_BRENT_OFF && +t.usdinr >= P.TRIP_USDINR_OFF;
  }

  /**
   * 驗證匯入的狀態檔。回傳 null 代表通過,否則回傳拒絕原因字串。
   *
   * 匯入是這個 App 唯一的不信任輸入——它整份覆蓋 localStorage。
   * 刻意「拒絕」而非「自動夾取」:悄悄把 -500 股修成 0,會讓一份損壞的備份
   * 繼續產生看起來正常的投資建議,使用者永遠不知道資料壞過。
   * 實測負股數會造出 -70% 的假回撤,觸發分層抄底最深一格,並寫進峰值永久污染。
   *
   * (設定頁即時輸入的數字由 readUI 夾取,那是當下的輸入,不是損壞的檔案。)
   */
  function validateImport(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return "最外層必須是一個物件";
    if (o.kind === "etf2x.robot") return "這是機器人的備份,請到「機器人」頁匯入。真實持倉沒有變動";
    /* 別的 JSON 檔每一項都「沒有寫錯」,會整份通過然後把持倉清空。空物件例外:等同全新啟動 */
    var known = ["units", "inst", "cost", "prem", "log", "peak", "tierTc", "cashTWD", "cashUSD", "cap", "worker", "seen", "backupOn"];
    if (Object.keys(o).length && !known.some(function (x) { return x in o; })) return "這不是 2x 配置台的備份檔。真實持倉沒有變動";
    if (o.units != null) {
      if (typeof o.units !== "object" || Array.isArray(o.units)) return "units 必須是物件";
      for (var k in o.units) {
        if (!Number.isInteger(o.units[k]) || o.units[k] < 0) {
          return "持股必須是非負整數:" + k + " = " + o.units[k];
        }
      }
    }
    if (o.inst != null) {
      if (!Array.isArray(o.inst)) return "inst 必須是陣列";
      for (var n0 = 0; n0 < o.inst.length; n0++) {
        var it = o.inst[n0];
        if (!it || typeof it !== "object" || Array.isArray(it) || (it.id != null && typeof it.id !== "string")) return "標的清單第 " + (n0 + 1) + " 列格式錯誤";
        /* 負權重會算出負股數的訂單 */
        if (it.tgt != null && !(Number.isFinite(it.tgt) && it.tgt >= 0)) return "目標權重必須是非負數:" + it.id + " = " + it.tgt;
        if (it.src != null && it.src !== "tw" && it.src !== "us") return "標的來源必須是 tw 或 us:" + it.id + " = " + it.src;
      }
    }
    if (o.log != null && !(Array.isArray(o.log) && o.log.every(function (x) { return typeof x === "string"; }))) return "log 必須是文字陣列";
    if (o.prem != null) {
      if (typeof o.prem !== "object" || Array.isArray(o.prem)) return "prem 必須是物件";
      for (var pk in o.prem) if (o.prem[pk] !== null && !Number.isFinite(o.prem[pk])) return "溢價必須是數字或 null:" + pk + " = " + o.prem[pk];
    }
    if (o.worker != null && o.worker !== "" && !(typeof o.worker === "string" && /^https?:\/\//.test(o.worker))) return "worker 必須是 http(s) 網址";
    if (o.cost != null) {
      if (typeof o.cost !== "object" || Array.isArray(o.cost)) return "cost 必須是物件";
      for (var ck in o.cost) {
        var cv = o.cost[ck];
        /* null 是合法的:代表「這一檔的成本不知道」,與 0 不同 */
        if (cv !== null && !(Number.isFinite(cv) && cv >= 0)) {
          return "成本必須是非負數或 null:" + ck + " = " + cv;
        }
      }
    }
    var nonNeg = ["peak", "cashTWD", "cashUSD", "cap"];
    for (var n = 0; n < nonNeg.length; n++) {
      var v = o[nonNeg[n]];
      if (v != null && !(Number.isFinite(v) && v >= 0)) return nonNeg[n] + " 必須是非負數:" + v;
    }
    if (o.seen != null && !seenOk(o.seen)) return "上次檢查的快照(seen)格式錯誤";
    if (o.backupOn != null && !/^\d{4}-\d\d-\d\d$/.test(o.backupOn)) return "backupOn 必須是日期:" + o.backupOn;
    if (o.tierTc != null) {
      var lo = PARAMS.LADDER.reduce(function (m, a) { return Math.min(m, a[1]); }, PARAMS.BASE);
      var hi = Math.max(PARAMS.BASE, PARAMS.DEF);
      if (!(Number.isFinite(o.tierTc) && o.tierTc >= lo && o.tierTc <= hi)) {
        return "tierTc 必須落在 [" + lo + ", " + hi + "]:" + o.tierTc;
      }
    }
    return null;
  }

  /**
   * 帶日期的報價 [日期, 價格] → 價格;太舊、沒有日期或不是正數都回 null(當成缺價)。
   * /tw 的 month_daily 用民國日期(115/12/22),其他端點用西元。
   */
  function freshPrice(row, today, P) {
    P = P || PARAMS;
    if (!Array.isArray(row) || !isPos(+row[1])) return null;
    var roc = /^(\d{2,3})\/(\d\d)\/(\d\d)$/.exec(row[0]);
    var d = roc ? (+roc[1] + 1911) + "-" + roc[2] + "-" + roc[3] : row[0];
    return staleDays({ asof: { spx: d } }, today) <= P.STALE ? +row[1] : null;
  }

  /** 燈號能不能信:旗標與原始指標矛盾,或資料過期。可信回空字串(無效的訊號由 validateSignal 說) */
  function signalDoubt(s, today, P) {
    P = P || PARAMS;
    if (riskAgrees(s, P) === false) return "風險燈號與指標不一致";
    if (s && s.live) return "美股還沒收盤,拿不到收盤價";
    return staleDays(s, today) > P.STALE ? "市場資料過期" : "";
  }

  /** 市場資料裡最舊的那個日期。風險燈號要 S&P 500 和 VIX 都新才算數;來源沒給 VIX 日期時只看前者 */
  /** 真的存在的 YYYY-MM-DD。斜線日期、2026-02-30、空字串都不算 */
  function isDate(d) {
    var t = typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d) ? Date.parse(d + "T00:00:00Z") : NaN;
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
  }

  function oldestAsof(s) {
    var a = s && s.asof;
    if (!a) return null;
    /* S&P 500 的日期壞掉時照實回傳,讓過期檢查擋下,不可以拿 VIX 的蓋過去 */
    if (!isDate(a.spx)) return a.spx;
    return a.vix != null && !(isDate(a.vix) && a.vix >= a.spx) ? a.vix : a.spx;
  }

  /** 市場資料延遲天數。today 為 YYYY-MM-DD 字串 */
  function staleDays(s, today) {
    if (!s || !s.asof || !isDate(oldestAsof(s))) return Infinity;
    var d = Math.floor((Date.parse(today) - Date.parse(oldestAsof(s))) / 864e5);
    return Number.isFinite(d) ? d : Infinity;
  }

  /** 每日監控幾天沒更新。5 天以內回 0:週末不跑、排程常延到隔天,中間再斷線一天也還算正常 */
  function monitorLag(checkedAt, today) {
    var d = Math.floor((Date.parse(today) - Date.parse(String(checkedAt).slice(0, 10))) / 864e5);
    return d > 5 ? d : 0;
  }

  /** 該不該提醒備份:null 不用;0 從沒備份過;正數是距離上次幾天。一個月用一次,所以超過 35 天才提醒 */
  function backupDue(on, today) {
    var d = Math.floor((Date.parse(today) - Date.parse(on)) / 864e5);
    return Number.isFinite(d) ? (d > 35 ? d : null) : 0;
  }

  /* ── 美股收盤日 ────────────────────────────────────────────────
     來源:NYSE 官方 https://www.nyse.com/markets/hours-calendars(2026-12-24 查)。
     只收官方公布的年份,用到沒有的年份時 usClose().known 是 false,畫面要說出來。
     每年底到同一頁補下一年。1 = 全天休市,寫成名稱給畫面用。 */
  var US_CLOSED = {
    "2026-01-01": "元旦", "2026-01-19": "金恩紀念日", "2026-02-16": "華盛頓誕辰", "2026-04-03": "耶穌受難日",
    "2026-05-25": "陣亡將士紀念日", "2026-06-19": "六月節", "2026-07-03": "國慶日補假", "2026-09-07": "勞動節",
    "2026-11-26": "感恩節", "2026-12-25": "聖誕節",
    "2027-01-01": "元旦", "2027-01-18": "金恩紀念日", "2027-02-15": "華盛頓誕辰", "2027-03-26": "耶穌受難日",
    "2027-05-31": "陣亡將士紀念日", "2027-06-18": "六月節補假", "2027-07-05": "國慶日補假", "2027-09-06": "勞動節",
    "2027-11-25": "感恩節", "2027-12-24": "聖誕節補假",
    "2028-01-17": "金恩紀念日", "2028-02-21": "華盛頓誕辰", "2028-04-14": "耶穌受難日", "2028-05-29": "陣亡將士紀念日",
    "2028-06-19": "六月節", "2028-07-04": "國慶日", "2028-09-04": "勞動節", "2028-11-23": "感恩節", "2028-12-25": "聖誕節"
  };
  /* 紐約時間 13:00 提早收盤 */
  var US_EARLY = { "2026-11-27": 1, "2026-12-24": 1, "2027-11-26": 1, "2028-07-03": 1, "2028-11-24": 1 };
  var US_YEARS = [2026, 2028];
  var SETTLE_MIN = 30; /* 收盤後 30 分鐘才當成定案:VIX 比股市晚 15 分鐘收,來源也要時間更新 */

  function usOpen(d) { var w = new Date(d).getUTCDay(); return w !== 0 && w !== 6 && !US_CLOSED[d]; }
  function addDay(d, n) { return new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); }

  /**
   * 某個時刻「已經收盤」的最近一個美股交易日。t 是毫秒或日期字串;
   * 字串 YYYY-MM-DD 當成台北當天早上 8 點(前一晚的美股一定收盤了)。
   * 時區交給瀏覽器內建的資料庫,夏令與冬令不必自己算。
   * 回傳 {d, known: 用到的年份都有官方休市表, shut: 紐約今天整天不開盤的原因或空字串}
   */
  function usClose(t) {
    var ms = typeof t === "string" ? Date.parse(t) : t == null ? NaN : +t, p = {};
    if (!Number.isFinite(ms)) return { d: null, known: false, shut: "" };
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    var ny = p.year + "-" + p.month + "-" + p.day, min = +p.hour * 60 + +p.minute, d = ny;
    if (!usOpen(d) || min < (US_EARLY[d] ? 780 : 960) + SETTLE_MIN) do { d = addDay(d, -1); } while (!usOpen(d));
    var ok = function (x) { return +x.slice(0, 4) >= US_YEARS[0] && +x.slice(0, 4) <= US_YEARS[1]; };
    return { d: d, known: ok(d) && ok(ny), shut: usOpen(ny) ? "" : US_CLOSED[ny] || "週末" };
  }

  /**
   * 市場資料現在是哪一種狀態,給畫面用。閘門不看這裡(閘門看 staleDays 與 STALE)。
   * kind:latest 已是最新收盤;shut 也是最新,而且今天休市所以不會有新的;
   *       behind 真的落後,lacks 是缺哪一項、n 是少幾個交易日;none 沒有日期
   */
  function freshness(s, t) {
    var c = usClose(t), n = openDaysBehind(s, t), a = (s && s.asof) || {};
    if (!c.d || !isDate(oldestAsof(s))) return { kind: "none", want: c.d, known: c.known, n: n, lacks: [] };
    var lacks = [["S&P 500", a.spx], ["VIX", a.vix]].filter(function (x) { return x[1] != null && x[1] < c.d; }).map(function (x) { return x[0]; });
    return { kind: n > 0 ? "behind" : c.shut ? "shut" : "latest", want: c.d, known: c.known, shut: c.shut, n: n, lacks: lacks };
  }

  /** 最近 SMA_MONTHS 個月的月底收盤平均,含當月最新一筆;i 是最後一筆的位置。
      與 Worker /signal 的 sma12m 同一個算法(2026-12-21 對出 7311.35)。資料不足回 null */
  function monthSma(h, i) {
    var sum = 0, n = 0, m = "";
    for (; i >= 0 && n < PARAMS.SMA_MONTHS; i--) {
      var k = h[i][0].slice(0, 7);
      if (k !== m) { m = k; sum += h[i][1]; n++; }
    }
    return n === PARAMS.SMA_MONTHS ? sum / n : null;
  }

  /**
   * 把 /signal 校正成「最近一個已收盤交易日」的數字。
   *
   * /signal 給的是最新成交價:美股盤中抓到的不是收盤價,而且會被快取整整一天。
   * 2026-12-05 盤中 7332 在均線之上,當天收盤 7297 其實已經跌破——照盤中價就會漏掉風險期。
   * quotes 是 /quotes?symbols=^GSPC,^VIX 的回應(歷史收盤);抓不到就傳 null。
   *
   * - 有收盤價:用它重組數字與旗標(旗標原本就和指標矛盾的不修,留給閘門擋)
   * - 沒有收盤價、而 /signal 帶的是還沒收盤那天:標 live,閘門會擋下
   */
  function settleSignal(s, quotes, t) {
    if (validateSignal(s)) return s;
    if ("live" in s) { s = Object.assign({}, s); delete s.live; }
    var top = usClose(t).d;
    /* 日期看不懂就原樣留給閘門擋,不可用歷史收盤默默蓋掉 */
    if (!top || !isDate(oldestAsof(s))) return s;
    var cut = function (k) {
      var h = quotes && quotes[k] && quotes[k].history;
      return (Array.isArray(h) ? h : []).filter(function (r) {
        return Array.isArray(r) && isDate(r[0]) && isPos(+r[1]) && r[0] <= top;
      }).map(function (r) { return [r[0], +r[1]]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    };
    var x = cut("^GSPC"), v = cut("^VIX"), i = x.length - 1, a = s.asof;
    var sma = monthSma(x, i), live = a.spx > top || (a.vix != null && a.vix > top);
    /* 收盤價比 /signal 還舊:沒有更好的可換 */
    if (sma === null || !v.length || (x[i][0] < a.spx && a.spx <= top)) return live ? Object.assign({}, s, { live: true }) : s;
    if (riskAgrees(s) === false) return s;
    v = v.filter(function (r) { return r[0] <= x[i][0]; });
    if (!v.length) return live ? Object.assign({}, s, { live: true }) : s;
    /* 訊號裡的 VIX 已經收盤、而且比歷史收盤新:用新的。舊 VIX 會把風險期誤判成正常期 */
    var vx = v[v.length - 1], av = a.vix || a.spx;
    if (av <= top && vx[0] < av) vx = [av, +s.vix.last];
    var out = Object.assign({}, s, {
      asof: { spx: x[i][0], vix: vx[0] },
      spx: { last: x[i][1], sma12m: Math.round(sma * 100) / 100, below: x[i][1] < Math.round(sma * 100) / 100 },
      vix: { last: vx[1], threshold: PARAMS.VIX_THRESHOLD, above: vx[1] > PARAMS.VIX_THRESHOLD }
    });
    out.risk_flag = derivedRisk(out);
    return out;
  }

  /**
   * 市場資料落後幾個「交易日」。
   *
   * staleDays 數的是日曆天,週末會把一個交易日的落後講成四天:
   * 週五收盤的資料在週二看是「4 天前」,但那段期間只有週一一個交易日。
   * 使用者看到「4 天前」會以為資料壞了,實際上是最新的收盤價。
   *
   * 閘門仍用日曆天——STALE 是策略參數,不在這裡改。這個只負責把
   * 落後程度換成人看得懂的單位。
   *
   * 比的是「現在應該已經有的最新收盤」(usClose),不是台北今天:
   * 台北清晨美股還沒收盤、美股休市,都不算落後。
   */
  function openDaysBehind(s, t) {
    if (!s || !s.asof || !s.asof.spx) return Infinity;
    var a = oldestAsof(s), z = usClose(t).d;
    if (!z || !Number.isFinite(Date.parse(a))) return Infinity;
    if (Date.parse(z) - Date.parse(a) > 366 * 864e5) return Infinity; /* 超過一年不必逐日數 */
    var n = 0;
    for (var d = addDay(a, 1); d <= z; d = addDay(d, 1)) if (usOpen(d)) n++;
    return n;
  }

  /* ── 和上次檢查比:分割與入出金 ─────────────────────────────────
     最高點、回撤、分批加碼都只看「總值」,而總值會因為三件和市場無關的事改變:
     錢轉進轉出、ETF 分割、持股紀錄被更正。月檢通過時記下當時的持股與價格,
     下次先用「舊持股 × 新價格」算出沒有人動過的話該是多少,差額就是人為的部分。

     這幾個數字不是策略參數,只決定「要不要先問一聲」,所以不放進 PARAMS。 */
  var JUMP_LO = 0.55, JUMP_HI = 1.8; /* 股數沒變而價格差到這個倍數:先當成分割問清楚 */
  var FLOW_MIN = 0.02;               /* 差額超過總值 2% 才問;手續費與成交價差遠小於此 */

  /** @param carry 還沒問過的小額差額。每月 1.6% 的進出單次都不到門檻,要累計起來才看得到 */
  function snapshot(ctx, day, carry) {
    var o = { d: day, units: {}, pt: {}, cashTWD: ctx.cashTWD || 0, cashUSD: ctx.cashUSD || 0, carry: carry || 0 };
    live(ctx.inst).forEach(function (i) {
      var u = (ctx.units && ctx.units[i.id]) || 0, p = priceTWD(i, ctx.prices, ctx.fx);
      if (u > 0) o.units[i.id] = u;
      if (p != null) o.pt[i.id] = p;
    });
    return o;
  }

  /** 快照的格式對不對。壞掉的快照會讓最高點被平移到錯的地方 */
  function seenOk(s) {
    var nums = function (x) { return !!x && typeof x === "object" && !Array.isArray(x) && Object.keys(x).every(function (k) { return Number.isFinite(x[k]) && x[k] >= 0; }); };
    return !!s && typeof s === "object" && /^\d{4}-\d\d-\d\d$/.test(s.d) && nums(s.units) && nums(s.pt)
      && nums({ a: s.cashTWD, b: s.cashUSD }) && (s.carry == null || Number.isFinite(s.carry));
  }

  /**
   * @param seen 上次檢查的快照(snapshot)
   * @returns null(沒有快照可比)或
   *   {d, jumps:[{id,from,to,moved,guess}], gone:[已移出清單、只能用舊價估的代碼],
   *    V0:沒人動過的話該有的總值, V1:現在的總值, flow:差額(含之前累計的), ask:要不要先問}
   */
  function sinceLast(seen, ctx) {
    if (!seenOk(seen)) return null;
    var now = {}, V0 = seen.cashTWD + seen.cashUSD * (isPos(ctx.fx) ? ctx.fx : 0), jumps = [], gone = [];
    live(ctx.inst).forEach(function (i) { now[i.id] = priceTWD(i, ctx.prices, ctx.fx); });
    Object.keys(seen.units).forEach(function (id) {
      var u0 = seen.units[id], u1 = (ctx.units && ctx.units[id]) || 0, was = seen.pt[id], p = now[id];
      if (p == null) { V0 += u0 * (was || 0); if (u0 > 0) gone.push(id); return; }
      var r = isPos(was) ? p / was : 1;
      if (u0 > 0 && (r <= JUMP_LO || r >= JUMP_HI)) {
        /* 光看價格和股數,分不出是分割、分割加買賣,還是真的漲跌加買賣,所以一律問本人。
           guess 只是預填的分割倍數:股數接得上就用股數的比例,否則用價格的 */
        var q = u1 / u0, whole = function (x) { return x >= 1 ? Math.round(x) : 1 / Math.round(1 / x); };
        if (u1 > 0) jumps.push({ id: id, from: was, to: p, moved: u1 !== u0, guess: whole(r * q > 0.8 && r * q < 1.25 ? q : 1 / r) });
        else { V0 += u0 * was; return; }
      }
      V0 += u0 * p;
    });
    var V1 = totals(ctx).V, flow = V1 - V0 + (seen.carry || 0);
    V0 = V1 - flow;
    return { d: seen.d, jumps: jumps, gone: gone, V0: V0, V1: V1, flow: flow, ask: V0 > 0 && V1 > 0 && Math.abs(flow) > FLOW_MIN * V0 };
  }

  /** 本人回答了某一檔的價格跳動。ratio 是 1 股變成幾股;沒有分割就是 1。回傳新的快照 */
  function answerJump(seen, j, ratio) {
    var o = JSON.parse(JSON.stringify(seen));
    o.units[j.id] = Math.floor(o.units[j.id] * ratio + 1e-6);
    o.pt[j.id] = j.to;
    return o;
  }

  /** 錢轉進轉出之後,最高點跟著同比例移動:回撤維持原樣,不會憑空出現或消失 */
  function peakAfterFlow(peak, since) { return since.V0 > 0 ? peak * since.V1 / since.V0 : peak; }

  /** 有股數、卻不在標的清單裡的代碼。改代碼會留下這種持股:總值會少算,看起來像大跌 */
  function orphans(ctx) {
    var own = {};
    live(ctx.inst).forEach(function (i) { own[i.id] = true; });
    return Object.keys(ctx.units || {}).filter(function (k) { return ctx.units[k] > 0 && !own[k]; });
  }

  /** 重複出現的代碼(不分大小寫)。同一筆持股會被算兩次,同一張訂單也會列兩次 */
  function duplicates(inst) {
    var n = {};
    live(inst).forEach(function (i) { var k = String(i.id).trim().toUpperCase(); n[k] = (n[k] || 0) + 1; });
    return Object.keys(n).filter(function (k) { return n[k] > 1; });
  }

  /**
   * 月檢閘門:回傳中止原因清單(空陣列 = 可繼續)。
   *
   * 這是規格裡「任一觸發即中止,且不更新峰值與分層狀態」的那份清單。
   * 它原本只存在於 index.html 的 runCheck 裡,是決策邏輯卻零測試覆蓋。
   * 回傳純文字,跳脫交給呈現層——標的代碼可由匯入檔控制,必須跳脫。
   *
   * @param ctx    {inst, prices, fx}
   * @param signal Worker /signal 回應
   * @param today  YYYY-MM-DD(台北)
   */
  function gateReasons(ctx, signal, today, P) {
    P = P || PARAMS;
    var out = [], list = live(ctx.inst);
    var sigErr = validateSignal(signal);
    if (sigErr) out.push("市場訊號無效:" + sigErr);
    /* 旗標說正常、指標卻說風險(或相反):一定有一邊錯,釐清前不給建議 */
    if (riskAgrees(signal, P) === false) {
      out.push("風險旗標與原始指標不一致:來源說" + (signal.risk_flag ? "風險期" : "正常期") + ",S&P 500 與 VIX 算出來卻相反");
    }
    if (signal && signal.live) out.push("美股還沒收盤,而且抓不到上一個收盤價;盤中價不能拿來判斷風險,請稍後再試");
    if (!list.length) out.push("尚未設定任何標的(請至設定頁填入代碼)");
    var dup = duplicates(ctx.inst), lost = orphans(ctx);
    if (dup.length) out.push("標的代碼重複:" + dup.join("、") + "(請到「設定」的目標配置刪掉多的那一列)");
    if (lost.length) {
      out.push("有持股不在標的清單裡:" + lost.map(function (k) { return k + " " + ctx.units[k] + " 股"; }).join("、")
        + "(請到「設定」把代碼加回清單,或在手動校正把股數改成 0)");
    }
    var missing = list.filter(function (i) {
      return !isPos(ctx.prices ? ctx.prices[i.id] : null);
    }).map(function (i) { return i.id; });
    if (missing.length) out.push("報價缺失:" + missing.join("、"));
    var since = sinceLast(ctx.seen, ctx);
    ((since && since.jumps) || []).forEach(function (j) {
      out.push(j.id + " 的價格和上次檢查(" + since.d + ")差太多:" + +j.from.toFixed(2) + " → " + +j.to.toFixed(2)
        + ",可能是 ETF 分割。" + (j.moved ? "請確認股數和券商一致" : "持股沒變,請先照券商庫存到「設定」更新股數"));
    });
    var stale = staleDays(signal, today);
    if (stale > P.STALE) {
      out.push(Number.isFinite(stale)
        ? "市場資料過期 " + stale + " 天(最新只到 " + oldestAsof(signal) + ")"
        : "市場資料沒有日期,無法判斷是否過期");
    }
    if (!isPos(ctx.fx)) out.push("匯率無效");
    return out;
  }

  /**
   * 「一鍵套用持倉」後該記錄的台幣現金:計畫現金扣掉美元現金的台幣值。
   *
   * 回傳 null 代表算不出來——美元現金的台幣值超過整份計畫的現金,
   * 代表設定頁的現金欄位與實際不符。原本外層包 Math.max(0, ...),
   * 這種情形會被無聲歸零:總資產憑空蒸發,而且會寫進峰值污染之後的回撤。
   *
   * 千元粒度是刻意的,與設定頁以萬元為單位的輸入欄一致。
   */
  function cashTWDAfter(planCash, cashUSD, fx) {
    var twd = planCash - (cashUSD || 0) * (isPos(fx) ? fx : 0);
    if (!(twd >= 0)) return null;
    return Math.round(twd / 1000) * 1000;
  }

  /* ── 狀態 ─────────────────────────────────────────────────────── */

  /**
   * 峰值與分層推進。只有在資料完整可信時才可呼叫——
   * 報價缺失或匯率無效時推進峰值會把錯誤的低估值記成新峰值。
   *
   * @param V     目前組合總值
   * @param prior {peak, tierTc}
   * @returns {peak, tierTc}
   */
  function advanceTier(V, prior, P) {
    P = P || PARAMS;
    var peak = prior.peak, tierTc = prior.tierTc;
    if (V >= peak) { peak = V; tierTc = P.BASE; }
    var dd = peak ? V / peak - 1 : 0;
    return { peak: peak, tierTc: tierTarget(dd, tierTc, P) };
  }

  /**
   * 由持倉與訊號算出決策所需的狀態。
   *
   * @param ctx   {inst, units, prices, fx, cashTWD, cashUSD}
   * @param prior {peak, tierTc, signal}
   */
  function computeState(ctx, prior, P) {
    P = P || PARAMS;
    var t = totals(ctx);
    var V = t.V, cash = t.cash;
    var dd = (prior.peak && isPos(V)) ? V / prior.peak - 1 : 0;
    return {
      V: V, cash: cash,
      cf: V ? cash / V : 0,
      tc: prior.tierTc,
      dd: dd,
      risk: prior.signal ? prior.signal.risk_flag : undefined,
      miss: t.miss
    };
  }

  /* ── 決策 ─────────────────────────────────────────────────────── */

  /**
   * 產生本期行動計畫。純函式,回傳結構化資料,格式化交給呈現層。
   *
   * @param ctx {inst, units, prem, prices, fx}
   * @param st  {V, cash, cf, tc, dd, risk}
   * @returns {kind:"hold", message}
   *        | {kind:"trim"|"rebalance", orders, units, cash, ...}
   */
  function makePlan(ctx, st, P) {
    P = P || PARAMS;
    var V = st.V, cash = st.cash, cf = st.cf, tc = st.tc, dd = st.dd;
    var units0 = ctx.units || {}, prem = ctx.prem || {};
    var list = live(ctx.inst);

    /* 權重合計為 0 無法推算配置。不可讓它往下跑——見 weightSum 的註解。
       「沒有任何標的」是另一回事(呼叫端的閘門會先擋),行為維持原樣。 */
    if (list.length && !(weightSum(ctx.inst) > 0)) {
      return { kind: "hold", message: "各標的的目標權重合計為 0——請至設定頁填入目標權重。本期不產生任何建議" };
    }

    /* ── 風險期:凍結投入,只允許減碼 ── */
    if (st.risk) {
      if (cf < P.DEF - P.CASH_EPS) {
        var hold = V - cash;
        /* 空手時 hold 為 0,sell/hold 會產生 NaN 並一路寫進持股與現金
           (JSON 序列化後變成 null)。沒有持股就沒有減碼的餘地。 */
        if (!(hold > 0)) {
          return { kind: "hold", message: "風險期且目前無持股可減——維持空手等待旗標熄滅" };
        }
        var sell = Math.min(P.DEF * V - cash, P.CAP * hold);
        var tUnits = {}, tOrders = [], tAfter = 0;
        list.forEach(function (i) {
          var pt = priceTWD(i, ctx.prices, ctx.fx), cur = units0[i.id] || 0;
          if (pt == null) { tUnits[i.id] = cur; return; }
          var nu = Math.floor(cur * (1 - sell / hold));
          tUnits[i.id] = nu; tAfter += nu * pt;
          if (cur - nu > 0) {
            tOrders.push({ id: i.id, side: "sell", shares: cur - nu, amount: (cur - nu) * pt, warn: null });
          }
        });
        return {
          kind: "trim", orders: tOrders, units: tUnits, cash: V - tAfter,
          targetCash: P.DEF, capFraction: P.CAP
        };
      }
      return { kind: "hold", message: "風險期且現金已達防禦水位——空手等待旗標熄滅,不投入、不再平衡" };
    }

    /* ── 正常期:判斷是否需要動作 ── */
    var act = (dd <= P.T30 && cf > tc * 1.05) || Math.abs(cf - tc) > P.DRIFT * tc;
    list.forEach(function (i) {
      var v = valueTWD(i, units0, ctx.prices, ctx.fx);
      if (v == null) return;
      var w = v / V, tg = targetWeight(i, tc, ctx.inst);
      if (offBand(w, tg, P)) act = true;
    });
    if (!act) {
      return { kind: "hold", message: "全部在容忍帶內——本月無動作。論點檢核:逐檔確認否證條件未觸發即續抱" };
    }

    var units = {}, orders = [], after = 0;
    list.forEach(function (i) {
      var pt = priceTWD(i, ctx.prices, ctx.fx), cur = units0[i.id] || 0;
      if (pt == null) { units[i.id] = cur; return; }
      var nu = Math.floor(targetWeight(i, tc, ctx.inst) * V / pt);
      /* 變動金額太小就不動,避免每月產生無意義的碎單 */
      if (Math.abs(nu - cur) * pt < V * P.MIN_TRADE_FRACTION) nu = cur;
      units[i.id] = nu; after += nu * pt;
      if (nu !== cur) {
        var du = nu - cur;
        orders.push({
          id: i.id, side: du > 0 ? "buy" : "sell",
          shares: Math.abs(du), amount: Math.abs(du) * pt,
          warn: ((prem[i.id] || 0) > P.PREM && du > 0) ? "premium" : null
        });
      }
    });
    if (!orders.length) return { kind: "hold", message: "整數化後無需交易——本月無動作" };
    return {
      kind: "rebalance", orders: orders, units: units, cash: V - after,
      targetCash: tc, tieredBuy: dd <= P.T30, dd: dd
    };
  }

  /** 現在該有的現金水位:風險期是防禦水位,平常是分層目標 */
  function cashTarget(st, P) { P = P || PARAMS; return st.risk ? P.DEF : st.tc; }

  /**
   * 為什麼這個月要動:列出超出容忍帶的項目,偏離最多的排前面。
   * 和 makePlan 用同一條 offBand,不另寫判斷;只給畫面說明用,不影響訂單。
   * @returns {off:[{id, w, t}], cash:{w, t}, market:{trend, vix}}  比重是佔總值的比例;
   *          market 是風險旗標亮起的原因,用收到的原始指標判斷,和 derivedRisk 同一條件
   */
  function planReasons(ctx, st, signal, P) {
    P = P || PARAMS;
    var s = signal && !validateSignal(signal) ? signal : null;
    var off = [];
    live(ctx.inst).forEach(function (i) {
      var v = valueTWD(i, ctx.units || {}, ctx.prices, ctx.fx);
      if (v == null || !(st.V > 0)) return;
      var w = v / st.V, t = targetWeight(i, st.tc, ctx.inst);
      if (offBand(w, t, P)) off.push({ id: i.id, w: w, t: t });
    });
    off.sort(function (a, b) { return Math.abs(b.w - b.t) - Math.abs(a.w - a.t); });
    return { off: off, cash: { w: st.cf, t: cashTarget(st, P) },
      market: { trend: !!s && +s.spx.last < +s.spx.sma12m, vix: !!s && +s.vix.last > P.VIX_THRESHOLD } };
  }

  /**
   * 加碼分配:一筆新資金該怎麼分。只買不賣。
   *
   * 和 makePlan 是兩個不同的問題:makePlan 問「現在的組合要不要重配」,
   * 會產生賣單;這裡問「新的一筆錢放哪裡」,答案一定是買進最缺的那幾檔。
   * 所以它用的是加碼後的總值當分母,讓每一檔都往目標權重靠,
   * 而不是把已經超重的部分賣掉。
   *
   * 風險期不配:規格是凍結投入,新錢也是投入。
   *
   * @param add 這次要加碼的台幣金額
   * @param st  computeState 的輸出(要 V、cash、tc、risk)
   * @returns {kind:"hold", message} | {kind:"add", orders, spend, left, targetCash, V2}
   */
  function allocateCash(ctx, add, st, P) {
    P = P || PARAMS;
    var list = live(ctx.inst);
    if (!(add > 0)) return { kind: "hold", message: "請先填入要加碼的金額" };
    if (!list.length) return { kind: "hold", message: "尚未設定任何標的" };
    if (!(weightSum(ctx.inst) > 0)) {
      return { kind: "hold", message: "各標的的目標權重合計為 0——請先至設定頁填入目標權重" };
    }
    if (st.risk) {
      return { kind: "hold", message: "風險期凍結投入——這筆錢先留在現金,等風險旗標熄滅再分配" };
    }
    var V2 = st.V + add, tc = st.tc;
    /* 加碼後現金仍低於目標水位時,這筆錢的用途是把現金補回水位,不是買股 */
    var deploy = Math.min(add, (st.cash + add) - tc * V2);
    if (!(deploy > 0)) {
      return {
        kind: "hold",
        message: "加碼後現金佔比仍低於目標水位 " + (tc * 100) + "%——這筆先留在現金,不買進"
      };
    }
    /* 各標的離加碼後目標值還差多少。只看不足的,超重的留給月檢去處理 */
    var gaps = [], total = 0;
    list.forEach(function (i) {
      var pt = priceTWD(i, ctx.prices, ctx.fx);
      if (pt == null) return;
      var now = ((ctx.units && ctx.units[i.id]) || 0) * pt;
      var want = targetWeight(i, tc, ctx.inst) * V2;
      var gap = want - now;
      if (gap > 0) { gaps.push({ i: i, pt: pt, gap: gap, now: now, want: want }); total += gap; }
    });
    if (!total) {
      return { kind: "hold", message: "每一檔都已達到或超過加碼後的目標權重——這筆先留在現金" };
    }
    var orders = [], spend = 0;
    gaps.forEach(function (g) {
      var money = deploy * (g.gap / total);
      var sh = Math.floor(money / g.pt);
      /* 與再平衡同一條門檻:買不到有意義的量就不下這一筆 */
      if (sh < 1 || sh * g.pt < V2 * P.MIN_TRADE_FRACTION) return;
      orders.push({
        id: g.i.id, side: "buy", shares: sh, amount: sh * g.pt,
        gap: g.gap, share: g.gap / total
      });
      spend += sh * g.pt;
    });
    if (!orders.length) {
      return { kind: "hold", message: "這筆金額分到每一檔都低於最小交易門檻——先累積再進場" };
    }
    return { kind: "add", orders: orders, spend: spend, left: add - spend, targetCash: tc, V2: V2 };
  }

  /* ── 不變量 ───────────────────────────────────────────────────
     任何計畫都必須滿足這些條件。違反代表引擎有 bug,呼叫端應中止。
  ─────────────────────────────────────────────────────────────── */

  /**
   * 檢查計畫的不變量,回傳違反項目的陣列(空陣列 = 通過)。
   * @param plan makePlan 的輸出
   * @param ctx  同 makePlan 的 ctx
   * @param st   同 makePlan 的 st
   */
  function checkInvariants(plan, ctx, st, P) {
    P = P || PARAMS;
    var bad = [];
    if (!plan || plan.kind === "hold") return bad;

    /* 股數必須是非負整數 */
    Object.keys(plan.units).forEach(function (k) {
      var u = plan.units[k];
      if (!Number.isFinite(u)) bad.push("股數非有限數:" + k + "=" + u);
      else if (u < 0) bad.push("股數為負:" + k + "=" + u);
      else if (!Number.isInteger(u)) bad.push("股數非整數:" + k + "=" + u);
    });

    /* 現金必須是有限非負數 */
    if (!Number.isFinite(plan.cash)) bad.push("現金非有限數:" + plan.cash);
    else if (plan.cash < -1) bad.push("現金為負:" + plan.cash);

    /* 現金守恆:計畫執行後 Σ持股 + 現金 應等於總資產(容差 1 元) */
    var after = 0;
    live(ctx.inst).forEach(function (i) {
      var pt = priceTWD(i, ctx.prices, ctx.fx);
      if (pt != null) after += (plan.units[i.id] || 0) * pt;
    });
    if (Number.isFinite(st.V) && Number.isFinite(plan.cash)) {
      var diff = Math.abs(after + plan.cash - st.V);
      if (diff > 1) bad.push("現金不守恆:Σ持股 " + after.toFixed(2) + " + 現金 " + plan.cash.toFixed(2) + " ≠ 總值 " + st.V.toFixed(2) + "(差 " + diff.toFixed(2) + ")");
    }

    /* 目標現金水位必須落在階梯定義的範圍內 */
    if (plan.targetCash != null) {
      var lo = P.LADDER.reduce(function (m, a) { return Math.min(m, a[1]); }, P.BASE);
      var hi = Math.max(P.BASE, P.DEF);
      if (!(plan.targetCash >= lo - 1e-9 && plan.targetCash <= hi + 1e-9)) {
        bad.push("目標現金 " + plan.targetCash + " 超出 [" + lo + ", " + hi + "]");
      }
    }

    /* 風險期不得有買單 */
    if (st.risk && plan.orders.some(function (o) { return o.side === "buy"; })) {
      bad.push("風險期出現買單——凍結投入規格被違反");
    }

    /* 訂單與持股必須自洽。
       計畫裡有兩份資料:orders 是使用者拿去券商執行的,units 是 App 事後記錄的。
       原本只驗 units,於是訂單方向反轉、股數爆增都能通行——而人照著訂單下單。
       兩者分歧會讓實際部位與紀錄無聲走偏,下個月的計算又以錯的紀錄為基礎。

       注意這檢查的是「計畫自身的兩種表述是否一致」,不是券商成交結果。
       部分成交/未成交由使用者在設定頁校正持有數,那是另一條既有的路徑。 */
    var u0 = ctx.units || {}, inOrder = {};
    plan.orders.forEach(function (o) {
      inOrder[o.id] = true;
      var moved = (plan.units[o.id] || 0) - (u0[o.id] || 0);
      var want = o.side === "buy" ? o.shares : -o.shares;
      if (moved !== want) {
        bad.push("訂單與持股不符:" + o.id + " 訂單為 " + o.side + " " + o.shares
          + " 股,但持股變動 " + moved + " 股");
      }
    });
    live(ctx.inst).forEach(function (i) {
      if (!inOrder[i.id] && (plan.units[i.id] || 0) !== (u0[i.id] || 0)) {
        bad.push("無訂單卻變動持股:" + i.id + " " + (u0[i.id] || 0) + " → " + plan.units[i.id]);
      }
    });

    /* 這裡刻意沒有「權重合計為 1」的檢查。
       weightsSumToOne 看似是一道防線,實際上是恆真式:
         Σ targetWeight = (1-tc) * Σtgt/Σtgt = 1-tc,加上 tc 恆為 1。
       唯一會是 false 的情況是 Σtgt = 0(含正負互相抵銷)導致 NaN,
       而那個情況 makePlan 開頭的閘門已經擋掉了。
       接進來只會多一行永遠不會觸發的程式碼——突變測試證實移除它不會讓任何測試變紅。
       它留在 invariant.test.js 當作「正規化後合計為 1」這個性質的可讀斷言。 */

    /* 減碼不得超過持股的 CAP。
       股數必須整數化,nu = floor(cur*(1-r)) 一律向下取整,
       因此實際賣出會略多於精算值——每檔最多多賣不到 1 股。
       允許的溢出上限即為「每檔一股股價」的總和。 */
    if (plan.kind === "trim") {
      var sold = plan.orders.reduce(function (s, o) { return s + o.amount; }, 0);
      var holdV = st.V - st.cash;
      var roundingSlack = 0;
      live(ctx.inst).forEach(function (i) {
        var pt = priceTWD(i, ctx.prices, ctx.fx);
        if (pt != null) roundingSlack += pt;
      });
      if (holdV > 0 && sold > P.CAP * holdV + roundingSlack + 1) {
        bad.push("單次減碼 " + sold.toFixed(0) + " 超過持股 " + (P.CAP * 100) + "% 上限 "
          + (P.CAP * holdV).toFixed(0) + "(含取整寬容 " + roundingSlack.toFixed(0) + ")");
      }
    }
    return bad;
  }

  /**
   * 解析券商庫存畫面貼上的文字。
   *
   * 不假設任何一家券商的欄位順序。每個已設定的代碼各占一段文字,
   * 段內用「股數 × 現在的報價 ≈ 市值」這個關係把股數認出來——
   * 那是唯一不靠版面就能確認的事實。對不上就 sure:false,
   * 呼叫端必須讓人確認後才寫入,絕不可直接套用。
   *
   * 成本由市值與損益率相除得到(市值 / (1 + 損益率)),
   * 不用「市值 − 損益」,因為損益那一欄與下一列的股數容易混淆。
   *
   * @returns {rows:[{id, units, value, cost, pnlPct, sure}], unknown:[代碼]}
   */
  function parseBrokerPaste(text, inst, prices, fx) {
    var src = String(text || "");
    var marks = [];
    live(inst).forEach(function (i) {
      /* 代碼必須是完整的一個 token:指名 0050 不可以命中 00500,
         指名 A 也不可以命中「標的A」裡的那個 A */
      var id = String(i.id);
      if (!/^[0-9A-Za-z]+$/.test(id)) return;   // 代碼不是英數就不拿來比對
      /* 整股與零股、現股與定期定額會分成兩列,同一代碼要全部找出來 */
      var re = new RegExp("(^|[^0-9A-Za-z])" + id + "(?![0-9A-Za-z])", "g"), m;
      while ((m = re.exec(src))) marks.push({ i: i, at: m.index + m[1].length });
    });
    marks.sort(function (a, b) { return a.at - b.at; });

    function nums(t) {
      return (t.match(/-?\d[\d,]*(?:\.\d+)?/g) || [])
        .map(function (x) { return +x.replace(/,/g, ""); })
        .filter(function (n) { return Number.isFinite(n); });
    }

    /* 帶小數點的數字,也就是價格。損益率同樣是小數,但它後面跟著 %——
       排除掉,否則 -4.76 會被當成一檔 4.76 元的股票。 */
    function decs(t) {
      var out = [];
      String(t).replace(/(-?\d[\d,]*\.\d+)\s*(%?)/g, function (all, n, pc) {
        if (!pc) out.push(+n.replace(/,/g, ""));
        return all;
      });
      return out;
    }

    var rows = marks.map(function (m, k) {
      var id = m.i.id;
      var end = (k + 1 < marks.length) ? marks[k + 1].at : src.length;
      var start = k ? marks[k - 1].at + marks[k - 1].i.id.length : 0;
      var after = src.slice(m.at + id.length, end);
      var before = src.slice(start, m.at);

      var value = nums(after)[0];
      var pm = after.match(/(-?\d+(?:\.\d+)?)\s*%/);
      var pt = priceTWD(m.i, prices, fx);

      var units = null, sure = false;
      var cands = nums(before).filter(function (n) { return Number.isInteger(n) && n > 0; });
      if (isPos(pt) && isPos(value)) {
        var guess = value / pt, best = null;
        cands.forEach(function (n) {
          var err = Math.abs(n - guess) / guess;
          if (err <= 0.05 && (best === null || err < best.err)) best = { n: n, err: err };
        });
        if (best) { units = best.n; sure = true; }
      }
      if (units === null && cands.length) units = cands[cands.length - 1];

      /* ── 成本:買入價 × 股數 ───────────────────────────────────
         券商畫面上就印著「買入價」與「目前價」,成本根本不必靠符號猜:

           目前價 ≈ 市值 ÷ 股數  ← 認得出來
           買入價 = 這一列另一個同量級的小數
           成本   = 買入價 × 股數,賺賠由兩個價格的大小直接決定

         同量級的小數不只一個時就放棄,交給下面的三數互推——
         猜錯價格會把成本整個算歪,寧可退回有把握的那條路。 */
      var costByPx = null;
      if (isPos(value) && isPos(units)) {
        var nowPx = value / units;
        var ds = decs(before + " " + after);
        var best2 = null;
        ds.forEach(function (n, k) {
          var e = Math.abs(n - nowPx) / nowPx;
          if (e <= 0.02 && (best2 === null || e < best2.e)) best2 = { e: e, k: k };
        });
        if (best2) {
          var others = ds.filter(function (n, k) {
            return k !== best2.k && n > nowPx / 3 && n < nowPx * 3;
          });
          if (others.length === 1) costByPx = others[0] * units;
        }
      }

      /* ── 符號 ──────────────────────────────────────────────────
         損益率的負號在截圖辨識時很容易掉:實測一份六列的券商庫存,
         五列虧損的負號全部不見,成本於是被算到市值的另一邊——
         一檔就差三萬多元,而畫面上沒有任何異狀。

         所以不靠負號。市值、損益金額、損益率三個數字彼此是封閉的:

           虧損 → 成本 = 市值 + |損益| = 市值 / (1 - |損益率|)
           獲利 → 成本 = 市值 - |損益| = 市值 / (1 + |損益率|)

         兩個解各自推回損益金額,誰比較接近畫面上印的 |損益| 誰就是答案。
         決定之後用「市值 ± 損益金額」當成本——那是兩個整數,比用四捨五入
         到小數兩位的損益率精確。

         |損益率| 很小時兩解幾乎重疊,符號從數字上就是判不出來。
         此時據實回報 costSure:false,由呼叫端逼使用者看過那一列,
         而不是猜一個然後裝作確定。 */
      var rate = pm ? Math.abs(+pm[1]) / 100 : null;
      var cost = null, costSure = false, pnlPct = null;
      if (isPos(value) && rate != null && rate < 1) {
        var lose = value / (1 - rate), gain = value / (1 + rate);
        if (/^-/.test(pm[1])) {
          cost = lose; costSure = true;            /* 負號還在就直接用 */
        } else {
          /* before 裡除了股數以外的那個整數就是損益金額,用 市值×損益率 認出來 */
          var want = value * rate, pnlAbs = null, pe = Infinity;
          cands.forEach(function (n) {
            if (n === units) return;
            var e = Math.abs(n - want) / (want || 1);
            if (e < 0.25 && e < pe) { pe = e; pnlAbs = n; }
          });
          if (pnlAbs == null) {
            /* 沒有損益金額可以裁決:維持舊行為(當成獲利),但不可宣稱確定 */
            cost = gain;
          } else {
            /* 比損益率,不是比損益金額:畫面印的就是損益率,拿同一個量來比
               才不會被四捨五入放大誤差。 */
            var rL = pnlAbs / (value + pnlAbs);
            var rG = (value - pnlAbs) > 0 ? pnlAbs / (value - pnlAbs) : Infinity;
            cost = Math.abs(rL - rate) <= Math.abs(rG - rate) ? value + pnlAbs : value - pnlAbs;
            costSure = Math.abs(lose - gain) > value * 0.01;
          }
        }
        pnlPct = cost > value ? -rate : rate;
      }

      /* 買入價算得出來就用它:那是畫面上印的數字,不是推論。
         兩條路都走得通時互相複核——差超過 2 個百分點就是有一邊認錯了,
         不可宣稱確定。 */
      if (costByPx != null) {
        var rPx = (value - costByPx) / costByPx;
        costSure = rate == null || Math.abs(Math.abs(rPx) - rate) <= 0.02;
        cost = costByPx;
        pnlPct = rPx;
      }
      return {
        id: id, units: units, value: isPos(value) ? value : null,
        cost: cost == null ? null : Math.round(cost), pnlPct: pnlPct,
        sure: sure, costSure: costSure
      };
    });

    /* 同一代碼的各列加總。股數和市值都讀到才算一列;讀不齊的可能是漏了一列,
       也可能只是備註又提到代碼,所以不加進去,但整檔標成需確認 */
    var byId = {}, full = function (x) { return x.units != null && x.value != null; };
    rows = rows.filter(function (r) {
      var f = byId[r.id];
      if (!f) { byId[r.id] = r; return true; }
      if (!full(r) || !full(f)) {
        var part = [f, r].some(function (x) { return !full(x) && (x.units != null || x.value != null); });
        if (!full(f) && (full(r) || f.units == null)) Object.keys(r).forEach(function (k) { f[k] = r[k]; });
        if (part) f.sure = f.costSure = false;
        return false;
      }
      f.sure = f.sure && r.sure; f.costSure = f.costSure && r.costSure;
      f.units = (f.units || 0) + (r.units || 0); f.value = (f.value || 0) + (r.value || 0);
      f.cost = f.cost == null || r.cost == null ? null : f.cost + r.cost;
      f.pnlPct = f.cost > 0 ? f.value / f.cost - 1 : null;
      return false;
    });

    /* 貼上的資料裡有、但設定頁沒有的代碼:那是漏記的持股,要講出來。
       講不出來的後果不只是少一列:總值、各檔權重、再平衡訂單全都建立在
       不完整的組合上,而畫面上沒有任何線索。

       用形狀認代碼有個陷阱:4–5 位的純數字在這段文字裡絕大多數是股數或
       市值,不是代碼。原本的 /\b\d{4,5}[A-Z]?\b/ 會把「2000」(股數)、
       「67500」(市值)、「3258」(損益)都報成代碼——逗號被 OCR 吃掉時
       必然發生——同時又完全漏掉六位數的 006208(富邦台50)。
       假警報比漏報更糟:它會讓人學會忽略這條訊息,等於沒有這條訊息。

       台股 ETF 代碼一律 0 開頭(0050、00897、00631L、006208、00988A),
       而券商不會把數量印成 067,500。所以判準改成「0 開頭的 4–6 位數字,
       可帶一個字尾字母」。代價是 2330 那種個股代碼認不出來——它和 4 位數
       的數量在形狀上無從分辨,寧可漏講也不要亂報。 */
    var known = {};
    live(inst).forEach(function (i) { known[String(i.id).toUpperCase()] = true; });
    var unknown = [], seen = {};
    (src.match(/\b0\d{3,5}[A-Za-z]?\b/g) || []).forEach(function (c) {
      var u = c.toUpperCase();
      if (known[u] || seen[u]) return;
      seen[u] = true;
      unknown.push(c);
    });
    return { rows: rows, unknown: unknown };
  }

  /**
   * 比對「App 記的持股」與「券商貼上來的持股」。
   *
   * 兩件事情必須講出來:
   *   1. 哪幾檔的股數對不上、差多少、換成錢是多少——不要讓人自己心算
   *   2. App 記著有持股、但這段文字裡沒提到的那幾檔
   *
   * 第 2 點是個陷阱:套用只會寫入貼上來的代碼,沒提到的會原封不動留著。
   * 賣光的部位於是變成幽靈,繼續被算進總值、繼續產生下單建議。
   * 不自動歸零——券商畫面會捲動,貼上來的可能只是一部分,
   * 把沒看到的當成「已賣出」會把對的資料洗掉。只負責指名。
   *
   * @param ctx  {inst, units, prices, fx}
   * @param rows parseBrokerPaste 的 rows
   * @returns {changed, missing, valueFrom, valueTo, valueDelta}
   */
  function diffHoldings(ctx, rows) {
    var units = ctx.units || {};
    var byId = {};
    (rows || []).forEach(function (r) {
      if (r && r.id != null && r.units != null) byId[r.id] = r;
    });
    var changed = [], missing = [], from = 0, to = 0;
    live(ctx.inst).forEach(function (i) {
      var pt = priceTWD(i, ctx.prices, ctx.fx);
      var cur = (+units[i.id] || 0);
      var row = byId[i.id];
      /* 貼上的那一份就是完整庫存:沒被提到的視為已出清。applyParsed 會
         寫 0,這裡算的市值必須跟那件事一致,否則總結句講的是另一套假設。
         風險是只貼到半個畫面,所以 missing 仍然逐檔指名,讓人在按下
         「套用」之前就看見哪幾檔會被歸零。 */
      var next = row ? Math.max(0, Math.floor(row.units)) : 0;
      if (pt != null) { from += cur * pt; to += next * pt; }
      if (next !== cur) {
        changed.push({
          id: i.id, from: cur, to: next, delta: next - cur,
          valueDelta: pt == null ? null : (next - cur) * pt
        });
      }
      if (!row && cur > 0) {
        missing.push({ id: i.id, units: cur, value: pt == null ? null : cur * pt });
      }
    });
    return {
      changed: changed, missing: missing,
      valueFrom: from, valueTo: to, valueDelta: to - from
    };
  }

  /**
   * 目標配置體檢。
   *
   * 設定頁填的是「相對權重」,引擎一律正規化,所以合計不是 100 也不會
   * 算錯——但畫面上的數字跟引擎實際用的不一樣,人是照畫面做決定的。
   * 填 30/15/10/10/10/5(合計 80)看起來剛好,實際每一檔都被放大 1.25 倍。
   *
   * 另外兩種是真的會咬人的設定錯誤:
   *   - 目標權重 0 的標的:再平衡會要求把它全部賣出
   *   - 代碼重複:兩列搶同一個 units,後面那列覆蓋前面那列
   *
   * fix 是「填進去就等於 100%」的那組數字(不改變任何決策,只讓畫面
   * 與引擎對齊)。沒問題時回 null。
   */
  function auditWeights(inst, tc) {
    var list = live(inst), sum = weightSum(inst), issues = [], seen = {}, blank = 0;
    (Array.isArray(inst) ? inst : []).forEach(function (i) {
      var id = String((i && i.id) || "").trim();
      if (!id) { blank++; return; }
      if (seen[id]) issues.push("代碼 " + id + " 重複出現,後面那列會覆蓋前面那列");
      seen[id] = true;
    });
    if (blank) issues.push("有 " + blank + " 列沒有填代碼,不會被算進任何配置");
    if (!list.length) issues.push("還沒有任何標的");
    list.forEach(function (i) {
      if (!(+i.tgt > 0)) issues.push(i.id + " 的目標權重是 0,再平衡會要求把它全部賣出");
    });
    var shown = Math.round((sum + tc) * 1e6) / 1e6, fix = null;
    if (list.length && sum > 0 && Math.abs(shown - 1) > 5e-4) {
      /* 修正值取到 0.1 個百分點,餘數給小數部分最大的那幾檔(最大餘數法)。
         直接寫正規化後的原值會留下 28.235294…%,設定頁顯示不下;各自
         四捨五入又會讓六檔差 0.05% 加起來還是不等於 100%,按了修正
         畫面上仍是紅字。 */
      var U = 1e-3, floor = {}, rem = [], tot = 0;
      list.forEach(function (i) {
        var exact = (1 - tc) * (+i.tgt || 0) / sum / U;
        var q = Math.floor(exact + 1e-9);
        floor[i.id] = q; tot += q;
        rem.push({ id: i.id, r: exact - q });
      });
      rem.sort(function (a, b) { return b.r - a.r; });
      var need = Math.round((1 - tc) / U) - tot;
      for (var n = 0; n < need && n < rem.length; n++) floor[rem[n].id]++;
      fix = {};
      list.forEach(function (i) { fix[i.id] = floor[i.id] * U; });
      issues.push("各標的填的合計是 " + (sum * 100).toFixed(1) + "%,加現金 "
        + (tc * 100).toFixed(0) + "% 等於 " + (shown * 100).toFixed(1) + "%,不是 100%");
    }
    return { sum: sum, total: shown, issues: issues, fix: fix };
  }

  /** 目標權重合計是否為 1(現金 + 各標的) */
  function weightsSumToOne(inst, tc) {
    var s = tc;
    live(inst).forEach(function (i) { s += targetWeight(i, tc, inst); });
    return Math.abs(s - 1) < 1e-9;
  }

  return {
    PARAMS: PARAMS,
    isPos: isPos, hasId: hasId, live: live, fixOcrCodes: fixOcrCodes,
    weightSum: weightSum, targetWeight: targetWeight, weightsSumToOne: weightsSumToOne,
    offBand: offBand,
    priceTWD: priceTWD, valueTWD: valueTWD, totals: totals,
    pnlOf: pnlOf, pnlTotal: pnlTotal, costAfter: costAfter,
    allocateCash: allocateCash, parseBrokerPaste: parseBrokerPaste,
    tierTarget: tierTarget, advanceTier: advanceTier, computeState: computeState,
    validateSignal: validateSignal, derivedRisk: derivedRisk, riskAgrees: riskAgrees,
    validateImport: validateImport, staleDays: staleDays, oldestAsof: oldestAsof, freshPrice: freshPrice, signalDoubt: signalDoubt, diffHoldings: diffHoldings,
    openDaysBehind: openDaysBehind, usClose: usClose, freshness: freshness, settleSignal: settleSignal, monthSma: monthSma, monitorLag: monitorLag, backupDue: backupDue, auditWeights: auditWeights,
    tripwireArmed: tripwireArmed, tripwireHeld: tripwireHeld, snapshot: snapshot, seenOk: seenOk, sinceLast: sinceLast, answerJump: answerJump, peakAfterFlow: peakAfterFlow, orphans: orphans, duplicates: duplicates, gateReasons: gateReasons, cashTWDAfter: cashTWDAfter,
    makePlan: makePlan, planReasons: planReasons, cashTarget: cashTarget, checkInvariants: checkInvariants
  };
});
