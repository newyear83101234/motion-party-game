// ===================== 注音小島：🍎 水果籃算算看（v10 數學島水果攤；docs/zhuyin-math-plan.md §2、§4）=====================
// 一局 10 題（出題一律 js/zhuyin-math-core.js makeRound("fruit", lv)）。畫面：上面算式卡（🔊 再念一次）、中間籃子（十格框＝上下兩排各 5 格，
// 水果從左上一格一格放）、左邊小猴子（手上一盤＝拿走的水果）、右邊果汁機（10 顆進度點）、下面三顆大答案鈕；Lv5 籃子下面多一顆「👀 偷看」。
// 加法：籃子先放 a 顆（一顆顆、音一顆比一顆高）→ 再一顆顆掉進 b 顆。減法：籃子 a 顆 → 小猴子跳過來拿走 b 顆到手上（看得到），籃子那幾格變空（不留殘影）。
// 輸入時機：最後一顆放好（猴子拿完）才能按答案鈕；一按就打斷語音（api.stopVoice）。回饋、示範期間全部鎖住（連點不算錯，示範也點不掉）。
// 數數幫手：籃子裡的水果可以一顆顆點（猴子手上的不算），點到的跳出 1、2、3…並念出來。
// 答對：籃子跳一下、水果發亮、念 eqText（一定念）；第一次就答對＝right，一顆水果飛進果汁機。連對 3 題猴子翻跟斗。
// 答錯第 1 次：那顆鈕搖一搖變灰，念「我們一起數數看」，籃子裡的水果自動一顆顆亮起來數一次。
// 答錯第 2 次：另一顆錯的也變灰，只剩正確那顆發亮，要小孩自己點了才過（念整句）。
// Lv5：先放的 a 顆看 3 秒後蓋上布（整個籃子），加法的 b 顆掉在布上面（看得到）、減法猴子從布下拿走 b 顆（手上看得到）；「👀 偷看」不限次、每次掀開 1.5 秒、不扣分。
// 一年級 6～10 級（11-14，docs/zhuyin-math-plan.md §7.2）：不念題目、不念算式、不念 10 以上的數（emit 有守門：只念 OK6 裡有錄音的），靠畫面看懂。
//   6～9 級＝兩盒十格（20 格，先放滿第一盒）：放滿的那盒亮起來掛「10」牌；新掉進來的 b 顆是淡藍底（算式裡的 b 同色）；猴子從最後面往前拿。
//   10 級＝第一盒放箱子（一箱 10 顆，印 10）、第二盒放零散的：整十題箱子滑進來／猴子搬走箱子，二位數±一位數動零散的。
//   兩盒的排法（左右並排 .fr-row／上下排）由 layout() 量畫面挑格子比較大的那種。答錯示範：整盒／一箱一次 10，接著一顆顆數（跳數字＋音）。
//   每一級這次開機的第一題：手指示範一次（從第一顆比到最後一顆，再點答案鈕那一排）。蓋布（Lv5）6 級以上不用。
// 12-07 v12（docs §8，櫻木審查清單）：
//   9 級＝原 10 級（一箱十顆、不進退位）；10 級＝100 以內進位退位，多一盒零散的（.fr-three：箱子一盒＋零散兩盒，拆箱時零散最多 18 顆）。
//   進位＝打包：零散那盒湊滿 10 顆就蓋蓋子變一箱、飛到箱子那排（箱面小點＝原本的顏色＋新來的藍色），剩下的再掉進來；二位數＋二位數先滑進箱子再掉零散的。
//   退位＝先拆再拿：零散不夠拿 → 猴子搖頭 → 拆開最後一箱、10 顆倒進零散盒（音一顆比一顆高）→ 拿零散 → 搬走箱子。
//   9～10 級算式卡：十位數字木箱色、個位數字水果色。6 級以上答對：按的數字飛進 ？、一圈星星；每 2～3 題念一句稱讚（PRAISE，manifest 有錄音）。
//   發呆：手指示範播過後再 9 秒沒點 → 自動「一起數」（demoG1，不算錯）。手指示範教「從 10 接著數」：點 10 牌／箱子 → 接著點 a 的零散 → 停在第一顆新來的上方浮「？」（不洩答案）。
//   數數幫手 6 級以上：點滿盒（或 10 牌）＝整盒一起亮標 10、之後接著數；音高照點的順序一次比一次高。答錯示範完把跳出的數字清掉（只留 10 牌）。
//   連對 5 題猴子撒水果花；第 5 題答對果汁機轉一圈噴一下（一半了）。都不加中文字。
// 結算：猴子跳到果汁機打出一大杯果汁（果汁機裡的水果數＝答對題數），之後 api.onWin({ lv, stars, right, wrong, total })。
//
// 介面（主程式照這個接）：createFruitGame(root, api) → { start(lv, { intro }), stop(), sayCurrent(), relayout(), state(), debug }
//   start 的 intro＝第一次玩：模組先念 LINES.intro 再出第一題（主程式把 fruit 放進 SELF_INTRO、不另外念 MODES.intro 時用）
//   api：say(text, onEnd)（題目／數數／算式，一定念）talk(text, onEnd)（說明、鼓勵，家長可關）stopVoice() play(name, rate)
//        later(fn, ms)（所有計時器都用它）paused() onWin({ lv, stars, right, wrong, total })；可選 seed（測試固定亂數）
//   onEnd 可能不會來 → 每句話都有自己的保險計時（字數估算）。
// 語音：說出口的字串全部固定、可列舉（voiceLines() 列出全部，給 tools/voice/build_lines.py 預錄用）。
// 圖片（主對話用 ChatGPT 生）：IMAGE/zhuyin/math/fruit_*.webp、monkey.webp、blender.webp、juice.webp；讀不到一律換 emoji。
// 測試掛鉤：window.__zyFruit（state／answer／tapFruit／tapHand／peek／skip／play／round／events，見檔尾）。

import { makeRound, makeChoices, makeChoicesBig, slip, eqText, numZh, qtyZh, starsOf, N_DEFAULT, LV_MAX } from "./zhuyin-math-core.js?v=3";

// 只用說「顆」的圓水果（櫻木 11-10：一題一種）
export const FRUITS = [
  { id: "apple", name: "蘋果", img: "fruit_apple", emo: "🍎" },
  { id: "orange", name: "橘子", img: "fruit_orange", emo: "🍊" },
  { id: "strawberry", name: "草莓", img: "fruit_strawberry", emo: "🍓" },
  { id: "peach", name: "桃子", img: "fruit_peach", emo: "🍑" },
  { id: "lemon", name: "檸檬", img: "fruit_lemon", emo: "🍋" },
];
const PIC = { monkey: { img: "monkey", emo: "🐒" }, blender: { img: "blender", emo: "🥤" }, juice: { img: "juice", emo: "🧃" } };

// ---------- 台詞（全部固定；模組只會念這些） ----------
export const LINES = {
  intro: "數數看籃子裡有幾顆水果，按對的數字！",           // talk：第一次玩（start(lv, { intro: true })），念完才出第一題
  ask: "有幾顆？",                                       // say：縮短版，加法最後一顆落下後
  askLeft: "還剩幾顆？",                                 // say：縮短版，減法猴子拿完後
  none: "籃子空空的，一顆都沒有！",                       // say：答錯示範數數時籃子是 0 顆（全部拿走）
  count: "我們一起數數看",                               // talk：答錯第 1 次
  glow: "點點看發亮的那一顆！",                           // talk：答錯第 2 次
  cover: "蓋起來囉！忘記了可以按偷看。",                   // talk：Lv5 每局第一次蓋布
  juice: "果汁打好囉！",                                 // talk：結算
};
// 題目句（say）：每局前 2 題念完整句＝[開頭句, 完整動作句]；之後縮短＝[短動作句, 問句]。數量一律 qtyZh（量詞前念「兩」）
export const openLine = (n, F) => `籃子裡有${qtyZh(n)}顆${F.name}`;
export const actLine = (q, full) => q.op === "+"
  ? (full ? `又掉進${qtyZh(q.b)}顆，現在有幾顆？` : `又掉進${qtyZh(q.b)}顆！`)
  : (full ? `小猴子拿走${qtyZh(q.b)}顆，籃子裡還剩幾顆？` : `小猴子拿走${qtyZh(q.b)}顆！`);
export const askLine = q => (q.op === "+" ? LINES.ask : LINES.askLeft);
export const countLine = n => numZh(n);                 // 數數：一、二、三…（算式念法，「二」不是「兩」）
export const qLines = (q, F, full) => (full ? [openLine(q.a, F), actLine(q, true)] : [actLine(q, false), askLine(q)]);
// 全部可能念的字串（預錄清單）：say＝一定念的、talk＝家長可關的
export function voiceLines() {
  const say = new Set(), talk = new Set([LINES.intro, LINES.count, LINES.glow, LINES.cover, LINES.juice]);
  for (const F of FRUITS) for (let n = 1; n <= 10; n++) say.add(openLine(n, F));
  for (let b = 1; b <= 10; b++) {
    if (b <= 9) { say.add(actLine({ op: "+", b }, true)); say.add(actLine({ op: "+", b }, false)); }
    say.add(actLine({ op: "-", b }, true)); say.add(actLine({ op: "-", b }, false));
  }
  say.add(LINES.ask); say.add(LINES.askLeft); say.add(LINES.none);
  for (let n = 1; n <= 10; n++) say.add(countLine(n));
  for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) {
    if (a + b <= 10) say.add(eqText({ op: "+", a, b, c: a + b }));
    if (b <= a) say.add(eqText({ op: "-", a, b, c: a - b }));
  }
  return { say: [...say], talk: [...talk] };
}

// 6 級以上（一年級）不念題目、不念算式、不念 10 以上的數：只准念這些（1～5 級已在用、voice/gemini_d/manifest.json 有錄音的）
export const PRAISE = ["好棒！", "哇！", "太厲害了！"];      // 6 級以上答對：每 2～3 題隨機念一句（主程式已錄好的稱讚，不是新配音）
const OK6 = new Set([...Object.values(LINES), ...Array.from({ length: 10 }, (_, i) => countLine(i + 1)), ...PRAISE]);
const SEEN = new Set();                                  // 這次開機已經做過手指示範的等級（6 級以上每級第一題示範一次）
// 時間（毫秒；動畫的部分 prefers-reduced-motion 時縮短）
const T = { first: 350, place: 270, settle: 450, view: 3000, cover: 450, drop: 440, hop: 340, take: 420, back: 320, ready: 220,
  after: 500, clear: 380, count: 760, count6: 520, ten: 650, show: 1200, finger: 2300, wiggle: 1500, hint: 480, idle: 9000, lock: 500, peek: 1500, endHop: 700, endJuice: 1100, endWin: 2600,
  pack: 560, packFly: 560, shake: 650, pour: 120, fly: 420 };
const rateUp = n => +(0.7 + 0.075 * n).toFixed(3);        // 籃子裡第 n 顆：音一顆比一顆高（拿走時用剩下的顆數＝往下降）
const mulberry = s => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// 圖片：讀過一次失敗就記住，之後直接用 emoji（少發 404）
const IMG_OK = {};
const imgUrl = name => new URL(`../IMAGE/zhuyin/math/${name}.webp`, import.meta.url).href;

export function createFruitGame(root, api) {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const anim = (e, kf, o) => { try { return e.animate(kf, o); } catch (er) { return null; } };
  const RM = (() => { try { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } })();
  const mv = ms => Math.round(RM ? ms * 0.5 : ms);         // 動畫用的時間（減少動態時縮短）
  const now = () => performance.now();
  const later = (fn, ms) => api.later(fn, ms);
  function pic(p, cls) {                                  // 圖片（讀不到換 emoji）
    const box = el("span", "fr-pic " + (cls || ""));
    const emo = () => { box.textContent = ""; box.appendChild(el("span", "fr-emo", p.emo)); };
    if (IMG_OK[p.img] === false) { emo(); return box; }
    const im = new Image(); im.alt = ""; im.draggable = false; im.decoding = "async";
    im.onload = () => { IMG_OK[p.img] = true; };
    im.onerror = () => { IMG_OK[p.img] = false; emo(); };
    im.src = imgUrl(p.img); box.appendChild(im); return box;
  }

  let run = null, starts = 0;                            // 這一局（stop 後＝null）、開了幾局（固定亂數用）
  // ---------- 畫面 ----------
  root.innerHTML = "";
  const stage = el("div", "fr-stage noselect");
  const eq = el("div", "fr-eq"), eqT = el("div", "fr-eq-t noann"), sayBtn = el("button", "fr-say", "🔊");
  sayBtn.type = "button"; sayBtn.setAttribute("aria-label", "再念一次"); eq.append(eqT, sayBtn);
  const mk = el("div", "fr-mk"), mkPic = pic(PIC.monkey, "fr-mk-pic"), hand = el("div", "fr-hand fr-empty");
  const slots = []; for (let i = 0; i < 20; i++) { const s = el("span", "fr-slot"); hand.appendChild(s); slots.push(s); }   // 10 級二位數－二位數：手上最多 9 顆＋8 箱
  mk.append(mkPic, hand);
  const bkCol = el("div", "fr-bkcol"), bk = el("div", "fr-bk"), frame = el("div", "fr-frame fr-frame1"), cloth = el("div", "fr-cloth fr-off");
  const frame2 = el("div", "fr-frame fr-frame2"), frames = [frame, frame2];   // 第二盒十格：6 級以上才顯示（css .fr-two）
  const frame3 = el("div", "fr-frame fr-frame3");          // 第三盒：只有 10 級（拆一箱時零散最多 18 顆，css .fr-three）
  const cells = []; for (let i = 0; i < 30; i++) { const c = el("div", "fr-cell"); (i < 10 ? frame : i < 20 ? frame2 : frame3).appendChild(c); cells.push(c); }
  for (const f of frames) f.appendChild(el("span", "fr-ten noann", "10"));   // 放滿十顆掛的小「10」牌（.fr-full 才看得到）
  frame.appendChild(cloth); bk.appendChild(frame);   // frame2 到 6 級以上才接上去（layout()）：1～5 級的畫面結構跟以前一模一樣
  const peekBtn = el("button", "fr-peek fr-hide"); peekBtn.type = "button"; peekBtn.append(el("span", "fr-peek-i", "👀"), el("span", "fr-peek-t", "偷看"));
  bkCol.append(bk, peekBtn);
  const jc = el("div", "fr-jc"), jcPic = pic(PIC.blender, "fr-jc-pic"), dots = el("div", "fr-dots");
  const dotEls = []; for (let i = 0; i < N_DEFAULT; i++) { const d = el("span", "fr-dot"); dots.appendChild(d); dotEls.push(d); }
  jc.append(jcPic, dots);
  const ans = el("div", "fr-ans noann"), btns = [];
  for (let i = 0; i < 3; i++) { const b = el("button", "fr-btn"); b.type = "button"; b.disabled = true; ans.appendChild(b); btns.push(b); b.addEventListener("click", () => choose(+b.dataset.v, b)); }
  stage.append(eq, mk, bkCol, jc, ans); root.appendChild(stage);
  sayBtn.addEventListener("click", () => sayCurrent());
  peekBtn.addEventListener("click", () => peek());
  stage.addEventListener("pointerdown", () => touch(run));   // 6 級以上：有點東西就重新算發呆的 9 秒
  bk.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest(".fr-ten");   // 6～8 級：點滿盒的 10 牌＝整盒一起數 10
    if (t && bk.contains(t)) { tapTen(frames.indexOf(t.parentNode)); return; }
    const f = e.target.closest && e.target.closest(".fr-fruit"); if (f && bk.contains(f)) tapFruitEl(f);
  });

  // ---------- 版面：量舞台大小 → 格子大小 --c（橫式：猴子｜籃子｜果汁機；直式：猴子＋果汁機一排、籃子、答案鈕） ----------
  function layout() {
    const r = stage.getBoundingClientRect(), w = r.width || innerWidth, h = r.height || innerHeight;
    const tall = h > w * 1.05;
    let c = tall ? Math.min(w * 0.14, h * 0.072) : Math.min(h * 0.105, w * 0.07);
    if (!tall && h < 600 && run && run.lv === 5) c = Math.min(c, h * 0.092);   // Lv5 籃子下面多一排「偷看」：很扁的畫面（手機橫放）縮一點
    stage.classList.toggle("fr-tall", tall);
    const two = !!(run && run.lv >= 6), three = !!(run && run.lv === 10);   // 6 級以上：兩盒十格（9 級＝一盒箱子＋一盒零散；10 級再多一盒零散）
    stage.classList.toggle("fr-two", two); stage.classList.toggle("fr-lv10", !!(run && run.lv >= 9)); stage.classList.toggle("fr-three", three);
    if (two) { if (frame2.parentNode !== bk) bk.appendChild(frame2); } else frame2.remove();
    if (three) { if (frame3.parentNode !== bk) bk.appendChild(frame3); } else frame3.remove();
    if (!two) { stage.classList.remove("fr-row", "fr-mix"); stage.style.setProperty("--c", Math.max(24, c).toFixed(1) + "px"); return; }
    // 兩盒：左右並排（fr-row）或上下排；三盒（10 級）多一種「箱子一邊、兩盒零散一邊」（fr-mix）。各自從大的格子往下縮到放得下，挑格子比較大的那種
    const setC = v => stage.style.setProperty("--c", v.toFixed(1) + "px");
    const opts = three ? (tall ? ["col", "mix"] : ["row", "mix", "col"]) : (tall ? ["col"] : ["row", "col"]);
    let best = null;
    for (const o of opts) {
      stage.classList.toggle("fr-row", o === "row"); stage.classList.toggle("fr-mix", o === "mix");
      let v = !three ? (tall ? Math.min(w * 0.14, h * 0.075) : o === "row" ? Math.min(h * 0.13, w * 0.06) : Math.min(h * 0.095, w * 0.08))
        : tall ? Math.min(w * 0.14, h * 0.07) : o === "row" ? Math.min(h * 0.13, w * 0.045) : o === "mix" ? Math.min(h * 0.11, w * 0.065) : Math.min(h * 0.07, w * 0.08);
      for (let k = 0; k < 120 && v > 24; k++) { setC(v); if (fitOK()) break; v *= 0.985; }   // 細一點縮：剛好卡在 40px 上下的手機橫放不會多縮一階
      v = Math.max(24, v);
      if (!best || v > best.v + 0.5) best = { o, v };
    }
    stage.classList.toggle("fr-row", best.o === "row"); stage.classList.toggle("fr-mix", best.o === "mix"); setC(best.v);
  }
  function fitOK() {                                      // 五大塊都在舞台裡、不壓到左上的 🏠🎵（用版面位置 offset*：不受猴子跳的動畫影響）
    const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return true;
    const tall = stage.classList.contains("fr-tall"), pt = parseFloat(getComputedStyle(stage).paddingTop) || 0, vm = Math.min(W, H) / 100, m = 5;
    for (const e of [eq, mk, bkCol, jc, ans]) {
      const l = e.offsetLeft, t = e.offsetTop, r = l + e.offsetWidth, b = t + e.offsetHeight;
      if (l < m || r > W - m || t < (tall ? pt - 1 : m) || b > H - m - 4) return false;
      if (!tall && l < 30 * vm && t < 16 * vm) return false;
    }
    return true;
  }
  try { new ResizeObserver(() => layout()).observe(stage); } catch (e) {}

  // ---------- 一局的狀態 ----------
  const rndOf = () => (typeof api.seed === "number" ? mulberry(api.seed * 7919 + starts) : Math.random);
  const live = (R, st) => run === R && !R.done && R.step === st;
  function emit(kind, text, cb) {                         // 念一句（記到事件表給測試看）
    if (run && run.lv >= 6 && !OK6.has(text)) { if (cb) later(cb, 0); return; }   // 6 級以上：沒錄音的句子一律不念（不退回系統語音）
    if (run) run.ev.push({ i: run.i, k: kind, text, t: Math.round(now()) });
    try { (kind === "talk" && api.talk ? api.talk : api.say)(text, cb); } catch (e) { if (cb) later(cb, 0); }
  }
  const stopVoice = () => { try { if (api.stopVoice) api.stopVoice(); } catch (e) {} };
  // 等一下（本局計時器；skip() 會讓這一步剩下的等待全部變 0）
  function wait(R, st, ms) {
    return new Promise(res => {
      const done = () => { R.pend.delete(done); res(); };
      R.pend.add(done); later(done, R.fast === st ? 0 : Math.max(0, ms));
    });
  }
  // 念一句並等它念完（onEnd 或字數估算的保險計時，先到先算；至少 min 毫秒）
  function speak(R, st, kind, text, min = 0) {
    return new Promise(res => {
      let fired = false; const t0 = now();
      const done = () => { if (fired) return; fired = true; R.pend.delete(done); res(); };
      R.pend.add(done);
      emit(kind, text, () => { if (fired) return; const left = min - (now() - t0); if (left > 20 && R.fast !== st) later(done, left); else done(); });
      later(done, R.fast === st ? 0 : Math.max(min, 600 + 300 * [...text].length) + 600);
    });
  }

  // ---------- 小動畫 ----------
  const cpx = () => parseFloat(getComputedStyle(stage).getPropertyValue("--c")) || 60;
  const rectC = e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
  function flyFrom(e, from, dur, easing = "cubic-bezier(.3,.7,.35,1)") {   // FLIP：元素已經在終點，從 from 的位置飛過來
    const to = rectC(e); if (!to.w) return null;
    const dx = from.x - to.x, dy = from.y - to.y, s = from.w ? from.w / to.w : 1;
    return anim(e, [{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(3)})` }, { transform: "none" }], { duration: mv(dur), easing });
  }
  const bounce = e => anim(e, [{ transform: "none" }, { transform: "translateY(-14%) scale(1.12)", offset: 0.4 }, { transform: "none" }], { duration: mv(260), easing: "ease-out" });
  const shake = e => anim(e, [{ transform: "translateX(0)" }, { transform: "translateX(-12%)" }, { transform: "translateX(10%)" }, { transform: "translateX(-7%)" }, { transform: "translateX(4%)" }, { transform: "translateX(0)" }], { duration: mv(420), easing: "ease-out" });

  function fruitEl(F) { const f = el("div", "fr-fruit"); f.appendChild(pic(F, "")); f.dataset.f = F.id; return f; }
  function placeFruit(R, k, how) {                        // 第 k 格放一顆（how：pop＝開局放好、drop＝從上面掉進來）
    const f = fruitEl(R.F); f.dataset.k = k; if (how === "drop" && R.covered) f.classList.add("fr-top");   // Lv5 加法：b 顆掉在布上面（看得到）
    cells[k].appendChild(f); R.cells[k] = f;
    const c = cpx();
    if (how === "drop") anim(f, [{ transform: `translateY(${(-2.4 * c).toFixed(1)}px)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: "translateY(0) scale(1.1, 0.88)", offset: 0.8 }, { transform: "none", opacity: 1 }], { duration: mv(380), easing: "cubic-bezier(.45,0,.8,.6)" });
    else anim(f, [{ transform: `translateY(${(-0.5 * c).toFixed(1)}px) scale(0.3)`, opacity: 0 }, { transform: "scale(1.12)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(300), easing: "ease-out" });
    api.play("pop", rateUp(basketCount(R))); R.ev.push({ i: R.i, k: "put", n: k, t: Math.round(now()) });
  }
  function takeFruit(R, k, j) {                           // 第 k 格那顆被猴子拿到手上第 j 個位置（籃子那格直接變空，不留殘影）
    const src = R.cells[k]; if (!src) return;
    const from = rectC(src); src.remove(); R.cells[k] = null;
    const f = fruitEl(R.F); f.classList.add("fr-mini"); slots[j].appendChild(f); R.hand.push(f); hand.classList.remove("fr-empty");
    flyFrom(f, from, 360);
    api.play("pop", rateUp(basketCount(R))); R.ev.push({ i: R.i, k: "take", n: k, t: Math.round(now()) });
  }
  const basketCount = R => R.cells.filter(Boolean).length;
  const basketFruits = R => R.cells.filter(Boolean);
  function hop(R, toward, back) {                         // 猴子跳過去（toward＝元素）／跳回來
    if (R.hopAnim) { try { R.hopAnim.cancel(); } catch (e) {} R.hopAnim = null; }
    if (back) { const d = R.hopD || { x: 0, y: 0 }; anim(mk, [{ transform: `translate(${d.x}px, ${d.y}px)` }, { transform: `translate(${(d.x / 2).toFixed(1)}px, ${(d.y / 2 - cpx() * 0.5).toFixed(1)}px)`, offset: 0.5 }, { transform: "none" }], { duration: mv(300), easing: "ease-in-out" }); R.hopD = null; return; }
    const a = rectC(mk), b = rectC(toward), c = cpx();
    let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1, go = Math.max(0, Math.min(L - (a.w + b.w) * 0.38, c * 1.6));   // 跳到旁邊、不蓋住目標
    dx = +(dx / L * go).toFixed(1); dy = +(dy / L * go).toFixed(1); R.hopD = { x: dx, y: dy };
    R.hopAnim = anim(mk, [{ transform: "none" }, { transform: `translate(${(dx / 2).toFixed(1)}px, ${(dy / 2 - c * 0.7).toFixed(1)}px)`, offset: 0.5 }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: mv(320), easing: "ease-in-out", fill: "forwards" });
    api.play("whoosh");
  }
  function flip(R) {                                      // 連對 3 題：猴子翻一個跟斗
    R.flips++; R.ev.push({ i: R.i, k: "flip" }); api.play("ev_sparkle");
    anim(mkPic, [{ transform: "none" }, { transform: "translateY(-45%) rotate(-180deg)", offset: 0.45 }, { transform: "translateY(-10%) rotate(-340deg)", offset: 0.8 }, { transform: "rotate(-360deg)" }], { duration: mv(800), easing: "ease-in-out" });
  }
  function setCover(R, on) {
    R.covered = !!on; if (!on) { R.peeking = false; R.peekTok++; }
    cloth.classList.toggle("fr-off", !on); cloth.classList.remove("fr-peeking");
    peekBtn.classList.toggle("fr-off", !on);
  }
  // 加減等號用畫的（css .fr-plus／.fr-minus／.fr-eqs：一樣寬、一樣粗；字型裡的「－」常常只有「＋」一半寬，剛學減法分不出來）。
  // 符號字還留在裡面（藏起來）：textContent 照樣是「3＋2＝？」
  const OPS = { "+": ["fr-plus", "＋"], "-": ["fr-minus", "－"], "=": ["fr-eqs", "＝"] };
  const opEl = o => { const s = el("span", "fr-op " + OPS[o][0]); s.appendChild(el("i", "", OPS[o][1])); return s; };
  // 9～10 級：數字拆成十位（木箱色＝幾箱）、個位（水果色＝幾顆零散的），把算式跟箱子、零散水果連起來。textContent 照舊（"47＋5＝？"）
  const TXT = { apple: "#e03131", orange: "#e8590c", strawberry: "#e8344e", peach: "#e8577a", lemon: "#c99700" };   // 個位數字的顏色（檸檬黃在白底太淡 → 加深）
  function numIn(box, n) {
    const big = run && run.lv >= 9, s = String(n);
    if (!big) { box.textContent = s; return box; }
    if (s.length > 1) box.appendChild(el("i", "fr-dt", s.slice(0, -1)));
    box.appendChild(el("i", "fr-do", s.slice(-1))); return box;
  }
  function setEq(q, shown) {                              // 算式卡（阿拉伯數字＋＋－＝，不加注音）；shown＝答對後把 ？ 換成答案
    eqT.textContent = "";
    if (run && run.F) eqT.style.setProperty("--fo", TXT[run.F.id] || "#24515c");
    eqT.append(numIn(el("span", "fr-n fr-na"), q.a), opEl(q.op === "+" ? "+" : "-"), numIn(el("span", "fr-n fr-nb " + (q.op === "+" ? "fr-nb-add" : "fr-nb-sub")), q.b), opEl("="),
      shown ? numIn(el("b", "fr-q fr-qa"), q.ans) : el("b", "fr-q", "？"));
  }
  function setBtns(R, mode) {                             // mode：wait＝還不能按（灰掉、disabled）、on＝可以按
    const ch = R.q.choices || makeChoices(R.q.ans);
    btns.forEach((b, i) => { b.dataset.v = ch[i]; b.textContent = String(ch[i]); b.classList.remove("fr-x", "fr-ok", "fr-glow"); b.disabled = mode === "wait"; b.classList.toggle("fr-wait", mode === "wait"); });
  }
  function clearBadges(R) { for (const f of basketFruits(R)) { delete f.dataset.n; f.classList.remove("fr-lit"); const n = f.querySelector(".fr-num"); if (n) n.remove(); } R.counted = 0; R.taps = 0; }
  function badge(f, n) { let b = f.querySelector(".fr-num"); if (!b) { b = el("span", "fr-num"); f.appendChild(b); } b.textContent = String(n); f.dataset.n = n; anim(b, [{ transform: "scale(0.2)" }, { transform: "scale(1.25)", offset: 0.6 }, { transform: "none" }], { duration: mv(260), easing: "ease-out" }); }
  function clearBoard(R) {
    for (const c of cells) c.textContent = ""; for (const s of slots) s.textContent = "";
    R.cells = Array(R.nc).fill(null); R.hand = []; R.counted = 0; R.taps = 0; hand.classList.add("fr-empty"); hand.classList.remove("fr-crates");
    for (const f of frames) { f.classList.remove("fr-full"); f.querySelector(".fr-ten").classList.remove("fr-ten-big"); }
    for (const f of stage.querySelectorAll(".fr-fx")) f.remove();
  }

  // ---------- 開局 ----------
  function start(lv = 1, { intro = false } = {}) {       // intro＝第一次玩：先念 LINES.intro（主程式把 fruit 放進 SELF_INTRO 時用）
    stop(); lv = Math.min(LV_MAX, Math.max(1, Math.floor(+lv) || 1)); starts++;
    const rnd = rndOf();
    begin(lv, makeRound("fruit", lv, N_DEFAULT, rnd), rnd, intro);
  }
  function normRound(list, lv = 1) {
    return list.map(x => {
      const c = x.op === "+" ? x.a + x.b : x.a - x.b, q = { op: x.op, a: x.a, b: x.b, c, ask: "c", ans: c };
      q.choices = x.choices || (lv >= 9 ? makeChoicesBig(c, Math.random, slip(q)) : makeChoices(c, Math.random, 0, lv >= 6 ? 20 : 10, slip(q)));
      return q;
    });
  }
  function begin(lv, round, rnd, intro = false) {
    const nc = lv === 10 ? 30 : lv >= 6 ? 20 : 10;
    run = { lv, round, rnd, i: 0, q: null, F: null, right: 0, wrong: 0, wrongQ: 0, streak: 0, flips: 0, step: 0, fast: -1, pend: new Set(), phase: "start", done: false,
      nc, cells: Array(nc).fill(null), hand: [], counted: 0, taps: 0, covered: false, peeking: false, peeks: 0, peekTok: 0, coverSaid: false, full: false, results: [], ev: [], ignored: 0, juice: 0, lastF: null, hopD: null, hopAnim: null, won: null,
      idled: false, idleTok: 0, idleN: 0, answered: false, praiseLeft: 2 + Math.floor(rnd() * 2), showers: 0 };
    const R = run;
    stage.classList.toggle("fr-lv5", lv === 5); stage.classList.remove("fr-end"); peekBtn.classList.toggle("fr-hide", lv !== 5);
    for (const d of dotEls) { d.className = "fr-dot"; d.textContent = ""; }
    clearBoard(R); setCover(R, false); layout();
    const st = ++R.step;
    if (intro) { R.phase = "intro"; speak(R, st, "talk", LINES.intro, 800).then(() => { if (live(R, st)) question(R); }); }
    else later(() => { if (live(R, st)) question(R); }, 250);
  }
  function stop() {
    if (run) { run.done = true; run.pend.clear(); run = null; }
    stage.classList.remove("fr-end"); stopAnims(); for (const c of cells) c.textContent = ""; for (const s of slots) s.textContent = ""; hand.classList.add("fr-empty");
    cloth.classList.add("fr-off"); peekBtn.classList.add("fr-off"); hand.classList.remove("fr-crates");
    for (const f of frames) { f.classList.remove("fr-full"); f.querySelector(".fr-ten").classList.remove("fr-ten-big"); }
    for (const f of stage.querySelectorAll(".fr-fx")) f.remove();
    for (const d of dotEls) { d.className = "fr-dot"; d.textContent = ""; }
    btns.forEach(b => { b.disabled = true; b.classList.add("fr-wait"); b.classList.remove("fr-x", "fr-ok", "fr-glow"); });
  }
  function stopAnims() { try { for (const e of [mk, mkPic, jcPic, bk]) for (const a of e.getAnimations()) a.cancel(); } catch (e) {} }

  // ---------- 一題 ----------
  function question(R) {
    const st = ++R.step; R.q = R.round[R.i]; R.wrongQ = 0; R.full = R.i < 2; R.phase = "build"; R.idled = false; R.idleN = 0; R.answered = false; R.idleTok++;
    const pool = FRUITS.filter(f => f !== R.lastF); R.F = pool[Math.floor(R.rnd() * pool.length)]; R.lastF = R.F;   // 一題一種、不跟上一題同一種
    clearBoard(R); setCover(R, false); setEq(R.q, false); setBtns(R, "wait");
    dotEls.forEach((d, k) => d.classList.toggle("fr-cur", k === R.i));
    if (R.lv >= 6) buildG1(R, st); else build(R, st);
  }
  async function build(R, st) {
    const q = R.q, full = R.full;
    const openP = full ? speak(R, st, "say", openLine(q.a, R.F)) : null;   // 前 2 題：「籃子裡有三顆蘋果」邊念邊放
    await wait(R, st, T.first); if (!live(R, st)) return;
    for (let k = 0; k < q.a; k++) { placeFruit(R, k, "pop"); await wait(R, st, mv(T.place)); if (!live(R, st)) return; }
    if (R.lv === 5) {                                     // 心算：先看 3 秒再蓋布
      await wait(R, st, T.view - mv(T.place)); if (!live(R, st)) return;
      setCover(R, true); api.play("whoosh"); R.ev.push({ i: R.i, k: "cover", t: Math.round(now()) });
      await wait(R, st, T.cover); if (!live(R, st)) return;
      if (!R.coverSaid) { R.coverSaid = true; await speak(R, st, "talk", LINES.cover); if (!live(R, st)) return; }
    }
    if (openP) { await openP; if (!live(R, st)) return; }
    await wait(R, st, full ? 250 : T.settle); if (!live(R, st)) return;
    const actP = speak(R, st, "say", actLine(q, full));  // 動作句跟動畫同時
    if (q.op === "+") {
      for (let j = 0; j < q.b; j++) { placeFruit(R, q.a + j, "drop"); await wait(R, st, mv(T.drop)); if (!live(R, st)) return; }
    } else {
      hop(R, bk); await wait(R, st, mv(T.hop)); if (!live(R, st)) return;
      for (let j = 0; j < q.b; j++) { takeFruit(R, q.a - 1 - j, j); await wait(R, st, mv(T.take)); if (!live(R, st)) return; }   // 從最後一格往前拿：剩下的還是從左上排起
      hop(R, null, true); await wait(R, st, mv(T.back)); if (!live(R, st)) return;
    }
    await wait(R, st, T.ready); if (!live(R, st)) return;
    R.phase = "input"; setBtns(R, "on"); R.ev.push({ i: R.i, k: "ready", t: Math.round(now()) });   // 最後一顆放好：現在才能按
    if (!full) await actP;                               // 縮短版只念動作句「又掉進兩顆！」，不再接「有幾顆？」（阿葉 11-15：語音太多）
  }

  // ---------- 一年級（6～10 級）：兩盒十格、Lv10 一箱十顆；不念題目，靠畫面 ----------
  const valueOf = R => R.cells.reduce((s, f) => s + (f ? +f.dataset.u || 1 : 0), 0);   // 畫面上的數量（一箱算 10）
  const pitch6 = R => rateUp(((basketCount(R) - 1 + 10) % 10) + 1);   // 音高：每盒從頭升一次（聽得出「滿十」）
  const DOT = { apple: "#e03131", orange: "#f76707", strawberry: "#e8344e", peach: "#ff8fa3", lemon: "#f5b800" };   // 箱子上小點的顏色＝這題的水果
  function crateEl(F, fresh) {                            // 一箱十顆（css 畫的木箱）：箱面是 2×5 小點（十格的縮小版，看得出裡面有 10 顆）、下面印 10
    const f = el("div", "fr-fruit fr-crate"), box = el("span", "fr-crate-box"), dots = el("span", "fr-crate-dots");   // fresh＝打包時哪幾顆是新來的（那幾個小點畫藍色）
    for (let i = 0; i < 10; i++) dots.appendChild(el("i", fresh && fresh[i] ? "fr-dn" : ""));
    box.append(dots, el("b", "fr-crate-n noann", "10")); f.appendChild(box); f.style.setProperty("--fc", DOT[F.id] || "#e03131"); f.dataset.f = F.id; f.dataset.u = "10"; return f;
  }
  const isBig = R => R.lv >= 9;                            // 9～10 級：第一盒放箱子、後面放零散的
  const crates = R => R.cells.slice(0, 10).filter(Boolean);
  const looses = R => R.cells.slice(10).filter(Boolean);   // 零散的一律從第 10 格接著往後放、從最後面拿 → 永遠連在一起
  function putItem(R, k, how, o = {}) {                   // 第 k 格放一顆／一箱（how：pop＝本來就有、drop＝掉進來、slide＝箱子滑進來、none＝不動（呼叫的人自己動）；o.fresh＝新來的，底色不同）
    const f = o.crate ? crateEl(R.F, o.dots) : fruitEl(R.F); f.dataset.k = k; if (!o.crate) f.dataset.u = "1"; if (o.fresh) f.classList.add("fr-new"); if (o.packed) f.classList.add("fr-packed");
    cells[k].appendChild(f); R.cells[k] = f;
    const c = cpx();
    if (how === "drop") anim(f, [{ transform: `translateY(${(-2.4 * c).toFixed(1)}px)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: "translateY(0) scale(1.1, 0.88)", offset: 0.8 }, { transform: "none", opacity: 1 }], { duration: mv(380), easing: "cubic-bezier(.45,0,.8,.6)" });
    else if (how === "slide") anim(f, [{ transform: `translateX(${(-2.2 * c).toFixed(1)}px)`, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: "translateX(4%)", offset: 0.85 }, { transform: "none", opacity: 1 }], { duration: mv(420), easing: "ease-out" });
    else if (how === "pop") anim(f, [{ transform: `translateY(${(-0.5 * c).toFixed(1)}px) scale(0.3)`, opacity: 0 }, { transform: "scale(1.12)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(300), easing: "ease-out" });
    if (!o.quiet) api.play("pop", o.rate || (isBig(R) && !o.crate ? rateUp(((looses(R).length - 1) % 10) + 1) : pitch6(R)));
    R.ev.push({ i: R.i, k: "put", n: k, t: Math.round(now()) });
    return f;
  }
  function takeItem(R, k, j) {                            // 猴子把第 k 格那顆／那箱拿到手上第 j 個位置
    const src = R.cells[k]; if (!src) return;
    const crate = src.dataset.u === "10", from = rectC(src); src.remove(); R.cells[k] = null;
    const f = crate ? crateEl(R.F) : fruitEl(R.F); f.classList.add("fr-mini");
    slots[j].appendChild(f); R.hand.push(f); hand.classList.remove("fr-empty");
    hand.classList.toggle("fr-crates", R.hand.every(x => x.classList.contains("fr-crate")));   // 手上全是箱子＝箱子畫大一點；混著零散的就一樣大（排得下 9 顆＋8 箱）
    flyFrom(f, from, 360);
    api.play("pop", rateUp((basketCount(R) % 10) + 1)); R.ev.push({ i: R.i, k: "take", n: k, t: Math.round(now()) });
  }
  function markTens(R, quiet) {                           // 6～8 級：放滿的那盒亮起來、掛「10」牌；被拿走就拿掉。回傳這次有沒有新放滿的
    let made = false;
    frames.forEach((fm, i) => {
      const full = R.lv < 9 && R.cells.slice(i * 10, i * 10 + 10).every(Boolean), was = fm.classList.contains("fr-full");
      fm.classList.toggle("fr-full", full);
      if (full && !was) {
        made = true; R.ev.push({ i: R.i, k: "ten", n: i, t: Math.round(now()) });
        const tag = fm.querySelector(".fr-ten");
        anim(tag, [{ scale: "0.2" }, { scale: "1.5", offset: 0.6 }, { scale: "1" }], { duration: mv(420), easing: "ease-out" });
        if (!quiet) { anim(fm, [{ filter: "brightness(1)" }, { filter: "brightness(1.25)", offset: 0.4 }, { filter: "brightness(1)" }], { duration: mv(520) }); api.play("select"); }
      }
    });
    return made;
  }
  async function buildG1(R, st) {
    const q = R.q, big = isBig(R), add = q.op === "+", ta = Math.floor(q.a / 10), oa = q.a % 10;
    const nA = eqT.querySelector(".fr-na"), nB = eqT.querySelector(".fr-nb");
    await wait(R, st, T.first); if (!live(R, st)) return;
    if (nA) bounce(nA);
    if (big) {                                            // 9～10 級：幾箱（第一盒）＋幾顆零散的（第二盒起）
      for (let k = 0; k < ta; k++) { putItem(R, k, "pop", { crate: true }); await wait(R, st, mv(190)); if (!live(R, st)) return; }
      for (let k = 0; k < oa; k++) { putItem(R, 10 + k, "pop"); await wait(R, st, mv(190)); if (!live(R, st)) return; }
    } else {
      let k = 0;
      if (q.a >= 10) {                                    // 十幾：第一盒整盒直接出現
        for (; k < 10; k++) putItem(R, k, "pop", { quiet: k > 0 });
        markTens(R, true); await wait(R, st, mv(T.place * 2)); if (!live(R, st)) return;
      }
      for (; k < q.a; k++) { putItem(R, k, "pop"); await wait(R, st, mv(210)); if (!live(R, st)) return; }
    }
    await wait(R, st, T.settle); if (!live(R, st)) return;
    if (nB) bounce(nB);
    if (big) { if (!(await (add ? addBig(R, st) : subBig(R, st)))) return; }
    else if (add) {
      for (let j = 0; j < q.b; j++) {
        putItem(R, q.a + j, "drop", { fresh: true });
        const made = markTens(R);
        await wait(R, st, mv(T.drop)); if (!live(R, st)) return;
        if (made && j < q.b - 1) { await wait(R, st, mv(T.ten)); if (!live(R, st)) return; }   // 剛好放滿一盒：停一下（看見「湊成 10、再多幾顆」）
      }
    } else {
      hop(R, bk); await wait(R, st, mv(T.hop)); if (!live(R, st)) return;
      for (let j = 0; j < q.b; j++) { takeItem(R, q.a - 1 - j, j); markTens(R); await wait(R, st, mv(T.take)); if (!live(R, st)) return; }   // 從最後面往前拿（先拿第二盒、不夠再拿第一盒）
      hop(R, null, true); await wait(R, st, mv(T.back)); if (!live(R, st)) return;
    }
    await wait(R, st, T.ready); if (!live(R, st)) return;
    if (R.i === 0 && !SEEN.has(R.lv)) { SEEN.add(R.lv); await showHow(R, st); if (!live(R, st)) return; }   // 這次開機第一次玩這一級：示範一次
    R.phase = "input"; setBtns(R, "on"); R.ev.push({ i: R.i, k: "ready", t: Math.round(now()) });
    const qm = eqT.querySelector(".fr-q"); if (qm) bounce(qm);
    for (const fm of frames) if (fm.classList.contains("fr-full")) {   // 滿盒的「10」牌放大跳一下：可以從 10 接著數
      const tag = fm.querySelector(".fr-ten"); tag.classList.add("fr-ten-big");
      anim(tag, [{ scale: "1" }, { scale: "1.9", offset: 0.45 }, { scale: "1.35", offset: 0.75 }, { scale: "1.5" }], { duration: mv(520), easing: "ease-out" });
    }
    armIdle(R);
  }
  // 9～10 級加法：先滑進 b 的十位數那幾箱，再一顆顆掉進零散的；零散那盒湊滿 10 顆就打包成一箱（10 級進位）
  async function addBig(R, st) {
    const tb = Math.floor(R.q.b / 10), ob = R.q.b % 10;
    for (let j = 0; j < tb; j++) { putItem(R, crates(R).length, "slide", { crate: true, fresh: true }); await wait(R, st, mv(520)); if (!live(R, st)) return false; }
    if (tb && ob) { await wait(R, st, mv(300)); if (!live(R, st)) return false; }
    for (let j = 0; j < ob; j++) {
      putItem(R, 10 + looses(R).length, "drop", { fresh: true });
      await wait(R, st, mv(T.drop)); if (!live(R, st)) return false;
      if (looses(R).length === 10 && !(await pack(R, st))) return false;
    }
    return true;
  }
  // 打包：零散那盒滿 10 顆 → 蓋上蓋子（印 10）→ 整盒縮成一箱飛到箱子那排（箱面小點：原本的顏色＋新來的藍色）
  async function pack(R, st) {
    R.ev.push({ i: R.i, k: "pack", t: Math.round(now()) });
    const lid = el("div", "fr-lid fr-fx"); lid.appendChild(el("b", "noann", "10")); frame2.appendChild(lid);
    anim(lid, [{ transform: "translateY(-130%) scaleY(0.4)", opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: "translateY(4%) scaleY(1.04)", offset: 0.8 }, { transform: "none", opacity: 1 }], { duration: mv(380), easing: "ease-out", fill: "forwards" });
    api.play("select");
    await wait(R, st, mv(T.pack)); if (!live(R, st)) { lid.remove(); return false; }
    const from = rectC(frame2), fresh = R.cells.slice(10, 20).map(f => !!f && f.classList.contains("fr-new"));
    for (let k = 10; k < 20; k++) if (R.cells[k]) { R.cells[k].remove(); R.cells[k] = null; }
    lid.remove();
    const cr = putItem(R, crates(R).length, "none", { crate: true, packed: true, dots: fresh, quiet: true });
    flyFrom(cr, from, T.packFly, "cubic-bezier(.4,0,.3,1)"); api.play("whoosh");
    await wait(R, st, mv(T.packFly)); if (!live(R, st)) return false;
    bounce(cr); api.play("pop", rateUp(10));
    await wait(R, st, mv(260)); return live(R, st);
  }
  // 9～10 級減法：零散不夠拿 → 先拆一箱（10 級退位）→ 拿零散的 → 搬走箱子（跟直式退位的順序一樣）
  async function subBig(R, st) {
    const tb = Math.floor(R.q.b / 10), ob = R.q.b % 10;
    let j = 0;
    hop(R, bk); await wait(R, st, mv(T.hop)); if (!live(R, st)) return false;
    if (ob > looses(R).length && !(await unpack(R, st))) return false;
    for (let k = 0; k < ob; k++) { takeItem(R, 10 + looses(R).length - 1, j++); await wait(R, st, mv(T.take)); if (!live(R, st)) return false; }
    for (let k = 0; k < tb; k++) { takeItem(R, crates(R).length - 1, j++); await wait(R, st, mv(T.take)); if (!live(R, st)) return false; }
    hop(R, null, true); await wait(R, st, mv(T.back)); return live(R, st);
  }
  async function unpack(R, st) {                          // 拆箱：猴子搖頭（不夠拿）→ 最後一箱打開、10 顆一顆顆倒進零散那盒（音一顆比一顆高）
    R.ev.push({ i: R.i, k: "shake", t: Math.round(now()) });
    anim(mkPic, [{ transform: "none" }, { transform: "rotate(-14deg)", offset: 0.2 }, { transform: "rotate(12deg)", offset: 0.45 }, { transform: "rotate(-10deg)", offset: 0.7 }, { transform: "none" }], { duration: mv(T.shake), easing: "ease-in-out" });
    await wait(R, st, mv(T.shake)); if (!live(R, st)) return false;
    const ci = crates(R).length - 1, cr = R.cells[ci]; if (!cr) return true;
    R.ev.push({ i: R.i, k: "unpack", n: ci, t: Math.round(now()) });
    cr.classList.add("fr-opening"); api.play("select");
    anim(cr, [{ transform: "none" }, { transform: "scale(1.25) rotate(-6deg)", offset: 0.5 }, { transform: "scale(1.1)" }], { duration: mv(300), easing: "ease-out", fill: "forwards" });
    await wait(R, st, mv(320)); if (!live(R, st)) return false;
    const from = rectC(cr); cr.remove(); R.cells[ci] = null;
    for (let k = 0; k < 10; k++) {
      const f = putItem(R, 10 + looses(R).length, "none", { rate: rateUp(k + 1) });
      flyFrom(f, from, 360, "cubic-bezier(.3,.7,.35,1)");
      await wait(R, st, mv(T.pour)); if (!live(R, st)) return false;
    }
    await wait(R, st, mv(420)); return live(R, st);
  }
  // 示範怎麼玩（每級這次開機第一題；發呆太久再播一次）。期間 phase 不是 input＝答案鈕、水果都點不動。
  //   教「從 10 接著數」：6～8 級手指先點滿盒的 10 牌（跳出 10）、再點第二盒裡 a 的那幾顆（11、12…）；9～10 級點箱子 10、20、30…，再接著點 a 的零散。
  //   最後停在第一顆新來的（加法）／下一顆（減法）上方、浮一個「？」——不數到答案（不洩答案）。找不到可以接著數的（例：8 級 13－5 剩 8 顆）就照舊從第一顆比到最後一顆。
  //   最後手指在三顆答案鈕上方左右晃一下（不按下去、不停在哪一顆：小孩不會學成「點中間」）。
  function hintPlan(R) {
    const q = R.q, add = q.op === "+", isNew = f => f.classList.contains("fr-new") || f.classList.contains("fr-packed");
    const steps = []; let n = 0, target = null;
    if (isBig(R)) {
      const cr = crates(R), lo = looses(R);
      if (add) {
        for (const f of cr.filter(f => !isNew(f))) steps.push({ at: f, on: f, lit: [f], n: n += 10 });
        for (const f of lo.filter(f => !isNew(f))) steps.push({ at: f, on: f, lit: [f], n: n += 1 });
        target = cr.find(isNew) || lo.find(isNew) || null;
      } else {
        for (const f of lo.length ? cr : cr.slice(0, -1)) steps.push({ at: f, on: f, lit: [f], n: n += 10 });   // 沒有零散的：最後一箱不數（數到就是答案）
        target = lo[0] || cr[cr.length - 1] || null;
      }
    } else {
      const box = R.cells.slice(0, 10), rest = R.cells.slice(10).filter(Boolean);
      if (box.every(Boolean) && (add || rest.length)) {
        steps.push({ at: frame.querySelector(".fr-ten"), on: box[9], lit: box, n: n = 10 });
        if (add) for (const f of rest.filter(f => !isNew(f))) steps.push({ at: f, on: f, lit: [f], n: ++n });
        target = add ? rest.find(isNew) || null : rest[0];
      }
    }
    return { steps, target };
  }
  async function showHow(R, st) {
    R.ev.push({ i: R.i, k: "finger", t: Math.round(now()) });
    const sr = stage.getBoundingClientRect(), fr = basketFruits(R);
    const fg = el("div", "fr-finger fr-fx", "👆"); stage.appendChild(fg);
    const w = fg.offsetWidth || cpx(), hh = fg.offsetHeight || cpx();
    const tr = (x, y) => `translate(${(x - sr.left - w / 2).toFixed(1)}px, ${(y - sr.top).toFixed(1)}px)`;
    const P = e => { const r = e.getBoundingClientRect(); return tr(r.left + r.width / 2, r.top + r.height * 0.55); };
    const plan = hintPlan(R);
    let qb = null;
    const bail = () => { fg.remove(); if (qb) qb.remove(); };
    if (plan.steps.length || plan.target) {
      clearBadges(R);
      let cur = null, k = 0;
      const go = async (to, dur) => {
        anim(fg, cur ? [{ transform: cur, opacity: 1 }, { transform: to, opacity: 1 }] : [{ transform: to, opacity: 0 }, { transform: to, opacity: 1 }], { duration: mv(dur), easing: "ease-in-out", fill: "forwards" });
        cur = to; await wait(R, st, mv(dur)); return live(R, st);
      };
      for (const s of plan.steps) {
        if (!(await go(P(s.at), 300))) { bail(); return; }
        k++; for (const f of s.lit) f.classList.add("fr-lit");
        badge(s.on, s.n); bounce(s.at); api.play("tap", rateUp(((k - 1) % 10) + 1));
        R.ev.push({ i: R.i, k: "hint", n: s.n });
        await wait(R, st, T.hint); if (!live(R, st)) { bail(); return; }
      }
      if (plan.target) {                                  // 停在下一顆上方、浮「？」：接下來是幾？自己數
        if (!(await go(P(plan.target), 320))) { bail(); return; }
        const r = plan.target.getBoundingClientRect();
        qb = el("div", "fr-qbub fr-fx noann", "？"); qb.style.left = (r.left - sr.left + r.width / 2).toFixed(1) + "px"; qb.style.top = (r.top - sr.top).toFixed(1) + "px"; stage.appendChild(qb);
        anim(qb, [{ scale: "0.2", opacity: 0 }, { scale: "1.25", opacity: 1, offset: 0.6 }, { scale: "1", opacity: 1 }], { duration: mv(320), easing: "ease-out" });
        api.play("select"); R.ev.push({ i: R.i, k: "hintQ", n: R.cells.indexOf(plan.target) });
        await wait(R, st, T.hint * 2); if (!live(R, st)) { bail(); return; }
        qb.remove(); qb = null;
      }
      clearBadges(R);
      anim(fg, [{ transform: cur, opacity: 1 }, { transform: cur, opacity: 0 }], { duration: mv(200), fill: "forwards" });
      await wait(R, st, mv(200)); if (!live(R, st)) { bail(); return; }
    } else {
      const a = P(fr[0] || bk), b = P(fr[fr.length - 1] || bk), dur = mv(T.finger * 0.6);
      anim(fg, [{ transform: a, opacity: 0 }, { transform: a, opacity: 1, offset: 0.2 }, { transform: b, opacity: 1, offset: 0.85 }, { transform: b, opacity: 0 }], { duration: dur, easing: "ease-in-out", fill: "forwards" });
      await wait(R, st, dur); if (!live(R, st)) { fg.remove(); return; }
    }
    fg.textContent = "👇";                                 // 指著下面那排答案鈕：停在鈕的上方左右晃
    const b0 = btns[0].getBoundingClientRect(), b2 = btns[2].getBoundingClientRect(), y = b0.top - hh * 1.08, x0 = b0.left + b0.width / 2, x2 = b2.left + b2.width / 2, xm = (x0 + x2) / 2;
    anim(fg, [{ transform: tr(xm, y), opacity: 0 }, { transform: tr(xm, y), opacity: 1, offset: 0.12 }, { transform: tr(x0, y), opacity: 1, offset: 0.36 }, { transform: tr(x2, y), opacity: 1, offset: 0.7 },
      { transform: tr(xm, y), opacity: 1, offset: 0.9 }, { transform: tr(xm, y), opacity: 0 }], { duration: mv(T.wiggle), easing: "ease-in-out", fill: "forwards" });
    await wait(R, st, mv(T.wiggle)); fg.remove();
  }
  // 發呆：可以作答之後 T.idle（約 9 秒）都沒有點任何東西 → 第 1 次自動再示範（手指）；示範完再 T.idle 還是沒點 → 第 2 次自動「一起數」（不算錯）。
  //   每題最多這兩次；作答過就不再播。api.later＝暫停會凍結
  function armIdle(R) {
    if (R.lv < 6 || R.answered || R.idleN >= 2) return;
    const me = ++R.idleTok, i = R.i;
    later(() => { if (run === R && !R.done && R.i === i && R.idleTok === me && !R.answered && R.phase === "input") (R.idleN === 0 ? idleShow : idleCount)(R); }, T.idle);
  }
  function touch(R) { if (R && R.lv >= 6 && !R.answered && R.idleN < 2 && R.phase === "input") armIdle(R); }   // 有點東西：重新算 9 秒
  async function idleShow(R) {
    const st = ++R.step; R.idled = true; R.idleN = 1; R.phase = "demo"; R.ev.push({ i: R.i, k: "idle", t: Math.round(now()) });
    await showHow(R, st); if (!live(R, st)) return;
    R.phase = "input"; armIdle(R);
  }
  async function idleCount(R) {                           // 卡住第二次沒人幫：自動一起數（走答錯示範那套，但不算錯，right 照樣拿得到）
    const st = ++R.step; R.idleN = 2; R.phase = "demo"; R.ev.push({ i: R.i, k: "idle2", t: Math.round(now()) });
    clearBadges(R);
    await speak(R, st, "talk", LINES.count, 500); if (!live(R, st)) return;
    if (!(await demoG1(R, st, basketFruits(R)))) return;
    await wait(R, st, 400); if (!live(R, st)) return;
    clearBadges(R); R.phase = "input";
  }
  async function demoG1(R, st, fr) {                      // 一起數：整盒＝10（一次亮）、一箱一箱 10、20、30…，再接著一顆顆往下數；跳出數字＋音，不念
    let n = 0, idx = 0;
    const step = async (els, addN, on) => {
      n += addN; idx++; for (const f of els) f.classList.add("fr-lit");
      badge(on, n); bounce(on); R.counted = n; api.play("tap", rateUp(((idx - 1) % 10) + 1)); R.ev.push({ i: R.i, k: "count", n });
      await wait(R, st, T.count6); return live(R, st);
    };
    if (!isBig(R) && R.cells.slice(0, 10).every(Boolean)) {
      const grp = R.cells.slice(0, 10); grp.forEach((f, i) => { f.dataset.n = i + 1; });
      const tag = frame.querySelector(".fr-ten"); anim(tag, [{ scale: "1" }, { scale: "1.6", offset: 0.5 }, { scale: "1" }], { duration: mv(420) });
      if (!(await step(grp, 10, grp[9]))) return false;
      fr = fr.filter(f => !grp.includes(f));
    }
    for (const f of fr) if (!(await step([f], +f.dataset.u || 1, f))) return false;
    return true;
  }

  // ---------- 作答 ----------
  function choose(v, b) {
    const R = run; if (!R || R.done) return "nogame";
    if (R.phase !== "input" && R.phase !== "forced") { R.ignored++; return "locked"; }   // 放水果中／回饋／示範：鎖住（連點不算錯）
    if (!b || b.disabled || b.classList.contains("fr-x")) { R.ignored++; return "dead"; }
    if (R.phase === "forced" && v !== R.q.ans) { R.ignored++; return "dead"; }
    stopVoice();                                          // 一按就打斷語音
    R.idled = true; R.answered = true; R.idleTok++;        // 作答過了：這題不再自動示範
    if (v === R.q.ans) { right(R, b); return "right"; }
    wrong(R, b); return "wrong";
  }
  async function right(R, b) {
    const st = ++R.step, q = R.q, first = R.wrongQ === 0, i = R.i; R.phase = "feedback";
    if (first) { R.right++; R.streak++; } else R.streak = 0;
    R.results.push({ op: q.op, a: q.a, b: q.b, c: q.c, first, wrongQ: R.wrongQ });
    b.classList.remove("fr-glow"); b.classList.add("fr-ok"); bounce(b);
    if (R.lv >= 6) flyNum(R, st, b); else setEq(q, true);  // 6 級以上：按的數字飛進算式的 ？、落地一圈星星（不念算式，畫面要有獎勵感）
    setCover(R, false);
    anim(bk, [{ transform: "none" }, { transform: "translateY(-6%) scale(1.03, 0.97)", offset: 0.35 }, { transform: "translateY(0) scale(0.98, 1.02)", offset: 0.7 }, { transform: "none" }], { duration: mv(420), easing: "ease-out" });   // 籃子跳一下
    for (const f of basketFruits(R)) f.classList.add("fr-glow");
    api.play("ok");
    const sp = R.lv >= 6 || (i >= 2 && first) ? wait(R, st, T.show) : speak(R, st, "say", eqText(q), 1200);   // 「三加二等於五」只在每局前 2 題、或這題答錯過才念（阿葉 11-15：每題都念聽膩了）；其他題與 6 級以上只把算式的 ？ 換成答案給他看
    if (first) juiceIn(R, i); else dotEls[i].classList.add("fr-help");
    if (first && R.streak % 3 === 0) flip(R);
    if (first && R.streak % 5 === 0) shower(R);            // 連對 5 題：猴子撒一陣水果花
    if (i === 4) later(() => { if (run === R) half(R); }, mv(950));   // 第 5 題答對：果汁機轉一圈、噴一下（一半了）；等水果飛進去晃完再轉
    await sp; if (!live(R, st)) return;
    await wait(R, st, T.after); if (!live(R, st)) return;
    next(R);
  }
  function juiceIn(R, i) {                                // 一顆水果飛進果汁機（進度點 i 變成那種水果）
    const d = dotEls[i], src = basketFruits(R)[basketCount(R) - 1] || bk;
    const from = rectC(src); d.textContent = ""; const f = fruitEl(R.F); f.classList.add("fr-mini"); d.appendChild(f); d.classList.add("fr-on"); R.juice++;
    flyFrom(f, from, 650, "cubic-bezier(.4,0,.3,1)"); later(() => { if (run === R) { api.play("coin"); anim(jcPic, [{ transform: "none" }, { transform: "rotate(-6deg) scale(1.06)", offset: 0.3 }, { transform: "rotate(5deg)", offset: 0.65 }, { transform: "none" }], { duration: mv(380) }); } }, mv(600));
  }
  // 6 級以上答對：那顆鈕的數字飛進算式的 ？（FLIP：放在 ？ 的位置、從鈕的位置飛過來），落地換成答案＋一圈星星，偶爾念一句稱讚
  function flyNum(R, st, b) {
    const qm = eqT.querySelector(".fr-q"); if (!qm) { setEq(R.q, true); return; }
    const sr = stage.getBoundingClientRect(), br = b.getBoundingClientRect(), qr = qm.getBoundingClientRect();
    const fsQ = parseFloat(getComputedStyle(eqT).fontSize) || cpx(), fsB = parseFloat(getComputedStyle(b).fontSize) || fsQ, k = fsB / fsQ;
    const n = el("div", "fr-flynum fr-fx noann", String(b.dataset.v));
    n.style.left = (qr.left - sr.left + qr.width / 2).toFixed(1) + "px"; n.style.top = (qr.top - sr.top + qr.height / 2).toFixed(1) + "px"; n.style.fontSize = fsQ.toFixed(1) + "px";
    stage.appendChild(n); qm.style.visibility = "hidden";
    const dx = br.left + br.width / 2 - (qr.left + qr.width / 2), dy = br.top + br.height / 2 - (qr.top + qr.height / 2), T0 = "translate(-50%, -50%) ";
    anim(n, [{ transform: T0 + `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${k.toFixed(2)})` },
      { transform: T0 + `translate(${(dx / 2).toFixed(1)}px, ${(dy / 2 - cpx() * 1.2).toFixed(1)}px) scale(${((k + 1) * 0.6).toFixed(2)})`, offset: 0.5 }, { transform: T0 + "scale(1)" }],
      { duration: mv(T.fly), easing: "ease-in-out", fill: "forwards" });
    R.ev.push({ i: R.i, k: "fly", n: +b.dataset.v, t: Math.round(now()) });
    wait(R, st, mv(T.fly)).then(() => {
      n.remove(); if (!live(R, st)) return;
      setEq(R.q, true); const q2 = eqT.querySelector(".fr-q"); if (q2) { burst(R, q2); bounce(q2); }
      api.play("select"); praise(R);
    });
  }
  function burst(R, target) {                             // 一圈星星粒子（css 畫的星形，不用字）
    const sr = stage.getBoundingClientRect(), r = target.getBoundingClientRect(), x = r.left - sr.left + r.width / 2, y = r.top - sr.top + r.height / 2, c = cpx(), N = 8;
    for (let k = 0; k < N; k++) {
      const s = el("span", "fr-star fr-fx"); s.style.left = x.toFixed(1) + "px"; s.style.top = y.toFixed(1) + "px"; stage.appendChild(s);
      const a = (k / N) * Math.PI * 2 + 0.3, d = c * (1.1 + (k % 2) * 0.45);
      anim(s, [{ transform: "translate(-50%, -50%) scale(0.3)", opacity: 1 }, { transform: `translate(calc(-50% + ${(Math.cos(a) * d * 0.7).toFixed(1)}px), calc(-50% + ${(Math.sin(a) * d * 0.7).toFixed(1)}px)) scale(1.1) rotate(60deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${(Math.cos(a) * d).toFixed(1)}px), calc(-50% + ${(Math.sin(a) * d).toFixed(1)}px)) scale(0.5) rotate(120deg)`, opacity: 0 }], { duration: mv(700), easing: "ease-out", fill: "forwards" });
    }
    R.ev.push({ i: R.i, k: "stars", n: N });
    later(() => { for (const s of stage.querySelectorAll(".fr-star")) s.remove(); }, mv(750));
  }
  function praise(R) {                                    // 每 2～3 題答對念一句稱讚（只用 PRAISE；emit 的 6 級守門照樣把關）
    if (--R.praiseLeft > 0) return;
    R.praiseLeft = 2 + Math.floor(R.rnd() * 2);
    emit("talk", PRAISE[Math.floor(R.rnd() * PRAISE.length)]);
  }
  function shower(R) {                                    // 連對 5：猴子撒一陣水果花（五種水果往上噴再落下、淡出）
    R.showers++; R.ev.push({ i: R.i, k: "shower" }); api.play("ev_sparkle");
    const sr = stage.getBoundingClientRect(), m = rectC(mkPic), c = cpx(), x = m.x - sr.left, y = m.y - sr.top;
    anim(mkPic, [{ transform: "none" }, { transform: "translateY(-18%) scale(1.08)", offset: 0.3 }, { transform: "none" }], { duration: mv(500), easing: "ease-out" });
    for (let k = 0; k < 12; k++) {
      const f = fruitEl(FRUITS[k % FRUITS.length]); f.classList.add("fr-shower", "fr-fx"); f.style.left = x.toFixed(1) + "px"; f.style.top = y.toFixed(1) + "px"; stage.appendChild(f);
      const a = -Math.PI / 2 + (k / 11 - 0.5) * 2.4, d = c * (2 + (k % 3) * 0.7), ex = Math.cos(a) * d, ey = Math.sin(a) * d;
      anim(f, [{ transform: "translate(-50%, -50%) scale(0.3)", opacity: 0 }, { transform: `translate(calc(-50% + ${ex.toFixed(1)}px), calc(-50% + ${ey.toFixed(1)}px)) scale(1)`, opacity: 1, offset: 0.4 },
        { transform: `translate(calc(-50% + ${(ex * 1.3).toFixed(1)}px), calc(-50% + ${(c * 1.6).toFixed(1)}px)) scale(0.8) rotate(${k % 2 ? 160 : -160}deg)`, opacity: 0 }], { duration: mv(1300), easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" });
    }
    later(() => { for (const f of stage.querySelectorAll(".fr-shower")) f.remove(); }, mv(1400));
  }
  function half(R) {                                      // 第 5 題答對＝一半了：果汁機轉一圈、從上面噴出幾滴果汁
    R.ev.push({ i: R.i, k: "half" }); api.play("whoosh");
    anim(jcPic, [{ transform: "none" }, { transform: "rotate(180deg) scale(1.1)", offset: 0.5 }, { transform: "rotate(360deg)" }], { duration: mv(700), easing: "ease-in-out" });
    const sr = stage.getBoundingClientRect(), r = jcPic.getBoundingClientRect(), c = cpx(), x = r.left - sr.left + r.width / 2, y = r.top - sr.top + r.height * 0.15;
    for (let k = 0; k < 7; k++) {
      const d = el("span", "fr-drop fr-fx"); d.style.left = x.toFixed(1) + "px"; d.style.top = y.toFixed(1) + "px"; d.style.setProperty("--dc", DOT[R.F ? R.F.id : "apple"] || "#e03131"); stage.appendChild(d);
      const dx = (k - 3) * c * 0.35, up = -c * (1.1 + (k % 3) * 0.3);
      anim(d, [{ transform: "translate(-50%, -50%) scale(0.4)", opacity: 0 }, { transform: `translate(calc(-50% + ${(dx * 0.6).toFixed(1)}px), calc(-50% + ${up.toFixed(1)}px)) scale(1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${(c * 0.5).toFixed(1)}px)) scale(0.7)`, opacity: 0 }], { duration: mv(900), delay: mv(300), easing: "ease-out", fill: "both" });
    }
    later(() => { for (const d of stage.querySelectorAll(".fr-drop")) d.remove(); }, mv(1300));
  }
  async function wrong(R, b) {
    const st = ++R.step; R.wrong++; R.wrongQ++; R.streak = 0;
    b.classList.add("fr-x"); b.disabled = true; shake(b); api.play("ng");
    R.ev.push({ i: R.i, k: "wrong", v: +b.dataset.v, n: R.wrongQ });
    if (R.wrongQ === 1) {                                 // 第 1 次：一起數數看（籃子裡的水果一顆顆亮起來）
      R.phase = "demo"; setCover(R, false); clearBadges(R);
      await speak(R, st, "talk", LINES.count, 500); if (!live(R, st)) return;
      const fr = basketFruits(R);
      if (R.lv >= 6) { if (!(await demoG1(R, st, fr))) return; }   // 一年級：整盒＝10、一箱＝10，接著往下數（跳出數字＋音，不念）
      else {
        if (!fr.length) { await speak(R, st, "say", LINES.none, 900); if (!live(R, st)) return; }
        for (let k = 0; k < fr.length; k++) {
          fr[k].classList.add("fr-lit"); badge(fr[k], k + 1); bounce(fr[k]); R.counted = k + 1;
          await speak(R, st, "say", countLine(k + 1), T.count); if (!live(R, st)) return;
        }
      }
      R.ev.push({ i: R.i, k: "demo", n: R.lv >= 6 ? valueOf(R) : fr.length });
      await wait(R, st, 400); if (!live(R, st)) return;
      if (R.lv >= 6) clearBadges(R);                      // 6 級以上：跳出的數字收掉（最後一顆上的數字就是答案；10 牌留著）
      else for (const f of fr) f.classList.remove("fr-lit");
      R.phase = "input";
    } else {                                              // 第 2 次：只剩正確那顆發亮，要自己點了才過
      R.phase = "feedback";
      for (const x of btns) { if (+x.dataset.v === R.q.ans) x.classList.add("fr-glow"); else { x.classList.add("fr-x"); x.disabled = true; } }
      emit("talk", LINES.glow);
      await wait(R, st, T.lock); if (!live(R, st)) return;
      R.phase = "forced";
    }
  }
  async function next(R) {
    const st = ++R.step; R.phase = "next";
    dotEls[R.i].classList.remove("fr-cur");
    for (const f of [...basketFruits(R), ...R.hand]) anim(f, [{ opacity: 1 }, { opacity: 0, transform: "scale(0.6)" }], { duration: mv(300), fill: "forwards" });
    await wait(R, st, T.clear); if (!live(R, st)) return;
    R.i++;
    if (R.i >= R.round.length) { finish(R); return; }
    question(R);
  }
  // 結算果汁放哪：算式卡、答案鈕、（空的）籃子都收掉了 → 放在籃子那一格（橫式：算式卡頂～答案鈕底、猴子和果汁機中間；
  // 直式：猴子＋果汁機那排下面～畫面底），放不下就整杯縮小（k），不壓到猴子、果汁機、不出畫面。位置用版面上的位置算（offset*：不受猴子跳的動畫影響）
  function placeJuice(box) {
    const lay = e => ({ l: e.offsetLeft, t: e.offsetTop, r: e.offsetLeft + e.offsetWidth, b: e.offsetTop + e.offsetHeight });
    const W = stage.clientWidth, H = stage.clientHeight, m = Math.max(8, cpx() * 0.15);
    const M = lay(mk), J = lay(jc), E = lay(eq), A = lay(ans), B = lay(bkCol);
    const tall = stage.classList.contains("fr-tall"), w = box.offsetWidth || 1, h = box.offsetHeight || 1;
    const x0 = tall ? m : M.r + m, x1 = tall ? W - m : J.l - m;
    const y0 = Math.max(m, tall ? Math.max(M.b, J.b) + m : E.t);
    let y1 = Math.min(H - m, Math.max(A.b, B.b));
    if (y1 - y0 < h) y1 = Math.min(H - m, y0 + h);           // 不夠高：往下多用一點空白（下面沒東西了）
    const k = Math.min(1, (x1 - x0) / w, (y1 - y0) / h);
    box.style.left = ((x0 + x1) / 2).toFixed(1) + "px"; box.style.top = ((y0 + y1) / 2).toFixed(1) + "px";
    box.style.transform = `translate(-50%, -50%) scale(${k.toFixed(3)})`;
    return k;
  }
  async function finish(R) {                              // 結算：猴子跳到果汁機、打出一大杯果汁（算式卡、答案鈕、空籃子收掉）
    const st = ++R.step; R.phase = "end"; clearBoard(R); setCover(R, false);
    btns.forEach(b => { b.disabled = true; b.classList.add("fr-wait"); });
    stage.classList.add("fr-end");
    hop(R, jc); anim(jcPic, [{ transform: "none" }, { transform: "rotate(-8deg)" }, { transform: "rotate(8deg)" }, { transform: "rotate(-8deg)" }, { transform: "rotate(8deg)" }, { transform: "none" }], { duration: mv(900) });
    await wait(R, st, T.endHop); if (!live(R, st)) return;
    api.play("whoosh");
    await wait(R, st, T.endJuice - T.endHop); if (!live(R, st)) return;
    const box = el("div", "fr-juice fr-fx"), cup = pic(PIC.juice, "fr-juice-pic"), row = el("div", "fr-juice-row");
    for (const d of dotEls) if (d.classList.contains("fr-on")) row.appendChild(d.firstChild.cloneNode(true));
    row.style.setProperty("--n", String(Math.max(1, Math.min(5, row.children.length))));   // 跟籃子一樣一排 5 顆
    box.style.setProperty("--s", (0.75 + 0.025 * R.right).toFixed(3)); box.append(cup, row); stage.appendChild(box);
    const k = placeJuice(box), sc = f => `translate(-50%, -50%) scale(${(k * f).toFixed(3)})`;
    anim(box, [{ transform: sc(0.2), opacity: 0 }, { transform: sc(1.1), opacity: 1, offset: 0.7 }, { transform: sc(1), opacity: 1 }], { duration: mv(450), easing: "ease-out" });
    api.play("win"); emit("talk", LINES.juice);
    hop(R, null, true);
    await wait(R, st, T.endWin); if (!live(R, st)) return;
    R.done = true; R.phase = "done";
    const r = { lv: R.lv, stars: starsOf(R.right, R.round.length), right: R.right, wrong: R.wrong, total: R.round.length }; R.won = r;
    try { api.onWin(r); } catch (e) { console.warn("[fruit]", e); }
  }

  // ---------- 數數幫手、偷看、再念一次 ----------
  function tapFruitEl(f) {
    const R = run; if (!R || (R.phase !== "input" && R.phase !== "forced")) return 0;
    if (!f.isConnected || !R.cells.includes(f)) return 0;           // 只數籃子裡的（猴子手上的不算）
    if (R.covered && !R.peeking && !f.classList.contains("fr-top")) return 0;   // 蓋著布的看不到
    let n = +f.dataset.n || 0, grp = null;
    if (!n) {
      grp = groupOf(R, f);
      if (grp) {                                          // 6～8 級：點滿盒裡任何一顆（或 10 牌）＝整盒一起亮、標 10，之後接著 11、12…
        n = (R.counted += 10); for (const x of grp) { x.dataset.n = n; x.classList.add("fr-lit"); } badge(grp[9], n);
        const fm = frames[R.cells.indexOf(grp[0]) < 10 ? 0 : 1]; anim(fm, [{ filter: "brightness(1)" }, { filter: "brightness(1.2)", offset: 0.4 }, { filter: "brightness(1)" }], { duration: mv(420) });
        const tag = fm.querySelector(".fr-ten"); anim(tag, [{ scale: "1.5" }, { scale: "2", offset: 0.5 }, { scale: "1.5" }], { duration: mv(380), easing: "ease-out" });
      } else { n = (R.counted += +f.dataset.u || 1); badge(f, n); }   // 一箱算 10（9～10 級）
    }
    R.taps++;
    bounce(f); api.play("tap", rateUp(R.lv >= 6 ? ((R.taps - 1) % 10) + 1 : n)); emit("say", countLine(n)); R.ev.push({ i: R.i, k: "tap", n, g: grp ? 10 : 0 }); touch(R);   // 6 級以上：音照點的順序一次比一次高（點箱子＝加 10 也升一階）；只有 ≤ 10 的數會念（emit 守門）；點水果＝有在動，發呆計時重來
    return n;
  }
  function groupOf(R, f) {                                // 6～8 級：f 所在的那盒放滿 10 顆、而且還沒數過 → 回傳整盒
    if (R.lv < 6 || isBig(R)) return null;
    const k = R.cells.indexOf(f); if (k < 0) return null;
    const s = k < 10 ? 0 : 10, g = R.cells.slice(s, s + 10);
    return g.every(Boolean) && !g.some(x => +x.dataset.n) ? g : null;
  }
  function tapTen(i) {                                    // 點滿盒的 10 牌＝點那盒（整盒數 10）
    const R = run; if (!R || i < 0 || !frames[i] || !frames[i].classList.contains("fr-full")) return 0;
    const f = R.cells[i * 10]; return f ? tapFruitEl(f) : 0;
  }
  function peek() {
    const R = run; if (!R || R.done || !R.covered) return false;
    R.peeks++; R.peeking = true; cloth.classList.add("fr-peeking"); api.play("select"); R.ev.push({ i: R.i, k: "peek", t: Math.round(now()) });
    const me = ++R.peekTok;
    later(() => { if (run === R && R.peekTok === me && R.covered) { R.peeking = false; cloth.classList.remove("fr-peeking"); } }, T.peek);   // 每次掀開 1.5 秒
    return true;
  }
  async function sayCurrent() {                           // 💬／🔊：再念一次題目（念完整句）
    const R = run; if (!R || R.done || (R.phase !== "input" && R.phase !== "forced")) return false;
    if (R.lv >= 6) { bounce(eqT); for (const f of [...basketFruits(R).filter(x => x.classList.contains("fr-new")), ...R.hand]) bounce(f); return true; }   // 6 級以上不念：新來的／被拿走的跳一下
    const st = R.step; stopVoice();
    await speak(R, st, "say", openLine(R.q.a, R.F)); if (!live(R, st)) return true;
    emit("say", actLine(R.q, true)); return true;
  }

  // ---------- 測試掛鉤 ----------
  const glowV = () => { const b = btns.find(x => x.classList.contains("fr-glow")); return b ? +b.dataset.v : null; };
  function state() {
    const R = run; if (!R) return null;
    return { lv: R.lv, i: R.i, n: R.round.length, q: R.q && { op: R.q.op, a: R.q.a, b: R.q.b, c: R.q.c, ans: R.q.ans, choices: R.q.choices.slice() }, fruit: R.F && R.F.id,
      phase: R.phase, full: R.full, value: valueOf(R), boxes: R.cells.filter(f => f && f.dataset.u === "10").length, loose: R.cells.filter(f => f && f.dataset.u !== "10").length,
      tens: frames.map(f => f.classList.contains("fr-full")), tenBig: frames.map(f => f.querySelector(".fr-ten").classList.contains("fr-ten-big")), idled: R.idled, news: R.cells.filter(f => f && f.classList.contains("fr-new")).length, row: stage.classList.contains("fr-row"), basket: basketCount(R), hand: R.hand.length, cells: R.cells.map(Boolean), covered: R.covered, peeking: R.peeking, peeks: R.peeks,
      wrongQ: R.wrongQ, right: R.right, wrong: R.wrong, streak: R.streak, flips: R.flips, juice: R.juice, ignored: R.ignored, done: R.done, won: R.won,
      enabled: btns.filter(b => !b.disabled && !b.classList.contains("fr-x") && (R.phase === "input" || (R.phase === "forced" && +b.dataset.v === R.q.ans))).map(b => +b.dataset.v),
      grey: btns.filter(b => b.classList.contains("fr-x")).map(b => +b.dataset.v), glow: glowV(),
      badges: R.cells.filter(Boolean).map(f => +f.dataset.n || 0), lit: R.cells.filter(Boolean).filter(f => f.classList.contains("fr-lit")).length, results: R.results.slice(),
      nums: [...stage.querySelectorAll(".fr-cell .fr-num")].map(x => +x.textContent), packed: R.cells.filter(f => f && f.classList.contains("fr-packed")).length, idleN: R.idleN, showers: R.showers,
      layout: stage.classList.contains("fr-row") ? "row" : stage.classList.contains("fr-mix") ? "mix" : "col" };
  }
  const debug = {
    answer: v => { const b = btns.find(x => +x.dataset.v === v); return b ? choose(v, b) : "nobtn"; },
    answerWrong: () => { const R = run; if (!R) return "nogame"; const b = btns.find(x => +x.dataset.v !== R.q.ans && !x.classList.contains("fr-x")); return b ? choose(+b.dataset.v, b) : "nobtn"; },
    tapFruit: i => { const R = run; const f = R && basketFruits(R)[i]; return f ? tapFruitEl(f) : 0; },
    tapHand: i => { const R = run; const f = R && R.hand[i]; return f ? tapFruitEl(f) : 0; },
    tapTen,                                               // 點第 i 盒的 10 牌（6～8 級）
    peek, skip: () => { const R = run; if (!R) return false; R.fast = R.step; for (const d of [...R.pend]) d(); return true; },
    play: (lv, list) => { stop(); lv = Math.min(LV_MAX, Math.max(1, lv | 0 || 1)); starts++; const rnd = rndOf(); begin(lv, list ? normRound(list, lv) : makeRound("fruit", lv, N_DEFAULT, rnd), rnd); return true; },
    round: () => (run ? run.round.map(q => ({ op: q.op, a: q.a, b: q.b, c: q.c, ans: q.ans, choices: q.choices.slice() })) : null),
    events: () => (run ? run.ev.slice() : []),
    tune: o => Object.assign(T, o || {}),                 // 測試調時間（例：{ idle: 1500 }）；回傳目前全部的時間常數
    layout: () => ({ c: cpx(), tall: stage.classList.contains("fr-tall") }),
  };
  const api_ = { start, stop, sayCurrent, relayout: layout, state, debug };
  window.__zyFruit = { state, ...debug, game: api_ };
  return api_;
}
