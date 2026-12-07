// 🫧 射泡泡算算看（js/zhuyin-pop.js）自動測試：node tools/zy-test/pop-unit.js
// 用獨立試玩頁 tools/zy-test/pop-harness.html（不經過主程式），透過 window.__zyPop 掛鉤驗 docs/zhuyin-math-plan.md §8.2：
//   1、5、7、10 級各玩完一局到 onWin（星數照 starsOf）、每題出題時答案泡泡射得到（而且真的射過去第一下碰到的就是答案）、
//   答錯一次示範（金色線指向一顆答案泡泡、那顆發亮；照示範線直接發射就中）、錯兩次只剩答案亮其他變暗、再射歪不算錯、要射中才過、
//   彈回不黏（答錯前後盤面一樣）、輸入鎖（出題／示範／飛行中發射不了、拖不動）、手指示範每級這次開機只一次、
//   二位數字放得進泡泡、三種畫面尺寸（＋手機直放）主要元件在畫面內、不重疊、不壓左上 🏠🎵、真的用滑鼠拖＋按 🚀 會發射、
//   沒有 console error、stop 後沒有殘留、念出的字串都在五句之內、prefers-reduced-motion 也玩得完。
// 截圖存到 %TEMP%\zy-pop-shots\。網址：預設 http://127.0.0.1:8765/…（ZY_URL 可改）。⚠️ 一次只跑這一支。
const path = require("path"), fs = require("fs");
const { launch, URL } = require("./lib");
const BASE = URL.replace(/zhuyin\.html.*$/, "tools/zy-test/pop-harness.html");
const SHOTS = path.join(process.env.TEMP || ".", "zy-pop-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const ok = (name, cond, info = "") => { results.push(`${cond ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); console.log(results[results.length - 1]); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const allErrs = [], allSpoken = [];
const ALLOWED = ["好棒！", "哇！", "太厲害了！", "一起加油！", "加油！加油！"];
const starsOf = r => (r >= 9 ? 3 : r >= 7 ? 2 : 1);

async function open(browser, q = "", { w = 1180, h = 820, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push("PAGEERR " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/favicon/.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 200)); });
  await p.goto(`${BASE}?clean=1${q ? "&" + q : ""}`);
  await p.waitForFunction(() => window.__lab && window.__lab.ready && window.__zyPop && window.__zyPop.state(), null, { timeout: 15000 });
  return { ctx, p, errs };
}
async function close(o, name) {
  allErrs.push(...o.errs.map(e => `[${name}] ${e}`));
  allSpoken.push(...(await o.p.evaluate(() => window.__spokenAll.slice()).catch(() => [])));
  await o.ctx.close();
}
const S = p => p.evaluate(() => window.__zyPop.state());
const F = (p, fn, ...a) => p.evaluate(([fn, a]) => window.__zyPop[fn](...a), [fn, a]);
const waitPhase = (p, ph, timeout = 15000) => p.waitForFunction(ph => { const s = window.__zyPop.state(); return s && ph.includes(s.phase); }, ph, { timeout }).then(() => true, () => false);
const waitI = (p, i, timeout = 15000) => p.waitForFunction(i => { const s = window.__zyPop.state(); return !s || s.i > i || s.done || s.phase === "end"; }, i, { timeout }).then(() => true, () => false);
const sameBoard = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lastHit = async p => (await F(p, "events")).filter(e => e.k === "hit").pop();

// 一題：R＝第一次就射中、W＝射歪一次（看完示範、照示範線發射）、F＝射歪兩次（只剩答案亮）＋再歪一次不算錯、再射中
async function doQ(p, kind, info) {
  if (!(await waitPhase(p, ["input"]))) return "timeout-input";
  const s = await S(p), i = s.i;
  info.reach.push(s.reachAns);
  if (kind === "W" || kind === "F") {
    const before = s.board;
    if ((await F(p, "shootWrong")) !== "fired") return "wrong-not-fired";
    if (!(await waitPhase(p, ["demo", "input"]))) return "timeout-demo";
    const h = await lastHit(p); if (!h || h.ok) return "wrong-hit-ok";
    const s1 = await S(p);
    if (!sameBoard(before, s1.board)) info.stuck++;          // 彈回不黏：盤面一模一樣
    if (!(await waitPhase(p, ["input"]))) return "timeout-demo2";
    const s2 = await S(p);
    if (kind === "W") {
      const gv = s2.glow.length === 1 ? s2.board.find(x => x[0] === s2.glow[0][0] && x[1] === s2.glow[0][1]) : null;
      if (!s2.demoLine || !gv || gv[2] !== s2.q.ans) info.demoBad++;
      if ((await F(p, "fire")) !== "fired") return "demo-fire";     // 照示範的金色線直接發射
      if (!(await waitI(p, i))) return "timeout-next";
      const h2 = await lastHit(p); if (!h2 || !h2.ok) info.demoMiss++;
      return "ok";
    }
    if ((await F(p, "shootWrong")) !== "fired") return "wrong2-not-fired";
    if (!(await waitPhase(p, ["forced"]))) return "timeout-forced";
    const s3 = await S(p), ansCells = s3.board.filter(x => x[2] === s3.q.ans).length;
    if (!s3.dim || s3.glow.length !== ansCells || !s3.glow.every(c => s3.board.find(x => x[0] === c[0] && x[1] === c[1] && x[2] === s3.q.ans))) info.forcedBad++;
    const w0 = s3.wrong;
    if ((await F(p, "shootWrong")) !== "fired") return "wrong3-not-fired";       // 再射歪：只彈回來、不算錯、還是 forced
    if (!(await waitPhase(p, ["forced"]))) return "timeout-forced2";
    const s4 = await S(p); if (s4.wrong !== w0 || s4.i !== i) info.forcedBad++;
  }
  const r = await F(p, "answer");
  if (r !== "fired") return "answer=" + r;
  if (!(await waitI(p, i))) return "timeout-next";
  const h = await lastHit(p); if (!h || !h.ok) info.answerMiss++;
  return "ok";
}

(async () => {
  const browser = await launch();
  // ===== 1. 1、5、7、10 級各玩一局到 onWin =====
  const plans = { 1: "RRRRRRRRRR", 5: "RRRRRRRRWF", 7: "RRWRRWRRWR", 10: "RRRWRRWRWF" };
  for (const lv of [1, 5, 7, 10]) {
    const o = await open(browser, `lv=${lv}&speed=8&seed=${lv * 5}`), p = o.p;
    const plan = plans[lv], want = [...plan].filter(c => c === "R").length, wantWrong = [...plan].reduce((s, c) => s + (c === "W" ? 1 : c === "F" ? 2 : 0), 0);
    const info = { reach: [], stuck: 0, demoBad: 0, demoMiss: 0, forcedBad: 0, answerMiss: 0 };
    const steps = []; for (const k of plan) steps.push(await doQ(p, k, info));
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 15000 }).catch(() => {});
    const win = await p.evaluate(() => window.__lab.calls.win.slice()), r = win[0] || {};
    ok(`Lv${lv}：一局 10 題都走完（${plan}）`, steps.every(x => x === "ok"), steps.filter(x => x !== "ok").join(","));
    ok(`Lv${lv}：onWin 一次、欄位對`, win.length === 1 && r.lv === lv && r.right === want && r.wrong === wantWrong && r.total === 10, JSON.stringify(r));
    ok(`Lv${lv}：星數＝starsOf(right)（${want} 對 → ${starsOf(want)} 星）`, r.stars === starsOf(want), `stars=${r.stars}`);
    ok(`Lv${lv}：每題出題時答案泡泡射得到（10 題都 ≥ 1）`, info.reach.length === 10 && info.reach.every(n => n >= 1), JSON.stringify(info.reach));
    ok(`Lv${lv}：射答案時第一下碰到的真的是答案`, info.answerMiss === 0, `miss=${info.answerMiss}`);
    if (/[WF]/.test(plan)) {
      ok(`Lv${lv}：射歪彈回、不黏上去（盤面不變）`, info.stuck === 0, `變了 ${info.stuck} 次`);
      if (plan.includes("W")) ok(`Lv${lv}：錯一次示範（金色線＋一顆答案發亮），照線發射就中`, info.demoBad === 0 && info.demoMiss === 0, JSON.stringify(info));
      if (plan.includes("F")) ok(`Lv${lv}：錯兩次只剩答案亮、其他變暗；再射歪不算錯`, info.forcedBad === 0, JSON.stringify(info));
    }
    const ev = await F(p, "events"), rd = await F(p, "round");
    if (lv === 1) {
      ok("Lv1：連對 3 題有特效（第 3、6、9 題）", JSON.stringify(ev.filter(e => e.k === "streak").map(e => e.i)) === "[2,5,8]", JSON.stringify(ev.filter(e => e.k === "streak").map(e => e.i)));
      ok("Lv1：題目是 10 以內加法", rd.every(q => q.op === "+" && q.c <= 10));
      ok("Lv1：手指示範（第一題一次）", ev.filter(e => e.k === "finger").length === 1 && ev.find(e => e.k === "finger").i === 0);
    }
    if (lv === 10) ok("Lv10：有二位數 ± 二位數", rd.some(q => q.b >= 10) && rd.every(q => q.a >= 10));
    const sp = await p.evaluate(() => window.__spokenAll.map(x => x.text));
    ok(`Lv${lv}：念的都在五句之內（念了 ${sp.length} 句）`, sp.every(t => ALLOWED.includes(t)), sp.filter(t => !ALLOWED.includes(t)).join("／"));
    await sleep(300);
    const endV = await p.evaluate(() => ({ left: document.querySelectorAll(".pp-layer .pp-b").length, on: document.querySelectorAll(".pp-banner .on").length, stars: document.querySelectorAll(".pp-banner span").length, board: window.__zyPop.state().count }));
    ok(`Lv${lv}：結算時泡泡全掉光、有星星`, endV.left === 0 && endV.board === 0 && endV.on === starsOf(want) && endV.stars === 3, JSON.stringify(endV));
    if (lv === 1 || lv === 10) await p.screenshot({ path: path.join(SHOTS, `end_lv${lv}.png`) });
    await close(o, `Lv${lv}`);
  }

  // ===== 2. 截圖：1 級、10 級開局；答錯示範 =====
  for (const lv of [1, 10]) {
    const o = await open(browser, `lv=${lv}&seed=3`), p = o.p;
    await waitPhase(p, ["input"], 20000); await F(p, "aim", 1.95); await sleep(400);
    await p.screenshot({ path: path.join(SHOTS, `lv${lv}.png`) });
    if (lv === 10) {
      const fit = await p.evaluate(() => [...document.querySelectorAll(".pp-layer .pp-b")].map(b => { const n = b.querySelector(".pp-n"), br = b.getBoundingClientRect(), nr = n.getBoundingClientRect(); return { v: +b.dataset.v, w: nr.width / br.width, h: nr.height / br.height, px: parseFloat(getComputedStyle(n).fontSize) }; }));
      const bad = fit.filter(f => f.w > 0.86 || f.h > 0.86);
      ok("Lv10：二位數字放得進泡泡（字寬 ≤ 泡泡 86%）", fit.length > 10 && fit.some(f => f.v >= 10) && !bad.length, bad.slice(0, 3).map(f => `${f.v}:${f.w.toFixed(2)}`).join(" "));
      ok("Lv10（1180×820）：二位數字夠大（≥ 26px）", fit.filter(f => f.v >= 10 && f.v < 100).every(f => f.px >= 26), String(Math.min(...fit.map(f => f.px))));
      await F(p, "shootWrong"); await waitPhase(p, ["input"]); await sleep(300);
      await p.screenshot({ path: path.join(SHOTS, "wrong_demo.png") });
    }
    await close(o, `shot${lv}`);
  }

  // ===== 3. 輸入鎖 =====
  {
    const o = await open(browser, "lv=3&seed=9"), p = o.p;
    await sleep(120);
    const s0 = await S(p);
    const r0 = await F(p, "fire");
    ok("輸入鎖：出題／手指示範中發射不了", ["build", "finger", "start"].includes(s0.phase) && r0 === "locked", `${s0.phase} ${r0}`);
    await waitPhase(p, ["input"], 20000);
    await F(p, "shootWrong");
    const r1 = await F(p, "fire"), r1b = await F(p, "answer");
    await p.click(".pp-fire", { force: true });
    await waitPhase(p, ["demo"]);
    const r2 = await F(p, "fire"), r3 = await F(p, "answer");
    await p.click(".pp-fire", { force: true });
    const s2 = await S(p);
    ok("輸入鎖：飛行中、示範中發射不了（按 🚀 也沒用）", r1 === "locked" && r1b === "locked" && r2 === "locked" && r3 === "locked" && s2.shots === 1 && s2.wrong === 1, `${r1} ${r1b} ${r2} ${r3} shots=${s2.shots} wrong=${s2.wrong}`);
    // 拖不動：示範中拖曳不會改角度
    const a0 = s2.aim, fb = await p.evaluate(() => { const r = document.querySelector(".pp-field").getBoundingClientRect(); return { x: r.left + r.width * 0.15, y: r.top + r.height * 0.3 }; });
    if ((await S(p)).phase === "demo") { await p.mouse.move(fb.x, fb.y); await p.mouse.down(); await p.mouse.move(fb.x + 20, fb.y + 10); await p.mouse.up(); }
    ok("輸入鎖：示範中拖不動瞄準線", (await S(p)).aim === a0);
    // 暫停中也不能發射
    await waitPhase(p, ["input"]);
    await p.evaluate(() => window.__lab.setPaused(true)); const rp = await F(p, "fire"); await p.evaluate(() => window.__lab.setPaused(false));
    ok("輸入鎖：暫停中發射不了", rp === "locked");
    // 手指示範：同一級再開一局不再示範
    await F(p, "play", 3); await waitPhase(p, ["input"], 20000);
    ok("手指示範：同一級這次開機只示範一次", (await F(p, "events")).filter(e => e.k === "finger").length === 0);
    await close(o, "lock");
  }

  // ===== 4. 真的用滑鼠拖＋按 🚀 =====
  {
    const o = await open(browser, "lv=2&seed=4"), p = o.p;
    await waitPhase(p, ["input"], 20000);
    const g = await p.evaluate(() => { const r = document.querySelector(".pp-field").getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
    await p.mouse.move(g.l + g.w * 0.5, g.t + g.h * 0.55); await p.mouse.down(); await p.mouse.move(g.l + g.w * 0.25, g.t + g.h * 0.3, { steps: 5 }); await p.mouse.up();
    const a1 = (await S(p)).aim;
    await p.click(".pp-fire");
    await sleep(80);
    const s1 = await S(p);
    ok("滑鼠拖曳改變瞄準角度（往左上＝角度 > 90°）", a1 > Math.PI / 2 + 0.1, a1.toFixed(3));
    ok("按 🚀 會發射", s1.shots === 1, `shots=${s1.shots} phase=${s1.phase}`);
    // 點一下算式泡泡（不拖）也會發射
    await waitPhase(p, ["input"], 20000);
    const n0 = (await S(p)).shots;
    const pb = await p.evaluate(() => { const r = document.querySelector(".pp-pill").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await p.mouse.click(pb.x, pb.y); await sleep(80);
    ok("點一下算式泡泡也會發射", (await S(p)).shots === n0 + 1);
    await close(o, "mouse");
  }

  // ===== 5. 三種畫面尺寸（＋手機直放）：主要元件在畫面內、不重疊、不壓 🏠🎵 =====
  for (const [w, h, name] of [[1180, 820, "ipad_land"], [768, 1024, "ipad_port"], [844, 390, "phone_land"], [390, 844, "phone_port"]]) {
    const o = await open(browser, "lv=10&seed=2", { w, h }), p = o.p;
    await waitPhase(p, ["input"], 20000); await sleep(200);
    const r = await p.evaluate(() => {
      const R = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const box = { field: R(".pp-field"), fire: R(".pp-fire"), dots: R(".pp-dots"), pill: R(".pp-pill") }, home = R("#homeBtn"), music = R("#musicBtn");
      const lap = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
      const out = Object.entries(box).filter(([, a]) => a.l < -0.5 || a.t < -0.5 || a.r > innerWidth + 0.5 || a.b > innerHeight + 0.5).map(([k]) => k);
      const ks = ["field", "fire", "dots"], laps = [];
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (lap(box[ks[i]], box[ks[j]])) laps.push(ks[i] + "/" + ks[j]);
      const hud = ks.filter(k => lap(box[k], home) || lap(box[k], music) || (box[k].l < 110 && box[k].t < 110));
      const pillIn = box.pill.l >= box.field.l - 1 && box.pill.r <= box.field.r + 1 && box.pill.b <= box.field.b + 1;
      const n = document.querySelector(".pp-layer .pp-b"), bw = n ? n.getBoundingClientRect().width : 0;
      const fire = box.fire.r - box.fire.l;
      return { out, laps, hud, pillIn, bw, fire, rot: !document.querySelector(".pp-rotate").classList.contains("pp-hide") };
    });
    ok(`${name}（${w}×${h}）：主要元件在畫面內`, !r.out.length, r.out.join(","));
    ok(`${name}：場地／🚀／進度不重疊、不壓左上 🏠🎵`, !r.laps.length && !r.hud.length, r.laps.concat(r.hud).join(","));
    ok(`${name}：算式泡泡在場地裡、泡泡 ≥ 30px、🚀 ≥ 64px、不用請他轉向`, r.pillIn && r.bw >= 30 && r.fire >= 63.5 && !r.rot, `bubble=${r.bw.toFixed(0)} fire=${r.fire.toFixed(0)} rot=${r.rot}`);
    await p.screenshot({ path: path.join(SHOTS, `size_${name}.png`) });
    await close(o, name);
  }

  // ===== 6. stop 後沒有殘留 =====
  {
    const o = await open(browser, "lv=4&seed=6&speed=4"), p = o.p;
    await waitPhase(p, ["input"], 20000);
    await F(p, "answer"); await sleep(30);
    await p.evaluate(() => window.__lab.game.stop());
    const a = await p.evaluate(() => ({ s: window.__zyPop.state(), b: document.querySelectorAll(".pp-b").length, fx: document.querySelector(".pp-fx").children.length, aim: document.querySelector(".pp-aim").children.length, n: window.__lab.calls.play.length }));
    await sleep(2500);
    const b = await p.evaluate(() => ({ b: document.querySelectorAll(".pp-b").length, fx: document.querySelector(".pp-fx").children.length, n: window.__lab.calls.play.length, win: window.__lab.calls.win.length, pill: document.querySelector(".pp-pill-t").textContent }));
    ok("stop：狀態清空、沒有泡泡／特效／瞄準線", a.s === null && a.b === 0 && a.fx === 0 && a.aim === 0, JSON.stringify(a));
    ok("stop：之後計時器不再出聲、不再長東西、沒有 onWin", b.b === 0 && b.fx === 0 && b.n === a.n && b.win === 0 && b.pill === "", JSON.stringify(b));
    await close(o, "stop");
  }

  // ===== 7. prefers-reduced-motion 也玩得完；talk 沒有 onEnd 也照常往下 =====
  {
    const o = await open(browser, "lv=6&seed=8&speed=8&noend=1", { reduced: true }), p = o.p;
    const info = { reach: [], stuck: 0, demoBad: 0, demoMiss: 0, forcedBad: 0, answerMiss: 0 };
    const steps = []; for (const k of "RWRRRRRRRR") steps.push(await doQ(p, k, info));
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 15000 }).catch(() => {});
    const w = await p.evaluate(() => window.__lab.calls.win.slice());
    ok("減少動態＋語音不回 onEnd：Lv6 一局玩完", steps.every(x => x === "ok") && w.length === 1 && w[0].right === 9 && w[0].stars === 3, steps.join(",") + " " + JSON.stringify(w));
    await close(o, "reduced");
  }

  // ===== 8. 每題答案射得到：多開幾局（不同亂數）只看出題時 =====
  {
    const o = await open(browser, "lv=10&speed=8&seed=21"), p = o.p;
    let bad = 0, total = 0;
    for (let k = 0; k < 4; k++) {
      if (k) { await F(p, "play", [3, 6, 8, 9][k]); }
      for (let i = 0; i < 10; i++) {
        if (!(await waitPhase(p, ["input"]))) { bad++; break; }
        const s = await S(p); total++; if (s.reachAns < 1) bad++;
        await F(p, "answer"); await waitI(p, s.i);
      }
    }
    ok(`4 局（Lv10／3／6／8）每題答案都射得到（${total} 題）`, bad === 0 && total === 40, `bad=${bad}`);
    await close(o, "reach");
  }

  // ===== 8b. 12-07 櫻木必修：點泡泡直接射、瞄準吸附、打到別題的數字不算錯、1～3 級小圓點、手指示範指到答案 =====
  {
    const o = await open(browser, "lv=1&speed=4&seed=5", { w: 1180, h: 820 }), p = o.p;
    await waitPhase(p, ["input"], 20000);
    const ev0 = await F(p, "events");
    ok("8b 手指示範最後指到答案泡泡（fingerAns）", ev0.some(e => e.k === "fingerAns" && e.i === 0), JSON.stringify(ev0.filter(e => e.k.startsWith("finger"))));
    let s = await S(p);
    const dots = await p.evaluate(() => ({ n: document.querySelectorAll(".pp-pill .pp-cd").length, x: document.querySelectorAll(".pp-pill .pp-cx").length, on: document.querySelector(".pp-pill").classList.contains("pp-hascnt") }));
    ok(`8b Lv1：算式下面有小圓點（${s.q.a}+${s.q.b} → ${s.q.a + s.q.b} 點）`, dots.on && dots.n === s.q.a + s.q.b && dots.x === 0, JSON.stringify(dots));
    await o.p.screenshot({ path: path.join(SHOTS, "v12b_lv1_dots.png") });
    // 用真的滑鼠點一顆答案泡泡（射得到的那顆）
    const tgt = s.reach.filter(e => e.v === s.q.ans).sort((a, b) => a.bounces - b.bounces || b.run - a.run)[0];
    const pt = await p.evaluate(([r, c]) => { const f = document.querySelector(".pp-field").getBoundingClientRect(), u = f.width / 16; return [f.left + (1 + 2 * c + (r & 1)) * u, f.top + (1 + r * Math.sqrt(3)) * u]; }, tgt.cell);
    const i0 = s.i, w0 = s.wrong;
    await p.mouse.click(pt[0], pt[1]);
    await waitI(p, i0);
    const ev1 = await F(p, "events"), tap = ev1.filter(e => e.k === "tap").pop(), hit = ev1.filter(e => e.k === "hit").pop();
    ok("8b 點一下答案泡泡＝自動瞄準發射、射中", tap && tap.ok && hit && hit.ok && hit.i === i0 && (await S(p)).wrong === w0, JSON.stringify({ tap, hit }));
    // 瞄準吸附：答案射得到的角度往外偏 2.5°（打到別顆）→ 按 🚀 應該吸到答案
    await waitPhase(p, ["input"]); s = await S(p);
    const STEP = 0.5 * Math.PI / 180, D = 2.5 * Math.PI / 180;
    let tried = null;
    for (const e of s.reach.filter(e => e.v === s.q.ans && e.bounces === 0)) {
      for (const sg of [-1, 1]) {
        const a = e.angle + sg * (e.run * STEP / 2 + D);
        const hc = await F(p, "aim", a); if (!hc) continue;
        const hv = s.board.find(b => b[0] === hc[0] && b[1] === hc[1]); if (hv && !s.q.choices.includes(hv[2])) { tried = { a, hv: hv[2] }; break; }
      }
      if (tried) break;
    }
    if (tried) {
      const i1 = s.i; await F(p, "fire"); await waitI(p, i1);
      const ev2 = await F(p, "events"), sn = ev2.filter(e => e.k === "snap").pop(), h2 = ev2.filter(e => e.k === "hit").pop();
      ok("8b 偏 2.5° 打到別題數字時按 🚀：吸到答案泡泡、射中", sn && sn.i === i1 && h2 && h2.ok && h2.i === i1, JSON.stringify({ tried, sn, h2 }));
    } else ok("8b 偏 2.5° 找得到測試角度", false, "盤面找不到");
    await close(o, "assist");
  }
  {
    // 打到「不是這題選項」的數字：彈回來、不算錯（Lv10 盤面數字多）
    const o = await open(browser, "lv=10&speed=4&seed=9"), p = o.p;
    let done = null;
    for (let k = 0; k < 10 && !done; k++) {
      if (!(await waitPhase(p, ["input"], 20000))) break;
      const s = await S(p), SN = 4 * Math.PI / 180 + 0.02;
      const ansA = s.reach.filter(e => e.v === s.q.ans).map(e => e.angle);
      const o2 = s.reach.find(e => e.v !== s.q.ans && !s.q.choices.includes(e.v) && e.run >= 3 && ansA.every(a => Math.abs(a - e.angle) > SN + 0.1));
      if (o2) {
        await F(p, "aim", o2.angle); const r = await F(p, "fire"); await waitPhase(p, ["input"], 15000);
        const s2 = await S(p), ev = await F(p, "events"), oth = ev.filter(e => e.k === "other").pop();
        done = { r, v: o2.v, oth, wrong: s2.wrong, w0: s.wrong, i: s2.i, i0: s.i, wq: s2.wrongQ };
      } else { await F(p, "answer"); await waitI(p, s.i); }
    }
    ok("8b 打到別題的數字：彈回、不算錯、還在同一題", done && done.oth && done.oth.v === done.v && done.wrong === done.w0 && done.i === done.i0 && done.wq === 0, JSON.stringify(done));
    const nd = await p.evaluate(() => document.querySelectorAll(".pp-pill .pp-cd").length);
    ok("8b Lv10：沒有小圓點", nd === 0, String(nd));
    await close(o, "other");
  }
  {
    const o = await open(browser, "lv=2&speed=4&seed=3"), p = o.p;
    await waitPhase(p, ["input"], 20000); const s = await S(p);
    const d = await p.evaluate(() => ({ n: document.querySelectorAll(".pp-pill .pp-cd").length, x: document.querySelectorAll(".pp-pill .pp-cx").length }));
    ok(`8b Lv2 減法：${s.q.a} 個點、最後 ${s.q.b} 個空心`, s.q.op === "-" && d.n === s.q.a && d.x === s.q.b, JSON.stringify({ q: s.q, d }));
    await o.p.screenshot({ path: path.join(SHOTS, "v12b_lv2_dots.png") });
    await close(o, "dots2");
  }

  // ===== 9. 念出的字串都在五句之內；沒有 console error =====
  ok(`全部念出的字串都在五句之內（共 ${allSpoken.length} 句）`, allSpoken.length > 0 && allSpoken.every(x => ALLOWED.includes(x.text)), [...new Set(allSpoken.map(x => x.text))].join("／"));
  ok("沒有 console error／頁面錯誤", allErrs.length === 0, allErrs.slice(0, 4).join(" | "));

  await browser.close();
  const pass = results.filter(r => r.startsWith("PASS")).length, fail = results.length - pass;
  console.log(`\n=== pop-unit：${pass} PASS / ${fail} FAIL ===\n截圖：${SHOTS}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
