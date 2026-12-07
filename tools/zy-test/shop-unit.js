// 🪙 小商店買東西（js/zhuyin-shop.js）自動測試：node tools/zy-test/shop-unit.js
// 用獨立試玩頁 tools/zy-test/shop-harness.html（不經過主程式），透過 window.__zyShop 掛鉤驗 docs/zhuyin-math-plan.md §8.3：
//   1、4、5、7、10 級各玩一局到 onWin（星數照 starsOf、購物袋＝第一次就答對的題數）、1～3 級只有 1 元硬幣、
//   進位題真的有「十個 1 元疊起來換成一個 10 元」、退位題真的有「拆一個 10 元」（且錢對）、動畫做完才能答、
//   答錯一次示範數錢（示範後數字清掉）、錯兩次只剩正確鈕要點了才過、數數幫手累計、手指示範（每級第一題一次）、發呆自動示範（不算錯）、
//   四種畫面尺寸＋最多硬幣的題目：主要元件與硬幣都在畫面內、不重疊、不壓到 🏠🎵、答案鈕 ≥ 64px、
//   念出的字串都在允許清單內（6 級以上一句都不念）、stop 後沒有殘留、沒有 console error。
// 截圖存到 %TEMP%\zy-shop-shots\。⚠️ 一次只跑這一支。
const path = require("path"), fs = require("fs");
const { launch, URL } = require("./lib");
const BASE = URL.replace(/zhuyin\.html.*$/, "tools/zy-test/shop-harness.html");
const SHOTS = path.join(process.env.TEMP || ".", "zy-shop-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const ok = (name, cond, info = "") => { results.push(`${cond ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); console.log(results[results.length - 1]); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const allErrs = [];
const starsOf = r => (r >= 9 ? 3 : r >= 7 ? 2 : 1);
const ALLOWED = new Set(["好棒！", "哇！", "太厲害了！", "一起加油！", "加油！加油！", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"]);

async function open(browser, q = "", { w = 1180, h = 820, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push("PAGEERR " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/favicon/.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 200)); });
  await p.goto(`${BASE}?clean=1${/idle=/.test(q) ? "" : "&idle=0"}${q ? "&" + q : ""}`);
  await p.waitForFunction(() => window.__lab && window.__lab.ready && window.__zyShop && window.__zyShop.state(), null, { timeout: 15000 });
  return { ctx, p, errs };
}
async function close(o, name) { allErrs.push(...o.errs.map(e => `[${name}] ${e}`)); await o.ctx.close(); }
const S = p => p.evaluate(() => window.__zyShop.state());
const F = (p, fn, ...a) => p.evaluate(([fn, a]) => window.__zyShop[fn](...a), [fn, a]);
const waitPhase = (p, ph, timeout = 20000) => p.waitForFunction(ph => { const s = window.__zyShop.state(); return s && ph.includes(s.phase); }, ph, { timeout }).then(() => true, () => false);
const waitI = (p, i, timeout = 20000) => p.waitForFunction(i => { const s = window.__zyShop.state(); return !s || s.i > i || s.done || s.phase === "end"; }, i, { timeout }).then(() => true, () => false);
async function playList(p, lv, list) { await F(p, "play", lv, list); await p.evaluate(() => { window.__spoken.length = 0; window.__lab.calls.play.length = 0; window.__lab.calls.win.length = 0; }); }
async function doQ(p, kind) {
  if (!(await waitPhase(p, ["input"]))) return "timeout-input";
  const s = await S(p), i = s.i;
  if (kind === "W" || kind === "F") {
    await F(p, "answerWrong");
    if (!(await waitPhase(p, ["input"]))) return "timeout-demo";
    if (kind === "F") { await F(p, "answerWrong"); if (!(await waitPhase(p, ["forced"]))) return "timeout-forced"; }
  }
  const r = await F(p, "answer", s.q.ans);
  if (r !== "right") return "answer=" + r;
  if (!(await waitI(p, i))) return "timeout-next";
  return "ok";
}
// 主要元件＋所有硬幣：在畫面內、互不重疊（含 🏠🎵）、答案鈕 ≥ 64px
async function layoutBad(p) {
  const R = await p.evaluate(() => {
    const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const main = { "🏠": "#homeBtn", "🎵": "#musicBtn", 算式: ".sh-eq", 購物袋: ".sh-bag", 鈕1: ".sh-btn:nth-child(1)", 鈕2: ".sh-btn:nth-child(2)", 鈕3: ".sh-btn:nth-child(3)" };
    const out = {}; for (const [k, s] of Object.entries(main)) { const e = document.querySelector(s); if (e) out[k] = box(e); }
    document.querySelectorAll(".sh-item, .sh-wallet, .sh-tray").forEach((e, i) => { out[(e.classList.contains("sh-tray") ? "收銀盤" : e.classList.contains("sh-wallet") ? "錢包" : "商品") + i] = box(e); });
    const coins = [...document.querySelectorAll(".sh-slot")].map(box);
    return { out, coins, W: innerWidth, H: innerHeight };
  });
  const bad = [], inV = r => r.l >= -0.5 && r.t >= -0.5 && r.r <= R.W + 0.5 && r.b <= R.H + 0.5, lap = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  for (const [k, r] of Object.entries(R.out)) if (!inV(r)) bad.push(k + "出畫面");
  const ks = Object.keys(R.out);
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) if (lap(R.out[ks[i]], R.out[ks[j]])) bad.push(`${ks[i]}×${ks[j]}`);
  for (const k of ["鈕1", "鈕2", "鈕3"]) if (!R.out[k] || R.out[k].w < 63.5) bad.push(k + "太小");
  const coinOut = R.coins.filter(c => !inV(c)).length; if (coinOut) bad.push(`硬幣格出畫面 ${coinOut}`);
  let cl = 0; for (let i = 0; i < R.coins.length; i++) for (let j = i + 1; j < R.coins.length; j++) if (lap(R.coins[i], R.coins[j])) cl++;
  if (cl) bad.push(`硬幣格重疊 ${cl}`);
  for (const k of ["🏠", "🎵"]) for (const c of R.coins) if (R.out[k] && lap(R.out[k], c)) { bad.push("硬幣壓到" + k); break; }
  return { bad, n: R.coins.length };
}

(async () => {
  const browser = await launch();
  // ===== 1. 1、4、5、7、10 級各玩一局到 onWin =====
  const plans = { 1: "RRRRRRRRRR", 4: "RRRRRRRRWF", 5: "RRRWRRWRWW", 7: "RRRRRFRRRR", 10: "RRWRRWRRWR" };
  for (const lv of [1, 4, 5, 7, 10]) {
    const o = await open(browser, `lv=${lv}&speed=8&seed=${lv * 3}`), p = o.p;
    const plan = plans[lv], want = [...plan].filter(c => c === "R").length, wantWrong = [...plan].reduce((s, c) => s + (c === "W" ? 1 : c === "F" ? 2 : 0), 0);
    const seen10 = [];
    const steps = [];
    for (const k of plan) { if (await waitPhase(p, ["input"])) { const s = await S(p); seen10.push(s.coins10); } steps.push(await doQ(p, k)); }
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 20000 }).catch(() => {});
    const win = await p.evaluate(() => window.__lab.calls.win.slice()), r = win[0] || {}, s = await S(p);
    ok(`Lv${lv}：一局 10 題都走完（${plan}）`, steps.every(x => x === "ok"), steps.filter(x => x !== "ok").join(","));
    ok(`Lv${lv}：onWin 一次、欄位對`, win.length === 1 && r.lv === lv && r.right === want && r.wrong === wantWrong && r.total === 10, JSON.stringify(r));
    ok(`Lv${lv}：星數＝starsOf(right)（${want} 對 → ${starsOf(want)} 星）`, r.stars === starsOf(want), `stars=${r.stars}`);
    ok(`Lv${lv}：購物袋＝第一次就答對的題數`, s && s.bag === want && (await p.evaluate(() => document.querySelectorAll(".sh-bs.sh-on").length)) === want, `bag=${s && s.bag}`);
    if (lv === 1) ok("Lv1：整局都沒有 10 元硬幣", seen10.every(n => n === 0), JSON.stringify(seen10));
    const said = await p.evaluate(() => window.__spokenAll.map(x => x.text));
    const badSay = said.filter(t => !ALLOWED.has(t));
    ok(`Lv${lv}：念出的字串都在允許清單內${lv >= 6 ? "（6 級以上一句都不念）" : ""}`, badSay.length === 0 && (lv < 6 || said.length === 0), (badSay.length ? badSay.slice(0, 3).join("／") : "") + ` 共 ${said.length} 句`);
    await sleep(600);
    const endOk = await p.evaluate(() => { const b = document.querySelector(".sh-endbox"); if (!b) return false; const r = b.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.querySelectorAll(".sh-star-on").length; });
    ok(`Lv${lv}：結算一大袋＋星星（在畫面內、亮的星＝星數）`, endOk === r.stars, `亮 ${endOk}`);
    await p.screenshot({ path: path.join(SHOTS, `end_lv${lv}.png`) });
    await close(o, `Lv${lv}`);
  }

  // ===== 2. 1～3 級只有 1 元：Lv2、Lv3 各開 3 局看每題 =====
  {
    const o = await open(browser, `lv=3&speed=10&seed=11`), p = o.p; let max10 = 0, qs = 0;
    for (const lv of [2, 3]) for (let g = 0; g < 2; g++) {
      await F(p, "play", lv);
      for (let k = 0; k < 10; k++) { if (!(await waitPhase(p, ["input"]))) break; const s = await S(p); max10 = Math.max(max10, s.coins10); qs++; await F(p, "answer", s.q.ans); await waitI(p, s.i); }
    }
    ok("Lv2、Lv3：每題都只有 1 元硬幣", max10 === 0 && qs === 40, `題數 ${qs}、10 元最多 ${max10}`);
    await close(o, "small");
  }

  // ===== 3. 進位（換錢）、退位（拆錢）、錢對不對、動畫完才能答 =====
  {
    const o = await open(browser, `lv=4&speed=2&seed=2`), p = o.p;
    await playList(p, 4, [{ op: "+", a: 8, b: 5 }]);
    await sleep(150);
    const early = await F(p, "answer", 13), s0 = await S(p);
    ok("動畫還沒做完：答案鈕按不了（locked、不算錯）", early === "locked" && s0.wrong === 0 && s0.enabled.length === 0, `${early} enabled=${JSON.stringify(s0.enabled)}`);
    // 換錢中途：十個 1 元疊起來（stack 10 次）→ exchange
    await p.waitForFunction(() => window.__zyShop.events().some(e => e.k === "exStart"), null, { timeout: 20000 }).catch(() => {});
    const mid = await S(p);
    ok("Lv4 8＋5：收銀盤 1 元湊滿 10 個時開始換錢（換之前 13 個 1 元）", mid.tray && mid.tray.o === 13 && mid.tray.t === 0, JSON.stringify(mid.tray));
    await waitPhase(p, ["input"]);
    const s1 = await S(p), ev = await F(p, "events");
    ok("Lv4 8＋5：十個 1 元疊起來（10 次）換成一個 10 元，零頭 3 個留著", ev.filter(e => e.k === "stack").length === 10 && ev.some(e => e.k === "exchange") && s1.tray.t === 1 && s1.tray.o === 3 && s1.ansVal === 13, JSON.stringify(s1.tray));
    const ix = e => ev.findIndex(x => x.k === e);
    ok("換錢在可以作答之前做完", ix("exchange") >= 0 && ix("exchange") < ix("ready"));
    // 10 級二位數進位
    await playList(p, 10, [{ op: "+", a: 47, b: 38 }]); await waitPhase(p, ["input"]);
    const s2 = await S(p), e2 = await F(p, "events");
    ok("Lv10 47＋38：收銀盤換錢後 8 個 10 元＋5 個 1 元", e2.some(e => e.k === "exchange") && s2.tray.t === 8 && s2.tray.o === 5 && s2.coins10 === 8, JSON.stringify(s2.tray));
    // 不用進位的題不換
    await playList(p, 7, [{ op: "+", a: 34, b: 5 }]); await waitPhase(p, ["input"]);
    const s3 = await S(p), e3 = await F(p, "events");
    ok("Lv7 34＋5：不用換錢（3 個 10 元＋9 個 1 元）", !e3.some(e => e.k === "exStart") && s3.tray.t === 3 && s3.tray.o === 9, JSON.stringify(s3.tray));
    // 退位
    await playList(p, 5, [{ op: "-", a: 13, b: 5 }]);
    await p.waitForFunction(() => window.__zyShop.events().some(e => e.k === "brkStart"), null, { timeout: 20000 }).catch(() => {});
    const m4 = await S(p);
    ok("Lv5 13－5：拆之前錢包 1 個 10 元＋3 個 1 元", m4.wallet && m4.wallet.t === 1 && m4.wallet.o === 3, JSON.stringify(m4.wallet));
    await waitPhase(p, ["input"]);
    const s4 = await S(p), e4 = await F(p, "events"), b4 = e4.findIndex(e => e.k === "break"), p4 = e4.findIndex(e => e.k === "payStart");
    ok("Lv5 13－5：先拆一個 10 元成十個 1 元、再付 5 元；錢包剩 8 個 1 元、老闆收 5 個", b4 >= 0 && b4 < p4 && s4.wallet.t === 0 && s4.wallet.o === 8 && s4.tray.o === 5 && s4.ansVal === 8, JSON.stringify([s4.wallet, s4.tray]));
    await playList(p, 10, [{ op: "-", a: 62, b: 29 }]); await waitPhase(p, ["input"]);
    const s5 = await S(p), e5 = await F(p, "events");
    ok("Lv10 62－29：拆一個 10 元；錢包剩 3 個 10 元＋3 個 1 元、老闆收 2 個 10 元＋9 個 1 元", e5.some(e => e.k === "break") && s5.wallet.t === 3 && s5.wallet.o === 3 && s5.tray.t === 2 && s5.tray.o === 9, JSON.stringify([s5.wallet, s5.tray]));
    await playList(p, 8, [{ op: "-", a: 68, b: 23 }]); await waitPhase(p, ["input"]);
    const e6 = await F(p, "events"), s6 = await S(p);
    ok("Lv8 68－23：不用拆（錢包剩 45 元）", !e6.some(e => e.k === "brkStart") && s6.ansVal === 45, JSON.stringify(s6.wallet));
    // 數數幫手：點錢包（4 個 10 元＋5 個 1 元）
    const taps = []; for (let k = 0; k < 9; k++) taps.push(await F(p, "tapCoin", "wallet", k));
    ok("數數幫手：先點 10 元 10、20、30、40，再點 1 元 41…45", JSON.stringify(taps) === JSON.stringify([10, 20, 30, 40, 41, 42, 43, 44, 45]), JSON.stringify(taps));
    const again = await F(p, "tapCoin", "wallet", 0);
    ok("數數幫手：點過的再點不會重算", again === 10, String(again));
    const trayTap = await F(p, "tapCoin", "tray", 0);
    ok("數數幫手：收銀盤自己另外算（從 10 開始）", trayTap === 10, String(trayTap));
    await close(o, "carry");
  }

  // ===== 4. 答錯一次示範、錯兩次只剩正確鈕 =====
  for (const lv of [3, 9]) {
    const o = await open(browser, `lv=${lv}&speed=3&seed=4`), p = o.p;
    await playList(p, lv, lv === 3 ? [{ op: "+", a: 4, b: 3 }, { op: "-", a: 9, b: 4 }] : [{ op: "+", a: 47, b: 5 }, { op: "-", a: 52, b: 6 }]);
    await waitPhase(p, ["input"]);
    const s0 = await S(p);
    await F(p, "answerWrong");
    const during = await S(p), lockR = await F(p, "answer", s0.q.ans), dur2 = await S(p);
    ok(`Lv${lv}：答錯第 1 次那顆變灰、示範中鎖住（連點不算）`, during.grey.length === 1 && during.phase === "demo" && lockR === "locked" && dur2.wrong === 1, `${lockR} grey=${JSON.stringify(during.grey)}`);
    const maxB = await p.evaluate(() => new Promise(res => { let m = []; const t = setInterval(() => { const s = window.__zyShop.state(); if (s.badges.length > m.length) m = s.badges.slice(); if (s.phase === "input") { clearInterval(t); res(m); } }, 30); }));
    const s1 = await S(p);
    ok(`Lv${lv}：示範數錢（10 元 10、20…再 1 元往下接，最後＝答案）`, maxB.length > 0 && maxB[maxB.length - 1] === s0.q.ans && maxB.every((v, k) => k === 0 || v > maxB[k - 1]), JSON.stringify(maxB));
    const leftNums = await p.evaluate(() => document.querySelectorAll(".sh-num").length);
    ok(`Lv${lv}：示範完數字清掉（沒留下答案）`, s1.badges.length === 0 && leftNums === 0 && s1.phase === "input");
    const r1 = await F(p, "answer", s0.q.ans); await waitI(p, 0);
    const sNext = await S(p);
    ok(`Lv${lv}：錯一次後答對＝不算 right`, r1 === "right" && sNext.right === 0 && sNext.wrong === 1);
    // 第 2 題錯兩次
    await waitPhase(p, ["input"]); const q2 = (await S(p)).q;
    await F(p, "answerWrong"); await waitPhase(p, ["input"]); await F(p, "answerWrong"); await waitPhase(p, ["forced"]);
    const f = await S(p), dead = await F(p, "answerWrong");
    ok(`Lv${lv}：錯兩次只剩正確那顆發亮、點別的沒用`, f.enabled.length === 1 && f.enabled[0] === q2.ans && f.glow === q2.ans && f.grey.length === 2 && dead === "nobtn", JSON.stringify(f.enabled));
    const r2 = await F(p, "answer", q2.ans);
    ok(`Lv${lv}：點了發亮那顆才過`, r2 === "right");
    if (lv === 3) {
      const said = await p.evaluate(() => window.__spoken.map(x => x.text));
      ok("Lv3：示範數 1 元時念一～七（都是允許的句子）、有念加油", said.includes("一") && said.includes("七") && said.includes("一起加油！") && said.includes("加油！加油！") && said.every(t => ALLOWED.has(t)), said.join("／"));
    } else {
      const said = await p.evaluate(() => window.__spoken.length);
      ok("Lv9：一句都沒念", said === 0, String(said));
    }
    await close(o, `wrong lv${lv}`);
  }

  // ===== 5. 手指示範（每級這次開機第一題一次）、發呆自動示範（不算錯） =====
  {
    const o = await open(browser, `lv=6&speed=3&seed=9&idle=1500`), p = o.p;
    await F(p, "resetSeen");
    await playList(p, 6, [{ op: "+", a: 9, b: 4 }, { op: "-", a: 15, b: 7 }]);
    await waitPhase(p, ["input"]);
    const ev1 = await F(p, "events");
    ok("第一題有手指示範（finger）", ev1.some(e => e.k === "finger" && e.i === 0));
    const idleHit = await p.waitForFunction(() => window.__zyShop.events().some(e => e.k === "idle"), null, { timeout: 8000 }).then(() => true, () => false);
    await waitPhase(p, ["input"]);
    const s = await S(p);
    ok("發呆一下：自動數錢示範一次、不算錯、數字清掉", idleHit && s.wrong === 0 && s.badges.length === 0 && s.phase === "input", JSON.stringify({ wrong: s.wrong, b: s.badges }));
    await F(p, "answer", s.q.ans); await waitI(p, 0);
    const s2 = await S(p);
    ok("發呆示範後答對仍算第一次答對", s2.right === 1, String(s2.right));
    await playList(p, 6, [{ op: "+", a: 9, b: 4 }]); await waitPhase(p, ["input"]);
    ok("同一級第二局不再手指示範", !(await F(p, "events")).some(e => e.k === "finger"));
    await close(o, "finger");
  }

  // ===== 6. 版面：四種尺寸 × 最多硬幣的題（加法 49＋39、減法 98－9、20 以內 9＋9） =====
  for (const [w, h] of [[1180, 820], [820, 1180], [844, 390], [390, 844]]) {
    const o = await open(browser, `lv=10&speed=6&seed=5&ann=1`, { w, h }), p = o.p;
    for (const [lv, q, tag] of [[10, { op: "+", a: 49, b: 39 }, "add"], [10, { op: "-", a: 98, b: 9 }, "sub"], [5, { op: "+", a: 9, b: 9 }, "small"], [1, { op: "+", a: 5, b: 5 }, "lv1"]]) {
      await playList(p, lv, [q]); await waitPhase(p, ["input"]); await sleep(400);
      const L = await layoutBad(p);
      ok(`版面 ${w}×${h} Lv${lv} ${q.a}${q.op}${q.b}（${L.n} 個硬幣格）：都在畫面內、不重疊、不壓 🏠🎵、答案鈕 ≥ 64px`, L.bad.length === 0, L.bad.slice(0, 4).join("；"));
      if (tag === "add") await p.screenshot({ path: path.join(SHOTS, `layout_${w}x${h}_add.png`) });
      if (tag === "sub") await p.screenshot({ path: path.join(SHOTS, `layout_${w}x${h}_sub.png`) });
    }
    await close(o, `layout ${w}x${h}`);
  }

  // ===== 7. stop 後沒有殘留；onEnd 不來也會往下走 =====
  {
    const o = await open(browser, `lv=7&speed=4&seed=1&noend=1`), p = o.p;
    const steps = []; for (let k = 0; k < 3; k++) steps.push(await doQ(p, "R"));
    ok("say／talk 的 onEnd 都不來也照樣往下走", steps.every(x => x === "ok"), steps.join(","));
    await p.evaluate(() => window.__lab.game.stop());
    await sleep(1500);
    const r = await p.evaluate(() => ({ s: window.__zyShop.state(), coins: document.querySelectorAll(".sh-coin").length, fx: document.querySelectorAll(".sh-fx, .sh-endbox").length, win: window.__lab.calls.win.length, items: document.querySelectorAll(".sh-item, .sh-wallet").length, en: [...document.querySelectorAll(".sh-btn")].filter(b => !b.disabled).length }));
    ok("stop 後：沒有狀態、硬幣、特效、商品、可按的鈕、onWin", r.s === null && r.coins === 0 && r.fx === 0 && r.win === 0 && r.items === 0 && r.en === 0, JSON.stringify(r));
    await close(o, "stop");
  }
  // ===== 8. 減少動態：一樣玩得完 =====
  {
    const o = await open(browser, `lv=10&speed=6&seed=8`, { reduced: true }), p = o.p;
    const steps = []; for (let k = 0; k < 10; k++) steps.push(await doQ(p, "R"));
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 20000 }).catch(() => {});
    const win = await p.evaluate(() => window.__lab.calls.win.length);
    ok("prefers-reduced-motion：Lv10 一局玩完到 onWin", steps.every(x => x === "ok") && win === 1, steps.filter(x => x !== "ok").join(","));
    await close(o, "reduced");
  }

  ok("全部頁面沒有 console error", allErrs.length === 0, allErrs.slice(0, 4).join(" | "));
  await browser.close();
  const pass = results.filter(r => r.startsWith("PASS")).length, fail = results.length - pass;
  console.log(`\n=== shop-unit：${pass} PASS / ${fail} FAIL ===`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
