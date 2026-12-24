#!/usr/bin/env node
/**
 * 每日監控:抓市場資料 → 用共用引擎判斷 → 只在狀態改變時發警報。
 *
 * ## 為什麼不含持倉
 *
 * 這個 repo 是公開的,GitHub Issue 也是全世界可讀。
 * 就算把持倉藏進 Actions secret,警報內容一旦帶金額仍等於公開。
 *
 * 因此監控只處理「市場驅動」的觸發條件——這些也正好是時效性最強的:
 *   風險旗標翻轉、資料斷線/過期、上游格式破損、扳機觸發、Worker 判斷失準。
 *
 * 「權重漂移超帶」與「分層觸發」需要持倉與峰值,留在 PWA 本機計算。
 * 那兩者可以等你下次開 App,前五者不能等。
 *
 * 用法:
 *   node monitor/check.js                 讀 heartbeat、檢查、寫回、輸出結果
 *   node monitor/check.js --dry-run       不寫入 heartbeat
 *   node monitor/check.js --drill         演練:強制發出一則測試通知
 *   ETF_WORKER=https://...                覆寫 Worker 位址
 *
 * 結果會寫入 monitor/result.json 供 workflow 讀取,並印出人類可讀摘要。
 */
"use strict";
const fs = require("fs");
const path = require("path");
const E = require("../engine/engine.js");

const WORKER = process.env.ETF_WORKER
  || "https://green-term-c0ddetf2x-worker.marschannewtag.workers.dev";
const HEARTBEAT = path.join(__dirname, "heartbeat.json");
const RESULT = path.join(__dirname, "result.json");
const DRY = process.argv.includes("--dry-run");
const DRILL = process.argv.includes("--drill");
const TIMEOUT = 20000;
/* 解除時要靠標題找回同一則 Issue,所以不可各寫一次 */
const TRIPWIRE_TITLE = "🔶 00653L 扳機觸發";
const RISK_ON_TITLE = "🔴 風險期開始 · 凍結投入";
const RISK_OFF_TITLE = "🟢 風險期結束 · 恢復三層引擎";
/* 「現在壞了」的那幾種。恢復之後要自動關掉,否則未關閉清單會一直說它還壞著 */
const STATUS = {
  down: "Worker 無回應",
  contract: "市場訊號結構破損",
  stale: "市場資料過期",
  mismatch: "⚠ Worker 風險旗標與本地重算不一致",
  fx: "USD/TWD 匯率無法取得",
  "contract-test": "上游資料契約檢查失敗"
};
/* 這則由 workflow 直接開。跑得到這支程式,就代表引擎測試通過了。
   「監控執行失敗」不在這裡關:後面的通知與推送還沒跑,由 workflow 最後一步關 */
const WORKFLOW_TITLES = ["引擎測試失敗,監控暫停"];

/** 台北時間(UTC+8)的 YYYY-MM-DD HH:mm */
function taipeiNow() {
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
}
function taipeiToday() {
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
}

/* 一天只跑一次,單次 502 就會讓當天完全沒檢查(2026-12-08 就是這樣)。隔一會再試,三次都失敗才算數 */
const RETRY_MS = +(process.env.ETF_RETRY_MS || 15000);
async function get(p) {
  for (let n = 1; ; n++) {
    try {
      /* 中間節點會把 /signal 快取一整天(2026-12-21、22 兩班拿到同一份盤中數字),帶時間繞過 */
      const r = await fetch(WORKER + p + (p.includes("?") ? "&" : "?") + "v=" + Date.now(), { signal: AbortSignal.timeout(TIMEOUT) });
      if (!r.ok) throw new Error(`${p} → HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (n >= 3) throw e;
      await new Promise(done => setTimeout(done, RETRY_MS * n));
    }
  }
}

/* ── 觀測 ───────────────────────────────────────────────────── */

async function observe() {
  /* now 在抓資料之前就記:抓的途中剛好收盤,拿到的仍是還沒定案的價格 */
  const obs = { at: taipeiNow(), worker: WORKER, ok: false, now: Date.now() };
  try {
    obs.signal = await get("/signal");
  } catch (e) {
    obs.error = "無法取得 /signal:" + e.message;
    return obs;
  }
  try {
    const fx = await get("/fx");
    obs.fx = (fx && fx.last && Number.isFinite(+fx.last[1])) ? +fx.last[1] : null;
  } catch (e) { obs.fx = null; }
  /* /signal 是最新成交價,美股盤中抓到的不是收盤價(2026-12-05 因此漏掉風險期開始)。
     換成最近一個已收盤交易日的數字;抓不到收盤價時由 evaluate 決定不宣布翻轉 */
  const closes = await get("/quotes?symbols=" + encodeURIComponent("^GSPC,^VIX")).catch(() => null);
  obs.signal = E.settleSignal(obs.signal, closes, obs.now);
  obs.ok = true;
  return obs;
}

/* ── 判斷 ───────────────────────────────────────────────────── */

/**
 * 比對前次狀態與本次觀測,產生警報清單。純函式,可測試。
 *
 * @param prev 上次的 heartbeat(可為 null)
 * @param obs  observe() 的輸出
 * @param today YYYY-MM-DD(台北)
 * @returns {alerts:[{level,title,detail}], closes:[{title,detail}], state:{...}}
 */
function evaluate(prev, obs, today) {
  const alerts = [];
  /* closes 是「要關掉哪則舊 Issue」,不是警報。見扳機解除那一段。 */
  const closes = [];
  const push = (level, title, detail) => alerts.push({ level, title, detail });

  /* 1. Worker 掛了 */
  if (!obs.ok) {
    push("down", STATUS.down, obs.error
      + "\n\n配置台在 Worker 恢復前無法產生任何建議。"
      + "若持續數日,請檢查 Cloudflare Worker 與上游 Yahoo / TWSE。");
    return { alerts, closes, state: prev };  // 拿不到資料,不更新狀態
  }

  const sig = obs.signal;

  /* 2. 訊號結構破損(上游改格式) */
  const sigErr = E.validateSignal(sig);
  if (sigErr) {
    push("contract", STATUS.contract, sigErr
      + "\n\n這通常代表上游 Yahoo / TWSE 改了回應格式。"
      + "配置台已 fail closed,不會產生任何建議。\n\n"
      + "```json\n" + JSON.stringify(sig, null, 1).slice(0, 800) + "\n```");
    return { alerts, closes, state: prev };
  }

  /* 只拿得到盤中價:風險期、過期與矛盾都判斷不了。心跳的市場數字沿用上一次,首次執行不建立基準 */
  if (sig.live) {
    if (prev && prev.asof && E.staleDays({ asof: { spx: prev.asof } }, today) > E.PARAMS.STALE) {
      push("stale", STATUS.stale, `連續多天只拿得到盤中價,最後一個收盤價是 ${prev.asof}。\n\n配置台會中止月檢。`);
    }
    return { alerts, closes, state: prev ? { ...prev, checkedAt: obs.at } : null, live: true };
  }

  /* 扳機含遲滯:心跳裡的 tripwireArmed 是「維持中的狀態」,不是 Worker 當天的原始 armed。
     資料不足以判斷(null)時保留前次狀態,不可當成解除。 */
  const wasArmed = !!(prev && prev.tripwireArmed);
  const held = E.tripwireHeld(wasArmed, sig);

  const state = {
    checkedAt: obs.at,
    asof: sig.asof.spx,
    riskFlag: !!sig.risk_flag,
    spxLast: +sig.spx.last,
    spxSma12m: +sig.spx.sma12m,
    spxBelow: !!sig.spx.below,
    vixLast: +sig.vix.last,
    vixAbove: !!sig.vix.above,
    tripwireArmed: held === null ? wasArmed : held,
    brent: sig.tripwire ? +sig.tripwire.brent : null,
    usdinr: sig.tripwire ? +sig.tripwire.usdinr : null,
    fx: obs.fx
  };

  /* 3. 資料過期 */
  const stale = E.staleDays(sig, today);
  /* 連假時最新收盤本來就可能超過 4 天,那不是上游停更 */
  if (stale > E.PARAMS.STALE && E.openDaysBehind(sig, obs.now || today) > 0) {
    /* 標題不可含天數:天數每天加一會讓標題每天不同,去重永遠對不上,
       上游停更七天就開七個 Issue。天數放內文,標題保持固定。 */
    push("stale", STATUS.stale,
      (Number.isFinite(stale) ? `最新資料日期 ${E.oldestAsof(sig)},已過期 ${stale} 天,超過 ${E.PARAMS.STALE} 天門檻。\n\n`
        : `資料來源給的日期看不懂:「${E.oldestAsof(sig)}」。\n\n`)
      + "配置台會中止月檢並拒絕更新峰值與分層狀態。上游可能停更。");
  }

  /* 4. Worker 的 risk_flag 與本地獨立重算不一致 */
  const derived = E.derivedRisk(sig);
  if (derived !== null && derived !== state.riskFlag) {
    push("mismatch", STATUS.mismatch,
      `Worker 回報 risk_flag = ${state.riskFlag},`
      + `但依 SPX ${state.spxLast} vs MA12 ${state.spxSma12m}、`
      + `VIX ${state.vixLast} vs 門檻 ${E.PARAMS.VIX_THRESHOLD} 重算應為 ${derived}。\n\n`
      + "**在釐清之前不要依配置台的燈號操作。** "
      + "可能是 Worker 的判斷邏輯與 engine.js 不同步,或上游資料有問題。");
    /* 哪一邊對還不知道:不宣布風險期開始或結束,也不關掉原本那則,心跳沿用上一次的 */
    if (prev) state.riskFlag = prev.riskFlag;
  }

  /* 5. 風險旗標翻轉——最需要立刻知道的一件事
     兩個方向都開新 Issue:翻轉本身是要動手的事,通知不能只靠舊 Issue 的留言。
     但同時要關掉相反的那一則,否則列表會留著一對開著的「開始」與「結束」
     (2026-11 的 #16 / #17 就是這樣,跟扳機遲滯之前的 #1 / #2 同一個問題)。
     開著的那一則永遠代表當下的狀態。找不到相反的那則(已手動關閉)就什麼都不做。 */
  if (prev && prev.riskFlag !== state.riskFlag) {
    closes.push({
      title: state.riskFlag ? RISK_OFF_TITLE : RISK_ON_TITLE,
      detail: (state.riskFlag
        ? "風險旗標再度亮起,本則已不代表當下狀態。"
        : "風險旗標已熄滅,本則已不代表當下狀態。")
        + `請看新開的「${state.riskFlag ? RISK_ON_TITLE : RISK_OFF_TITLE}」。\n\n`
        + reasonText(state) + "\n\n本則自動關閉。"
    });
    if (state.riskFlag) {
      push("risk-on", RISK_ON_TITLE,
        reasonText(state)
        + "\n\n**依規格,自即刻起:**\n"
        + `- 凍結所有投入,不再平衡\n`
        + `- 現金未達 ${E.PARAMS.DEF * 100}% 者減碼至該水位(單次不超過持股 ${E.PARAMS.CAP * 100}%)\n`
        + `- 已達水位者空手等待旗標熄滅\n\n`
        + "開配置台執行月檢取得實際下單清單。");
    } else {
      push("risk-off", RISK_OFF_TITLE,
        reasonText(state)
        + "\n\n風險旗標熄滅,可恢復再平衡與分層抄底。\n"
        + "開配置台執行月檢取得下單清單。");
    }
  }

  /* 6. 00653L 扳機翻轉 */
  if (prev && prev.tripwireArmed !== state.tripwireArmed && state.brent != null) {
    if (state.tripwireArmed) {
      push("tripwire", TRIPWIRE_TITLE,
        `Brent ${state.brent} > ${E.PARAMS.TRIP_BRENT} 且 USD/INR ${state.usdinr} > ${E.PARAMS.TRIP_USDINR},`
        + "兩條件同時成立。\n\n"
        + "依規格需於**下次月檢裁決是否出場**。這是質性判斷,不會自動執行。\n\n"
        + `解除條件:Brent 跌破 ${E.PARAMS.TRIP_BRENT_OFF} 或 USD/INR 跌破 ${E.PARAMS.TRIP_USDINR_OFF}。`
        + "在那之前即使掉回觸發門檻下也維持觸發,不會反覆開關。");
    } else {
      /* 解除不開新 Issue。原本會開第二則,結果列表留下一對永遠開著的 Issue,
         而「要不要出場」那個裁決從來沒被記錄下來。改成留言在觸發那則並關閉它:
         紀錄留在同一條討論串,未關閉清單保持乾淨。
         找不到就什麼都不做——你沒看到的觸發,它的解除不是新聞。 */
      closes.push({
        title: TRIPWIRE_TITLE,
        detail: `Brent ${state.brent} · USD/INR ${state.usdinr},已跌破解除門檻`
          + `(Brent ${E.PARAMS.TRIP_BRENT_OFF} / USD/INR ${E.PARAMS.TRIP_USDINR_OFF},`
          + `觸發門檻為 ${E.PARAMS.TRIP_BRENT} / ${E.PARAMS.TRIP_USDINR})。\n\n`
          + "本則自動關閉。若你已在月檢裁決出場請自行記錄;未裁決則視為條件自行解除。"
      });
    }
  }

  /* 7. 匯率取不到(不阻斷,但要知道) */
  if (obs.fx == null) {
    push("fx", STATUS.fx,
      "配置台在匯率無效時會中止月檢(美股標的與美元現金無法換算)。");
  }

  return { alerts, closes, state };
}

/**
 * 把資料契約測試的失敗轉成一則警報。
 *
 * 契約測試需連網,放進 CI 會因上游抖動造成與程式碼無關的紅燈,
 * 那種紅燈久了就會被忽略。改在每日監控裡跑,失敗轉為通知。
 *
 * @param log 測試輸出(可能含 ANSI 色碼)
 */
function contractAlert(log) {
  const clean = String(log || "").replace(/\x1b\[[0-9;]*m/g, "");
  const failed = clean.split("\n").filter(l => l.includes("✗")).map(l => l.trim());
  return {
    level: "contract-test",
    title: STATUS["contract-test"],
    detail: "Worker 端點的結構或數值範圍不再符合預期,通常代表上游 Yahoo / TWSE 改了回應格式。\n\n"
      + "**配置台可能因此無法產生建議。** 風險旗標的判斷未必受影響,請以本則通知內的市場狀態為準。\n\n"
      + (failed.length ? "失敗項目:\n" + failed.map(l => "- " + l.replace(/^✗\s*/, "")).join("\n") + "\n\n" : "")
      + "重跑:`node test/run.js --contract`"
  };
}

/**
 * 這次確認已經恢復的狀態類問題。純函式,可測試。
 * 只有真的檢查過的才算:抓不到資料時,其餘項目一概不知道,不可當成恢復。
 *
 * @param contractOk 契約檢查這次有跑而且通過
 * @param live 只拿到盤中價:過期與矛盾沒有真的檢查過
 */
function recovered(alerts, contractOk, live) {
  const bad = alerts.map(a => a.level);
  const known = bad.includes("down") ? [] : bad.includes("contract") ? ["down"] : live ? ["down", "contract"]
    : ["down", "contract", "stale", "mismatch", "fx"];
  return known.concat(contractOk ? ["contract-test"] : []).filter(k => !bad.includes(k)).map(k => STATUS[k])
    .concat(WORKFLOW_TITLES)
    .map(title => ({ title, detail: "這次檢查已經恢復正常,本則自動關閉。" }));
}

/**
 * 這次執行對應的排定日期(YYYY-MM-DD)。
 * 排程 08:17 UTC 週一至五,但 GitHub 常延到隔天凌晨才跑:週五那班會在台北的週六執行。
 * 只看執行日的話,11-02 之後的 7 個週五有 5 個被當成週六而不發存活回報。
 */
const SLOT_UTC = [8, 17];
function slotDay(now) {
  const d = new Date(now);
  d.setUTCHours(SLOT_UTC[0], SLOT_UTC[1], 0, 0);
  if (d > now) d.setUTCDate(d.getUTCDate() - 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** 日期字串(YYYY-MM-DD)是否為週五 */
function isFriday(today) {
  return new Date(today + "T00:00:00Z").getUTCDay() === 5;
}

/**
 * 要不要發這週的存活回報?回傳警報物件或 null。純函式,可測試。
 *
 * 只在本來就沒有警報時發:有真警報時那則通知本身就是存活證明,
 * 而且不可搶走標題(workflow 以 alerts[0].title 當 Issue 標題)。
 * 演練也不發,否則演練會順手把當週的存活回報用掉。
 */
function weeklyAlive(alerts, today, drill, state) {
  if (drill || alerts.length || !isFriday(today)) return null;
  return aliveAlert(state);
}

/**
 * 每週存活回報。
 *
 * 監控平常完全靜默,所以「沒收到通知」同時代表「一切正常」和「排程已經死了」,
 * 從通知本身分不出來。每週五固定發一則,收不到就是死了。
 *
 * 標題刻意固定不變:workflow 以標題結尾去重,所以整年的回報會留言在同一則
 * Issue 裡成為一條時間軸,未關閉清單只多一列。它是紀錄,不是待辦。
 */
function aliveAlert(state) {
  return {
    level: "alive",
    title: "每週存活回報(此 Issue 刻意長期開著)",
    detail: "監控排程本週仍在執行,且沒有任何警報。**不需要任何操作。**\n\n"
      + (state
          ? `風險旗標 ${state.riskFlag ? "🔴 亮" : "🟢 熄"}`
            + ` · SPX ${state.spxLast} / MA12 ${state.spxSma12m}`
            + ` · VIX ${state.vixLast} · 扳機 ${state.tripwireArmed ? "觸發" : "未觸發"}`
            + ` · 資料日期 ${state.asof}\n\n`
          : "(本次沒有市場狀態可報——這本身就是個問題)\n\n")
      + "**連續兩個週五沒有收到這則留言,就代表排程停了。**"
      + "請到 Actions 頁面手動觸發「每日監控」確認。"
  };
}

function reasonText(s) {
  const reasons = [];
  if (s.spxBelow) reasons.push(`SPX ${s.spxLast} 跌破 12 月均線 ${s.spxSma12m}`);
  else reasons.push(`SPX ${s.spxLast} 站上 12 月均線 ${s.spxSma12m}`);
  if (s.vixAbove) reasons.push(`VIX ${s.vixLast} 超過門檻 ${E.PARAMS.VIX_THRESHOLD}`);
  else reasons.push(`VIX ${s.vixLast} 低於門檻 ${E.PARAMS.VIX_THRESHOLD}`);
  return "判定依據:\n- " + reasons.join("\n- ");
}

/* ── 執行 ───────────────────────────────────────────────────── */

async function main() {
  let prev = null;
  /* 只有「檔案不存在」才算首次執行。
     原本這裡吞掉所有錯誤,於是心跳一旦損毀就被當成首次執行——
     而翻轉判斷是 `if (prev && ...)`,prev 為空就不比對,
     結果風險旗標翻轉完全靜默,下一次又把壞檔覆蓋掉,連證據都沒了。
     shortcut: 損毀時讓 job 紅掉而非發通知;等每週心跳(死人開關)上線後改為警報 */
  try { prev = JSON.parse(fs.readFileSync(HEARTBEAT, "utf8")); }
  catch (e) { if (e.code !== "ENOENT") throw new Error("心跳檔無法讀取,拒絕以『首次執行』繼續:" + e.message); }

  const obs = await observe();
  const { alerts, closes, state, live } = evaluate(prev, obs, taipeiToday());

  /* 契約測試由 workflow 以非致命方式先跑,結果經環境變數帶進來 */
  /* 連不上時契約檢查必然也失敗,同一件事只說一次 */
  if (process.env.CONTRACT_FAILED === "1" && obs.ok) {
    let log = "";
    try { log = fs.readFileSync(process.env.CONTRACT_LOG || "", "utf8"); } catch (e) { /* 無日誌照樣通知 */ }
    alerts.push(contractAlert(log));
  }

  /* 演練:強制發一則通知,確認 Issue 真的開得起來、手機真的收得到。
     不動心跳,也不假造市場狀態——內容明確標示為演練,不會被誤讀成真警報。 */
  if (DRILL) {
    alerts.push({
      level: "drill",
      title: "🧪 通知管道演練(非真實警報)",
      detail: "這是一次人為觸發的演練,用來確認通知管道暢通。**不代表任何市場事件,不需要任何操作。**\n\n"
        + "看到這則 Issue 代表:\n"
        + "- Actions 排程能執行\n- Worker 抓得到資料\n- Issue 開得起來\n- 通知送得到你手機\n\n"
        + "確認後直接關閉此 Issue 即可。真實警報的標題會是「風險期開始」「Worker 無回應」這類。\n\n"
        + (state
            ? `演練當下的市場狀態:風險旗標 ${state.riskFlag ? "🔴 亮" : "🟢 熄"}`
              + ` · SPX ${state.spxLast} / MA12 ${state.spxSma12m} · VIX ${state.vixLast}`
              + ` · 資料日期 ${state.asof}`
            : "(演練當下無法取得市場資料——這本身就是個問題,請檢查 Worker)")
    });
  }

  /* 死人開關:平常靜默,所以沉默同時代表「正常」與「排程死了」。見 weeklyAlive。 */
  const alive = weeklyAlive(alerts, slotDay(new Date()), DRILL, state);
  if (alive) alerts.push(alive);

  /* 演練不改變任何 Issue 的狀態 */
  if (DRILL) closes.length = 0;
  else closes.push(...recovered(alerts, process.env.CONTRACT_FAILED === "0", live));

  const result = {
    at: obs.at,
    firstRun: !prev,
    alerts,
    closes,
    state,
    /* 首次執行時沒有前次狀態可比,只記錄不發翻轉類警報 */
    shouldNotify: alerts.length > 0
  };

  fs.writeFileSync(RESULT, JSON.stringify(result, null, 2) + "\n");
  /* 演練不可污染心跳:否則演練後的下一次真實檢查會少比對一天 */
  if (!DRY && !DRILL && state) fs.writeFileSync(HEARTBEAT, JSON.stringify(state, null, 2) + "\n");

  /* 人類可讀摘要(Actions log 用) */
  console.log(`[${obs.at}] 監控執行完畢`);
  if (state) {
    console.log(`  風險旗標 ${state.riskFlag ? "🔴 亮" : "🟢 熄"}`
      + ` · SPX ${state.spxLast} / MA12 ${state.spxSma12m}`
      + ` · VIX ${state.vixLast} · 扳機 ${state.tripwireArmed ? "觸發" : "未觸發"}`
      + ` · 資料日期 ${state.asof}`);
  }
  closes.forEach(c => console.log(`  ↩ 條件解除,若還開著就關閉:${c.title}`));
  if (!alerts.length) { console.log("  無需通知(靜默)"); return; }
  console.log(`  ⚠ ${alerts.length} 則警報:`);
  alerts.forEach(a => console.log(`    [${a.level}] ${a.title}`));
}

if (require.main === module) {
  main().catch(e => { console.error("監控本身出錯:", e); process.exit(1); });
}

module.exports = { evaluate, contractAlert, weeklyAlive, recovered, slotDay, STATUS, WORKFLOW_TITLES, SLOT_UTC, TRIPWIRE_TITLE, RISK_ON_TITLE, RISK_OFF_TITLE };
