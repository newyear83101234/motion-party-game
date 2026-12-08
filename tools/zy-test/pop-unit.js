// 🫧 射泡泡算算看（js/zhuyin-pop.js）自動測試：node tools/zy-test/pop-unit.js
// 用獨立試玩頁 tools/zy-test/pop-harness.html（不經過主程式），透過 window.__zyPop 掛鉤驗 12-08 v13「一題三串」：
//   1、5、7、10 級各玩完一局到 onWin；每題盤面＝這題三個選項各一串（3～5 顆、三種顏色、彼此不相連、答案射得到）
//   答錯第 1 次＝那串淘汰＋教學畫面（數圓點／十格框／拆十位個位），不直接給答案；第 2 次＝只剩答案串亮＋金色線；再打到淘汰的只彈回、不算錯
//   點泡泡直接射、點淘汰的那串不發射、瞄準吸附、打空不算錯、輸入鎖、手指示範每級一次、整句算式只在 1～5 級 10 以內念
//   四種畫面尺寸主要元件在畫面內、不重疊、不壓左上 🏠🎵；stop 後沒有殘留；prefers-reduced-motion 也玩得完；沒有 console error
// 截圖存到 %TEMP%\zy-pop-shots\。網址：預設 http://127.0.0.1:8765/…（ZY_URL 可改）。
const path = require("path"), fs = require("fs");
const { launch, URL } = require("./lib");
const BASE = URL.replace(/zhuyin\.html.*$/, "tools/zy-test/pop-harness.html");
const SHOTS = path.join(process.env.TEMP || ".", "zy-pop-shots");
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const ok = (name, cond, info = "") => { results.push(`${cond ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`); console.log(results[results.length - 1]); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const allErrs = [], allSpoken = [];
const FIVE = ["好棒！", "哇！", "太厲害了！", "一起加油！", "加油！加油！"];
const LOW = [...FIVE, "我們一起數數看", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const EQ = /^[零一二三四五六七八九十]+(加|減)[零一二三四五六七八九十]+等於[零一二三四五六七八九十]+$/;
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
const lastHit = async p => (await F(p, "events")).filter(e => e.k === "hit").pop();
const adj = (a, b) => { const x = (r, c) => 1 + 2 * c + (r & 1), y = r => 1 + r * Math.sqrt(3); return Math.hypot(x(a[0], a[1]) - x(b[0], b[1]), y(a[0]) - y(b[0])) < 2.05; };

// 盤面檢查：三串＝三個選項、每串 3～5 顆、同串相連、不同串不相連、三種顏色、答案射得到
function boardBad(s) {
  const ch = s.q.choices, vals = [...new Set(s.board.map(x => x[2]))];
  if (vals.length !== ch.length || !ch.every(v => vals.includes(v))) return "values " + vals.join(",") + " vs " + ch.join(",");
  for (const v of ch) {
    const cells = s.board.filter(x => x[2] === v);
    if (cells.length < 3 || cells.length > 5) return `size ${v}=${cells.length}`;
    for (const o of s.board) if (o[2] !== v && cells.some(c => adj(c, o))) return `touch ${v}/${o[2]}`;
  }
  if (new Set(s.colors.map(c => c[1])).size !== ch.length) return "colors " + JSON.stringify(s.colors);
  if (!s.reach.some(e => e.v === s.q.ans && e.bounces === 0)) return "answer unreachable";
  if (s.board.some(x => x[0] > 2)) return "row>2";
  return "";
}

// 一題：R＝第一次就射中、W＝射錯一次（看完教學再射中）、F＝射錯兩次（只剩答案亮）＋再打淘汰的那串不算錯、再射中
async function doQ(p, kind, info) {
  if (!(await waitPhase(p, ["input"]))) return "timeout-input";
  const s = await S(p), i = s.i;
  const bad = boardBad(s); if (bad) info.boardBad.push(`Q${i + 1} ${bad}`);
  if (s.hintShown || s.dead.length) info.leftover++;
  if (kind === "W" || kind === "F") {
    if ((await F(p, "shootWrong")) !== "fired") return "wrong-not-fired";
    if (!(await waitPhase(p, ["demo", "input"]))) return "timeout-demo";
    const h = await lastHit(p); if (!h || h.ok) return "wrong-hit-ok";
    if (!(await waitPhase(p, ["input"], 30000))) return "timeout-hint";
    const s2 = await S(p);
    if (s2.count !== s.count) info.stuck++;                 // 彈回不黏：泡泡數不變
    if (s2.dead.length !== 1 || s2.dead[0] !== h.v || !s2.hintShown || !s2.hint || s2.demoLine || s2.glow.length) info.hintBad.push(`Q${i + 1} ${JSON.stringify({ dead: s2.dead, hint: s2.hint && s2.hint.kind, shown: s2.hintShown, demo: s2.demoLine, glow: s2.glow.length })}`);
    info.kinds.push(s2.hint ? s2.hint.kind : "none");
    if (kind === "F") {
      if ((await F(p, "shootWrong")) !== "fired") return "wrong2-not-fired";
      if (!(await waitPhase(p, ["forced"]))) return "timeout-forced";
      const s3 = await S(p), ansCells = s3.board.filter(x => x[2] === s3.q.ans).length;
      if (!s3.dim || !s3.demoLine || s3.glow.length !== ansCells || s3.dead.length !== 2) info.forcedBad++;
      const w0 = s3.wrong;
      if ((await F(p, "shootWrong")) !== "fired") return "wrong3-not-fired";       // 再打淘汰的那串：只彈回來、不算錯、還是 forced
      if (!(await waitPhase(p, ["forced"]))) return "timeout-forced2";
      const s4 = await S(p); if (s4.wrong !== w0 || s4.i !== i || s4.extra < 1) info.forcedBad++;
    }
  }
  const r = await F(p, "answer");
  if (r !== "fired") return "answer=" + r;
  if (!(await waitI(p, i))) return "timeout-next";
  const h = await lastHit(p); if (!h || !h.ok) info.answerMiss++;
  return "ok";
}
const newInfo = () => ({ boardBad: [], leftover: 0, stuck: 0, hintBad: [], kinds: [], forcedBad: 0, answerMiss: 0 });

(async () => {
  const browser = await launch();

  // ===== 1. 1、5、7、10 級各玩一局到 onWin =====
  for (const [lv, pat] of [[1, "RRWRRFRRRR"], [5, "RWRRRRRRRR"], [7, "RRRRRRRRRR"], [10, "WRRFRRWRRR"]]) {
    const o = await open(browser, `lv=${lv}&seed=${lv * 3 + 1}&speed=6`), p = o.p, info = newInfo();
    const steps = []; for (const k of pat) steps.push(await doQ(p, k, info));
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 20000 }).catch(() => {});
    const w = await p.evaluate(() => window.__lab.calls.win.slice()), s = await S(p), ev = await F(p, "events");
    const right = [...pat].filter(k => k === "R").length, wrong = [...pat].reduce((n, k) => n + (k === "W" ? 1 : k === "F" ? 2 : 0), 0);
    ok(`Lv${lv}：一局 10 題玩完（${pat}）`, steps.every(x => x === "ok"), steps.join(","));
    ok(`Lv${lv}：onWin 一次、right=${right} wrong=${wrong} stars=${starsOf(right)}`, w.length === 1 && w[0].right === right && w[0].wrong === wrong && w[0].stars === starsOf(right) && w[0].total === 10 && w[0].lv === lv, JSON.stringify(w));
    ok(`Lv${lv}：每題盤面＝三個選項各一串（3～5 顆、三色、不相連、答案射得到）`, !info.boardBad.length, info.boardBad.join("｜"));
    ok(`Lv${lv}：新的一題沒有上一題留下的教學畫面／淘汰`, info.leftover === 0, String(info.leftover));
    ok(`Lv${lv}：答錯彈回不黏、第 1 次＝那串淘汰＋教學畫面（沒有金色線、沒有發亮）`, info.stuck === 0 && !info.hintBad.length, `stuck=${info.stuck} ${info.hintBad.join("｜")}`);
    ok(`Lv${lv}：錯兩次＝只剩答案串亮＋金色線、再打淘汰的不算錯；照答案射都射中`, info.forcedBad === 0 && info.answerMiss === 0, `forced=${info.forcedBad} miss=${info.answerMiss}`);
    ok(`Lv${lv}：救出 10 隻小動物、進度點＝第一次答對 ${right} 顆金色`, s.saved === 10 && s.dots.filter(d => d === 2).length === right && s.dots.filter(d => d === 1).length === 10 - right, JSON.stringify(s.dots));
    const sp = (await p.evaluate(() => window.__spoken.map(x => x.text)));
    const allow = lv <= 5 ? t => LOW.includes(t) || EQ.test(t) : t => FIVE.includes(t);
    ok(`Lv${lv}：念的都是已錄好的句子（念了 ${sp.length} 句${lv > 5 ? "，6 級以上只有稱讚打氣" : ""}）`, sp.every(allow), sp.filter(t => !allow(t)).join("／"));
    if (lv === 1) ok("Lv1：答對念整句算式（X加Y等於Z）", sp.some(t => EQ.test(t)), sp.join("／"));
    if (lv === 1) ok("Lv1：教學是數圓點、數的時候念數字", info.kinds.every(k => k === "count") && sp.includes("我們一起數數看") && sp.includes("一"), info.kinds.join(","));
    if (lv === 5) ok("Lv5：教學是十格框", info.kinds.every(k => k === "frames"), info.kinds.join(","));
    if (lv === 10) ok("Lv10：教學是拆十位個位", info.kinds.every(k => k === "lines") && ev.some(e => e.k === "line"), info.kinds.join(","));
    ok(`Lv${lv}：手指示範只在第一題做一次、指到答案串`, ev.filter(e => e.k === "finger").length === 1 && ev.filter(e => e.k === "fingerAns").length === 1 && ev.find(e => e.k === "finger").i === 0, "");
    if (lv === 1 || lv === 10) await sleep(1300);
    if (lv === 1 || lv === 10) await p.screenshot({ path: path.join(SHOTS, `end_lv${lv}.png`) });
    await close(o, "lv" + lv);
  }

  // ===== 2. 截圖：開局、三種教學畫面、只剩答案亮 =====
  {
    const shots = [[1, [{ op: "+", a: 3, b: 4, choices: [7, 8, 6] }, { op: "-", a: 9, b: 4, choices: [5, 4, 6] }], "count"], [4, [{ op: "+", a: 8, b: 5, choices: [13, 12, 3] }, { op: "-", a: 13, b: 5, choices: [8, 12, 9] }], "frames"],
      [10, [{ op: "+", a: 36, b: 57, choices: [93, 83, 94] }, { op: "-", a: 62, b: 29, choices: [33, 47, 43] }], "lines"]];
    for (const [lv, list, kind] of shots) {
      const o = await open(browser, `lv=${lv}&seed=3`), p = o.p;
      await p.evaluate(() => window.__zyPop.forget());
      await F(p, "play", lv, list);
      await waitPhase(p, ["input"], 20000); await sleep(450);
      await p.screenshot({ path: path.join(SHOTS, `lv${lv}.png`) });
      for (let k = 0; k < 2; k++) {
        await waitPhase(p, ["input"], 20000);
        const i = (await S(p)).i;
        await F(p, "shootWrong"); await waitPhase(p, ["demo"]); await waitPhase(p, ["input"], 30000); await sleep(350);
        const s = await S(p);
        ok(`截圖 Lv${lv} 第 ${k + 1} 題：教學畫面是 ${kind}、內容不含答案以外的洩題（${s.hintText}）`, s.hint && s.hint.kind === kind && s.hintShown, JSON.stringify(s.hint));
        await p.screenshot({ path: path.join(SHOTS, `hint_${kind}_${k ? "sub" : "add"}.png`) });
        if (k === 0 && lv === 10) { await F(p, "shootWrong"); await waitPhase(p, ["forced"]); await sleep(300); await p.screenshot({ path: path.join(SHOTS, "forced.png") }); }
        await F(p, "answer"); await waitI(p, i);
      }
      await close(o, "shot" + lv);
    }
  }

  // ===== 3. 教學內容（hintOf）＋教學過程的事件 =====
  {
    const o = await open(browser, "lv=5&seed=2&speed=4"), p = o.p;
    const H = (a, op, b, dots) => p.evaluate(([a, op, b, dots]) => window.__zyPop.sim.hintOf({ a, b, op, c: op === "+" ? a + b : a - b }, dots), [a, op, b, !!dots]);
    const t = [];
    const chk = async (a, op, b, want, dots) => { const h = await H(a, op, b, dots); const got = h.kind === "frames" ? `F ${h.f1},${h.f2} m${h.move} t${h.take1},${h.take2} ${h.cap}` : h.kind === "lines" ? `L ${h.lines.join("; ")} > ${h.last}` : "C"; if (got !== want) t.push(`${a}${op}${b}: ${got}`); };
    await chk(3, "+", 4, "C", true);
    await chk(8, "+", 5, "F 8,5 m2 t0,0 10 + 3"); await chk(3, "+", 9, "F 3,9 m7 t0,0 10 + 2"); await chk(12, "+", 5, "F 10,7 m0 t0,0 10 + 7"); await chk(10, "+", 4, "F 10,4 m0 t0,0 10 + 4");
    await chk(13, "-", 5, "F 10,3 m0 t2,3 10 − 2"); await chk(20, "-", 6, "F 10,10 m0 t0,6 10 + 4"); await chk(17, "-", 3, "F 10,7 m0 t0,3 10 + 4"); await chk(9, "-", 4, "F 9,0 m0 t4,0 ");
    await chk(36, "+", 57, "L 30 + 50 = 80; 6 + 7 = 13 > 80 + 13"); await chk(47, "+", 5, "L 7 + 5 = 12 > 40 + 12"); await chk(40, "+", 30, "L 4 + 3 = 7 > 40 + 30"); await chk(15, "+", 8, "L 5 + 8 = 13 > 10 + 13");
    await chk(62, "-", 29, "L 62 → 50 + 12; 50 − 20 = 30; 12 − 9 = 3 > 30 + 3"); await chk(52, "-", 6, "L 52 → 40 + 12; 12 − 6 = 6 > 40 + 6"); await chk(68, "-", 25, "L 60 − 20 = 40; 8 − 5 = 3 > 40 + 3");
    await chk(70, "-", 30, "L 7 − 3 = 4 > 70 − 30"); await chk(30, "-", 7, "L 30 → 20 + 10; 10 − 7 = 3 > 20 + 3"); await chk(48, "-", 5, "L 8 − 5 = 3 > 40 + 3");
    ok("教學內容：數圓點／十格框（湊十、拆十）／拆十位個位，19 種題型都對、最後一行不含答案", !t.length, t.join("｜"));
    await F(p, "play", 5, [{ op: "+", a: 8, b: 5, choices: [13, 12, 3] }, { op: "-", a: 13, b: 5, choices: [8, 12, 9] }]);
    await waitPhase(p, ["input"], 20000);
    await F(p, "shootWrong"); await waitPhase(p, ["demo"]); await waitPhase(p, ["input"], 30000);
    let ev = await F(p, "events"), s = await S(p);
    ok("十格框 8＋5：搬 2 顆補滿、最後一行「10 + 3 = ?」、沒寫 13", ev.filter(e => e.k === "frameMove").length === 2 && /10 \+ 3 = \?$/.test(s.hintText) && !s.hintText.includes("13"), s.hintText);
    const fr = await p.evaluate(() => [...document.querySelectorAll(".pp-tf")].map(f => f.querySelectorAll(".pp-td:not(.pp-taken)").length));
    ok("十格框 8＋5：搬完第一框 10 顆、第二框 3 顆、第一框發亮", fr[0] === 10 && fr[1] === 3 && (await p.evaluate(() => document.querySelector(".pp-tf").classList.contains("pp-full"))), fr.join(","));
    await F(p, "answer"); await waitI(p, 0); await waitPhase(p, ["input"], 20000);
    await F(p, "shootWrong"); await waitPhase(p, ["demo"]); await waitPhase(p, ["input"], 30000);
    ev = await F(p, "events"); s = await S(p);
    const fr2 = await p.evaluate(() => [...document.querySelectorAll(".pp-tf")].map(f => f.querySelectorAll(".pp-td:not(.pp-taken)").length));
    ok("十格框 13－5：拿走 5 顆（先零頭 3、再從滿的拿 2）、剩 8 顆可以數、最後一行「10 − 2 = ?」", ev.filter(e => e.i === 1 && e.k === "frameTake").length === 5 && fr2[0] === 8 && fr2[1] === 0 && /10 − 2 = \?$/.test(s.hintText), fr2.join(",") + " " + s.hintText);
    await close(o, "hint");
  }

  // ===== 4. 輸入鎖 =====
  {
    const o = await open(browser, "lv=3&seed=5"), p = o.p;
    const r0 = await F(p, "fire"); const s0 = await S(p);
    ok("出題中（build／finger）發射不了", r0 === "locked" && ["build", "finger", "start"].includes(s0.phase), `${r0} ${s0.phase}`);
    await waitPhase(p, ["input"], 20000);
    const rN = await F(p, "fire"), sN = await S(p);
    ok("還沒瞄準就按 🚀：不發射、不算錯（三串跳一下）", rN === "noaim" && sN.shots === 0 && sN.wrong === 0 && sN.phase === "input" && (await F(p, "events")).some(e => e.k === "noaim") && (await p.evaluate(() => document.querySelector(".pp-fire").classList.contains("pp-idle"))), rN);
    await F(p, "shootWrong"); const r1 = await F(p, "fire"), r1b = await F(p, "answer");
    ok("飛行中再發射＝locked", r1 === "locked" && r1b === "locked", `${r1} ${r1b}`);
    await waitPhase(p, ["demo"]);
    const r2 = await F(p, "answer"), s2 = await S(p);
    ok("教學畫面播放中發射不了", r2 === "locked" && s2.phase === "demo", `${r2} ${s2.phase}`);
    await waitPhase(p, ["input"], 30000);
    const sA = await S(p); await F(p, "answer"); await sleep(60);
    const r3 = await F(p, "answer");
    ok("答對回饋中發射不了", r3 === "locked", r3);
    ok("鎖住時的操作有記到 ignored、沒有多算錯", (await S(p)).ignored >= 3 && (await S(p)).wrong === sA.wrong, JSON.stringify({ ig: (await S(p)).ignored }));
    await close(o, "lock");
  }

  // ===== 5. 真的用滑鼠：點泡泡直接射、點淘汰的那串不發射、拖曳＋按 🚀、瞄準吸附、打空不算錯 =====
  {
    const o = await open(browser, "lv=2&seed=9"), p = o.p;
    await F(p, "play", 2, [{ op: "+", a: 2, b: 3, choices: [5, 6, 4] }, { op: "-", a: 7, b: 2, choices: [5, 4, 6] }, { op: "+", a: 1, b: 1, choices: [2, 3, 1] }, { op: "+", a: 4, b: 4, choices: [8, 7, 9] }]);
    await waitPhase(p, ["input"], 20000);
    const pos = (v, lowest = true) => p.evaluate(([v, lowest]) => { const els = [...document.querySelectorAll(".pp-layer .pp-b")].filter(e => +e.dataset.v === v).map(e => e.getBoundingClientRect()); els.sort((a, b) => (lowest ? b.top - a.top : a.top - b.top)); const r = els[0]; return [r.left + r.width / 2, r.top + r.height / 2]; }, [v, lowest]);
    let s = await S(p);
    const wrongV = s.q.choices.find(v => v !== s.q.ans);
    let xy = await pos(wrongV); await p.mouse.click(xy[0], xy[1]);
    await waitPhase(p, ["demo"]); await waitPhase(p, ["input"], 30000);
    s = await S(p);
    ok("滑鼠點一串錯的泡泡＝直接射過去、那串淘汰", s.wrong === 1 && s.dead.includes(wrongV), JSON.stringify(s.dead));
    const shots0 = s.shots; xy = await pos(wrongV); await p.mouse.click(xy[0], xy[1]); await sleep(250);
    s = await S(p);
    ok("點已經淘汰的那串：不發射、不算錯", s.shots === shots0 && s.wrong === 1 && (await F(p, "events")).some(e => e.k === "tapDead"), `shots ${shots0}→${s.shots}`);
    xy = await pos(s.q.ans, false); await p.mouse.click(xy[0], xy[1]);        // 點答案串最上面那顆（被下面的擋住也算點這一串）
    await waitI(p, 0);
    s = await S(p);
    ok("滑鼠點答案串（最上面那顆）＝射中、進下一題", s.i === 1 && s.results.length === 1 && s.results[0].first === false, JSON.stringify(s.results));
    // 第 2 題：拖曳瞄準＋按 🚀
    await waitPhase(p, ["input"], 20000);
    s = await S(p); xy = await pos(s.q.ans);
    const fr = await p.evaluate(() => { const r = document.querySelector(".pp-field").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    await p.mouse.move(fr[0] + fr[2] / 2, fr[1] + fr[3] * 0.6); await p.mouse.down(); await p.mouse.move(xy[0], xy[1] + 40, { steps: 6 }); await p.mouse.move(xy[0], xy[1] + 10, { steps: 4 }); await p.mouse.up();
    const pr = await F(p, "predict");
    ok("拖曳瞄準：瞄準線指到答案串、還沒發射", pr && pr.v === s.q.ans && (await S(p)).shots === s.shots && (await p.evaluate(() => document.querySelectorAll(".pp-aim circle").length)) > 3, JSON.stringify(pr));
    const fb = await p.evaluate(() => { const r = document.querySelector(".pp-fire").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.click(fb[0], fb[1]); await waitI(p, 1);
    s = await S(p);
    ok("按 🚀 發射＝射中、第一次就答對", s.i === 2 && s.right === 1, JSON.stringify({ i: s.i, right: s.right }));
    // 第 3 題：瞄準吸附（往答案串旁邊偏 3°，打空的方向）
    await waitPhase(p, ["input"], 20000);
    s = await S(p);
    const best = s.reach.filter(e => e.v === s.q.ans).sort((a, b) => b.run - a.run)[0];
    const edges = s.reach.filter(e => e.v === s.q.ans).map(e => [e.angle - e.run * 0.25 * Math.PI / 180, e.angle + e.run * 0.25 * Math.PI / 180]);
    const lo = Math.min(...edges.map(e => e[0])), hi = Math.max(...edges.map(e => e[1]));
    let off = null;
    for (const a of [lo - 3 * Math.PI / 180, hi + 3 * Math.PI / 180]) { await F(p, "aim", a); const q = await F(p, "predict"); if (!q.hit) { off = a; break; } }
    if (off !== null) {
      await F(p, "fire"); await waitI(p, 2);
      const ev = await F(p, "events");
      ok("瞄準線偏 3° 打空：吸到答案串、射中", ev.some(e => e.i === 2 && e.k === "snap") && (await S(p)).i === 3, "");
    } else { ok("瞄準吸附（這個盤面答案串兩邊 3° 都不是空的，略過）", true, ""); await F(p, "answer"); await waitI(p, 2); }
    // 第 4 題：朝正上方的空隙以外很遠的地方打空＝不算錯
    await waitPhase(p, ["input"], 20000);
    s = await S(p);
    let miss = null;
    for (let d = 12; d <= 168; d += 2) { const a = d * Math.PI / 180; await F(p, "aim", a); const q = await F(p, "predict"); if (!q.hit && !s.reach.some(e => e.v === s.q.ans && Math.abs(e.angle - a) < (e.run * 0.25 + 5) * Math.PI / 180)) { miss = a; break; } }
    if (miss !== null) {
      const r = await F(p, "fire"); await sleep(1400);
      const s2 = await S(p);
      ok("打空（飛到天花板）：彈回來、不算錯、可以再射", r === "fired-miss" && s2.wrong === s.wrong && s2.misses === s.misses + 1 && s2.phase === "input" && s2.i === 3, JSON.stringify({ r, w: s2.wrong, m: s2.misses, ph: s2.phase }));
    } else ok("打空（這個盤面找不到空隙，略過）", true, "");
    await close(o, "mouse");
  }

  // ===== 6. 四種畫面尺寸：主要元件在畫面內、不重疊、不壓 🏠🎵、泡泡夠大 =====
  for (const [w, h, name, minB] of [[1180, 820, "ipad_land", 80], [768, 1024, "ipad_port", 70], [844, 390, "phone_land", 44], [390, 844, "phone_port", 40]]) {
    const o = await open(browser, "lv=10&seed=2", { w, h }), p = o.p;
    await waitPhase(p, ["input"], 20000); await sleep(450);
    const r = await p.evaluate(() => {
      const R = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const box = { field: R(".pp-field"), fire: R(".pp-fire"), dots: R(".pp-dots"), pill: R(".pp-pill"), pal: R(".pp-pal") }, home = R("#homeBtn"), music = R("#musicBtn");
      const lap = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
      const out = Object.entries(box).filter(([, a]) => a.l < -0.5 || a.t < -0.5 || a.r > innerWidth + 0.5 || a.b > innerHeight + 0.5).map(([k]) => k);
      const ks = ["field", "fire", "dots"], laps = [];
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (lap(box[ks[i]], box[ks[j]])) laps.push(ks[i] + "/" + ks[j]);
      const hud = ks.filter(k => lap(box[k], home) || lap(box[k], music) || (box[k].l < 110 && box[k].t < 110));
      const pillIn = box.pill.l >= box.field.l - 1 && box.pill.r <= box.field.r + 1 && box.pill.b <= box.field.b + 1 && box.pal.r <= box.field.r + 2;
      const n = document.querySelector(".pp-layer .pp-b"), bw = n ? n.getBoundingClientRect().width : 0;
      const pt = document.querySelector(".pp-pill-t").getBoundingClientRect();
      const txtIn = pt.left >= box.pill.l && pt.right <= box.pill.r;
      const nums = [...document.querySelectorAll(".pp-layer .pp-b")].every(b => { const a = b.getBoundingClientRect(), t = b.querySelector(".pp-n").getBoundingClientRect(); return t.width <= a.width * 0.94; });
      return { out, laps, hud, pillIn, bw, txtIn, nums, fire: box.fire.r - box.fire.l, rot: !document.querySelector(".pp-rotate").classList.contains("pp-hide") };
    });
    ok(`${name}（${w}×${h}）：主要元件在畫面內`, !r.out.length, r.out.join(","));
    ok(`${name}：場地／🚀／小動物不重疊、不壓左上 🏠🎵`, !r.laps.length && !r.hud.length, r.laps.concat(r.hud).join(","));
    ok(`${name}：算式牌和海豚在場地裡、算式字沒超出牌子、二位數放得進泡泡`, r.pillIn && r.txtIn && r.nums, JSON.stringify({ pillIn: r.pillIn, txtIn: r.txtIn, nums: r.nums }));
    ok(`${name}：泡泡 ≥ ${minB}px（實際 ${r.bw.toFixed(0)}）、🚀 ≥ 56px、不用請他轉向`, r.bw >= minB && r.fire >= 55.5 && !r.rot, `bubble=${r.bw.toFixed(0)} fire=${r.fire.toFixed(0)} rot=${r.rot}`);
    await p.screenshot({ path: path.join(SHOTS, `size_${name}.png`) });
    await F(p, "shootWrong"); await waitPhase(p, ["demo"]); await waitPhase(p, ["input"], 30000); await sleep(300);
    const hb = await p.evaluate(() => { const a = document.querySelector(".pp-hint").getBoundingClientRect(), f = document.querySelector(".pp-field").getBoundingClientRect(), pl = document.querySelector(".pp-pill").getBoundingClientRect(); const low = Math.max(...[...document.querySelectorAll(".pp-layer .pp-b")].map(b => b.getBoundingClientRect().bottom)); return { in: a.left >= f.left && a.right <= f.right, gapTop: a.top - low, gapBot: pl.top - a.bottom }; });
    ok(`${name}：教學畫面在場地裡、不蓋到泡泡和算式牌`, hb.in && hb.gapTop >= -2 && hb.gapBot >= -2, JSON.stringify(hb));
    await p.screenshot({ path: path.join(SHOTS, `size_${name}_hint.png`) });
    await close(o, name);
  }

  // ===== 7. stop 後沒有殘留 =====
  {
    const o = await open(browser, "lv=4&seed=6&speed=4"), p = o.p;
    await waitPhase(p, ["input"], 20000);
    await F(p, "shootWrong"); await waitPhase(p, ["demo"]); await sleep(60);
    await p.evaluate(() => window.__lab.game.stop());
    const a = await p.evaluate(() => ({ s: window.__zyPop.state(), b: document.querySelectorAll(".pp-b").length, fx: document.querySelector(".pp-fx").children.length, aim: document.querySelector(".pp-aim").children.length, n: window.__lab.calls.play.length, hint: document.querySelector(".pp-hint").classList.contains("pp-hide") }));
    await sleep(2500);
    const b = await p.evaluate(() => ({ b: document.querySelectorAll(".pp-b").length, fx: document.querySelector(".pp-fx").children.length, n: window.__lab.calls.play.length, win: window.__lab.calls.win.length, pill: document.querySelector(".pp-pill-t").textContent, hint: document.querySelector(".pp-hint").textContent }));
    ok("stop：狀態清空、沒有泡泡／特效／瞄準線／教學畫面", a.s === null && a.b === 0 && a.fx === 0 && a.aim === 0 && a.hint, JSON.stringify(a));
    ok("stop：之後計時器不再出聲、不再長東西、沒有 onWin", b.b === 0 && b.fx === 0 && b.n === a.n && b.win === 0 && b.pill === "" && b.hint === "", JSON.stringify(b));
    await p.evaluate(() => window.__lab.game.start(2)); await waitPhase(p, ["input"], 20000);
    ok("stop 之後再 start：正常出題", (await S(p)).count >= 9, "");
    await close(o, "stop");
  }

  // ===== 8. prefers-reduced-motion 也玩得完；語音沒有 onEnd 也照常往下 =====
  {
    const o = await open(browser, "lv=6&seed=8&speed=8&noend=1", { reduced: true }), p = o.p, info = newInfo();
    const steps = []; for (const k of "RWRRRRRRRR") steps.push(await doQ(p, k, info));
    await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 15000 }).catch(() => {});
    const w = await p.evaluate(() => window.__lab.calls.win.slice());
    ok("減少動態＋語音不回 onEnd：Lv6 一局玩完", steps.every(x => x === "ok") && w.length === 1 && w[0].right === 9 && w[0].stars === 3, steps.join(",") + " " + JSON.stringify(w));
    const o2 = await open(browser, "lv=2&seed=8&speed=8&noend=1"), p2 = o2.p, info2 = newInfo();
    const st2 = []; for (const k of "RRRRRRRRRR") st2.push(await doQ(p2, k, info2));
    await p2.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 15000 }).catch(() => {});
    ok("語音不回 onEnd：Lv2（每題念整句算式）也玩得完", st2.every(x => x === "ok") && (await p2.evaluate(() => window.__lab.calls.win.length)) === 1, st2.join(","));
    await close(o, "reduced"); await close(o2, "noend");
  }

  // ===== 9. 不同亂數多開幾局：每題盤面都合格；只用 skip＋answer 也玩得完 =====
  {
    let bad = [], n = 0;
    for (const [lv, seed] of [[2, 11], [3, 12], [6, 13], [8, 14], [9, 15], [10, 16]]) {
      const o = await open(browser, `lv=${lv}&seed=${seed}&speed=10`), p = o.p;
      for (let i = 0; i < 10; i++) {
        await F(p, "skip"); if (!(await waitPhase(p, ["input"], 20000))) { bad.push(`Lv${lv} Q${i + 1} timeout`); break; }
        const s = await S(p), b = boardBad(s); n++; if (b) bad.push(`Lv${lv} seed${seed} Q${i + 1} ${b}`);
        await F(p, "answer"); await F(p, "skip"); await waitI(p, i);
      }
      await p.waitForFunction(() => window.__lab.calls.win.length > 0, null, { timeout: 15000 }).catch(() => {});
      if ((await p.evaluate(() => window.__lab.calls.win.length)) !== 1) bad.push(`Lv${lv} no win`);
      await close(o, "many" + lv);
    }
    ok(`6 局 ${n} 題：盤面都合格、skip＋answer 玩得完`, !bad.length && n === 60, bad.join("｜"));
  }

  // ===== 10. 念出的字串都是已錄好的；沒有 console error =====
  const files = JSON.parse(fs.readFileSync(path.join(__dirname, "../../voice/gemini_d/manifest.json"), "utf8")).files;
  const badSp = [...new Set(allSpoken.map(x => x.text))].filter(t => !files[t] || (!LOW.includes(t) && !EQ.test(t)));
  ok(`全部念出的字串都是已錄好的（共 ${allSpoken.length} 句）`, allSpoken.length > 0 && !badSp.length, badSp.join("／"));
  ok("沒有 console error／page error", allErrs.length === 0, allErrs.slice(0, 5).join(" ｜ "));

  await browser.close();
  const fail = results.filter(r => r.startsWith("FAIL")).length;
  console.log(`=== pop-unit：${results.length - fail} PASS / ${fail} FAIL ===`);
  console.log("截圖：" + SHOTS);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
