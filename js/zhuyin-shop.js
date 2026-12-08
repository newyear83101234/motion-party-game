// ===================== 注音小島：🪙 小商店買東西（v12 數學島；docs/zhuyin-math-plan.md §8.3、§8.1、§7.1）=====================
// 一局 10 題（出題一律 js/zhuyin-math-core.js makeRound("shop", lv)；1～3 級 10 以內、4～6 級 20 以內進位退位、7～10 級二位數）。
// 12-08 改版：從「看動畫→選答案」改成「小孩自己動手付錢／換錢→選答案」（每題點 3～5 下，每一下馬上有反應）。
// 畫面：上面算式卡（大字）＋購物袋（進度：第一次就答對一題放一樣）；中間櫃台；答案鈕在下面（手機橫放在右邊直排）。
// 錢用 CSS 畫的硬幣：1 元（小、銀灰色、印 1）、10 元（大、金色、印 10）。1～3 級只有 1 元硬幣。
// 一題的階段 phase：build（錢快速排出來）→ act（等小孩動手）→ input（答案鈕亮起）→ feedback → next。
// 加法「買兩樣，一共幾元？」：兩樣商品和各自的錢同時排出來；act：點哪一張商品卡，那張的錢就滑進收銀盤（順序不限）；
//   4 級以上收銀盤的 1 元滿 10 個 → 那十個一起抖，點它們（或收銀盤）才疊成一個 10 元（換錢＝進位）。答案＝收銀盤。
// 減法「有 a 元，買 b 元的東西，還剩幾元？」：錢包裡 a 元，收銀盤先畫好要付的空格（虛線圓圈）；act：
//   1～3 級點錢包一下＝把 b 個 1 元一個一個付過去；4 級以上點「10 元那一排」＝付完該付的 10 元、點「1 元那一排」＝付完零頭（順序不限）；
//   零頭不夠（退位）：點 1 元那排只會搖一搖、一個 10 元發亮跳動，點那個 10 元才拆成十個 1 元，再點 1 元那排付零頭。
//   付完：小熊老闆收走收銀盤的錢，畫面上的錢只剩錢包（＝答案）。
// act 階段永遠有一個「建議的下一步」在發亮；4 秒沒點出現 👆 指著它，9 秒沒點自動幫他做那一步（不算錯）。點了現在不能做的地方只搖一下、不算錯。
// 輸入時機：act 全部做完才能按答案鈕；回饋、示範期間全部鎖住（連點不算錯）。
// 答對：答案數字飛進算式的 ？、小星星、小熊跳一下、商品從小熊那邊飛進購物袋；第一次就答對＝right。連對 3 題購物袋跳一下＋亮晶晶。
// 答錯第 1 次：那顆鈕變灰、小熊歪頭，示範數錢——1～6 級一個一個數（最後的總數留著），7 級以上 10 元整排跳一個數字、1 元整排跳一個數字（兩個都留著）；留到小孩按鈕。
// 答錯第 2 次：只剩正確那顆發亮，要小孩自己點了才過。只有第一次就答對才算 right。
// 數數幫手：可以作答時點收銀盤或錢包裡的硬幣 → 跳出累計（點 10 元加 10、點 1 元加 1）。
// 每一級「這次開機第一次玩」的第一題：👆 直接指著第一個要點的目標（不替他點）。可以作答後發呆 9 秒：自動做一次數錢示範（不算答錯，每題一次）。
// 語音：只念已錄好的句子（ALLOWED：好棒！哇！太厲害了！一起加油！加油！加油！、一～十）；1～3 級數 1 元硬幣時念一～十；6 級以上一句都不念。
//   其他字串一律不丟給 api.say／api.talk（emit 守門）。intro 由主程式念。
// 結算：星星卡＋一大袋＋小熊，之後 api.onWin({ lv, stars, right, wrong, total })。
//
// 介面（主程式照這個接，同 js/zhuyin-fruit.js）：createShopGame(root, api) → { start(lv, opts), stop(), sayCurrent(), relayout(), state(), debug }
//   api：say(text, onEnd) talk(text, onEnd) stopVoice() play(name, rate) later(fn, ms)（所有計時器都用它）paused() onWin(r)；可選 seed（測試固定亂數）
// 畫面上的中文字：只有價格牌的「元」。圖片只用 CSS／emoji。
// 測試掛鉤：window.__zyShop（state／answer／answerWrong／act／tapCoin／skip／play／round／events／tune，見檔尾）。
//   act(target)：模擬小孩點 "A"／"B"／"ex"／"tens"／"ones"／"break"，回 "ok"／"shake"／"locked"；skip()：動畫快轉，等小孩點的那一步自動做掉。

import { makeRound, makeChoices, makeChoicesBig, numZh, starsOf, N_DEFAULT, LV_MAX } from "./zhuyin-math-core.js?v=3";

// ---------- 語音：只准念這些（voice/gemini_d/manifest.json 已有錄音） ----------
export const LINES = { good: ["好棒！", "哇！"], great: "太厲害了！", try1: "一起加油！", try2: "加油！加油！" };
const NUMS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
export const ALLOWED = new Set([...LINES.good, LINES.great, LINES.try1, LINES.try2, ...NUMS]);
export const voiceLines = () => [...ALLOWED];
const VOICE_MAX = 5;                                     // 6 級以上一句都不念
const SAY_NUM_MAX = 3;                                   // 1～3 級數 1 元硬幣時念一～十
const ROW_DEMO_MIN = 7;                                  // 7 級以上數錢示範：整排一次亮、一排一個數字

// 商品（emoji）：一題換一樣，不跟上一題重複
export const GOODS = ["🧸", "🍭", "🚗", "🎈", "📒", "✏️", "🧃", "🍩", "🪀", "🍪", "🧁", "🦖", "⚽", "🪁"];
const SEEN = new Set();                                  // 這次開機已經做過手指示範的等級
// 時間（毫秒；動畫的部分 prefers-reduced-motion 時縮短）。actHint／actAuto＝act 階段幾毫秒沒點出現手指／自動幫他做
const T = { first: 200, build: 750, slide: 460, settle: 150, stack: 35, exHold: 160, exFly: 320, brk: 300, pay: 190, ready: 150,
  count: 380, after: 350, clear: 320, idle: 9000, lock: 500, show: 450, endWin: 2600, actHint: 4000, actAuto: 9000 };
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
  const mid = el("div", "sh-mid"), board = el("div", "sh-board"), left = el("div", "sh-left"), right_ = el("div", "sh-right");
  board.append(left, right_); mid.appendChild(board);
  const ans = el("div", "sh-ans noann"), btns = [];
  for (let i = 0; i < 3; i++) { const b = el("button", "sh-btn"); b.type = "button"; b.disabled = true; ans.appendChild(b); btns.push(b); b.addEventListener("click", () => choose(+b.dataset.v, b)); }
  stage.append(top, mid, ans); root.appendChild(stage);
  stage.addEventListener("pointerdown", () => touch(run));
  board.addEventListener("click", e => {
    const R = run, t = e.target; if (!R || !t.closest) return;
    if (R.phase === "act") { const n = hitName(R, t); if (n) doAct(R, n, "tap", t.closest(".sh-item, .sh-tray, .sh-wallet")); return; }
    const c = t.closest(".sh-coin"); if (c && board.contains(c)) tapCoinEl(c);
  });

  // ---------- 版面 ----------
  // --u＝算式卡、購物袋、答案鈕的大小（只看畫面大小，整局不變 → 上下不會每題跳）；--c＝櫃台裡硬幣的大小（每題從大往下縮到櫃台放得進中間那一塊）。
  // 直式（sh-tall）：購物袋移到右上角（🏠🎵 旁邊），算式卡獨占一列；手機橫放（sh-wide，長寬比 > 1.8）：答案鈕改到右邊直排，櫃台吃滿高度。
  const PARTS = ".sh-item, .sh-tray, .sh-wallet";
  const setV = (k, v) => stage.style.setProperty(k, v.toFixed(1) + "px");
  function layout() {
    const r = stage.getBoundingClientRect(), w = r.width || innerWidth, h = r.height || innerHeight; if (!w || !h) return;
    const tall = h > w * 1.05, wide = !tall && w / h > 1.8, vm = Math.min(w, h) / 100;
    stage.classList.toggle("sh-tall", tall); stage.classList.toggle("sh-wide", wide);
    let u = tall ? Math.min(w * 0.09, h * 0.055) : wide ? h * 0.095 : Math.min(h * 0.075, w * 0.055);
    const setU = () => { setV("--u", u); setV("--b", wide ? Math.max(64, Math.min(h * 0.225, 110)) : Math.max(64, u * 1.9)); };
    setU();
    if (!tall) for (let k = 0; k < 14 && u > 20; k++) {     // 算式卡、購物袋不能壓到左上的 🏠🎵
      const hit = [eq, bag].some(e => { const b = e.getBoundingClientRect(); return b.left - r.left < 30 * vm && b.top - r.top < 16 * vm; });
      if (!hit) break; u *= 0.94; setU();
    }
    board.style.minWidth = board.style.minHeight = ""; for (const e of board.querySelectorAll(PARTS)) e.style.minHeight = "";
    if (stage.classList.contains("sh-end") || !board.querySelector(PARTS)) return;
    let c = tall ? Math.min(w * 0.15, h * 0.09) : Math.min(h * 0.15, w * 0.09);
    for (let k = 0; k < 80 && c > 12; k++) { setV("--c", c); if (fitOK()) break; c *= 0.96; }
    // 鎖住櫃台和每一塊的大小：錢滑走、收掉之後櫃台不會縮、不會跳
    for (const e of board.querySelectorAll(PARTS)) e.style.minHeight = Math.ceil(e.offsetHeight) + "px";
    board.style.minWidth = Math.ceil(board.offsetWidth) + "px"; board.style.minHeight = Math.ceil(board.offsetHeight) + "px";
  }
  function fitOK() {
    const m = mid.getBoundingClientRect(), b = board.getBoundingClientRect(), s = stage.getBoundingClientRect();
    if (!m.width || !m.height) return true;
    return b.width <= m.width + 0.5 && b.height <= m.height + 0.5 && b.left >= s.left + 2 && b.right <= s.right - 2 && b.top >= s.top + 2 && b.bottom <= s.bottom - 2;
  }
  try { new ResizeObserver(() => layout()).observe(stage); } catch (e) {}

  // ---------- 錢區（10 元一格格、1 元一格格；一排最多 5 個，1 元 10 個＝兩排，像十格框） ----------
  function makeZone(host, nT, nO, key) {
    const z = { key, el: el("div", "sh-money"), tens: [], ones: [], cT: [], cO: [], gT: el("div", "sh-grid sh-gt"), gO: el("div", "sh-grid sh-go") };
    z.gT.style.setProperty("--n", String(Math.max(1, Math.min(5, nT)))); z.gO.style.setProperty("--n", String(Math.max(1, Math.min(5, nO))));
    for (let i = 0; i < nT; i++) { const s = el("span", "sh-slot sh-st"); z.gT.appendChild(s); z.tens.push(s); z.cT.push(null); }
    for (let i = 0; i < nO; i++) { const s = el("span", "sh-slot sh-so"); z.gO.appendChild(s); z.ones.push(s); z.cO.push(null); }
    if (nT) z.el.appendChild(z.gT); if (nO) z.el.appendChild(z.gO);
    z.el.dataset.zone = key; host.appendChild(z.el); return z;
  }
  const coinEl = v => { const c = el("span", "sh-coin " + (v === 10 ? "sh-c10" : "sh-c1")); c.appendChild(el("b", "noann", String(v))); c.dataset.v = String(v); return c; };
  const zT = z => z.cT.filter(Boolean).length, zO = z => z.cO.filter(Boolean).length;
  const zVal = z => zT(z) * 10 + zO(z);
  const zCoins = z => [...z.cT.filter(Boolean), ...z.cO.filter(Boolean)];
  const lastIdx = arr => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i]) return i; return -1; };
  const rectC = e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
  function flyFrom(e, from, dur, easing = "cubic-bezier(.3,.7,.35,1)") {   // FLIP：元素已經在終點，從 from 的位置飛過來
    const to = rectC(e); if (!to.w) return null;
    const dx = from.x - to.x, dy = from.y - to.y, s = from.w ? from.w / to.w : 1;
    return anim(e, [{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(3)})` }, { transform: "none" }], { duration: mv(dur), easing });
  }
  const bounce = e => anim(e, [{ transform: "none" }, { transform: "translateY(-14%) scale(1.12)", offset: 0.4 }, { transform: "none" }], { duration: mv(260), easing: "ease-out" });
  const shake = e => anim(e, [{ transform: "translateX(0)" }, { transform: "translateX(-12%)" }, { transform: "translateX(10%)" }, { transform: "translateX(-7%)" }, { transform: "translateX(4%)" }, { transform: "translateX(0)" }], { duration: mv(420), easing: "ease-out" });
  const shakeS = e => anim(e, [{ transform: "translateX(0)" }, { transform: "translateX(-5%)" }, { transform: "translateX(4%)" }, { transform: "translateX(-2%)" }, { transform: "translateX(0)" }], { duration: mv(320), easing: "ease-out" });
  function putCoin(R, z, kind, idx, rate) {                // 一個硬幣冒出來（音 rate）
    const v = kind === "t" ? 10 : 1, c = coinEl(v); (kind === "t" ? z.tens : z.ones)[idx].appendChild(c); (kind === "t" ? z.cT : z.cO)[idx] = c;
    anim(c, [{ transform: "translateY(-40%) scale(0.2)", opacity: 0 }, { transform: "scale(1.15)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(240), easing: "ease-out" });
    play("pop", rate); R.ev.push({ i: R.i, k: "put", z: z.key, v, t: Math.round(now()) }); return c;
  }
  function moveCoin(R, zf, kind, iF, zt, iT, dur) {        // 從 zf 的第 iF 格移到 zt 的第 iT 格（同一種硬幣）
    const A = kind === "t" ? zf.cT : zf.cO, src = A[iF]; if (!src) return null;
    const from = rectC(src); src.remove(); A[iF] = null;
    const c = coinEl(kind === "t" ? 10 : 1); (kind === "t" ? zt.tens : zt.ones)[iT].appendChild(c); (kind === "t" ? zt.cT : zt.cO)[iT] = c;
    flyFrom(c, from, dur); return c;
  }
  function compactOnes(z, dur) {                          // 1 元往前補位（換錢之後）
    const list = z.cO.filter(Boolean), from = list.map(rectC);
    z.cO.fill(null); list.forEach((c, i) => { z.ones[i].appendChild(c); z.cO[i] = c; });
    list.forEach((c, i) => flyFrom(c, from[i], dur, "ease-in-out"));
  }
  // 小熊老闆的三種反應：hop＝收到錢開心跳、no＝答錯歪頭搖一下、jump＝答對跳
  function bossDo(R, how) {
    const b = R.boss; if (!b) return;
    const kf = how === "no" ? [{ transform: "none" }, { transform: "rotate(-16deg)", offset: 0.25 }, { transform: "rotate(12deg)", offset: 0.55 }, { transform: "rotate(-8deg)", offset: 0.8 }, { transform: "none" }]
      : how === "jump" ? [{ transform: "none" }, { transform: "translateY(-32%) scale(1.15)", offset: 0.35 }, { transform: "none", offset: 0.6 }, { transform: "translateY(-16%)", offset: 0.8 }, { transform: "none" }]
        : [{ transform: "none" }, { transform: "translateY(-20%) scale(1.1)", offset: 0.4 }, { transform: "none" }];
    anim(b, kf, { duration: mv(how === "hop" ? 320 : 520), easing: "ease-out" }); R.ev.push({ i: R.i, k: "boss", how });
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
  function clearBadges(R) { for (const n of board.querySelectorAll(".sh-num")) n.remove(); for (const c of board.querySelectorAll(".sh-coin.sh-lit")) c.classList.remove("sh-lit"); R.cnt = new Map(); R.demoB = false; }
  function badge(c, n) { let b = c.querySelector(":scope > .sh-num"); if (!b) { b = el("span", "sh-num noann"); c.appendChild(b); } b.textContent = String(n); anim(b, [{ transform: "scale(0.2)" }, { transform: "scale(1.25)", offset: 0.6 }, { transform: "none" }], { duration: mv(240), easing: "ease-out" }); return b; }
  function itemCard(goods, price, cls = "") {
    const c = el("div", "sh-item " + cls); c.append(el("span", "sh-goods", goods), el("span", "sh-tag noann", price + "元")); return c;
  }
  function trayEl(R) { const t = el("div", "sh-tray"); R.boss = el("span", "sh-boss", "🐻"); t.appendChild(R.boss); return t; }
  function askOn(R) {                                     // 「要數哪一堆」：答案區橘色外框＋角落的 ？ 牌
    const host = R.ansZ.el.parentNode; if (!host) return;
    host.classList.add("sh-ask"); if (!host.querySelector(".sh-qbadge")) host.appendChild(el("span", "sh-qbadge noann", "？"));
  }
  function askOff() { for (const e of board.querySelectorAll(".sh-ask")) e.classList.remove("sh-ask"); for (const e of board.querySelectorAll(".sh-qbadge")) e.remove(); }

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
      Z: {}, goods: [], ansZ: null, cnt: new Map(), results: [], ev: [], ignored: 0, bagN: 0, lastG: null, won: null, idled: false, idleTok: 0, small: lv <= 3,
      act: null, boss: null, demoB: false, ex: 0, brk: 0 };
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
    board.style.minWidth = board.style.minHeight = "";
    for (const f of stage.querySelectorAll(".sh-fx, .sh-endbox")) f.remove();
    for (const s of bagSlots) { s.textContent = ""; s.className = "sh-bs"; }
    btns.forEach(b => { b.disabled = true; b.classList.add("sh-wait"); b.classList.remove("sh-x", "sh-ok", "sh-glow"); b.textContent = ""; });
    try { for (const a of stage.getAnimations({ subtree: true })) a.cancel(); } catch (e) {}
  }
  const split = (R, n) => (R.small ? [0, n] : [Math.floor(n / 10), n % 10]);
  function pickGoods(R) { const pool = GOODS.filter(g => g !== R.lastG && !R.goods.includes(g)); const g = pool[Math.floor(R.rnd() * pool.length)]; R.goods.push(g); R.lastG = g; return g; }

  // ---------- 一題 ----------
  function question(R) {
    const st = ++R.step; R.q = R.round[R.i]; R.wrongQ = 0; R.phase = "build"; R.idled = false; R.idleTok++; R.cnt = new Map(); R.goods = []; R.ex = 0; R.brk = 0; R.demoB = false;
    left.textContent = ""; right_.textContent = ""; for (const f of stage.querySelectorAll(".sh-fx")) f.remove();
    setEq(R.q, false); setBtns(R, "wait");
    bagSlots.forEach((s, k) => s.classList.toggle("sh-cur", k === R.i));
    const q = R.q, [ta, oa] = split(R, q.a), [tb, ob] = split(R, q.b);
    board.classList.toggle("sh-sub", q.op === "-");
    if (q.op === "+") {
      const gA = pickGoods(R), gB = pickGoods(R);
      const cA = itemCard(gA, q.a), cB = itemCard(gB, q.b); cA.dataset.k = "A"; cB.dataset.k = "B"; left.append(cA, cB);
      R.Z.A = makeZone(cA, ta, oa, "A"); R.Z.B = makeZone(cB, tb, ob, "B");
      const tray = trayEl(R); right_.appendChild(tray);
      R.Z.tray = makeZone(tray, R.small ? 0 : Math.floor(q.c / 10), oa + ob, "tray"); R.Z.wallet = null;
      R.ansZ = R.Z.tray;
      R.act = { kind: "add", did: { A: ta + oa === 0, B: tb + ob === 0 }, moving: 0, jt: 0, jo: 0, needEx: !R.small && oa + ob >= 10, exDone: false, busy: false, tok: 0, brkHint: false };
    } else {
      const g = pickGoods(R), borrow = !R.small && oa < ob;
      const wal = el("div", "sh-wallet"); wal.appendChild(el("span", "sh-purse", "👛")); left.appendChild(wal);
      R.Z.wallet = makeZone(wal, ta, oa + (borrow ? 10 : 0), "wallet");
      const card = itemCard(g, q.b, "sh-buy"), tray = trayEl(R);
      right_.append(card, tray);
      R.Z.tray = makeZone(tray, tb, ob, "tray"); R.Z.A = R.Z.B = null;
      R.ansZ = R.Z.wallet;
      R.act = { kind: "sub", ta, oa, tb, ob, borrow, bi: ta - tb - 1, paidT: false, paidO: false, broke: false, busy: false, tok: 0, brkHint: false };
    }
    layout();
    (q.op === "+" ? buildAdd : buildSub)(R, st);
  }
  async function showCoins(R, st, lists) {                // lists：每一堆 [[zone, kind, idx], …]；幾堆同時排、整段約 T.build 毫秒、音一個比一個高
    const n = Math.max(1, ...lists.map(l => l.length)), per = Math.max(30, Math.min(120, T.build / n));
    for (let k = 0; k < n; k++) {
      for (const l of lists) if (l[k]) putCoin(R, l[k][0], l[k][1], l[k][2], rateOf(k, n));
      await wait(R, st, mv(per)); if (!live(R, st)) return false;
    }
    return true;
  }
  const seq = (z, nT, nO) => [...Array.from({ length: nT }, (_, i) => [z, "t", i]), ...Array.from({ length: nO }, (_, i) => [z, "o", i])];
  async function buildAdd(R, st) {
    const { A, B } = R.Z;
    await wait(R, st, T.first); if (!live(R, st)) return;
    if (!(await showCoins(R, st, [seq(A, A.tens.length, A.ones.length), seq(B, B.tens.length, B.ones.length)]))) return;
    await wait(R, st, T.settle); if (!live(R, st)) return;
    actStart(R, st);
  }
  async function buildSub(R, st) {
    const a = R.act, { wallet } = R.Z;
    await wait(R, st, T.first); if (!live(R, st)) return;
    if (!(await showCoins(R, st, [seq(wallet, a.ta, a.oa)]))) return;
    const card = right_.querySelector(".sh-buy"); if (card) { bounce(card); play("select"); }
    await wait(R, st, T.settle); if (!live(R, st)) return;
    actStart(R, st);
  }

  // ---------- act：等小孩動手 ----------
  function actInfo(R) {                                   // 現在可以點哪些、建議的下一步
    const a = R.act, can = [];
    if (!a || R.phase !== "act" || a.busy) return { can, next: null };
    if (a.kind === "add") {
      if (!a.did.A) can.push("A"); if (!a.did.B) can.push("B");
      if (!can.length && !a.moving && a.needEx && !a.exDone) can.push("ex");
    } else {
      const need = a.borrow && !a.broke;
      if (a.tb && !a.paidT) can.push("tens");
      if (need) can.push("break");
      if (a.ob && !a.paidO && !need) can.push("ones");
    }
    return { can, next: can[0] || null };
  }
  function actComplete(R) {
    const a = R.act;
    return a.kind === "add" ? a.did.A && a.did.B && !a.moving && (!a.needEx || a.exDone) : (!a.tb || a.paidT) && (!a.ob || a.paidO);
  }
  function actEl(R, name) {
    const Z = R.Z, a = R.act;
    if (name === "A" || name === "B") return Z[name] ? Z[name].el.parentNode : null;
    if (name === "ex") return Z.tray.gO;
    if (!Z.wallet) return null;
    if (name === "tens") return Z.wallet.gT;
    if (name === "ones") return R.small ? Z.wallet.el : Z.wallet.gO;
    if (name === "break") return Z.wallet.cT[a.bi] || null;
    return null;
  }
  const removeFinger = () => { for (const f of stage.querySelectorAll(".sh-finger")) f.remove(); };
  function refreshAct(R) {                                // 把「可以點的」「建議的下一步」標出來
    for (const e of board.querySelectorAll(".sh-can, .sh-next, .sh-pulse")) e.classList.remove("sh-can", "sh-next", "sh-pulse");
    const a = R.act, info = actInfo(R);
    for (const n of info.can) {
      const e = actEl(R, n); if (!e) continue;
      e.classList.add("sh-can"); if (n === info.next || n === "A" || n === "B") e.classList.add("sh-next");
    }
    if (info.next === "ex") for (const c of R.Z.tray.cO.slice(0, 10)) if (c) c.classList.add("sh-pulse");
    if (info.can.includes("break") && (info.next === "break" || a.brkHint)) { const c = actEl(R, "break"); if (c) c.classList.add("sh-pulse"); }
    return info;
  }
  function showFinger(R, how) {                           // 👆 指著建議的下一步（how＝每級第一題的示範：一開始就出現）
    removeFinger();
    const t = actEl(R, actInfo(R).next); if (!t) return false;
    const sr = stage.getBoundingClientRect(), r = t.getBoundingClientRect(), fg = el("div", "sh-finger sh-fx" + (how ? " sh-how" : ""), "👆");
    fg.style.left = (r.left + r.width / 2 - sr.left).toFixed(1) + "px"; fg.style.top = (r.top + r.height * 0.6 - sr.top).toFixed(1) + "px";
    stage.appendChild(fg); return true;
  }
  function armAct(R) {                                    // 發呆：T.actHint 出現手指、T.actAuto 自動幫他做這一步（不算錯）
    const a = R.act, me = ++a.tok, st = R.step; if (!actInfo(R).next) return;
    const ok = () => run === R && !R.done && R.step === st && R.phase === "act" && a.tok === me && !a.busy;
    later(() => { if (ok() && !stage.querySelector(".sh-finger")) { R.ev.push({ i: R.i, k: "actHint", t: Math.round(now()) }); showFinger(R, false); } }, T.actHint);
    later(() => { if (ok()) { const n = actInfo(R).next; if (n) doAct(R, n, "auto"); } }, T.actAuto);
  }
  function actStart(R, st) {
    R.phase = "act"; R.ev.push({ i: R.i, k: "actStart", t: Math.round(now()) });
    if (actComplete(R)) { actFinish(R, st); return; }
    refreshAct(R); armAct(R);
    if (R.i === 0 && !SEEN.has(R.lv)) { SEEN.add(R.lv); R.ev.push({ i: R.i, k: "finger", to: actInfo(R).next, t: Math.round(now()) }); showFinger(R, true); }
  }
  function actAfter(R, st) {                              // 一步做完：都做完了就往下，不然繼續等下一步
    if (!live(R, st)) return;
    R.act.busy = false;
    if (actComplete(R)) { actFinish(R, st); return; }
    refreshAct(R); armAct(R);
  }
  async function actFinish(R, st) {
    R.act.busy = true; R.act.tok++; refreshAct(R); removeFinger();
    if (R.act.kind === "sub" && (R.act.tb || R.act.ob)) { if (!(await payDone(R, st))) return; }
    await ready(R, st);
  }
  function hitName(R, t) {                                // 點到櫃台的哪裡 → 哪個目標（"x"＝現在不能點的地方）
    const a = R.act;
    if (a.kind === "add") { const card = t.closest(".sh-item"); if (card) return card.dataset.k || "x"; return t.closest(".sh-tray") ? "ex" : null; }
    if (!t.closest(".sh-wallet")) return t.closest(".sh-tray, .sh-item") ? actInfo(R).next || "x" : null;   // 12-08 櫻木：減法點商品／收銀盤＝做建議的下一步（加法是點商品，小孩會照樣點）
    const c = t.closest(".sh-coin"); if (c && c.classList.contains("sh-pulse")) return "break";
    if (t.closest(".sh-gt")) return "tens";
    if (t.closest(".sh-go")) return "ones";
    return actInfo(R).next || "x";
  }
  function doAct(R, name, src = "tap", tapped) {          // 小孩點了某個目標（src：tap／auto＝發呆自動做／skip）→ "ok"／"shake"／"locked"
    if (!R || R.done) return "nogame";
    if (R.phase !== "act") return "locked";
    const a = R.act, st = R.step; if (a.busy) return "locked";
    touch(R);
    const miss = () => { a.miss = (a.miss || 0) + 1; if (a.miss >= 2 && !stage.querySelector(".sh-finger")) { R.ev.push({ i: R.i, k: "actHint", why: "miss", t: Math.round(now()) }); showFinger(R, false); } };   // 點錯不重新計時；連錯 2 次馬上出手指
    const go = (n, fn) => { a.tok++; a.miss = 0; removeFinger(); R.ev.push({ i: R.i, k: "act", n, src, t: Math.round(now()) }); fn(R, st, n); return "ok"; };
    const need = a.kind === "sub" && a.borrow && !a.broke;
    if (a.kind === "add") {
      if ((name === "A" || name === "B") && !a.did[name]) return go(name, slideCard);
      if (name === "ex" && actInfo(R).can.includes("ex")) return go("ex", exStep);
    } else if (name === "tens") {
      if (a.tb && !a.paidT) return go("tens", payTens);
      if (need) return go("break", brkStep);
    } else if (name === "break") {
      if (need) return go("break", brkStep);
    } else if (name === "ones" && a.ob && !a.paidO) {
      if (!need) return go("ones", payOnes);
      // 零頭不夠付：1 元那排搖一搖、收銀盤的空格閃一下、要拆的那個 10 元發亮跳動
      a.brkHint = true; R.ev.push({ i: R.i, k: "needBreak", t: Math.round(now()) }); play("tap", 0.7);
      const g = actEl(R, "ones"); if (g) shakeS(g);
      for (const s of R.Z.tray.ones) anim(s, [{ backgroundColor: "rgba(255,146,43,0)" }, { backgroundColor: "rgba(255,146,43,0.75)", offset: 0.4 }, { backgroundColor: "rgba(255,146,43,0)" }], { duration: mv(520) });
      refreshAct(R); miss(); return "shake";
    }
    R.ev.push({ i: R.i, k: "nope", n: name, t: Math.round(now()) }); play("tap", 0.7);
    const e = tapped || actEl(R, name); if (e) shakeS(e);
    refreshAct(R); miss(); return "shake";
  }
  // 加法：這張商品卡的錢滑進收銀盤（兩張可以連著點、同時滑）
  async function slideCard(R, st, k) {
    const a = R.act, z = R.Z[k], tray = R.Z.tray; a.did[k] = true; a.moving++;
    play("whoosh"); R.ev.push({ i: R.i, k: "slide", z: k, t: Math.round(now()) });
    let n = 0;
    for (let i = 0; i < z.cT.length; i++) if (z.cT[i]) moveCoin(R, z, "t", i, tray, a.jt++, T.slide + 30 * n++);
    for (let i = 0; i < z.cO.length; i++) if (z.cO[i]) moveCoin(R, z, "o", i, tray, a.jo++, T.slide + 20 * n++);
    z.el.classList.add("sh-gone"); bounce(z.el.parentNode);
    refreshAct(R); armAct(R);
    await wait(R, st, mv(T.slide + 20 * n)); if (!live(R, st)) return;
    a.moving--;
    if (a.did.A && a.did.B && !a.moving) { play("coin"); bossDo(R, "hop"); actAfter(R, st); }
  }
  async function exStep(R, st) {
    const a = R.act; a.busy = true; refreshAct(R);
    if (!(await exchange(R, st, R.Z.tray))) return;
    a.exDone = true; actAfter(R, st);
  }
  async function exchange(R, st, z) {                     // 進位：十個 1 元疊起來變成一個 10 元（整段約 1.1 秒）
    R.ex++; R.ev.push({ i: R.i, k: "exStart", t: Math.round(now()) });
    const ten = z.cO.slice(0, 10), pts = ten.map(rectC);
    const cx = pts.reduce((s, p) => s + p.x, 0) / 10, cy = pts.reduce((s, p) => s + p.y, 0) / 10, ow = pts[0].w;
    stage.classList.add("sh-exing");
    for (let k = 0; k < 10; k++) {                         // 一個一個疊上去（音一個比一個高）
      const p = pts[k], dy = -k * ow * 0.11;
      ten[k].classList.add("sh-stacking");
      anim(ten[k], [{ transform: "none" }, { transform: `translate(${(cx - p.x).toFixed(1)}px, ${(cy - p.y + dy).toFixed(1)}px)` }], { duration: mv(200), easing: "ease-in-out", fill: "forwards" });
      play("pop", rateOf(k, 10)); R.ev.push({ i: R.i, k: "stack", n: k + 1 });
      await wait(R, st, mv(T.stack)); if (!live(R, st)) return false;
    }
    const tag = el("span", "sh-fx sh-ex10 noann", "10"); stage.appendChild(tag);
    const sr = stage.getBoundingClientRect(); tag.style.left = (cx - sr.left).toFixed(1) + "px"; tag.style.top = (cy - sr.top - ow * 1.6).toFixed(1) + "px";
    anim(tag, [{ transform: "translate(-50%,-50%) scale(0.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.3)", opacity: 1, offset: 0.5 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1 }], { duration: mv(240), fill: "forwards" });
    await wait(R, st, mv(200) + T.exHold); if (!live(R, st)) return false;
    // 十個 1 元 → 一個 10 元，飛到 10 元那一排；零頭同時往前補位
    for (const c of ten) c.remove(); for (let k = 0; k < 10; k++) z.cO[k] = null; tag.remove();
    const idx = z.cT.findIndex(c => !c), c10 = coinEl(10); z.tens[idx].appendChild(c10); z.cT[idx] = c10;
    flyFrom(c10, { x: cx, y: cy - ow * 0.5, w: ow }, T.exFly, "cubic-bezier(.3,1.4,.5,1)");
    c10.classList.add("sh-new10");
    play("coin"); play("ev_sparkle"); R.ev.push({ i: R.i, k: "exchange", t: Math.round(now()) });
    compactOnes(z, T.exFly); stage.classList.remove("sh-exing");
    await wait(R, st, mv(T.exFly) + 120); if (!live(R, st)) return false;
    c10.classList.remove("sh-new10");
    return true;
  }
  // 減法：付 10 元（一次付完該付的）、付 1 元（4 級以上一次付完零頭；1～3 級一個一個付，音一個比一個低）
  async function payTens(R, st) {
    const a = R.act, { wallet, tray } = R.Z; a.busy = true; a.paidT = true; refreshAct(R);
    R.ev.push({ i: R.i, k: "payStart", v: 10, t: Math.round(now()) });
    for (let j = 0; j < a.tb; j++) {
      moveCoin(R, wallet, "t", lastIdx(wallet.cT), tray, j, 340); play("pop", rateOf(a.tb - 1 - j, Math.max(2, a.tb))); R.ev.push({ i: R.i, k: "pay", v: 10 });
      await wait(R, st, mv(60)); if (!live(R, st)) return;
    }
    await wait(R, st, mv(300)); if (!live(R, st)) return;
    actAfter(R, st);
  }
  async function payOnes(R, st) {
    const a = R.act, { wallet, tray } = R.Z; a.busy = true; a.paidO = true; refreshAct(R);
    R.ev.push({ i: R.i, k: "payStart", v: 1, t: Math.round(now()) });
    const per = R.small ? Math.min(T.pay, 1000 / a.ob) : 45;
    for (let j = 0; j < a.ob; j++) {
      moveCoin(R, wallet, "o", lastIdx(wallet.cO), tray, j, 320); play("pop", rateOf(a.ob - 1 - j, Math.max(2, a.ob))); R.ev.push({ i: R.i, k: "pay", v: 1 });
      await wait(R, st, mv(per)); if (!live(R, st)) return;
    }
    await wait(R, st, mv(280)); if (!live(R, st)) return;
    actAfter(R, st);
  }
  async function brkStep(R, st) {
    const a = R.act, z = R.Z.wallet; a.busy = true; a.broke = true; a.brkHint = false; refreshAct(R);
    if (!(await breakTen(R, st, z, a.bi, zO(z)))) return;
    actAfter(R, st);
  }
  async function breakTen(R, st, z, idx, oa) {            // 退位：一個 10 元拆成十個 1 元（整段約 1.1 秒）
    R.brk++; R.ev.push({ i: R.i, k: "brkStart", t: Math.round(now()) });
    const c10 = z.cT[idx];
    c10.classList.add("sh-breaking");
    anim(c10, [{ transform: "none" }, { transform: "scale(1.35) rotate(-10deg)", offset: 0.35 }, { transform: "scale(1.3) rotate(10deg)", offset: 0.65 }, { transform: "scale(1.45)" }], { duration: mv(T.brk), easing: "ease-in-out", fill: "forwards" });
    play("select");
    await wait(R, st, mv(T.brk) + T.exHold); if (!live(R, st)) return false;
    const from = rectC(c10); c10.remove(); z.cT[idx] = null;
    play("ev_burst");
    for (let k = 0; k < 10; k++) {                         // 從 10 元的位置一個一個跳出來排好
      const c = coinEl(1); z.ones[oa + k].appendChild(c); z.cO[oa + k] = c; c.classList.add("sh-new1");
      flyFrom(c, from, 300 + 20 * k, "cubic-bezier(.3,1.3,.5,1)"); play("pop", rateOf(k, 10));
      await wait(R, st, mv(T.stack)); if (!live(R, st)) return false;
    }
    R.ev.push({ i: R.i, k: "break", t: Math.round(now()) });
    await wait(R, st, mv(300)); if (!live(R, st)) return false;
    for (const c of z.cO) if (c) c.classList.remove("sh-new1");
    return true;
  }
  async function payDone(R, st) {                         // 空格填滿：小熊開心跳＋叮，收銀盤的錢被小熊收走，商品卡跳一下
    const tray = R.Z.tray, cs = zCoins(tray);
    R.ev.push({ i: R.i, k: "payDone", t: Math.round(now()) });
    bossDo(R, "hop"); play("coin");
    for (const c of cs) anim(c, [{ transform: "none", opacity: 1 }, { transform: "translateY(-70%) scale(0.5)", opacity: 0 }], { duration: mv(340), easing: "ease-in", fill: "forwards" });
    const card = right_.querySelector(".sh-buy"); if (card) bounce(card);
    await wait(R, st, mv(360)); if (!live(R, st)) return false;
    for (const c of cs) c.remove(); tray.cT.fill(null); tray.cO.fill(null); tray.el.classList.add("sh-gone");
    return true;
  }
  async function ready(R, st) {
    await wait(R, st, T.ready); if (!live(R, st)) return;
    R.phase = "input"; setBtns(R, "on"); askOn(R); R.ev.push({ i: R.i, k: "ready", t: Math.round(now()) });
    const qm = eqT.querySelector(".sh-q"); if (qm) bounce(qm);
    armIdle(R);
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
  // 數錢示範（數完數字留著，小孩按鈕才清掉）：
  //   1～6 級：答案區的 10 元一個一個 10、20…，接著 1 元往下接（跳數字＋音；1～3 級念一～十），數完只留最後的總數。
  //   7 級以上：10 元整排一次亮、跳一個數字（例如 80）；接著 1 元整排一次亮、跳一個數字（例如 5）；兩個都留著（不直接寫 85）。
  async function countDemo(R, st) {
    clearBadges(R);
    const z = R.ansZ; let n = 0;
    if (R.lv >= ROW_DEMO_MIN) {
      for (const [list, v] of [[z.cT.filter(Boolean), 10], [z.cO.filter(Boolean), 1]]) {
        if (!list.length) continue;
        const val = list.length * v; n += val;
        for (const c of list) { c.classList.add("sh-lit"); bounce(c); }
        badge(list[list.length - 1], val).classList.add("sh-rownum"); play("tap", v === 10 ? 0.9 : 1.25); R.ev.push({ i: R.i, k: "hint", n: val, row: v });
        await wait(R, st, T.count * 1.6); if (!live(R, st)) return false;
      }
    } else {
      const cs = zCoins(z); let last = null;
      for (let k = 0; k < cs.length; k++) {
        const c = cs[k]; n += +c.dataset.v; c.classList.add("sh-lit"); last = badge(c, n); bounce(c); play("tap", rateOf(k, cs.length));
        R.ev.push({ i: R.i, k: "hint", n });
        if (R.lv <= SAY_NUM_MAX && n <= 10) emit("say", NUMS[n - 1]);
        await wait(R, st, T.count); if (!live(R, st)) return false;
      }
      for (const b of board.querySelectorAll(".sh-num")) if (b !== last) b.remove();
    }
    R.ev.push({ i: R.i, k: "demo", n }); R.demoB = true;
    await wait(R, st, 200); if (!live(R, st)) return false;
    return true;
  }

  // ---------- 作答 ----------
  function choose(v, b) {
    const R = run; if (!R || R.done) return "nogame";
    if (R.phase !== "input" && R.phase !== "forced") { R.ignored++; return "locked"; }
    if (!b || b.disabled || b.classList.contains("sh-x")) { R.ignored++; return "dead"; }
    if (R.phase === "forced" && v !== R.q.ans) { R.ignored++; return "dead"; }
    stopVoice(); R.idled = true; R.idleTok++; clearBadges(R);
    if (v === R.q.ans) { right(R, b); return "right"; }
    wrong(R, b); return "wrong";
  }
  async function right(R, b) {
    const st = ++R.step, q = R.q, first = R.wrongQ === 0, i = R.i; R.phase = "feedback";
    if (first) { R.right++; R.streak++; } else R.streak = 0;
    R.results.push({ op: q.op, a: q.a, b: q.b, c: q.c, first, wrongQ: R.wrongQ });
    b.classList.remove("sh-glow"); b.classList.add("sh-ok"); bounce(b); play("ok");
    askOff(); bossDo(R, "jump");
    for (const c of zCoins(R.ansZ)) c.classList.add("sh-shine");
    // 答案數字飛進算式的 ？
    const qm = eqT.querySelector(".sh-q"), fl = el("span", "sh-fx sh-fly noann", String(q.ans)); stage.appendChild(fl);
    const sr = stage.getBoundingClientRect(), br = rectC(b), qr = qm ? rectC(qm) : br;
    fl.style.left = (qr.x - sr.left).toFixed(1) + "px"; fl.style.top = (qr.y - sr.top).toFixed(1) + "px";
    anim(fl, [{ transform: `translate(calc(-50% + ${(br.x - qr.x).toFixed(1)}px), calc(-50% + ${(br.y - qr.y).toFixed(1)}px)) scale(0.8)` }, { transform: "translate(-50%, -50%) scale(1.2)", offset: 0.8 }, { transform: "translate(-50%, -50%) scale(1)" }], { duration: mv(480), easing: "cubic-bezier(.3,.7,.35,1)", fill: "forwards" });
    sparkle(R, qr);
    if (R.lv <= VOICE_MAX) emit("talk", first && R.streak % 3 === 0 ? LINES.great : LINES.good[Math.floor(R.rnd() * 2)]);
    await wait(R, st, mv(480)); if (!live(R, st)) return;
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
  function bagIn_(R, i) {                                 // 這題的商品從小熊那邊飛進購物袋
    const g = R.goods[0] || "🎁", s = bagSlots[i], src = R.boss && R.boss.isConnected ? R.boss : left.querySelector(".sh-goods") || right_.querySelector(".sh-goods");
    const from = src ? rectC(src) : rectC(board);
    s.textContent = g; s.classList.add("sh-on"); R.bagN++;
    flyFrom(s, from, 520, "cubic-bezier(.4,0,.3,1)");
    later(() => { if (run === R) { play("coin"); bounce(bagPic); } }, mv(480));
  }
  async function wrong(R, b) {
    const st = ++R.step; R.wrong++; R.wrongQ++; R.streak = 0;
    b.classList.add("sh-x"); b.disabled = true; shake(b); play("ng"); bossDo(R, "no");
    R.ev.push({ i: R.i, k: "wrong", v: +b.dataset.v, n: R.wrongQ });
    if (R.wrongQ === 1) {                                 // 第 1 次：一起數錢
      R.phase = "demo"; R.idled = true;
      if (R.lv <= VOICE_MAX) emit("talk", LINES.try1);
      await wait(R, st, 600); if (!live(R, st)) return;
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
    for (const c of board.querySelectorAll(".sh-coin, .sh-item, .sh-wallet, .sh-tray")) anim(c, [{ opacity: 1 }, { opacity: 0 }], { duration: mv(280), fill: "forwards" });
    await wait(R, st, T.clear); if (!live(R, st)) return;
    R.i++;
    if (R.i >= R.round.length) { finish(R); return; }
    question(R);
  }
  async function finish(R) {                              // 結算：星星卡＋滿滿一袋＋小熊老闆
    const st = ++R.step; R.phase = "end";
    left.textContent = ""; right_.textContent = ""; for (const f of stage.querySelectorAll(".sh-fx")) f.remove();
    board.style.minWidth = board.style.minHeight = "";
    btns.forEach(b => { b.disabled = true; b.classList.add("sh-wait"); });
    stage.classList.add("sh-end");
    const stars = starsOf(R.right, R.round.length);
    const box = el("div", "sh-endbox"), big = el("div", "sh-endbag"), pile = el("div", "sh-pile"), row = el("div", "sh-stars noann"), line = el("div", "sh-endrow");
    for (const s of bagSlots) if (s.classList.contains("sh-on")) pile.appendChild(el("span", "", s.textContent));
    big.append(pile, el("span", "sh-endbag-pic", "🛍️"));
    for (let k = 0; k < 3; k++) row.appendChild(el("span", k < stars ? "sh-star sh-star-on" : "sh-star", "⭐"));
    const bear = el("span", "sh-endboss", "🐻"); line.append(big, bear);
    box.append(row, line); stage.appendChild(box);
    anim(big, [{ transform: "scale(0.3)", opacity: 0 }, { transform: "scale(1.1)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(480), easing: "ease-out" });
    anim(bear, [{ transform: "translateY(30%)", opacity: 0 }, { transform: "translateY(-12%)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(520), delay: mv(200), fill: "backwards", easing: "ease-out" });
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
    if (R.demoB) clearBadges(R);                               // 示範留下來的數字先清掉，從頭數
    let n = +(c.querySelector(":scope > .sh-num") || {}).textContent || 0;
    if (!n) { n = (R.cnt.get(z.key) || 0) + +c.dataset.v; R.cnt.set(z.key, n); badge(c, n); }
    bounce(c); play("tap", rateOf(Math.min(9, (n - 1) % 10), 10));
    if (R.lv <= SAY_NUM_MAX && n <= 10) emit("say", NUMS[n - 1]);
    R.ev.push({ i: R.i, k: "tap", z: z.key, n }); touch(R);
    return n;
  }
  async function sayCurrent() {                           // 💬／🔊：不念題目（沒有錄音），算式和現在該看的地方跳一下
    const R = run; if (!R || R.done) return false;
    if (R.phase === "act") { const e = actEl(R, actInfo(R).next); bounce(eq); if (e) bounce(e); return true; }
    if (R.phase !== "input" && R.phase !== "forced") return false;
    bounce(eq); for (const c of zCoins(R.ansZ)) bounce(c); return true;
  }

  // ---------- 測試掛鉤 ----------
  const zs = z => (z ? { t: zT(z), o: zO(z), v: zVal(z) } : null);
  function state() {
    const R = run; if (!R) return null;
    const a = R.act, info = actInfo(R);
    return { lv: R.lv, i: R.i, n: R.round.length, q: R.q && { op: R.q.op, a: R.q.a, b: R.q.b, c: R.q.c, ans: R.q.ans, choices: R.q.choices.slice() },
      phase: R.phase, tray: zs(R.Z.tray), wallet: zs(R.Z.wallet), A: zs(R.Z.A), B: zs(R.Z.B), ansVal: R.ansZ ? zVal(R.ansZ) : null,
      coins10: board.querySelectorAll(".sh-c10").length, coins1: board.querySelectorAll(".sh-c1").length,
      badges: [...board.querySelectorAll(".sh-num")].map(b => +b.textContent), ex: R.ex, brk: R.brk,
      // act：只有 act 階段有。next＝建議的下一步、can＝現在可以點的、busy＝動畫中（點了會回 locked 或還不能點）
      act: R.phase === "act" && a ? { kind: a.kind, next: info.next, can: info.can, busy: !!(a.busy || (a.kind === "add" && a.moving > 0 && !info.can.length)),
        did: a.kind === "add" ? { A: a.did.A, B: a.did.B, ex: a.exDone } : { tens: a.paidT, ones: a.paidO, break: a.broke }, needEx: !!a.needEx, borrow: !!a.borrow, brkHint: a.brkHint } : null,
      finger: !!stage.querySelector(".sh-finger"), ask: !!board.querySelector(".sh-qbadge"),
      wrongQ: R.wrongQ, right: R.right, wrong: R.wrong, streak: R.streak, bag: R.bagN, ignored: R.ignored, idled: R.idled, done: R.done, won: R.won,
      enabled: btns.filter(b => !b.disabled && !b.classList.contains("sh-x") && (R.phase === "input" || (R.phase === "forced" && +b.dataset.v === R.q.ans))).map(b => +b.dataset.v),
      grey: btns.filter(b => b.classList.contains("sh-x")).map(b => +b.dataset.v), glow: (g => (g ? +g.dataset.v : null))(btns.find(b => b.classList.contains("sh-glow"))),
      results: R.results.slice() };
  }
  const debug = {
    answer: v => { const b = btns.find(x => +x.dataset.v === v); return b ? choose(v, b) : "nobtn"; },
    answerWrong: () => { const R = run; if (!R) return "nogame"; const b = btns.find(x => +x.dataset.v !== R.q.ans && !x.classList.contains("sh-x")); return b ? choose(+b.dataset.v, b) : "nobtn"; },
    act: name => doAct(run, name, "tap"),
    tapCoin: (zone, i) => { const R = run; const z = R && R.Z[zone]; const c = z && zCoins(z)[i]; return c ? tapCoinEl(c) : 0; },
    skip: () => {
      const R = run; if (!R) return false;
      R.fast = R.step; for (const d of [...R.pend]) d();
      if (R.phase === "act") { const n = actInfo(R).next; if (n) doAct(R, n, "skip"); }
      return true;
    },
    play: (lv, list) => { stop(); lv = Math.min(LV_MAX, Math.max(1, lv | 0 || 1)); starts++; const rnd = rndOf(); begin(lv, list ? normRound(list, lv, rnd) : makeRound("shop", lv, N_DEFAULT, rnd), rnd); return true; },
    round: () => (run ? run.round.map(q => ({ op: q.op, a: q.a, b: q.b, c: q.c, ans: q.ans, choices: q.choices.slice() })) : null),
    events: () => (run ? run.ev.slice() : []),
    tune: o => Object.assign(T, o || {}),
    layout: () => { const cs = getComputedStyle(stage), one = board.querySelector(".sh-so"), ten = board.querySelector(".sh-st");
      return { c: parseFloat(cs.getPropertyValue("--c")), u: parseFloat(cs.getPropertyValue("--u")), tall: stage.classList.contains("sh-tall"), wide: stage.classList.contains("sh-wide"),
        one: one ? +one.getBoundingClientRect().width.toFixed(1) : 0, ten: ten ? +ten.getBoundingClientRect().width.toFixed(1) : 0, boss: run && run.boss ? +run.boss.getBoundingClientRect().height.toFixed(1) : 0 }; },
    resetSeen: () => SEEN.clear(),
  };
  const api_ = { start, stop, sayCurrent, relayout: layout, state, debug };
  window.__zyShop = { state, ...debug, game: api_ };
  return api_;
}
