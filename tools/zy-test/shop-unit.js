// 🪙 小商店買東西（js/zhuyin-shop.js）自動測試：node tools/zy-test/shop-unit.js
// 用獨立試玩頁 tools/zy-test/shop-harness.html（不經過主程式），透過 window.__zyShop 掛鉤驗 docs/zhuyin-math-plan.md §8.3＋12-08「自己動手付錢」改版：
//   1、4、5、7、10 級各玩一局到 onWin（act()＋answer()；星數照 starsOf、購物袋＝第一次就答對的題數）、只用 skip()＋answer() 也玩得完、1～3 級只有 1 元硬幣、
//   加法：兩張商品卡任意順序點、十個 1 元要點了才換成一個 10 元；減法：10 元排／1 元排／拆 10 元的各種順序（零頭不夠先點 1 元排＝搖、10 元發亮）、
//   點錯地方不算錯、act 階段答案鈕按不了、沒點出現手指、再久自動幫他做、付完錢收銀盤的錢被收走（錢包＝答案）、
//   答錯一次示範數錢（1～6 級留最後的總數、7 級以上兩排各一個數字留著）、錯兩次只剩正確鈕要點了才過、數數幫手累計、每級第一題手指指著第一個目標、發呆自動示範（不算錯）、
//   四種畫面尺寸＋最多硬幣的題目：主要元件與硬幣都在畫面內、不重疊、不壓到 🏠🎵、答案鈕 ≥ 64px、上下列不會每題跳、
//   念出的字串都在允許清單內（6 級以上一句都不念）、stop 後沒有殘留、沒有 console error。
// 截圖存到 %TEMP%\zy-shop-shots\。⚠️ 一次只跑這一支（別的 Playwright 測試同時跑會搶 CPU，跟時間有關的項目偶發失敗先單獨重跑）。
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
const J = x => JSON.stringify(x);
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name) });

// 預設把「發呆出現手指／自動幫他做」關掉（acthint=0、actauto=0），要測的那一段自己帶參數
async function open(browser, q = "", { w = 1180, h = 820, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push("PAGEERR " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/favicon/.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 200)); });
  await p.goto(`${BASE}?clean=1${/idle=/.test(q) ? "" : "&idle=0"}${/acthint=/.test(q) ? "" : "&acthint=0"}${/actauto=/.test(q) ? "" : "&actauto=0"}${q ? "&" + q : ""}`);
  await p.waitForFunction(() => window.__lab && window.__lab.ready && window.__zyShop && window.__zyShop.state(), null, { timeout: 15000 });
  return { ctx, p, errs };
}
async function close(o, name) { allErrs.push(...o.errs.map(e => `[${name}] ${e}`)); await o.ctx.close(); }
const S = p => p.evaluate(() => window.__zyShop.state());
const F = (p, fn, ...a) => p.evaluate(([fn, a]) => window.__zyShop[fn](...a), [fn, a]);
const EV = p => F(p, "events");
const waitPhase = (p, ph, timeout = 20000) => p.waitForFunction(ph => { const s = window.__zyShop.state(); return s && ph.includes(s.phase); }, ph, { timeout }).then(() => true, () => false);
const waitI = (p, i, timeout = 20000) => p.waitForFunction(i => { const s = window.__zyShop.state(); return !s || s.i > i || s.done || s.phase === "end"; }, i, { timeout }).then(() => true, () => false);
const waitEv = (p, k, timeout = 20000) => p.waitForFunction(k => window.__zyShop.events().some(e => e.k === k), k, { timeout }).then(() => true, () => false);
// 等到 act 階段「可以點了」（有建議的下一步）；回那時的 state（等不到回 null）。want＝要等到下一步是這個
const waitAct = (p, want, timeout = 20000) => p.waitForFunction(want => { const s = window.__zyShop.state(); return !!(s && s.phase === "act" && s.act && s.act.next && (!want || s.act.next === want)); }, want || "", { timeout }).then(() => S(p), () => null);
async function playList(p, lv, list) { await F(p, "play", lv, list); await p.evaluate(() => { window.__spoken.length = 0; window.__lab.calls.play.length = 0; window.__lab.calls.win.length = 0; }); }
// 把 act 階段做完直到可以作答：mode "act"＝照建議的下一步一個一個點；"skip"＝只呼叫 skip()
async function toInput(p, mode = "act") {
  for (let k = 0; k < 40; k++) {
    const h = await p.waitForFunction(mode => {
      const s = window.__zyShop.state(); if (!s) return "none";
      if (s.phase === "input" || s.phase === "forced") return "in";
      if (s.phase === "end" || s.done) return "end";
      if (mode === "skip") return "skip";
      return s.phase === "act" && s.act && s.act.next ? "act:" + s.act.next : false;
    }, mode, { timeout: 20000, polling: 20 }).then(x => x.jsonValue(), () => "timeout");
    if (h === "in") return true;
    if (h === "skip") { await F(p, "skip"); await sleep(25); continue; }
    if (!h.startsWith("act:")) return false;
    await F(p, "act", h.slice(4));
  }
  return false;
}
async function doQ(p, kind, mode = "act") {
  if (!(await toInput(p, mode))) return "timeout-input";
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
// 主要元件＋所有硬幣格：在畫面內、互不重疊（含 🏠🎵）、答案鈕 ≥ 64px
async function layoutBad(p) {
  const R = await p.evaluate(() => {
    const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const main = { "🏠": "#homeBtn", "🎵": "#musicBtn", 算式: ".sh-eq", 購物袋: ".sh-bag", 鈕1: ".sh-btn:nth-child(1)", 鈕2: ".sh-btn:nth-child(2)", 鈕3: ".sh-btn:nth-child(3)", 櫃台: ".sh-board" };
    const out = {}; for (const [k, s] of Object.entries(main)) { const e = document.querySelector(s); if (e) out[k] = box(e); }
    const inner = []; document.querySelectorAll(".sh-item, .sh-wallet, .sh-tray").forEach((e, i) => { const k = (e.classList.contains("sh-tray") ? "收銀盤" : e.classList.contains("sh-wallet") ? "錢包" : "商品") + i; out[k] = box(e); inner.push(k); });
    const coins = [...document.querySelectorAll(".sh-money:not(.sh-gone) .sh-slot")].map(box);
    const extra = [...document.querySelectorAll(".sh-boss, .sh-qbadge, .sh-goods, .sh-tag")].map(box);
    return { out, inner, coins, extra, W: innerWidth, H: innerHeight };
  });
  const bad = [], inV = r => r.l >= -0.5 && r.t >= -0.5 && r.r <= R.W + 0.5 && r.b <= R.H + 0.5, lap = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  for (const [k, r] of Object.entries(R.out)) if (!inV(r)) bad.push(k + "出畫面");
  const ks = Object.keys(R.out);
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    if ((ks[i] === "櫃台" && R.inner.includes(ks[j])) || (ks[j] === "櫃台" && R.inner.includes(ks[i]))) continue;   // 商品、錢包、收銀盤本來就在櫃台裡
    if (lap(R.out[ks[i]], R.out[ks[j]])) bad.push(`${ks[i]}×${ks[j]}`);
  }
  for (const k of R.inner) { const a = R.out[k], b = R.out["櫃台"]; if (a.l < b.l - 1 || a.r > b.r + 1 || a.t < b.t - 1 || a.b > b.b + 1) bad.push(k + "超出櫃台"); }
  for (const k of ["鈕1", "鈕2", "鈕3"]) if (!R.out[k] || R.out[k].w < 63.5) bad.push(k + "太小");
  const coinOut = R.coins.filter(c => !inV(c)).length; if (coinOut) bad.push(`硬幣格出畫面 ${coinOut}`);
  const exOut = R.extra.filter(c => !inV(c)).length; if (exOut) bad.push(`小熊／？牌／商品圖出畫面 ${exOut}`);
  let cl = 0; for (let i = 0; i < R.coins.length; i++) for (let j = i + 1; j < R.coins.length; j++) if (lap(R.coins[i], R.coins[j])) cl++;
  if (cl) bad.push(`硬幣格重疊 ${cl}`);
  for (const k of ["🏠", "🎵"]) for (const c of R.coins) if (R.out[k] && lap(R.out[k], c)) { bad.push("硬幣壓到" + k); break; }
  return { bad, n: R.coins.length, out: R.out };
}

(async () => {
  const browser = await launch();
  // ===== 1. 1、4、5、7、10 級各玩一局到 onWin（照建議的下一步 act()＋answer()） =====
  const plans = { 1: "RRRRRRRRRR", 4: "RRRRRRRRWF", 5: "RRRWRRWRWW", 7: "RRRRRFRRRR", 10: "RRWRRWRRWR" };
  for (const lv of [1, 4, 5, 7, 10]) {
    const o = await open(browser, `lv=${lv}&speed=8&seed=${lv * 3}`), p = o.p;
    const plan = plans[lv], want = [...plan].filter(c => c === "R").length, wantWrong = [...plan].reduce((s, c) => s + (c === "W" ? 1 : c === "F" ? 2 : 0), 0);
    const seen10 = [], steps = [], vals = [];
    for (const k of plan) {
      if (await toInput(p)) { const s = await S(p); seen10.push(s.coins10); vals.push(s.ansVal === s.q.ans && s.coins10 * 10 + s.coins1 === s.q.ans); }
      steps.push(await doQ(p, k));
    }
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 20000 }).catch(() => {});
    const win = await p.evaluate(() => window.__lab.calls.win.slice()), r = win[0] || {}, s = await S(p);
    ok(`Lv${lv}：一局 10 題都走完（${plan}）`, steps.every(x => x === "ok"), steps.filter(x => x !== "ok").join(","));
    ok(`Lv${lv}：每題可以作答時，畫面上的錢只剩答案區、而且＝答案`, vals.length === 10 && vals.every(Boolean), J(vals));
    ok(`Lv${lv}：onWin 一次、欄位對`, win.length === 1 && r.lv === lv && r.right === want && r.wrong === wantWrong && r.total === 10, J(r));
    ok(`Lv${lv}：星數＝starsOf(right)（${want} 對 → ${starsOf(want)} 星）`, r.stars === starsOf(want), `stars=${r.stars}`);
    ok(`Lv${lv}：購物袋＝第一次就答對的題數`, s && s.bag === want && (await p.evaluate(() => document.querySelectorAll(".sh-bs.sh-on").length)) === want, `bag=${s && s.bag}`);
    if (lv === 1) ok("Lv1：整局都沒有 10 元硬幣", seen10.every(n => n === 0), J(seen10));
    const said = await p.evaluate(() => window.__spokenAll.map(x => x.text));
    const badSay = said.filter(t => !ALLOWED.has(t));
    ok(`Lv${lv}：念出的字串都在允許清單內${lv >= 6 ? "（6 級以上一句都不念）" : ""}`, badSay.length === 0 && (lv < 6 || said.length === 0), (badSay.length ? badSay.slice(0, 3).join("／") : "") + ` 共 ${said.length} 句`);
    await sleep(600);
    const endOk = await p.evaluate(() => { const b = document.querySelector(".sh-endbox"); if (!b) return false; const r = b.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !!document.querySelector(".sh-endboss") && document.querySelectorAll(".sh-star-on").length; });
    ok(`Lv${lv}：結算星星卡＋一大袋＋小熊（在畫面內、亮的星＝星數）`, endOk === r.stars, `亮 ${endOk}`);
    await shot(p, `end_lv${lv}.png`);
    await close(o, `Lv${lv}`);
  }
  // 只用 skip()＋answer() 也能玩完一局（主程式整合測試 math-game.js 的玩法）
  for (const lv of [5, 10]) {
    const o = await open(browser, `lv=${lv}&speed=6&seed=${lv + 20}`), p = o.p;
    const steps = []; for (let k = 0; k < 10; k++) steps.push(await doQ(p, "R", "skip"));
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 20000 }).catch(() => {});
    const win = await p.evaluate(() => window.__lab.calls.win.slice()), ev = await EV(p);
    ok(`Lv${lv}：只呼叫 skip()＋answer(正確答案) 也玩得完一局（10 題全對）`, steps.every(x => x === "ok") && win.length === 1 && win[0].right === 10 && win[0].wrong === 0, steps.filter(x => x !== "ok").join(",") + J(win[0] || {}));
    ok(`Lv${lv}：skip() 會自動做掉等小孩點的那一步（最後一題有 src=skip 的動作）`, ev.some(e => e.k === "act" && e.src === "skip"), J(ev.filter(e => e.k === "act").slice(-3)));
    await close(o, `skip lv${lv}`);
  }

  // ===== 2. 1～3 級只有 1 元：Lv2、Lv3 各開 2 局看每題 =====
  {
    const o = await open(browser, `lv=3&speed=10&seed=11`), p = o.p; let max10 = 0, qs = 0;
    for (const lv of [2, 3]) for (let g = 0; g < 2; g++) {
      await F(p, "play", lv);
      for (let k = 0; k < 10; k++) { if (!(await toInput(p))) break; const s = await S(p); max10 = Math.max(max10, s.coins10); qs++; await F(p, "answer", s.q.ans); await waitI(p, s.i); }
    }
    ok("Lv2、Lv3：每題都只有 1 元硬幣", max10 === 0 && qs === 40, `題數 ${qs}、10 元最多 ${max10}`);
    await close(o, "small");
  }

  // ===== 3. 加法：自己點商品卡、自己點才換錢 =====
  {
    const o = await open(browser, `lv=4&speed=2&seed=2`), p = o.p;
    await playList(p, 4, [{ op: "+", a: 8, b: 5 }, { op: "+", a: 6, b: 7 }]);
    await sleep(120);
    const early = await F(p, "answer", 13), earlyAct = await F(p, "act", "A"), s0 = await S(p);
    ok("錢還在排：答案鈕、商品卡都按不了（locked、不算錯）", early === "locked" && earlyAct === "locked" && s0.wrong === 0 && s0.enabled.length === 0, `${early}/${earlyAct}`);
    const a0 = await waitAct(p), ev0 = await EV(p);
    const tPut = ev0.filter(e => e.k === "put").map(e => e.t), zOrder = ev0.filter(e => e.k === "put").map(e => e.z).slice(0, 4).join("");
    ok("兩樣商品的錢同時排（A、B 交錯冒出來）、兩張卡各有它的錢", zOrder === "ABAB" && a0 && a0.A.o === 8 && a0.B.o === 5 && a0.tray.v === 0, `${zOrder} ${J([a0 && a0.A, a0 && a0.B])} 排了 ${tPut.length ? tPut[tPut.length - 1] - tPut[0] : -1}ms`);
    ok("act 階段：建議先點 A、兩張卡都可以點、兩張的錢區都在發亮", a0 && a0.act.next === "A" && J(a0.act.can) === J(["A", "B"]) && (await p.evaluate(() => document.querySelectorAll(".sh-item.sh-next").length)) === 2, J(a0 && a0.act));
    const lockAns = await F(p, "answer", 13), sL = await S(p);
    ok("act 階段：答案鈕按不了（locked、不算錯）", lockAns === "locked" && sL.wrong === 0 && sL.enabled.length === 0 && sL.phase === "act", lockAns);
    await sleep(350); await shot(p, "act_add_cards.png");
    const board0 = await p.evaluate(() => { const r = document.querySelector(".sh-board").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
    const exEarly = await F(p, "act", "ex"), sE = await S(p);
    ok("還沒把錢放進收銀盤就點收銀盤：只搖一下、不算錯", exEarly === "shake" && sE.wrong === 0 && sE.tray.v === 0 && (await EV(p)).some(e => e.k === "nope"), exEarly);
    const rB = await F(p, "act", "B"), sB = await S(p), rB2 = await F(p, "act", "B");
    ok("先點 B：B 的錢滑進收銀盤（A 的還在）、再點一次 B 只搖一下", rB === "ok" && sB.B.v === 0 && sB.tray.o === 5 && sB.A.o === 8 && sB.act.next === "A" && rB2 === "shake", `${rB}/${rB2} ${J(sB.tray)}`);
    const rA = await F(p, "act", "A");
    const aEx = await waitAct(p, "ex");
    ok("再點 A：兩張都進收銀盤（13 個 1 元、還沒換）、下一步＝換錢", rA === "ok" && aEx && aEx.tray.o === 13 && aEx.tray.t === 0 && J(aEx.act.can) === J(["ex"]), J(aEx && aEx.tray));
    const pulse = await p.evaluate(() => document.querySelectorAll(".sh-tray .sh-coin.sh-pulse").length);
    await sleep(500);
    const sW = await S(p), evW = await EV(p);
    ok("十個 1 元一起抖，沒點就不會自己換", pulse === 10 && sW.tray.o === 13 && !evW.some(e => e.k === "exStart") && sW.phase === "act", `抖 ${pulse} 個`);
    await shot(p, "act_add_exchange.png");
    const rEx = await F(p, "act", "ex"), rEx2 = await F(p, "act", "ex"), rAns = await F(p, "answer", 13);
    ok("點了才換；換錢動畫中再點＝locked、答案鈕也按不了", rEx === "ok" && rEx2 === "locked" && rAns === "locked", `${rEx}/${rEx2}/${rAns}`);
    await waitPhase(p, ["input"]);
    const s1 = await S(p), ev = await EV(p), ix = k => ev.findIndex(x => x.k === k);
    ok("Lv4 8＋5：十個 1 元疊起來（10 次）換成一個 10 元，零頭 3 個留著", ev.filter(e => e.k === "stack").length === 10 && ev.some(e => e.k === "exchange") && s1.tray.t === 1 && s1.tray.o === 3 && s1.ansVal === 13 && s1.coins10 === 1 && s1.coins1 === 3, J(s1.tray));
    ok("換錢在可以作答之前做完；可以作答時收銀盤掛「？」牌、橘色外框", ix("exchange") >= 0 && ix("exchange") < ix("ready") && s1.ask && (await p.evaluate(() => !!document.querySelector(".sh-tray.sh-ask .sh-qbadge"))));
    const exMs = ev[ix("ready")].t - ev[ix("exStart")].t;
    ok("換錢整段不拖（開始換到可以作答 < 2 秒）", exMs < 2000 * 2 / 2, `${exMs}ms（speed=2）`);
    const board1 = await p.evaluate(() => { const r = document.querySelector(".sh-board").getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
    ok("錢滑走、換錢之後櫃台的位置大小都沒變（不跳）", J(board0) === J(board1), `${J(board0)} → ${J(board1)}`);
    await shot(p, "add_input.png");
    const rr = await F(p, "answer", 13); await sleep(250);
    const sR = await S(p), evR = await EV(p);
    ok("答對：「？」牌拿掉、小熊跳（boss jump）", rr === "right" && !sR.ask && evR.some(e => e.k === "boss" && e.how === "jump"));
    await waitI(p, 0); await toInput(p); await F(p, "answer", 13); await waitI(p, 1);
    // 10 級二位數進位（先 A 再 B）
    await playList(p, 10, [{ op: "+", a: 47, b: 38 }]);
    const t1 = await waitAct(p, "A"); await F(p, "act", "A"); await F(p, "act", "B"); const t2 = await waitAct(p, "ex");
    ok("Lv10 47＋38：兩張連著點，收銀盤 7 個 10 元＋15 個 1 元，等小孩點才換", !!t1 && t2 && t2.tray.t === 7 && t2.tray.o === 15, J(t2 && t2.tray));
    await F(p, "act", "ex"); await waitPhase(p, ["input"]);
    const s2 = await S(p), e2 = await EV(p);
    ok("Lv10 47＋38：換錢後 8 個 10 元＋5 個 1 元", e2.some(e => e.k === "exchange") && s2.tray.t === 8 && s2.tray.o === 5 && s2.coins10 === 8 && s2.coins1 === 5, J(s2.tray));
    // 不用進位的題不換
    await playList(p, 7, [{ op: "+", a: 34, b: 5 }]); await toInput(p);
    const s3 = await S(p), e3 = await EV(p);
    ok("Lv7 34＋5：不用換錢（3 個 10 元＋9 個 1 元；只點兩下就可以作答）", !e3.some(e => e.k === "exStart") && s3.tray.t === 3 && s3.tray.o === 9 && e3.filter(e => e.k === "act").length === 2, J(s3.tray));
    // 數數幫手：點收銀盤
    const taps = []; for (let k = 0; k < 6; k++) taps.push(await F(p, "tapCoin", "tray", k));
    ok("數數幫手：先點 10 元 10、20、30，再點 1 元 31、32、33", J(taps) === J([10, 20, 30, 31, 32, 33]), J(taps));
    const again = await F(p, "tapCoin", "tray", 0);
    ok("數數幫手：點過的再點不會重算", again === 10, String(again));
    await close(o, "add");
  }

  // ===== 4. 減法：自己付錢、自己拆 10 元 =====
  {
    const o = await open(browser, `lv=2&speed=2&seed=3`), p = o.p;
    // 1～3 級：點錢包一下＝把 b 個 1 元一個一個付過去
    await playList(p, 2, [{ op: "-", a: 9, b: 4 }]);
    const a0 = await waitAct(p);
    const dash = await p.evaluate(() => { const s = document.querySelector(".sh-tray .sh-slot"); return document.querySelectorAll(".sh-tray .sh-slot").length + ":" + getComputedStyle(s, "::before").borderTopStyle; });
    ok("Lv2 9－4：錢包 9 個 1 元、收銀盤畫好 4 個虛線空格；下一步＝點錢包（ones）", a0 && a0.wallet.o === 9 && a0.tray.v === 0 && dash === "4:dashed" && a0.act.next === "ones" && J(a0.act.can) === J(["ones"]), `${dash} ${J(a0 && a0.act)}`);
    const rT = await F(p, "act", "tens"), rBk = await F(p, "act", "break"), sx = await S(p);
    ok("點現在不能做的（tens、break）：只搖一下、不算錯", rT === "shake" && rBk === "shake" && sx.wrong === 0 && sx.wallet.o === 9, `${rT}/${rBk}`);
    const rO = await F(p, "act", "ones"), rO2 = await F(p, "act", "ones");
    await waitEv(p, "payDone"); const sPaid = await S(p);
    await waitPhase(p, ["input"]);
    const s1 = await S(p), e1 = await EV(p), pays = e1.filter(e => e.k === "pay");
    ok("點一下錢包：4 個 1 元一個一個付過去（付的時候再點＝locked）", rO === "ok" && rO2 === "locked" && pays.length === 4 && pays.every(e => e.v === 1) && sPaid.tray.o === 4 && sPaid.wallet.o === 5, `${rO}/${rO2} pays=${pays.length} ${J(sPaid.tray)}`);
    ok("付完：收銀盤的錢被小熊收走、畫面上的錢只剩錢包＝答案、錢包掛「？」牌", s1.tray.v === 0 && s1.wallet.o === 5 && s1.ansVal === 5 && s1.coins1 === 5 && s1.coins10 === 0 && s1.ask && e1.some(e => e.k === "boss" && e.how === "hop") && (await p.evaluate(() => !!document.querySelector(".sh-wallet.sh-ask .sh-qbadge"))), J([s1.tray, s1.wallet]));
    // 退位：零頭不夠先點 1 元排＝搖、10 元發亮；點 10 元才拆
    await playList(p, 5, [{ op: "-", a: 13, b: 5 }]);
    const b0 = await waitAct(p);
    ok("Lv5 13－5：錢包 1 個 10 元＋3 個 1 元；下一步＝拆（break），1 元排現在不能付", b0 && b0.wallet.t === 1 && b0.wallet.o === 3 && b0.act.next === "break" && J(b0.act.can) === J(["break"]) && b0.act.borrow, J(b0 && b0.act));
    const rN = await F(p, "act", "ones"), sN = await S(p), eN = await EV(p);
    const pulse10 = await p.evaluate(() => document.querySelectorAll(".sh-wallet .sh-c10.sh-pulse").length);
    ok("零頭不夠先點 1 元排：搖一搖（shake）、不算錯、錢沒動、一個 10 元發亮跳動", rN === "shake" && sN.wrong === 0 && sN.wallet.v === 13 && sN.tray.v === 0 && eN.some(e => e.k === "needBreak") && sN.act.brkHint && pulse10 === 1, `${rN} 抖 ${pulse10}`);
    await sleep(350); await shot(p, "act_sub_break.png");
    const rBr = await F(p, "act", "break");
    const b1 = await waitAct(p, "ones");
    ok("點那個 10 元：拆成十個 1 元（錢包 13 個 1 元）、下一步＝付 1 元", rBr === "ok" && b1 && b1.wallet.t === 0 && b1.wallet.o === 13 && b1.brk === 1 && J(b1.act.can) === J(["ones"]), J(b1 && b1.wallet));
    await shot(p, "act_sub_pay.png");
    await F(p, "act", "ones"); await waitPhase(p, ["input"]);
    const s4 = await S(p), e4 = await EV(p), i4 = k => e4.findIndex(e => e.k === k);
    ok("Lv5 13－5：先拆、再付 5 元；錢包剩 8 個 1 元＝答案、收銀盤收走了", i4("break") >= 0 && i4("break") < i4("payStart") && e4.filter(e => e.k === "pay").length === 5 && s4.wallet.t === 0 && s4.wallet.o === 8 && s4.tray.v === 0 && s4.ansVal === 8 && s4.coins1 === 8, J([s4.wallet, s4.tray]));
    const brkMs = e4[i4("break")].t - e4[i4("brkStart")].t;
    ok("拆 10 元整段不拖（< 1.5 秒）", brkMs < 1500, `${brkMs}ms（speed=2）`);
    await sleep(400); await shot(p, "act_sub_paid.png");
    // 10 元沒付完、零頭不夠：先點 10 元排＝先付；再點一次 10 元才是拆
    await playList(p, 10, [{ op: "-", a: 62, b: 29 }]);
    const c0 = await waitAct(p);
    ok("Lv10 62－29：下一步＝付 10 元（tens）；可以點 tens、break", c0 && c0.act.next === "tens" && J(c0.act.can) === J(["tens", "break"]) && c0.wallet.t === 6 && c0.wallet.o === 2, J(c0 && c0.act));
    const q1 = await F(p, "act", "ones"), q2 = await F(p, "act", "tens");
    const c1 = await waitAct(p, "break");
    ok("先點 1 元排＝搖；點 10 元排＝先付該付的 2 個 10 元（還沒拆）", q1 === "shake" && q2 === "ok" && c1 && c1.wallet.t === 4 && c1.wallet.o === 2 && c1.tray.t === 2 && c1.brk === 0 && c1.wrong === 0, `${q1}/${q2} ${J(c1 && c1.wallet)}`);
    const q3 = await F(p, "act", "tens");
    const c2 = await waitAct(p, "ones");
    ok("10 元付完後再點 10 元排＝拆一個 10 元（錢包 3 個 10 元＋12 個 1 元）", q3 === "ok" && c2 && c2.brk === 1 && c2.wallet.t === 3 && c2.wallet.o === 12, J(c2 && c2.wallet));
    const q4 = await F(p, "act", "tens"), q5 = await F(p, "act", "ones");
    await waitPhase(p, ["input"]);
    const s5 = await S(p);
    ok("Lv10 62－29：再點 10 元排只搖、點 1 元排付零頭；錢包剩 3 個 10 元＋3 個 1 元", q4 === "shake" && q5 === "ok" && s5.wallet.t === 3 && s5.wallet.o === 3 && s5.tray.v === 0 && s5.wrong === 0 && s5.coins10 === 3 && s5.coins1 === 3, `${q4}/${q5} ${J(s5.wallet)}`);
    // 另一種順序：先拆、再付 1 元、最後付 10 元
    await playList(p, 10, [{ op: "-", a: 62, b: 29 }]);
    await waitAct(p); const d1 = await F(p, "act", "break"); await waitAct(p, "tens");
    const dMid = await S(p); const d2 = await F(p, "act", "ones"); const dA = await waitAct(p, "tens"); const d3 = await F(p, "act", "tens");
    await waitPhase(p, ["input"]);
    const s6 = await S(p);
    ok("62－29 換順序（先拆→付 1 元→付 10 元）一樣對", d1 === "ok" && d2 === "ok" && d3 === "ok" && dMid.wallet.t === 5 && dMid.wallet.o === 12 && dA && dA.tray.o === 9 && s6.wallet.t === 3 && s6.wallet.o === 3 && s6.ansVal === 33, `${d1}/${d2}/${d3} ${J(s6.wallet)}`);
    // 不用拆：10 元排、1 元排順序不限
    await playList(p, 8, [{ op: "-", a: 68, b: 23 }]);
    const f0 = await waitAct(p); const f1 = await F(p, "act", "break"); const f2 = await F(p, "act", "ones"); const fA = await waitAct(p, "tens"); const f3 = await F(p, "act", "tens");
    await waitPhase(p, ["input"]);
    const e6 = await EV(p), s7 = await S(p);
    ok("Lv8 68－23：不用拆（點 break 只搖）、先付 1 元再付 10 元也行；錢包剩 45 元", f0 && J(f0.act.can) === J(["tens", "ones"]) && f1 === "shake" && f2 === "ok" && fA && fA.wallet.o === 5 && f3 === "ok" && !e6.some(e => e.k === "brkStart") && s7.ansVal === 45 && s7.wrong === 0, `${f1}/${f2}/${f3} ${J(s7.wallet)}`);
    // 數數幫手：點錢包（4 個 10 元＋5 個 1 元）
    const taps = []; for (let k = 0; k < 9; k++) taps.push(await F(p, "tapCoin", "wallet", k));
    ok("數數幫手：錢包先點 10 元 10、20、30、40，再點 1 元 41…45", J(taps) === J([10, 20, 30, 40, 41, 42, 43, 44, 45]), J(taps));
    // 真的用滑鼠點：錢包的 10 元排、1 元排
    await playList(p, 8, [{ op: "-", a: 57, b: 24 }]); await waitAct(p);
    const wCol = await p.evaluate(() => getComputedStyle(document.querySelector(".sh-btn")).color);
    ok("還在付錢時：答案鈕不顯示數字（字是透明的），免得以為按鈕壞了", /rgba\(.*,\s*0\)$/.test(wCol) || wCol === "transparent", wCol);
    await p.click(".sh-tray", { force: true });
    await p.waitForFunction(() => { const s = window.__zyShop.state(); return s.wallet.v < 57 && s.act && !s.act.busy; }, null, { timeout: 8000 }).catch(() => {});
    const m0 = await S(p), nx = m0.act && m0.act.next;
    if (nx) await p.click(nx === "tens" ? ".sh-wallet .sh-gt .sh-coin" : ".sh-wallet .sh-go .sh-coin", { force: true });
    await waitPhase(p, ["input"]);
    const m2 = await S(p), iCol = await p.evaluate(() => getComputedStyle(document.querySelector(".sh-btn")).color);
    ok("真的點畫面：減法點收銀盤＝做下一步（不搖頭、不算錯），再點錢包剩下那排 → 錢包剩 33", m0.wrong === 0 && m0.wallet.v < 57 && !(await EV(p)).some(e => e.k === "nope") && m2.wallet.t === 3 && m2.wallet.o === 3 && m2.ansVal === 33, J([m0.wallet, m2.wallet]));
    ok("可以作答時：答案鈕的數字出現", !/rgba\(.*,\s*0\)$/.test(iCol) && iCol !== "transparent", iCol);
    // 連點錯 2 次：馬上出手指（不用再等），而且點錯不會把提示計時重來
    await playList(p, 5, [{ op: "-", a: 13, b: 5 }, { op: "-", a: 13, b: 5 }]);
    await waitAct(p); await F(p, "act", "break"); await F(p, "skip"); await toInput(p); const k0 = await S(p); await F(p, "answer", k0.q.ans); await waitI(p, 0);
    const k1 = await waitAct(p); await F(p, "act", "ones"); const k2 = await S(p); await sleep(450); await F(p, "act", "ones"); await sleep(80); const k3 = await S(p), kE = await EV(p);
    ok("第 2 題連點錯 2 次：第 1 次還沒手指、第 2 次馬上出手指指著該點的地方，不算錯", k1 && !k1.finger && !k2.finger && k3.finger && k3.wrong === 0 && kE.some(e => e.k === "actHint" && e.why === "miss"), `${k2.finger}/${k3.finger}`);
    await playList(p, 4, [{ op: "+", a: 6, b: 3 }]); await waitAct(p);
    await p.click(".sh-item[data-k=B] .sh-goods", { force: true }); await p.click(".sh-item[data-k=A] .sh-tag", { force: true }); await waitPhase(p, ["input"]);
    const m3 = await S(p);
    ok("真的點畫面：點商品卡的任何地方（商品圖、價格牌）都算 → 收銀盤 9 元", m3.tray.o === 9 && m3.ansVal === 9, J(m3.tray));
    await close(o, "sub");
  }

  // ===== 5. 等小孩動手：每級第一題手指指著第一個目標；沒點出現手指；再久自動幫他做（不算錯） =====
  {
    const o = await open(browser, `lv=6&speed=2&seed=9&acthint=800&actauto=2400`), p = o.p;
    await F(p, "resetSeen");
    await playList(p, 6, [{ op: "+", a: 9, b: 4 }, { op: "-", a: 15, b: 7 }]);
    const a0 = await waitAct(p); await sleep(60);
    const ev1 = await EV(p), fg = await p.evaluate(() => { const f = document.querySelector(".sh-finger"), c = document.querySelector(".sh-item[data-k=A]"); if (!f || !c) return null; const a = f.getBoundingClientRect(), b = c.getBoundingClientRect(); return { how: f.classList.contains("sh-how"), in: a.left + a.width / 2 > b.left && a.left + a.width / 2 < b.right && a.top > b.top && a.top < b.bottom + 4, vis: a.bottom <= innerHeight + 1 }; });
    ok("每級第一題：一開始就有手指指著第一個要點的目標（A 商品卡），不替他點", !!a0 && ev1.some(e => e.k === "finger" && e.i === 0 && e.to === "A") && fg && fg.how && fg.in && a0.A.v === 9 && a0.tray.v === 0, J(fg));
    await shot(p, "act_finger.png");
    await F(p, "act", "A"); const sF = await S(p);
    ok("小孩一點，手指就收掉", !sF.finger);
    await toInput(p); const s0 = await S(p); await F(p, "answer", s0.q.ans); await waitI(p, 0);
    // 第 2 題（不是示範）：沒點 → 出現手指 → 再久自動做，一步一步做到可以作答
    const b0 = await waitAct(p), t0 = Date.now();
    ok("第 2 題一開始沒有手指（不是第一題就不示範）", b0 && !b0.finger && b0.act.next === "break", J(b0 && b0.act));
    const hinted = await waitEv(p, "actHint", 5000), sH = await S(p), tH = Date.now() - t0;
    ok("沒點一下子：出現手指指著下一步（還沒幫他做）", hinted && sH.finger && sH.brk === 0 && sH.wallet.v === 15, `${tH}ms`);
    const inOk = await waitPhase(p, ["input"], 15000), sA = await S(p), evA = await EV(p), autos = evA.filter(e => e.k === "act" && e.src === "auto" && e.i === 1).map(e => e.n);
    ok("一直不點：自動一步一步幫他做（拆→付 1 元）到可以作答，不算錯", inOk && J(autos) === J(["break", "ones"]) && sA.wrong === 0 && sA.wallet.o === 8 && sA.ansVal === 8, J(autos));
    await F(p, "answer", sA.q.ans); await waitI(p, 1);
    const sE = await S(p);
    ok("自動幫忙做的題，答對仍算第一次答對", sE.right === 2 && sE.wrong === 0, `right=${sE.right}`);
    await playList(p, 6, [{ op: "+", a: 9, b: 4 }]); const c0 = await waitAct(p); await sleep(60);
    ok("同一級第二局不再一開始就手指示範", c0 && !c0.finger && !(await EV(p)).some(e => e.k === "finger"));
    await close(o, "hint");
  }

  // ===== 6. 答錯一次示範數錢（數字留著）、錯兩次只剩正確鈕 =====
  for (const lv of [3, 9]) {
    const o = await open(browser, `lv=${lv}&speed=3&seed=4`), p = o.p;
    await playList(p, lv, lv === 3 ? [{ op: "+", a: 4, b: 3 }, { op: "-", a: 9, b: 4 }] : [{ op: "+", a: 47, b: 5 }, { op: "-", a: 52, b: 6 }]);
    await toInput(p);
    const s0 = await S(p);
    await F(p, "answerWrong");
    const during = await S(p), lockR = await F(p, "answer", s0.q.ans), dur2 = await S(p);
    ok(`Lv${lv}：答錯第 1 次那顆變灰、小熊歪頭、示範中鎖住（連點不算）`, during.grey.length === 1 && during.phase === "demo" && lockR === "locked" && dur2.wrong === 1 && (await EV(p)).some(e => e.k === "boss" && e.how === "no"), `${lockR} grey=${J(during.grey)}`);
    const maxB = await p.evaluate(() => new Promise(res => { let m = []; const t = setInterval(() => { const s = window.__zyShop.state(); if (s.badges.length > m.length) m = s.badges.slice(); if (s.phase === "input") { clearInterval(t); res(m); } }, 20); }));
    const s1 = await S(p), hints = (await EV(p)).filter(e => e.k === "hint");
    if (lv === 3) {
      ok("Lv3：示範一個一個數（1、2…7），數完只留最後的總數 7", maxB.length >= 5 && maxB.every((v, k) => k === 0 || v > maxB[k - 1]) && hints.length === 7 && J(s1.badges) === J([7]) && s1.phase === "input", `${J(maxB)} 留 ${J(s1.badges)}`);
      const gap = hints.length > 1 ? Math.round((await EV(p)).filter(e => e.k === "say" && /^[一二三四五六七]$/.test(e.text)).reduce((a, e, k, arr) => (k ? a + (e.t - arr[k - 1].t) : 0), 0) / 6) : 0;
      ok("Lv3：一個約 380ms（speed=3 → 約 127ms，量到 < 260ms）", gap > 0 && gap < 260, `${gap}ms`);
    } else {
      ok("Lv9 47＋5：10 元整排跳一個 50、1 元整排跳一個 2，兩個都留著（不直接寫 52）", J(hints.map(h => [h.row, h.n])) === J([[10, 50], [1, 2]]) && J(s1.badges) === J([50, 2]) && s1.phase === "input" && (await p.evaluate(() => document.querySelectorAll(".sh-tray .sh-coin.sh-lit").length)) === 7, `${J(hints)} 留 ${J(s1.badges)}`);
      await shot(p, "demo_lv9.png");
    }
    const r1 = await F(p, "answer", s0.q.ans); const sC = await S(p); await waitI(p, 0);
    const sNext = await S(p);
    ok(`Lv${lv}：小孩按了鈕數字才清掉；錯一次後答對＝不算 right`, r1 === "right" && sC.badges.length === 0 && sNext.right === 0 && sNext.wrong === 1, J(sC.badges));
    // 第 2 題錯兩次
    await toInput(p); const q2 = (await S(p)).q;
    await F(p, "answerWrong"); await waitPhase(p, ["input"]);
    const sD = await S(p);
    ok(`Lv${lv}：減法示範數的是錢包（${lv === 3 ? "留總數 5" : "40 和 6"}）`, J(sD.badges) === J(lv === 3 ? [5] : [40, 6]), J(sD.badges));
    await F(p, "answerWrong"); await waitPhase(p, ["forced"]);
    const f = await S(p), dead = await F(p, "answerWrong");
    ok(`Lv${lv}：錯兩次只剩正確那顆發亮、點別的沒用`, f.enabled.length === 1 && f.enabled[0] === q2.ans && f.glow === q2.ans && f.grey.length === 2 && dead === "nobtn", J(f.enabled));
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

  // ===== 7. 可以作答後發呆：自動數錢示範（不算錯、數字留著） =====
  {
    const o = await open(browser, `lv=6&speed=3&seed=9&idle=1500`), p = o.p;
    await playList(p, 6, [{ op: "+", a: 9, b: 4 }, { op: "-", a: 15, b: 7 }]);
    await toInput(p);
    const idleHit = await waitEv(p, "idle", 8000);
    await sleep(150); await waitPhase(p, ["input"]);
    const s = await S(p);
    ok("發呆一下：自動數錢示範一次、不算錯、最後的總數 13 留著", idleHit && s.wrong === 0 && J(s.badges) === J([13]) && s.phase === "input", J({ wrong: s.wrong, b: s.badges }));
    await F(p, "answer", s.q.ans); await waitI(p, 0);
    const s2 = await S(p);
    ok("發呆示範後答對仍算第一次答對", s2.right === 1, String(s2.right));
    await close(o, "idle");
  }

  // ===== 8. 版面：四種尺寸 × 最多硬幣的題（加法 49＋39、減法 98－9、20 以內 9＋9、1 級 5＋5） =====
  const sizes = {};
  for (const [w, h] of [[1180, 820], [820, 1180], [844, 390], [390, 844]]) {
    const o = await open(browser, `lv=10&speed=6&seed=5&ann=1`, { w, h }), p = o.p, frames = [];
    for (const [lv, q, tag] of [[10, { op: "+", a: 49, b: 39 }, "add"], [10, { op: "-", a: 98, b: 9 }, "sub"], [5, { op: "+", a: 9, b: 9 }, "small"], [1, { op: "+", a: 5, b: 5 }, "lv1"]]) {
      await playList(p, lv, [q]); await waitAct(p); await sleep(300);
      const L0 = await layoutBad(p), lay = await F(p, "layout");
      ok(`版面 ${w}×${h} Lv${lv} ${q.a}${q.op}${q.b}（等小孩動手，${L0.n} 個硬幣格，1 元 ${lay.one}px）：都在畫面內、不重疊、不壓 🏠🎵、答案鈕 ≥ 64px`, L0.bad.length === 0, L0.bad.slice(0, 4).join("；"));
      if (tag === "add" || tag === "sub") { sizes[`${w}x${h}_${tag}`] = lay; await shot(p, `act_${w}x${h}_${tag}.png`); }
      if (tag === "add") { await F(p, "act", "A"); await F(p, "act", "B"); await waitAct(p, "ex"); await sleep(250); const Lx = await layoutBad(p); if (Lx.bad.length) ok(`版面 ${w}×${h} 等換錢`, false, Lx.bad.slice(0, 4).join("；")); await shot(p, `act_${w}x${h}_exchange.png`); }
      await toInput(p); await sleep(400);
      const L = await layoutBad(p);
      ok(`版面 ${w}×${h} Lv${lv} ${q.a}${q.op}${q.b}（可以作答）：都在畫面內、不重疊、不壓 🏠🎵、答案鈕 ≥ 64px`, L.bad.length === 0, L.bad.slice(0, 4).join("；"));
      frames.push([L.out["算式"].t, L.out["算式"].h, L.out["鈕1"].t, L.out["鈕1"].l, L.out["鈕1"].w].map(Math.round));
      if (tag === "add") await shot(p, `layout_${w}x${h}_add.png`);
      if (tag === "sub") await shot(p, `layout_${w}x${h}_sub.png`);
    }
    ok(`版面 ${w}×${h}：算式列、答案鈕的位置大小四題都一樣（不會每題跳）`, frames.every(f => J(f) === J(frames[0])), J(frames));
    const m = await p.evaluate(() => ({ wide: document.querySelector(".sh-stage").classList.contains("sh-wide"), tall: document.querySelector(".sh-stage").classList.contains("sh-tall"), col: (() => { const b = [...document.querySelectorAll(".sh-btn")].map(e => e.getBoundingClientRect()); return Math.abs(b[0].left - b[2].left) < 2 && b[2].top > b[0].bottom; })() }));
    if (w === 844) ok("手機橫放 844×390：答案鈕在右邊直排", m.wide && m.col, J(m));
    else ok(`版面 ${w}×${h}：答案鈕在下面橫排`, !m.wide && !m.col && m.tall === h > w, J(m));
    await close(o, `layout ${w}x${h}`);
  }
  {
    const a = sizes["844x390_add"] || {}, s = sizes["844x390_sub"] || {};
    ok("手機橫放 844×390 最多硬幣的題：1 元硬幣直徑 ≥ 26px", a.one >= 26 && s.one >= 26, `加法 49＋39：1 元 ${a.one}px、10 元 ${a.ten}px｜減法 98－9：1 元 ${s.one}px、10 元 ${s.ten}px`);
    const big = sizes["1180x820_add"] || {};
    ok("小熊老闆比硬幣大（約 10 元硬幣的 1.4 倍以上、1 元硬幣的 2 倍左右）", big.boss >= big.ten * 1.4 && big.boss <= big.one * 2.6, `小熊 ${big.boss}px、10 元 ${big.ten}px、1 元 ${big.one}px`);
    console.log("INFO  硬幣大小：" + Object.entries(sizes).map(([k, v]) => `${k} 1元=${v.one} 10元=${v.ten} c=${v.c}`).join("｜"));
  }

  // ===== 9. stop 後沒有殘留；onEnd 不來也會往下走 =====
  {
    const o = await open(browser, `lv=7&speed=4&seed=1&noend=1`), p = o.p;
    const steps = []; for (let k = 0; k < 3; k++) steps.push(await doQ(p, "R"));
    ok("say／talk 的 onEnd 都不來也照樣往下走", steps.every(x => x === "ok"), steps.join(","));
    await waitAct(p);
    await p.evaluate(() => window.__lab.game.stop());
    await sleep(1500);
    const r = await p.evaluate(() => ({ s: window.__zyShop.state(), coins: document.querySelectorAll(".sh-coin").length, fx: document.querySelectorAll(".sh-fx, .sh-endbox, .sh-finger, .sh-qbadge").length, win: window.__lab.calls.win.length, items: document.querySelectorAll(".sh-item, .sh-wallet, .sh-tray").length, en: [...document.querySelectorAll(".sh-btn")].filter(b => !b.disabled).length, act: window.__zyShop.act("A") }));
    ok("stop 後（停在等小孩動手時）：沒有狀態、硬幣、特效、商品、可按的鈕、onWin", r.s === null && r.coins === 0 && r.fx === 0 && r.win === 0 && r.items === 0 && r.en === 0 && r.act === "nogame", J(r));
    await close(o, "stop");
  }
  // ===== 10. 減少動態：一樣玩得完 =====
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
