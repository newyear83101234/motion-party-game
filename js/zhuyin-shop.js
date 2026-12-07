// ===================== 注音小島：🪙 小商店買東西（v12 數學島；docs/zhuyin-math-plan.md §8.3、§8.1、§7.1）=====================
// 一局 10 題（出題一律 js/zhuyin-math-core.js makeRound("shop", lv)；1～3 級 10 以內、4～6 級 20 以內進位退位、7～10 級二位數）。
// 畫面：上面算式卡（大字）＋右邊購物袋（進度：第一次就答對一題放一樣）；中間櫃台；下面三顆大答案鈕（q.choices）。
// 錢用 CSS 畫的硬幣：1 元（小、銀灰色、印 1）、10 元（大、金色、印 10）。1～3 級只有 1 元硬幣。
// 加法「買兩樣，一共幾元？」：兩樣商品（emoji＋價格牌「12元」）下面各自一個一個排出它的錢（10 元先、1 元後，音一個比一個高），
//   接著一起滑進收銀盤；4 級以上收銀盤的 1 元湊滿 10 個 → 十個 1 元疊起來變成一個 10 元（換錢＝進位），零頭留著。答案＝收銀盤。
// 減法「有 a 元，買 b 元的東西，還剩幾元？」：錢包裡 a 元；商品價格 b。1 元不夠付零頭 → 先把一個 10 元拆成十個 1 元（退位），
//   再把 b 元一個一個移到老闆的收銀盤（音一個比一個低）。答案＝錢包剩下的。
// 輸入時機：動畫全部做完才能按答案鈕；回饋、示範期間全部鎖住（連點不算錯）。
// 答對：答案區的硬幣發亮、答案數字飛進算式的 ？、小星星；第一次就答對＝right，購物袋多一樣。連對 3 題購物袋跳一下＋亮晶晶。
// 答錯第 1 次：那顆鈕變灰，示範數錢（10 元一個一個 10、20、30…，接著 1 元 31、32…，跳出數字＋音；示範完數字清掉、不留答案）。
// 答錯第 2 次：只剩正確那顆發亮，要小孩自己點了才過。只有第一次就答對才算 right。
// 數數幫手：點收銀盤或錢包裡的硬幣 → 跳出累計（點 10 元加 10、點 1 元加 1）。
// 每一級「這次開機第一次玩」的第一題：手指示範一次（比過答案區的硬幣，再到答案鈕上方左右晃）。發呆 9 秒沒點：自動做一次數錢示範（不算答錯，每題一次）。
// 語音：只念已錄好的句子（ALLOWED：好棒！哇！太厲害了！一起加油！加油！加油！、一～十）；1～3 級數 1 元硬幣時念一～十；6 級以上一句都不念。
//   其他字串一律不丟給 api.say／api.talk（emit 守門）。intro 由主程式念。
// 結算：一大袋＋星星，之後 api.onWin({ lv, stars, right, wrong, total })。
//
// 介面（主程式照這個接，同 js/zhuyin-fruit.js）：createShopGame(root, api) → { start(lv, opts), stop(), sayCurrent(), relayout(), state(), debug }
//   api：say(text, onEnd) talk(text, onEnd) stopVoice() play(name, rate) later(fn, ms)（所有計時器都用它）paused() onWin(r)；可選 seed（測試固定亂數）
// 畫面上的中文字：只有價格牌的「元」。圖片只用 CSS／emoji。
// 測試掛鉤：window.__zyShop（state／answer／answerWrong／tapCoin／skip／play／round／events／tune，見檔尾）。

import { makeRound, makeChoices, makeChoicesBig, numZh, starsOf, N_DEFAULT, LV_MAX } from "./zhuyin-math-core.js?v=3";

// ---------- 語音：只准念這些（voice/gemini_d/manifest.json 已有錄音） ----------
export const LINES = { good: ["好棒！", "哇！"], great: "太厲害了！", try1: "一起加油！", try2: "加油！加油！" };
const NUMS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
export const ALLOWED = new Set([...LINES.good, LINES.great, LINES.try1, LINES.try2, ...NUMS]);
export const voiceLines = () => [...ALLOWED];
const VOICE_MAX = 5;                                     // 6 級以上一句都不念
const SAY_NUM_MAX = 3;                                   // 1～3 級數 1 元硬幣時念一～十

// 商品（emoji）：一題換一樣，不跟上一題重複
export const GOODS = ["🧸", "🍭", "🚗", "🎈", "📒", "✏️", "🧃", "🍩", "🪀", "🍪", "🧁", "🦖", "⚽", "🪁"];
const SEEN = new Set();                                  // 這次開機已經做過手指示範的等級
// 時間（毫秒；動畫的部分 prefers-reduced-motion 時縮短）
const T = { first: 300, coin: 170, coinMin: 85, slide: 520, settle: 380, stack: 60, exHold: 420, exFly: 520, brk: 560, pay: 190, ready: 220,
  count: 560, after: 650, clear: 320, finger: 1800, wiggle: 1500, idle: 9000, lock: 500, show: 900, endWin: 2600 };
const mulberry = s => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rateOf = (k, n) => +(0.75 + 0.6 * (n > 1 ? k / (n - 1) : 0)).toFixed(3);   // 一串硬幣：音一個比一個高（k＝第幾個、n＝共幾個）

export function createShopGame(root, api) {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const anim = (e, kf, o) => { try { return e.animate(kf, o); } catch (er) { return null; } };
  const RM = (() => { try { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } })();
  const mv = ms => Math.round(RM ? ms * 0.45 : ms);
  const now = () => performance.now();
  const later = (fn, ms) => api.later(fn, ms);
  const play = (n, r) => { try { api.play(n, r); } catch (e) {} };

  let run = null, starts = 0;
  // ---------- 畫面 ----------
  root.innerHTML = "";
  const stage = el("div", "sh-stage noselect");
  const top = el("div", "sh-top"), eq = el("div", "sh-eq"), eqT = el("div", "sh-eq-t noann");
  eq.appendChild(eqT);
  const bag = el("div", "sh-bag"), bagPic = el("span", "sh-bag-pic", "🛍️"), bagIn = el("div", "sh-bagin");
  const bagSlots = []; for (let i = 0; i < N_DEFAULT; i++) { const s = el("span", "sh-bs"); bagIn.appendChild(s); bagSlots.push(s); }
  bag.append(bagPic, bagIn); top.append(eq, bag);
  const board = el("div", "sh-board"), left = el("div", "sh-left"), right_ = el("div", "sh-right");
  board.append(left, right_);
  const ans = el("div", "sh-ans noann"), btns = [];
  for (let i = 0; i < 3; i++) { const b = el("button", "sh-btn"); b.type = "button"; b.disabled = true; ans.appendChild(b); btns.push(b); b.addEventListener("click", () => choose(+b.dataset.v, b)); }
  stage.append(top, board, ans); root.appendChild(stage);
  stage.addEventListener("pointerdown", () => touch(run));
  board.addEventListener("click", e => { const c = e.target.closest && e.target.closest(".sh-coin"); if (c && board.contains(c)) tapCoinEl(c); });

  // ---------- 版面：量舞台大小 → 硬幣大小 --c（從大的往下縮到全部放得下、不壓到左上的 🏠🎵） ----------
  function layout() {
    const r = stage.getBoundingClientRect(), w = r.width || innerWidth, h = r.height || innerHeight;
    const tall = h > w * 1.05;
    stage.classList.toggle("sh-tall", tall);
    let v = tall ? Math.min(w * 0.13, h * 0.075) : Math.min(h * 0.12, w * 0.07);
    for (let k = 0; k < 60 && v > 14; k++) { setC(v); if (fitOK()) break; v *= 0.95; }
    if (v <= 14) setC(14);
  }
  const setC = v => stage.style.setProperty("--c", v.toFixed(1) + "px");
  function fitOK() {
    const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return true;
    const sr = stage.getBoundingClientRect(), tall = stage.classList.contains("sh-tall"), vm = Math.min(W, H) / 100, m = 4;
    const pt = parseFloat(getComputedStyle(stage).paddingTop) || 0;
    const blocks = stage.classList.contains("sh-end") ? [] : [top, board, ans];
    for (const e of blocks) {
      const b = e.getBoundingClientRect(), l = b.left - sr.left, t = b.top - sr.top, rr = b.right - sr.left, bb = b.bottom - sr.top;
      if (l < m || rr > W - m || t < (tall ? pt - 1 : m) || bb > H - m) return false;
      if (!tall && l < 30 * vm && t < 16 * vm) return false;   // 左上 🏠🎵
    }
    if (!tall) { const b = eq.getBoundingClientRect(); if (b.left - sr.left < 30 * vm && b.top - sr.top < 16 * vm) return false; }
    return true;
  }
  try { new ResizeObserver(() => layout()).observe(stage); } catch (e) {}

  // ---------- 錢區（10 元一格格、1 元一格格；一排最多 5 個，1 元 10 個＝兩排，像十格框） ----------
  function makeZone(host, nT, nO, key) {
    const z = { key, el: el("div", "sh-money"), tens: [], ones: [], cT: [], cO: [] };
    const gT = el("div", "sh-grid sh-gt"), gO = el("div", "sh-grid sh-go");
    gT.style.setProperty("--n", String(Math.max(1, Math.min(5, nT)))); gO.style.setProperty("--n", String(Math.max(1, Math.min(5, nO))));
    for (let i = 0; i < nT; i++) { const s = el("span", "sh-slot sh-st"); gT.appendChild(s); z.tens.push(s); z.cT.push(null); }
    for (let i = 0; i < nO; i++) { const s = el("span", "sh-slot sh-so"); gO.appendChild(s); z.ones.push(s); z.cO.push(null); }
    if (nT) z.el.appendChild(gT); if (nO) z.el.appendChild(gO);
    z.el.dataset.zone = key; host.appendChild(z.el); return z;
  }
  const coinEl = v => { const c = el("span", "sh-coin " + (v === 10 ? "sh-c10" : "sh-c1")); c.appendChild(el("b", "noann", String(v))); c.dataset.v = String(v); return c; };
  const zT = z => z.cT.filter(Boolean).length, zO = z => z.cO.filter(Boolean).length;
  const zVal = z => zT(z) * 10 + zO(z);
  const zCoins = z => [...z.cT.filter(Boolean), ...z.cO.filter(Boolean)];
  const rectC = e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
  function flyFrom(e, from, dur, easing = "cubic-bezier(.3,.7,.35,1)") {   // FLIP：元素已經在終點，從 from 的位置飛過來
    const to = rectC(e); if (!to.w) return null;
    const dx = from.x - to.x, dy = from.y - to.y, s = from.w ? from.w / to.w : 1;
    return anim(e, [{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(3)})` }, { transform: "none" }], { duration: mv(dur), easing });
  }
  const bounce = e => anim(e, [{ transform: "none" }, { transform: "translateY(-14%) scale(1.12)", offset: 0.4 }, { transform: "none" }], { duration: mv(260), easing: "ease-out" });
  const shake = e => anim(e, [{ transform: "translateX(0)" }, { transform: "translateX(-12%)" }, { transform: "translateX(10%)" }, { transform: "translateX(-7%)" }, { transform: "translateX(4%)" }, { transform: "translateX(0)" }], { duration: mv(420), easing: "ease-out" });
  function putCoin(R, z, kind, idx, rate) {                // 一個硬幣冒出來（音 rate）
    const v = kind === "t" ? 10 : 1, c = coinEl(v); (kind === "t" ? z.tens : z.ones)[idx].appendChild(c); (kind === "t" ? z.cT : z.cO)[idx] = c;
    anim(c, [{ transform: "translateY(-40%) scale(0.2)", opacity: 0 }, { transform: "scale(1.15)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(280), easing: "ease-out" });
    play("pop", rate); R.ev.push({ i: R.i, k: "put", z: z.key, v, t: Math.round(now()) }); return c;
  }
  function moveCoin(R, zf, kind, iF, zt, iT, dur) {        // 從 zf 的第 iF 格移到 zt 的第 iT 格（同一種硬幣）
    const A = kind === "t" ? zf.cT : zf.cO, src = A[iF]; if (!src) return null;
    const from = rectC(src); src.remove(); A[iF] = null;
    const c = coinEl(kind === "t" ? 10 : 1); (kind === "t" ? zt.tens : zt.ones)[iT].appendChild(c); (kind === "t" ? zt.cT : zt.cO)[iT] = c;
    flyFrom(c, from, dur); return c;
  }
  function compactOnes(z, dur) {                          // 1 元往前補位（換錢、付錢之後）
    const list = z.cO.filter(Boolean), from = list.map(rectC);
    z.cO.fill(null); list.forEach((c, i) => { z.ones[i].appendChild(c); z.cO[i] = c; });
    list.forEach((c, i) => flyFrom(c, from[i], dur, "ease-in-out"));
  }

  // ---------- 一局的狀態 ----------
  const rndOf = () => (typeof api.seed === "number" ? mulberry(api.seed * 7919 + starts) : Math.random);
  const live = (R, st) => run === R && !R.done && R.step === st;
  function emit(kind, text, cb) {                         // 念一句（只念 ALLOWED 裡的；6 級以上全部不念）
    const R = run;
    if (!R || R.lv > VOICE_MAX || !ALLOWED.has(text)) { if (R) R.ev.push({ i: R.i, k: "mute", text }); if (cb) later(cb, 0); return; }
    R.ev.push({ i: R.i, k: kind, text, t: Math.round(now()) });
    try { (kind === "talk" && api.talk ? api.talk : api.say)(text, cb); } catch (e) { if (cb) later(cb, 0); }
  }
  const stopVoice = () => { try { if (api.stopVoice) api.stopVoice(); } catch (e) {} };
  function wait(R, st, ms) {                              // 本局計時器（skip() 會讓這一步剩下的等待全部變 0）
    return new Promise(res => { const done = () => { R.pend.delete(done); res(); }; R.pend.add(done); later(done, R.fast === st ? 0 : Math.max(0, ms)); });
  }

  // 算式卡（加減等號用畫的：＋ 跟 － 一樣寬一樣粗；符號字藏在裡面，textContent 照樣是「3＋2＝？」）
  const OPS = { "+": ["sh-plus", "＋"], "-": ["sh-minus", "－"], "=": ["sh-eqs", "＝"] };
  const opEl = o => { const s = el("span", "sh-op " + OPS[o][0]); s.appendChild(el("i", "", OPS[o][1])); return s; };
  function setEq(q, shown) {
    eqT.textContent = "";
    eqT.append(el("span", "sh-n", String(q.a)), opEl(q.op === "+" ? "+" : "-"), el("span", "sh-n", String(q.b)), opEl("="), el("b", "sh-q" + (shown ? " sh-qa" : ""), shown ? String(q.ans) : "？"));
  }
  function setBtns(R, mode) {
    const ch = R.q.choices;
    btns.forEach((b, i) => { b.dataset.v = ch[i]; b.textContent = String(ch[i]); b.classList.remove("sh-x", "sh-ok", "sh-glow"); b.disabled = mode === "wait"; b.classList.toggle("sh-wait", mode === "wait"); });
  }
  function clearBadges(R) { for (const n of board.querySelectorAll(".sh-num")) n.remove(); for (const c of board.querySelectorAll(".sh-coin.sh-lit")) c.classList.remove("sh-lit"); R.cnt = new Map(); }
  function badge(c, n) { let b = c.querySelector(".sh-num"); if (!b) { b = el("span", "sh-num noann"); c.appendChild(b); } b.textContent = String(n); anim(b, [{ transform: "scale(0.2)" }, { transform: "scale(1.25)", offset: 0.6 }, { transform: "none" }], { duration: mv(240), easing: "ease-out" }); }
  function itemCard(goods, price, cls = "") {
    const c = el("div", "sh-item " + cls); c.append(el("span", "sh-goods", goods), el("span", "sh-tag noann", price + "元")); return c;
  }

  // ---------- 開局 ----------
  function start(lv = 1, opts = {}) {
    stop(); lv = Math.min(LV_MAX, Math.max(1, Math.floor(+lv) || 1)); starts++;
    const rnd = rndOf();
    begin(lv, makeRound("shop", lv, N_DEFAULT, rnd), rnd);
  }
  function normRound(list, lv, rnd) {
    return list.map(x => { const c = x.op === "+" ? x.a + x.b : x.a - x.b; return { op: x.op, a: x.a, b: x.b, c, ask: "c", ans: c, choices: x.choices || (lv >= 7 ? makeChoicesBig(c, rnd) : makeChoices(c, rnd, 0, lv >= 4 ? 20 : 10)) }; });
  }
  function begin(lv, round, rnd) {
    run = { lv, round, rnd, i: 0, q: null, right: 0, wrong: 0, wrongQ: 0, streak: 0, step: 0, fast: -1, pend: new Set(), phase: "start", done: false,
      Z: {}, goods: [], ansZ: null, cnt: new Map(), results: [], ev: [], ignored: 0, bagN: 0, lastG: null, won: null, idled: false, idleTok: 0, small: lv <= 3 };
    const R = run;
    stage.classList.remove("sh-end"); for (const f of stage.querySelectorAll(".sh-endbox")) f.remove();
    for (const s of bagSlots) { s.textContent = ""; s.className = "sh-bs"; }
    const st = ++R.step;
    later(() => { if (live(R, st)) question(R); }, 200);
  }
  function stop() {
    if (run) { run.done = true; run.pend.clear(); run = null; }
    stage.classList.remove("sh-end");
    left.textContent = ""; right_.textContent = ""; eqT.textContent = "";
    for (const f of stage.querySelectorAll(".sh-fx, .sh-endbox")) f.remove();
    for (const s of bagSlots) { s.textContent = ""; s.className = "sh-bs"; }
    btns.forEach(b => { b.disabled = true; b.classList.add("sh-wait"); b.classList.remove("sh-x", "sh-ok", "sh-glow"); b.textContent = ""; });
    try { for (const a of stage.getAnimations({ subtree: true })) a.cancel(); } catch (e) {}
  }
  const split = (R, n) => (R.small ? [0, n] : [Math.floor(n / 10), n % 10]);
  function pickGoods(R) { const pool = GOODS.filter(g => g !== R.lastG && !R.goods.includes(g)); const g = pool[Math.floor(R.rnd() * pool.length)]; R.goods.push(g); R.lastG = g; return g; }

  // ---------- 一題 ----------
  function question(R) {
    const st = ++R.step; R.q = R.round[R.i]; R.wrongQ = 0; R.phase = "build"; R.idled = false; R.idleTok++; R.cnt = new Map(); R.goods = []; R.ex = 0; R.brk = 0;
    left.textContent = ""; right_.textContent = ""; for (const f of stage.querySelectorAll(".sh-fx")) f.remove();
    setEq(R.q, false); setBtns(R, "wait");
    bagSlots.forEach((s, k) => s.classList.toggle("sh-cur", k === R.i));
    const q = R.q, [ta, oa] = split(R, q.a), [tb, ob] = split(R, q.b);
    board.classList.toggle("sh-sub", q.op === "-");
    if (q.op === "+") {
      const gA = pickGoods(R), gB = pickGoods(R);
      const cA = itemCard(gA, q.a), cB = itemCard(gB, q.b); left.append(cA, cB);
      R.Z.A = makeZone(cA, ta, oa, "A"); R.Z.B = makeZone(cB, tb, ob, "B");
      const tray = el("div", "sh-tray"); tray.appendChild(el("span", "sh-boss", "🐻")); right_.appendChild(tray);
      R.Z.tray = makeZone(tray, R.small ? 0 : Math.floor(q.c / 10), oa + ob, "tray"); R.Z.wallet = null;
      R.ansZ = R.Z.tray;
    } else {
      const g = pickGoods(R), borrow = !R.small && oa < ob;
      const wal = el("div", "sh-wallet"); wal.appendChild(el("span", "sh-purse", "👛")); left.appendChild(wal);
      R.Z.wallet = makeZone(wal, ta, oa + (borrow ? 10 : 0), "wallet");
      const card = itemCard(g, q.b, "sh-buy"), tray = el("div", "sh-tray"); tray.appendChild(el("span", "sh-boss", "🐻"));
      right_.append(card, tray);
      R.Z.tray = makeZone(tray, tb, ob, "tray"); R.Z.A = R.Z.B = null;
      R.ansZ = R.Z.wallet;
    }
    R.ansZ.el.classList.add("sh-anszone");
    layout();
    (q.op === "+" ? buildAdd : buildSub)(R, st);
  }
  async function showCoins(R, st, list) {                 // list：[[zone, kind, idx], …] 一個一個冒出來、音一個比一個高
    const per = Math.max(T.coinMin, Math.min(T.coin, 2600 / Math.max(1, list.length)));
    for (let k = 0; k < list.length; k++) { const [z, kind, idx] = list[k]; putCoin(R, z, kind, idx, rateOf(k, list.length)); await wait(R, st, mv(per)); if (!live(R, st)) return false; }
    return true;
  }
  const seq = (z, nT, nO) => [...Array.from({ length: nT }, (_, i) => [z, "t", i]), ...Array.from({ length: nO }, (_, i) => [z, "o", i])];
  async function buildAdd(R, st) {
    const q = R.q, { A, B, tray } = R.Z;
    await wait(R, st, T.first); if (!live(R, st)) return;
    if (!(await showCoins(R, st, seq(A, A.tens.length, A.ones.length)))) return;
    await wait(R, st, mv(200)); if (!live(R, st)) return;
    if (!(await showCoins(R, st, seq(B, B.tens.length, B.ones.length)))) return;
    await wait(R, st, T.settle); if (!live(R, st)) return;
    // 一起滑進收銀盤
    play("whoosh"); R.ev.push({ i: R.i, k: "slide", t: Math.round(now()) });
    let jt = 0, jo = 0;
    for (const z of [A, B]) {
      for (let i = 0; i < z.cT.length; i++) moveCoin(R, z, "t", i, tray, jt++, T.slide + 40 * jt);
      for (let i = 0; i < z.cO.length; i++) moveCoin(R, z, "o", i, tray, jo++, T.slide + 25 * jo);
    }
    await wait(R, st, mv(T.slide + 40 * Math.max(jt, jo / 1.6))); if (!live(R, st)) return;
    play("coin");
    // 進位：1 元湊滿 10 個 → 疊起來變成一個 10 元
    if (!R.small && zO(tray) >= 10) { if (!(await exchange(R, st, tray))) return; }
    await ready(R, st);
  }
  async function exchange(R, st, z) {
    R.ex++; R.ev.push({ i: R.i, k: "exStart", t: Math.round(now()) });
    const ten = z.cO.slice(0, 10), pts = ten.map(rectC);
    const cx = pts.reduce((s, p) => s + p.x, 0) / 10, cy = pts.reduce((s, p) => s + p.y, 0) / 10, ow = pts[0].w;
    stage.classList.add("sh-exing");
    for (let k = 0; k < 10; k++) {                         // 一個一個疊上去（音一個比一個高）
      const p = pts[k], dy = -k * ow * 0.11;
      ten[k].classList.add("sh-stacking");
      anim(ten[k], [{ transform: "none" }, { transform: `translate(${(cx - p.x).toFixed(1)}px, ${(cy - p.y + dy).toFixed(1)}px)` }], { duration: mv(240), easing: "ease-in-out", fill: "forwards" });
      play("pop", rateOf(k, 10)); R.ev.push({ i: R.i, k: "stack", n: k + 1 });
      await wait(R, st, mv(T.stack)); if (!live(R, st)) return false;
    }
    const tag = el("span", "sh-fx sh-ex10 noann", "10"); stage.appendChild(tag);
    const sr = stage.getBoundingClientRect(); tag.style.left = (cx - sr.left).toFixed(1) + "px"; tag.style.top = (cy - sr.top - ow * 1.6).toFixed(1) + "px";
    anim(tag, [{ transform: "translate(-50%,-50%) scale(0.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.3)", opacity: 1, offset: 0.5 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1 }], { duration: mv(300), fill: "forwards" });
    await wait(R, st, mv(240) + T.exHold); if (!live(R, st)) return false;
    // 十個 1 元 → 一個 10 元，飛到 10 元那一排
    for (const c of ten) c.remove(); for (let k = 0; k < 10; k++) z.cO[k] = null; tag.remove();
    const idx = z.cT.findIndex(c => !c), c10 = coinEl(10); z.tens[idx].appendChild(c10); z.cT[idx] = c10;
    flyFrom(c10, { x: cx, y: cy - ow * 0.5, w: ow }, T.exFly, "cubic-bezier(.3,1.4,.5,1)");
    c10.classList.add("sh-new10");
    play("coin"); play("ev_sparkle"); R.ev.push({ i: R.i, k: "exchange", t: Math.round(now()) });
    await wait(R, st, mv(T.exFly)); if (!live(R, st)) return false;
    compactOnes(z, 360); stage.classList.remove("sh-exing");
    await wait(R, st, mv(380)); if (!live(R, st)) return false;
    c10.classList.remove("sh-new10");
    return true;
  }
  async function buildSub(R, st) {
    const q = R.q, { wallet, tray } = R.Z, [ta, oa] = split(R, q.a), [tb, ob] = split(R, q.b);
    await wait(R, st, T.first); if (!live(R, st)) return;
    if (!(await showCoins(R, st, seq(wallet, ta, oa)))) return;
    await wait(R, st, T.settle); if (!live(R, st)) return;
    const card = right_.querySelector(".sh-buy"); if (card) { bounce(card); play("select"); }
    await wait(R, st, T.settle); if (!live(R, st)) return;
    // 退位：1 元不夠付 → 先把一個 10 元拆成十個 1 元
    if (!R.small && oa < ob) { if (!(await breakTen(R, st, wallet, oa))) return; }
    // 付錢：10 元一個一個、1 元一個一個移到老闆那邊（音一個比一個低）
    R.ev.push({ i: R.i, k: "payStart", t: Math.round(now()) });
    const n = tb + ob; let k = 0;
    for (let j = 0; j < tb; j++) { const from = wallet.cT.length - 1 - wallet.cT.slice().reverse().findIndex(Boolean); moveCoin(R, wallet, "t", from, tray, j, 360); play("pop", rateOf(n - 1 - k++, n)); R.ev.push({ i: R.i, k: "pay", v: 10 }); await wait(R, st, mv(T.pay + 60)); if (!live(R, st)) return; }
    for (let j = 0; j < ob; j++) { const from = wallet.cO.length - 1 - wallet.cO.slice().reverse().findIndex(Boolean); moveCoin(R, wallet, "o", from, tray, j, 360); play("pop", rateOf(n - 1 - k++, n)); R.ev.push({ i: R.i, k: "pay", v: 1 }); await wait(R, st, mv(T.pay)); if (!live(R, st)) return; }
    await wait(R, st, mv(300)); if (!live(R, st)) return;
    play("coin");
    await ready(R, st);
  }
  async function breakTen(R, st, z, oa) {
    R.brk++; R.ev.push({ i: R.i, k: "brkStart", t: Math.round(now()) });
    const idx = z.cT.length - 1 - z.cT.slice().reverse().findIndex(Boolean), c10 = z.cT[idx];
    c10.classList.add("sh-breaking");
    anim(c10, [{ transform: "none" }, { transform: "scale(1.35) rotate(-10deg)", offset: 0.35 }, { transform: "scale(1.3) rotate(10deg)", offset: 0.65 }, { transform: "scale(1.45)" }], { duration: mv(T.brk), easing: "ease-in-out", fill: "forwards" });
    play("select");
    await wait(R, st, mv(T.brk) + T.exHold); if (!live(R, st)) return false;
    const from = rectC(c10); c10.remove(); z.cT[idx] = null;
    play("ev_burst");
    for (let k = 0; k < 10; k++) {                         // 拆成十個 1 元，從 10 元的位置一個一個跳出來排好
      const c = coinEl(1); z.ones[oa + k].appendChild(c); z.cO[oa + k] = c; c.classList.add("sh-new1");
      flyFrom(c, from, 380 + 30 * k, "cubic-bezier(.3,1.3,.5,1)"); play("pop", rateOf(k, 10));
      await wait(R, st, mv(55)); if (!live(R, st)) return false;
    }
    R.ev.push({ i: R.i, k: "break", t: Math.round(now()) });
    await wait(R, st, mv(650)); if (!live(R, st)) return false;
    for (const c of z.cO) if (c) c.classList.remove("sh-new1");
    return true;
  }
  async function ready(R, st) {
    await wait(R, st, T.ready); if (!live(R, st)) return;
    if (R.i === 0 && !SEEN.has(R.lv)) { SEEN.add(R.lv); await showHow(R, st); if (!live(R, st)) return; }
    R.phase = "input"; setBtns(R, "on"); R.ev.push({ i: R.i, k: "ready", t: Math.round(now()) });
    const qm = eqT.querySelector(".sh-q"); if (qm) bounce(qm);
    armIdle(R);
  }
  // 手指示範（每級這次開機第一題；不按下去、不停在哪一顆）
  async function showHow(R, st) {
    R.ev.push({ i: R.i, k: "finger", t: Math.round(now()) });
    const sr = stage.getBoundingClientRect(), cs = zCoins(R.ansZ);
    const fg = el("div", "sh-finger sh-fx", "👆"); stage.appendChild(fg);
    const w = fg.offsetWidth || 40, hh = fg.offsetHeight || 40;
    const tr = (x, y) => `translate(${(x - sr.left - w / 2).toFixed(1)}px, ${(y - sr.top).toFixed(1)}px)`;
    const P = e => { const r = e.getBoundingClientRect(); return tr(r.left + r.width / 2, r.top + r.height * 0.55); };
    const a = P(cs[0] || R.ansZ.el), b = P(cs[cs.length - 1] || R.ansZ.el), dur = mv(T.finger);
    anim(fg, [{ transform: a, opacity: 0 }, { transform: a, opacity: 1, offset: 0.2 }, { transform: b, opacity: 1, offset: 0.85 }, { transform: b, opacity: 0 }], { duration: dur, easing: "ease-in-out", fill: "forwards" });
    await wait(R, st, dur); if (!live(R, st)) { fg.remove(); return; }
    fg.textContent = "👇";
    const b0 = btns[0].getBoundingClientRect(), b2 = btns[2].getBoundingClientRect(), y = b0.top - hh * 1.05, x0 = b0.left + b0.width / 2, x2 = b2.left + b2.width / 2, xm = (x0 + x2) / 2;
    anim(fg, [{ transform: tr(xm, y), opacity: 0 }, { transform: tr(xm, y), opacity: 1, offset: 0.12 }, { transform: tr(x0, y), opacity: 1, offset: 0.36 }, { transform: tr(x2, y), opacity: 1, offset: 0.7 },
      { transform: tr(xm, y), opacity: 1, offset: 0.9 }, { transform: tr(xm, y), opacity: 0 }], { duration: mv(T.wiggle), easing: "ease-in-out", fill: "forwards" });
    await wait(R, st, mv(T.wiggle)); fg.remove();
  }
  // 發呆：可以作答之後 T.idle 都沒點任何東西 → 自動數一次錢（每題最多一次；不算答錯）
  function armIdle(R) {
    if (R.idled) return;
    const me = ++R.idleTok, i = R.i;
    later(() => { if (run === R && !R.done && R.i === i && R.idleTok === me && !R.idled && R.phase === "input") idleShow(R); }, T.idle);
  }
  function touch(R) { if (R && !R.idled && R.phase === "input") armIdle(R); }
  async function idleShow(R) {
    const st = ++R.step; R.idled = true; R.phase = "demo"; R.ev.push({ i: R.i, k: "idle", t: Math.round(now()) });
    if (!(await countDemo(R, st))) return;
    R.phase = "input";
  }
  // 數錢示範：答案區的 10 元一個一個 10、20、30…，接著 1 元 31、32…（跳數字＋音；1～3 級念一～十）；最後把數字清掉（不留答案）
  async function countDemo(R, st) {
    clearBadges(R);
    const z = R.ansZ, cs = zCoins(z); let n = 0;
    for (let k = 0; k < cs.length; k++) {
      const c = cs[k]; n += +c.dataset.v; c.classList.add("sh-lit"); badge(c, n); bounce(c); play("tap", rateOf(k, cs.length));
      R.ev.push({ i: R.i, k: "hint", n });
      if (R.lv <= SAY_NUM_MAX && n <= 10) emit("say", NUMS[n - 1]);
      await wait(R, st, T.count); if (!live(R, st)) return false;
    }
    R.ev.push({ i: R.i, k: "demo", n });
    await wait(R, st, 500); if (!live(R, st)) return false;
    clearBadges(R);
    return true;
  }

  // ---------- 作答 ----------
  function choose(v, b) {
    const R = run; if (!R || R.done) return "nogame";
    if (R.phase !== "input" && R.phase !== "forced") { R.ignored++; return "locked"; }
    if (!b || b.disabled || b.classList.contains("sh-x")) { R.ignored++; return "dead"; }
    if (R.phase === "forced" && v !== R.q.ans) { R.ignored++; return "dead"; }
    stopVoice(); R.idled = true; R.idleTok++;
    if (v === R.q.ans) { right(R, b); return "right"; }
    wrong(R, b); return "wrong";
  }
  async function right(R, b) {
    const st = ++R.step, q = R.q, first = R.wrongQ === 0, i = R.i; R.phase = "feedback";
    clearBadges(R);
    if (first) { R.right++; R.streak++; } else R.streak = 0;
    R.results.push({ op: q.op, a: q.a, b: q.b, c: q.c, first, wrongQ: R.wrongQ });
    b.classList.remove("sh-glow"); b.classList.add("sh-ok"); bounce(b); play("ok");
    for (const c of zCoins(R.ansZ)) c.classList.add("sh-shine");
    // 答案數字飛進算式的 ？
    const qm = eqT.querySelector(".sh-q"), fl = el("span", "sh-fx sh-fly noann", String(q.ans)); stage.appendChild(fl);
    const sr = stage.getBoundingClientRect(), br = rectC(b), qr = qm ? rectC(qm) : br;
    fl.style.left = (qr.x - sr.left).toFixed(1) + "px"; fl.style.top = (qr.y - sr.top).toFixed(1) + "px";
    anim(fl, [{ transform: `translate(calc(-50% + ${(br.x - qr.x).toFixed(1)}px), calc(-50% + ${(br.y - qr.y).toFixed(1)}px)) scale(0.8)` }, { transform: "translate(-50%, -50%) scale(1.2)", offset: 0.8 }, { transform: "translate(-50%, -50%) scale(1)" }], { duration: mv(520), easing: "cubic-bezier(.3,.7,.35,1)", fill: "forwards" });
    sparkle(R, qr);
    if (R.lv <= VOICE_MAX) emit("talk", first && R.streak % 3 === 0 ? LINES.great : LINES.good[Math.floor(R.rnd() * 2)]);
    await wait(R, st, mv(520)); if (!live(R, st)) return;
    fl.remove(); setEq(q, true);
    if (first) bagIn_(R, i); else bagSlots[i].classList.add("sh-help");
    if (first && R.streak % 3 === 0) { R.ev.push({ i, k: "combo" }); play("ev_sparkle"); anim(bag, [{ transform: "none" }, { transform: "translateY(-18%) rotate(-10deg) scale(1.15)", offset: 0.4 }, { transform: "rotate(8deg)", offset: 0.7 }, { transform: "none" }], { duration: mv(700) }); sparkle(R, rectC(bag)); }
    await wait(R, st, T.show); if (!live(R, st)) return;
    await wait(R, st, T.after); if (!live(R, st)) return;
    next(R);
  }
  function sparkle(R, at) {                               // 小星星往外散開
    const sr = stage.getBoundingClientRect();
    for (let k = 0; k < 6; k++) {
      const s = el("span", "sh-fx sh-spark", k % 2 ? "✨" : "⭐"); stage.appendChild(s);
      s.style.left = (at.x - sr.left).toFixed(1) + "px"; s.style.top = (at.y - sr.top).toFixed(1) + "px";
      const ang = (k / 6) * Math.PI * 2 + 0.3, d = 60 + 20 * (k % 3);
      anim(s, [{ transform: "translate(-50%,-50%) scale(0.3)", opacity: 1 }, { transform: `translate(calc(-50% + ${(Math.cos(ang) * d).toFixed(1)}px), calc(-50% + ${(Math.sin(ang) * d).toFixed(1)}px)) scale(1)`, opacity: 0 }], { duration: mv(700), easing: "ease-out", fill: "forwards" });
      later(() => s.remove(), mv(720));
    }
  }
  function bagIn_(R, i) {                                 // 這題的商品飛進購物袋
    const g = R.goods[0] || "🎁", s = bagSlots[i], src = left.querySelector(".sh-goods") || right_.querySelector(".sh-goods");
    const from = src ? rectC(src) : rectC(board);
    s.textContent = g; s.classList.add("sh-on"); R.bagN++;
    flyFrom(s, from, 650, "cubic-bezier(.4,0,.3,1)");
    later(() => { if (run === R) { play("coin"); bounce(bagPic); } }, mv(600));
  }
  async function wrong(R, b) {
    const st = ++R.step; R.wrong++; R.wrongQ++; R.streak = 0;
    b.classList.add("sh-x"); b.disabled = true; shake(b); play("ng");
    R.ev.push({ i: R.i, k: "wrong", v: +b.dataset.v, n: R.wrongQ });
    if (R.wrongQ === 1) {                                 // 第 1 次：一起數錢
      R.phase = "demo"; R.idled = true;
      if (R.lv <= VOICE_MAX) emit("talk", LINES.try1);
      await wait(R, st, 700); if (!live(R, st)) return;
      if (!(await countDemo(R, st))) return;
      R.phase = "input";
    } else {                                              // 第 2 次：只剩正確那顆發亮
      R.phase = "feedback";
      for (const x of btns) { if (+x.dataset.v === R.q.ans) x.classList.add("sh-glow"); else { x.classList.add("sh-x"); x.disabled = true; } }
      if (R.lv <= VOICE_MAX) emit("talk", LINES.try2);
      await wait(R, st, T.lock); if (!live(R, st)) return;
      R.phase = "forced";
    }
  }
  async function next(R) {
    const st = ++R.step; R.phase = "next";
    bagSlots[R.i].classList.remove("sh-cur");
    for (const c of board.querySelectorAll(".sh-coin, .sh-item, .sh-wallet")) anim(c, [{ opacity: 1 }, { opacity: 0 }], { duration: mv(280), fill: "forwards" });
    await wait(R, st, T.clear); if (!live(R, st)) return;
    R.i++;
    if (R.i >= R.round.length) { finish(R); return; }
    question(R);
  }
  async function finish(R) {                              // 結算：提著滿滿一袋＋星星
    const st = ++R.step; R.phase = "end";
    left.textContent = ""; right_.textContent = ""; for (const f of stage.querySelectorAll(".sh-fx")) f.remove();
    btns.forEach(b => { b.disabled = true; b.classList.add("sh-wait"); });
    stage.classList.add("sh-end");
    const stars = starsOf(R.right, R.round.length);
    const box = el("div", "sh-endbox"), big = el("div", "sh-endbag"), pile = el("div", "sh-pile"), row = el("div", "sh-stars noann");
    for (const s of bagSlots) if (s.classList.contains("sh-on")) pile.appendChild(el("span", "", s.textContent));
    big.append(pile, el("span", "sh-endbag-pic", "🛍️"));
    for (let k = 0; k < 3; k++) row.appendChild(el("span", k < stars ? "sh-star sh-star-on" : "sh-star", "⭐"));
    box.append(big, row); stage.appendChild(box);
    anim(big, [{ transform: "scale(0.3)", opacity: 0 }, { transform: "scale(1.1)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(480), easing: "ease-out" });
    [...row.children].forEach((s, k) => anim(s, [{ transform: "scale(0)" }, { transform: "scale(1.3)", offset: 0.7 }, { transform: "none" }], { duration: mv(380), delay: mv(400 + 220 * k), fill: "backwards" }));
    play("win"); if (R.lv <= VOICE_MAX) emit("talk", stars === 3 ? LINES.great : LINES.good[0]);
    await wait(R, st, T.endWin); if (!live(R, st)) return;
    R.done = true; R.phase = "done";
    const r = { lv: R.lv, stars, right: R.right, wrong: R.wrong, total: R.round.length }; R.won = r;
    try { api.onWin(r); } catch (e) { console.warn("[shop]", e); }
  }

  // ---------- 數數幫手 ----------
  function tapCoinEl(c) {
    const R = run; if (!R || (R.phase !== "input" && R.phase !== "forced")) return 0;
    const zEl = c.closest(".sh-money"), z = zEl && [R.Z.tray, R.Z.wallet].find(x => x && x.el === zEl);
    if (!z || !zCoins(z).includes(c)) return 0;                // 只數收銀盤、錢包裡的
    let n = +(c.querySelector(".sh-num") || {}).textContent || 0;
    if (!n) { n = (R.cnt.get(z.key) || 0) + +c.dataset.v; R.cnt.set(z.key, n); badge(c, n); }
    bounce(c); play("tap", rateOf(Math.min(9, (n - 1) % 10), 10));
    if (R.lv <= SAY_NUM_MAX && n <= 10) emit("say", NUMS[n - 1]);
    R.ev.push({ i: R.i, k: "tap", z: z.key, n }); touch(R);
    return n;
  }
  async function sayCurrent() {                           // 💬／🔊：不念題目（沒有錄音），算式和答案區的硬幣跳一下
    const R = run; if (!R || R.done || (R.phase !== "input" && R.phase !== "forced")) return false;
    bounce(eq); for (const c of zCoins(R.ansZ)) bounce(c); return true;
  }

  // ---------- 測試掛鉤 ----------
  const zs = z => (z ? { t: zT(z), o: zO(z), v: zVal(z) } : null);
  function state() {
    const R = run; if (!R) return null;
    return { lv: R.lv, i: R.i, n: R.round.length, q: R.q && { op: R.q.op, a: R.q.a, b: R.q.b, c: R.q.c, ans: R.q.ans, choices: R.q.choices.slice() },
      phase: R.phase, tray: zs(R.Z.tray), wallet: zs(R.Z.wallet), A: zs(R.Z.A), B: zs(R.Z.B), ansVal: R.ansZ ? zVal(R.ansZ) : null,
      coins10: board.querySelectorAll(".sh-c10").length, coins1: board.querySelectorAll(".sh-c1").length,
      badges: [...board.querySelectorAll(".sh-num")].map(b => +b.textContent), ex: R.ex, brk: R.brk,
      wrongQ: R.wrongQ, right: R.right, wrong: R.wrong, streak: R.streak, bag: R.bagN, ignored: R.ignored, idled: R.idled, done: R.done, won: R.won,
      enabled: btns.filter(b => !b.disabled && !b.classList.contains("sh-x") && (R.phase === "input" || (R.phase === "forced" && +b.dataset.v === R.q.ans))).map(b => +b.dataset.v),
      grey: btns.filter(b => b.classList.contains("sh-x")).map(b => +b.dataset.v), glow: (g => (g ? +g.dataset.v : null))(btns.find(b => b.classList.contains("sh-glow"))),
      results: R.results.slice() };
  }
  const debug = {
    answer: v => { const b = btns.find(x => +x.dataset.v === v); return b ? choose(v, b) : "nobtn"; },
    answerWrong: () => { const R = run; if (!R) return "nogame"; const b = btns.find(x => +x.dataset.v !== R.q.ans && !x.classList.contains("sh-x")); return b ? choose(+b.dataset.v, b) : "nobtn"; },
    tapCoin: (zone, i) => { const R = run; const z = R && R.Z[zone]; const c = z && zCoins(z)[i]; return c ? tapCoinEl(c) : 0; },
    skip: () => { const R = run; if (!R) return false; R.fast = R.step; for (const d of [...R.pend]) d(); return true; },
    play: (lv, list) => { stop(); lv = Math.min(LV_MAX, Math.max(1, lv | 0 || 1)); starts++; const rnd = rndOf(); begin(lv, list ? normRound(list, lv, rnd) : makeRound("shop", lv, N_DEFAULT, rnd), rnd); return true; },
    round: () => (run ? run.round.map(q => ({ op: q.op, a: q.a, b: q.b, c: q.c, ans: q.ans, choices: q.choices.slice() })) : null),
    events: () => (run ? run.ev.slice() : []),
    tune: o => Object.assign(T, o || {}),
    layout: () => ({ c: parseFloat(getComputedStyle(stage).getPropertyValue("--c")), tall: stage.classList.contains("sh-tall") }),
    resetSeen: () => SEEN.clear(),
  };
  const api_ = { start, stop, sayCurrent, relayout: layout, state, debug };
  window.__zyShop = { state, ...debug, game: api_ };
  return api_;
}
