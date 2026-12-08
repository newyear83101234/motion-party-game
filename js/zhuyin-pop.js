// ===================== 注音小島：🫧 射泡泡算算看（v13 數學島；docs/zhuyin-math-plan.md §8.2、§9）=====================
// 一局 10 題（出題一律 js/zhuyin-math-core.js makeRound("pop", lv)）。給 4～8 歲小孩在 iPad／手機用手指玩，整局不會輸。
// 12-08 v13「一題三串、救小動物」（阿葉：再整個重新優化；櫻木＋寧次審查）：
//   每一題上面只掛三串泡泡＝這題的三個選項（q.choices），每串 3～5 顆、同數字連在一起、三串三種顏色。小孩不用在數字牆裡找，力氣花在算。
//   下面發射台寫算式「36 + 57 = ?」（大字、橘框），旁邊一隻海豚；右邊（直放在上面）10 隻包在泡泡裡的小動物＝進度，答對一題救一隻。
// 操作：直接點一串泡泡＝自動瞄準、發射；也可以在場地上拖曳瞄準（瞄準線、撞牆反彈）再按 🚀 或點算式牌發射。
// 規則：飛出去第一下碰到的那一串就是「答案」：
//   射中答案串 → 整串連環破（音一顆比一顆高）、另外兩串飄走、救出一隻小動物；算式牌補上答案；1～5 級 10 以內的題目念整句（一加二等於三，已有錄音）。
//   射到別串 → 泡泡彈回來，那一串變灰縮小（淘汰，之後再打到它只彈回、不算錯）＝答錯。
//     第 1 次錯：播「教學畫面」再讓小孩射（不直接給答案）：
//       算式牌上有小圓點的（1～3 級）＝一顆一顆數給他看；20 以內＝兩個十格框（湊十／拆十）；二位數＝拆成十位、個位兩行（30 + 50 = 80、6 + 7 = 13、80 + 13）。
//     第 2 次錯：只剩答案串發亮、金色瞄準線指過去，小孩要自己射中才過。只有第一次就射中算 right。
//   什麼都沒碰到（從空隙飛到天花板）→ 彈回來、不算錯。按 🚀 時瞄準線離答案串「打得到的角度」4° 以內＝吸過去。
// 連對 3 題：發射台冒彩色星星＋「太厲害了！」。結算：救到的小動物排一排＋星星，api.onWin({ lv, stars, right, wrong, total })。
// 語音：只念已錄好的（ALLOWED ＋ 10 以內的整句算式）；6 級以上只有稱讚／打氣那五句。題目不念（看算式）。
//   每一級「這次開機第一次玩」的第一題：手指示範一次「點一串泡泡」（指到答案那串）。
// 畫面上沒有中文字（數字、+ − = ? ★ 和 emoji 而已）；aria-label 不顯示。圖片只用 CSS／emoji。
//
// 介面（主程式照這個接，同 js/zhuyin-fruit.js）：createPopGame(root, api) → { start(lv, opts), stop(), sayCurrent(), relayout(), state(), debug }
//   api：say(text, onEnd) talk(text, onEnd) stopVoice() play(name, rate) later(fn, ms)（所有計時器都用它，暫停會凍結）paused() onWin(r)；可選 seed（測試固定亂數）
//   左上 110px 留給主程式的 🏠🎵：橫放時場地兩側至少留 120px、直放時上面留 17vmin。
// 測試掛鉤：window.__zyPop（state／answer／shootAt／shootWrong／tap／aim／fire／skip／play／round／events／tune／layout，見檔尾）。

import { makeRound, starsOf, eqText, N_DEFAULT, LV_MAX, VOICE_LV_MAX } from "./zhuyin-math-core.js?v=3";

// ---------- 只准念的句子（都已錄好；整句算式另外用 eqOK() 判斷） ----------
export const LINES = { good: "好棒！", wow: "哇！", great: "太厲害了！", cheer: "一起加油！", cheer2: "加油！加油！", count: "我們一起數數看" };
const NUMS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
export const ALLOWED = new Set([...Object.values(LINES), ...NUMS]);
export function voiceLines() { return { say: [...NUMS], talk: Object.values(LINES) }; }
// 整句算式有錄音的範圍：兩個數字都是 1～10、答案 0～10（voice/gemini_d/manifest.json 的「X加Y等於Z」「X減Y等於Z」105 句）
export const eqOK = (q, lv) => lv <= VOICE_LV_MAX && q.a >= 1 && q.a <= 10 && q.b >= 1 && q.b <= 10 && q.c >= 0 && q.c <= 10;

// ---------- 幾何（泡泡半徑＝1 單位、場地寬 16、偶數列 8 格、奇數列 7 格往右移半格、列距 √3） ----------
const NONE = -1;
const MAXR = 3;                          // 三串只用最上面 3 排
const RH = Math.sqrt(3);
const COLL = 1.7;                        // 飛行碰撞距離
const HINT_Y = 1 + 2 * RH + 1 + 2.05;    // 教學畫面（泡泡跟發射台中間那一塊）的中心
const ZONE_Y = 1 + 2 * RH + 1 + 4.0;     // 發射區（沙灘色）從這裡開始
const SHOOT_X = 8, SHOOT_Y = ZONE_Y + 2.15;
const FIELD_W = 16, FIELD_H = SHOOT_Y + 2.0;
const PILL_W = 11.4, PILL_H = 3.1;       // 發射台的算式牌
const A_MIN = 10 * Math.PI / 180, A_MAX = Math.PI - A_MIN;
const SPEED = 34;                        // 飛行速度（單位／秒）
const STEP = 0.5 * Math.PI / 180;        // 掃角度：0.5° 一步
const CNT_LV = 3;                        // 1～3 級算式下面有小圓點
const SNAP = 4 * Math.PI / 180;          // 瞄準線離答案串「打得到的角度」4° 以內＝吸過去（小孩手指瞄不了那麼準）
const MIN_RUN = 3;                       // 射得到＝至少連續 3 個角度（1.5°）都打得中

const rowLen = r => (r & 1 ? 7 : 8);
const cellX = (r, c) => 1 + 2 * c + (r & 1);
const cellY = r => 1 + r * RH;
const key = (r, c) => r * 8 + c;
function nbrs(r, c) {
  const o = r & 1, out = [];
  const add = (a, b) => { if (a >= 0 && a < MAXR && b >= 0 && b < rowLen(a)) out.push([a, b]); };
  add(r, c - 1); add(r, c + 1);
  add(r - 1, c - 1 + o); add(r - 1, c + o);
  add(r + 1, c - 1 + o); add(r + 1, c + o);
  return out;
}
const emptyGrid = () => Array.from({ length: MAXR }, (_, r) => new Array(rowLen(r)).fill(NONE));
function each(g, fn) { for (let r = 0; r < MAXR; r++) for (let c = 0; c < g[r].length; c++) if (g[r][c] !== NONE) fn(r, c, g[r][c]); }
function countOf(g) { let n = 0; each(g, () => n++); return n; }
function flood(g, starts, ok) {          // BFS，回傳順序＝離起點由近到遠（破泡泡的漣漪順序）
  const seen = new Set(), out = [], q = [];
  for (const [r, c] of starts) if (ok(r, c) && !seen.has(key(r, c))) { seen.add(key(r, c)); q.push([r, c]); }
  while (q.length) {
    const [r, c] = q.shift(); out.push([r, c]);
    for (const [a, b] of nbrs(r, c)) if (!seen.has(key(a, b)) && ok(a, b)) { seen.add(key(a, b)); q.push([a, b]); }
  }
  return out;
}
// 從發射口沿角度 ang 飛：撞牆反彈、碰到泡泡或天花板就停。回傳第一下碰到哪一顆（hit＝[r,c]／null＝直接到天花板）、反彈幾次
export function trace(g, ang) {
  let x = SHOOT_X, y = SHOOT_Y, dx = Math.cos(ang), dy = -Math.sin(ang), bounces = 0, hit = null;
  const occ = []; each(g, (r, c) => occ.push([cellX(r, c), cellY(r), r, c]));
  const pts = [[x, y]], ceil = 1;
  for (let seg = 0; seg < 40; seg++) {
    const tW = dx > 1e-9 ? (FIELD_W - 1 - x) / dx : dx < -1e-9 ? (1 - x) / dx : Infinity;
    const tC = dy < -1e-9 ? (ceil - y) / dy : Infinity;
    let tH = Infinity, hc = null;
    for (const [bx, by, r, c] of occ) {
      const px = x - bx, py = y - by, b = px * dx + py * dy;
      if (b > 0) continue;
      const disc = b * b - (px * px + py * py - COLL * COLL);
      if (disc < 0) continue;
      const t = Math.max(0, -b - Math.sqrt(disc));
      if (t < tH) { tH = t; hc = [r, c]; }
    }
    if (tH <= tW || tC <= tW) { const t = Math.min(tH, tC); x += dx * t; y += dy * t; pts.push([x, y]); if (tH <= tC) hit = hc; break; }
    x += dx * tW; y += dy * tW; pts.push([x, y]); dx = -dx; bounces++;
  }
  return { pts, x, y, hit, bounces };
}
// 掃角度：每一顆「射得到」的泡泡（直線或撞牆一次）→ 打得中它的最長一段角度、正中間的角度、要不要反彈
export function reachMap(g) {
  const per = new Map(), n = Math.round((A_MAX - A_MIN) / STEP);
  for (let i = 0; i <= n; i++) {
    const a = A_MIN + i * STEP, t = trace(g, a);
    if (!t.hit || t.bounces > 1) continue;
    const k = key(...t.hit); let e = per.get(k);
    if (!e) { e = { cell: t.hit, v: g[t.hit[0]][t.hit[1]], idx: [], b: [] }; per.set(k, e); }
    e.idx.push(i); e.b.push(t.bounces);
  }
  const out = [];
  for (const e of per.values()) {                       // 最長的連續一段（同一個反彈次數）
    let best = null, s = 0;
    for (let j = 1; j <= e.idx.length; j++) {
      if (j < e.idx.length && e.idx[j] === e.idx[j - 1] + 1 && e.b[j] === e.b[j - 1]) continue;
      const len = j - s; if (!best || len > best.len || (len === best.len && e.b[s] < best.bounces)) best = { len, mid: (e.idx[s] + e.idx[j - 1]) / 2, bounces: e.b[s] };
      s = j;
    }
    out.push({ cell: e.cell, v: e.v, run: best.len, bounces: best.bounces, angle: A_MIN + best.mid * STEP });
  }
  return out;
}
// 挑最好打的那一顆：不用反彈的優先，再來角度範圍大的
const better = (a, b) => (a.bounces !== b.bounces ? a.bounces < b.bounces : a.run > b.run);
function bestOf(list) { let b = null; for (const e of list) if (!b || better(e, b)) b = e; return b; }

// 三串的形狀：左、中、右各一串，彼此不相連。base＝一定有的 3 顆；opt＝可能多出來的（row1 多一顆、row2 多一顆）
const SLOTS = [
  { base: [[0, 0], [0, 1], [1, 0]], side: [1, 1], low: [[2, 0], [2, 1]] },
  { base: [[0, 3], [0, 4], [1, 3]], side: null, low: [[2, 3], [2, 4]] },
  { base: [[0, 6], [0, 7], [1, 6]], side: [1, 5], low: [[2, 6], [2, 7]] },
];
// 三串三種顏色（每組三色對比大）：對應 css 的 pp-c0～pp-c8
const TRIADS = [[0, 1, 2], [3, 4, 5], [6, 2, 8], [1, 5, 3], [0, 7, 2], [4, 8, 2], [6, 3, 5]];
const ANIMALS = ["🐶", "🐱", "🐰", "🐻", "🐼", "🐨", "🦊", "🐸", "🐧", "🐥"];

// 教學畫面的內容（純資料，測試也會用）：
//   { kind: "count" }＝數算式牌上的小圓點
//   { kind: "frames", f1, f2, move, take1, take2, cap }＝兩個十格框（f1／f2＝一開始各幾顆；f2a＝第二框裡屬於 a 的幾顆；move＝從第二框搬幾顆補滿第一框；take＝各拿走幾顆；cap＝最後一行）
//   { kind: "lines", lines: [...], last }＝拆成十位、個位幾行；last＝最後留下來的簡單算式（不含答案）
export function hintOf(q, hasDots) {
  const { a, b, op, c } = q;
  if (hasDots) return { kind: "count" };
  if (a <= 20 && b <= 10 && c >= 0 && c <= 20 && a >= 1 && b >= 1) {
    if (op === "+") {
      if (a > 10) return { kind: "frames", op, f1: 10, f2: a - 10 + b, f2a: a - 10, move: 0, take1: 0, take2: 0, cap: `10 + ${a - 10 + b}` };
      const move = a + b > 10 ? 10 - a : 0;
      return { kind: "frames", op, f1: a, f2: b, f2a: 0, move, take1: 0, take2: 0, cap: a + b > 10 ? `10 + ${b - move}` : "" };
    }
    if (a > 10) {
      const take2 = Math.min(b, a - 10), take1 = b - take2;
      return { kind: "frames", op, f1: 10, f2: a - 10, f2a: a - 10, move: 0, take1, take2, cap: take1 ? `10 − ${take1}` : (a - 10 - b > 0 ? `10 + ${a - 10 - b}` : "") };
    }
    return { kind: "frames", op, f1: a, f2: 0, f2a: 0, move: 0, take1: b, take2: 0, cap: "" };
  }
  const ta = a - (a % 10), oa = a % 10, tb = b - (b % 10), ob = b % 10;
  if (op === "+") {
    if (oa === 0 && ob === 0) return { kind: "lines", lines: [`${ta / 10} + ${tb / 10} = ${(ta + tb) / 10}`], last: `${ta} + ${tb}` };
    if (tb === 0) return { kind: "lines", lines: [`${oa} + ${ob} = ${oa + ob}`], last: `${ta} + ${oa + ob}` };
    return { kind: "lines", lines: [`${ta} + ${tb} = ${ta + tb}`, `${oa} + ${ob} = ${oa + ob}`], last: `${ta + tb} + ${oa + ob}` };
  }
  if (oa === 0 && ob === 0) return { kind: "lines", lines: [`${ta / 10} − ${tb / 10} = ${(ta - tb) / 10}`], last: `${ta} − ${tb}` };
  if (oa >= ob) {
    if (tb === 0) return { kind: "lines", lines: [`${oa} − ${ob} = ${oa - ob}`], last: `${ta} + ${oa - ob}` };
    return { kind: "lines", lines: [`${ta} − ${tb} = ${ta - tb}`, `${oa} − ${ob} = ${oa - ob}`], last: `${ta - tb} + ${oa - ob}` };
  }
  // 退位：先把 a 拆成「少一個十」和「十幾」
  const lines = [`${a} → ${ta - 10} + ${oa + 10}`];
  if (tb) lines.push(`${ta - 10} − ${tb} = ${ta - 10 - tb}`);
  lines.push(`${oa + 10} − ${ob} = ${oa + 10 - ob}`);
  return { kind: "lines", lines, tones: tb ? ["s", "t", "o"] : ["s", "o"], last: `${ta - 10 - tb} + ${oa + 10 - ob}` };
}

const mulberry = s => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const digitsOf = v => (v >= 100 ? 3 : v >= 10 ? 2 : 1);
const SEEN = new Set();                                  // 這次開機已經做過手指示範的等級
// 時間（毫秒；動畫的部分 prefers-reduced-motion 時縮短）
const T = { first: 420, ready: 150, popStep: 85, after: 650, afterSay: 1500, cnt: 400, frame: 170, line: 750, hintEnd: 1200, forced: 500, finger: 520, endWin: 2600, back: 1.35 };

export function createPopGame(root, api) {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const anim = (e, kf, o) => { try { return e.animate(kf, o); } catch (er) { return null; } };
  const RM = (() => { try { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } })();
  const mv = ms => Math.round(RM ? ms * 0.45 : ms);
  const now = () => performance.now();
  const play = (n, r = 1) => { try { api.play(n, r); } catch (e) { /* 音效失敗不影響遊戲 */ } };
  const later = (fn, ms) => api.later(fn, ms);
  const paused = () => { try { return !!(api.paused && api.paused()); } catch (e) { return false; } };

  let run = null, starts = 0, raf = 0, fly = null;

  // ---------- 畫面（建一次；stop 只清內容） ----------
  root.innerHTML = "";
  const wrap = el("div", "pp-wrap noselect");
  const field = el("div", "pp-field");
  const zone = el("div", "pp-zone"); zone.style.setProperty("--y", ZONE_Y);
  const SVGNS = "http://www.w3.org/2000/svg";
  const aimSvg = document.createElementNS(SVGNS, "svg"); aimSvg.setAttribute("class", "pp-aim"); aimSvg.setAttribute("viewBox", `0 0 ${FIELD_W} ${FIELD_H}`); aimSvg.setAttribute("preserveAspectRatio", "none");
  const layer = el("div", "pp-layer");
  const ring = el("div", "pp-ring");
  const hint = el("div", "pp-hint pp-hide noann"); hint.style.setProperty("--x", SHOOT_X); hint.style.setProperty("--y", HINT_Y);
  const pill = el("div", "pp-pill noann"); pill.setAttribute("role", "button"); pill.setAttribute("aria-label", "發射");
  pill.style.setProperty("--x", SHOOT_X); pill.style.setProperty("--y", SHOOT_Y);
  const pillT = el("span", "pp-pill-t"); const pillC = el("span", "pp-cnt"); pill.append(pillT, pillC);   // pillC：1～3 級算式下面的小圓點（可以數）
  const pal = el("div", "pp-pal", "🐬"); pal.setAttribute("aria-hidden", "true");
  pal.style.setProperty("--x", SHOOT_X + PILL_W / 2 + 0.98); pal.style.setProperty("--y", SHOOT_Y - 0.1);
  field.append(zone, aimSvg, layer, ring, hint, pill, pal);
  const dots = el("div", "pp-dots"), dotEls = [];
  for (let i = 0; i < N_DEFAULT; i++) { const d = el("i", "pp-dot"); d.appendChild(el("span", "pp-pet", ANIMALS[i % ANIMALS.length])); dots.appendChild(d); dotEls.push(d); }
  const fire = el("button", "pp-fire"); fire.type = "button"; fire.setAttribute("aria-label", "發射"); fire.appendChild(el("span", "pp-fire-ic", "🚀"));
  const finger = el("div", "pp-finger pp-hide", "👆"); finger.setAttribute("aria-hidden", "true");
  const fx = el("div", "pp-fx");
  const rot = el("div", "pp-rotate pp-hide"); rot.appendChild(el("div", "pp-rot-ico", "📱"));
  wrap.append(field, dots, fire, fx, finger, rot); root.appendChild(wrap);
  const bmap = new Map();                                  // key(r,c) → 泡泡元素
  let U = 30;                                              // 1 單位幾 px

  // ---------- 排版：橫放＝場地在中間、右邊小動物＋🚀；直放＝上面小動物、中間場地、下面 🚀 ----------
  function layout() {
    const rc = root.getBoundingClientRect(), W = rc.width || innerWidth, H = rc.height || innerHeight, vm = Math.min(W, H) / 100;
    const land = W >= H * 1.1;
    wrap.classList.toggle("pp-land", land); wrap.classList.toggle("pp-port", !land);
    wrap.style.setProperty("--vm", vm + "px");
    let u, fl, ft;
    const place = (e, x, y) => { e.style.left = x.toFixed(1) + "px"; e.style.top = y.toFixed(1) + "px"; };
    if (land) {
      const side = Math.max(124, 25 * vm);
      u = Math.min((H - 5 * vm) / FIELD_H, (W - 2 * side) / FIELD_W);
      fl = (W - FIELD_W * u) / 2; ft = (H - FIELD_H * u) / 2;
      if (fl < 31 * vm) {                                  // 場地左邊會伸到左上 🏠🎵 下面：整塊往下讓開
        const top = 15.5 * vm;
        u = Math.min((H - top - 2.5 * vm) / FIELD_H, (W - 2 * side) / FIELD_W);
        fl = (W - FIELD_W * u) / 2; ft = top + (H - top - FIELD_H * u) / 2;
      }
      const fr = fl + FIELD_W * u, pw = W - fr - 3 * vm, cx = fr + (W - fr) / 2;
      const ds = Math.max(18, Math.min(pw / 2.75, H * 0.5 / 6, 9 * vm));   // 小動物排成 2 直排 × 5
      wrap.style.setProperty("--ds", ds + "px"); dots.classList.add("pp-two");
      place(dots, cx, H * 0.37);
      const fs = Math.max(56, Math.min(pw * 0.62, 16 * vm, H * 0.24));
      wrap.style.setProperty("--fs", fs + "px"); place(fire, cx, H * 0.83);
    } else {
      const top = 19 * vm, bot = 22 * vm;
      u = Math.min((H - top - bot - 2 * vm) / FIELD_H, (W - 4 * vm) / FIELD_W);
      fl = (W - FIELD_W * u) / 2; ft = top + (H - top - bot - FIELD_H * u) / 2;
      const avail = W - 32 * vm - 3 * vm, ds = Math.max(14, Math.min(avail / 11.8, 7.5 * vm));
      wrap.style.setProperty("--ds", ds + "px"); dots.classList.remove("pp-two");
      place(dots, 32 * vm + avail / 2, 9 * vm);
      const fb = ft + FIELD_H * u, fs = Math.max(56, Math.min((H - fb) * 0.72, 18 * vm));
      wrap.style.setProperty("--fs", fs + "px"); place(fire, W / 2, fb + (H - fb) / 2);
    }
    Object.assign(field.style, { left: fl + "px", top: ft + "px", width: FIELD_W * u + "px", height: FIELD_H * u + "px" });
    wrap.style.setProperty("--u", u + "px"); U = u;
    rot.classList.toggle("pp-hide", u >= 13);
    if (run && !run.done) showAim();
  }
  try { new ResizeObserver(() => layout()).observe(root); } catch (e) {}

  // ---------- 泡泡元素 ----------
  function paint(e, v) {
    const R = run, ci = R && R.col.has(v) ? R.col.get(v) : 0;
    e.className = "pp-b pp-c" + ci + " pp-d" + digitsOf(v) + (R && R.dead.has(v) ? " pp-dead" : ""); e.dataset.v = v; e.textContent = "";
    e.appendChild(el("span", "pp-n", String(v)));
  }
  function bubbleEl(v, r, c) {
    const e = el("div", ""); paint(e, v); e.style.setProperty("--x", cellX(r, c)); e.style.setProperty("--y", cellY(r));
    layer.appendChild(e); bmap.set(key(r, c), e); return e;
  }
  function renderBoard(R) {                                // 三串從上面落下來（一串接一串）
    layer.textContent = ""; bmap.clear();
    each(R.g, (r, c, v) => {
      const e = bubbleEl(v, r, c), k = R.slotOf.get(v) || 0;
      anim(e, [{ transform: `translateY(${(-(cellY(r) + 2) * U).toFixed(1)}px)`, opacity: 0.4 }, { transform: `translateY(${(0.22 * U).toFixed(1)}px)`, opacity: 1, offset: 0.72 }, { transform: "none", opacity: 1 }],
        { duration: mv(380), delay: mv(k * 70 + r * 25), easing: "ease-out", fill: "backwards" });
    });
  }
  function setPill(q, shown) {
    const t = `${q.a} ${q.op === "+" ? "+" : "−"} ${q.b} = ${shown ? q.ans : "?"}`;
    pillT.textContent = ""; pillT.append(el("span", "", `${q.a} ${q.op === "+" ? "+" : "−"} ${q.b} = `), el("b", shown ? "pp-ans" : "pp-q", shown ? String(q.ans) : "?"));
    const cnt = !!run && run.lv <= CNT_LV && q.a <= 10 && q.b <= 10 && q.c <= 10;   // 1～3 級（10 以內）：加＝兩種顏色的點；減＝a 個點、最後 b 個打叉（拿走）
    pill.style.setProperty("--k", Math.min(cnt ? 1.3 : 1.75, 15.6 / ([...t].length + 1.2)).toFixed(3));
    pill.classList.toggle("pp-shown", !!shown);
    pill.classList.toggle("pp-hascnt", cnt); pillC.textContent = "";
    if (cnt) {
      let n = 0;
      const dot = cls => { if (n && n % 5 === 0) pillC.appendChild(el("b", "pp-cgap5")); n++; return pillC.appendChild(el("i", "pp-cd " + cls)); };
      if (q.op === "+") { for (let i = 0; i < q.a; i++) dot("pp-ca"); pillC.appendChild(el("b", "pp-cgap")); n = 0; for (let i = 0; i < q.b; i++) dot("pp-cb"); }
      else for (let i = 0; i < q.a; i++) dot(i >= q.a - q.b ? "pp-cx" : "pp-ca");
    }
    return cnt;
  }

  // ---------- 瞄準線 ----------
  function drawAim(mode) {                               // mode：aim＝自己瞄（白點）、demo＝示範（金色點＋那顆發亮的圈）、""＝不畫
    aimSvg.textContent = ""; ring.classList.remove("on");
    for (const e of layer.querySelectorAll(".pp-aimed")) e.classList.remove("pp-aimed");
    const R = run; if (!mode || !R) return null;
    const tr = trace(R.g, R.aim), pts = tr.pts;
    if (tr.hit) { const he = bmap.get(key(...tr.hit)); if (he) he.classList.add("pp-aimed"); }   // 瞄到的那顆描一圈白邊（看得出會打到哪一顆）
    const g = document.createElementNS(SVGNS, "g"); g.setAttribute("class", "pp-dotsln" + (mode === "demo" ? " pp-gold" : ""));
    let carry = 2.4;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], L = Math.hypot(x1 - x0, y1 - y0);
      let d = carry;
      for (; d < L; d += 0.95) { const c = document.createElementNS(SVGNS, "circle"); c.setAttribute("cx", (x0 + (x1 - x0) * d / L).toFixed(3)); c.setAttribute("cy", (y0 + (y1 - y0) * d / L).toFixed(3)); c.setAttribute("r", mode === "demo" ? 0.25 : 0.2); g.appendChild(c); }
      carry = d - L;
    }
    aimSvg.appendChild(g);
    const ar = document.createElementNS(SVGNS, "path");   // 發射口的小箭頭
    const a = R.aim, ux = Math.cos(a), uy = -Math.sin(a), px = -uy, py = ux, R0 = PILL_H * 0.5 + 0.2;
    const tip = [SHOOT_X + ux * (R0 + 0.8), SHOOT_Y + uy * (R0 + 0.8)], b1 = [SHOOT_X + ux * R0 + px * 0.55, SHOOT_Y + uy * R0 + py * 0.55], b2 = [SHOOT_X + ux * R0 - px * 0.55, SHOOT_Y + uy * R0 - py * 0.55];
    ar.setAttribute("d", `M${tip.join(",")}L${b1.join(",")}L${b2.join(",")}Z`); ar.setAttribute("class", "pp-arrow"); aimSvg.appendChild(ar);
    if (mode === "demo" && tr.hit) { ring.style.setProperty("--x", cellX(...tr.hit)); ring.style.setProperty("--y", cellY(tr.hit[0])); ring.classList.add("on"); }
    return tr;
  }
  const canAct = () => !!run && !run.done && (run.phase === "input" || run.phase === "forced") && !paused();
  function showAim() { const R = run; fire.classList.toggle("pp-idle", !(R && !R.done && (R.aimed || R.demoLine))); if (!R || R.done) return drawAim(""); return drawAim(R.phase === "finger" || (canAct() && (R.demoLine || R.aimed)) ? (R.demoLine ? "demo" : "aim") : ""); }

  // ---------- 操作：點一串泡泡＝發射；拖曳瞄準、按 🚀（或點一下算式牌）發射 ----------
  let drag = null;                                         // { pid, onPill, x, y, moved }
  function cellAt(R, x, y) {                               // 半徑 1.15 單位內最近的那顆
    let best = null, bd = 1.15; each(R.g, (r, c) => { const d = Math.hypot(x - cellX(r, c), y - cellY(r)); if (d < bd) { bd = d; best = [r, c]; } }); return best;
  }
  const toUnits = e => { const r = field.getBoundingClientRect(); return [(e.clientX - r.left) / U, (e.clientY - r.top) / U]; };
  function aimAt(x, y) {
    const dx = x - SHOOT_X, dy = SHOOT_Y - y;
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return;
    let a = Math.atan2(dy, dx); if (a < 0) a = dx < 0 ? A_MAX : A_MIN;
    run.aim = Math.min(A_MAX, Math.max(A_MIN, a)); run.aimed = true;
  }
  field.addEventListener("pointerdown", e => {
    const R = run; if (!R) return;
    if (!canAct()) { if (!R.done) R.ignored++; return; }
    e.preventDefault();
    if (drag && drag.pid !== e.pointerId) return;          // 第二隻手指不搶角度
    try { field.setPointerCapture(e.pointerId); } catch (er) {}
    const onPill = !!(e.target && e.target.closest && e.target.closest(".pp-pill")), u = toUnits(e);
    drag = { pid: e.pointerId, onPill, x: u[0], y: u[1], moved: false, far: false, cell: onPill ? null : cellAt(R, u[0], u[1]) };   // cell：手指點在哪一顆泡泡上（泡泡本身不吃點擊，用座標算）
    if (!onPill) { R.demoLine = false; aimAt(...u); showAim(); }
  });
  field.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.pid || !canAct()) return;
    const u = toUnits(e);
    if (drag.onPill && !drag.moved && Math.hypot(u[0] - drag.x, u[1] - drag.y) <= 0.6) return;
    drag.moved = true; if (Math.hypot(u[0] - drag.x, u[1] - drag.y) > 0.6) drag.far = true;
    run.demoLine = false; aimAt(...u); showAim();
  });
  const up = e => {
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
    const d = drag; drag = null;
    if (d.onPill && !d.moved && e && e.type === "pointerup") shoot();   // 點一下算式牌（沒拖）＝發射
    else if (d.cell && !d.far && e && e.type === "pointerup") tapBubble(d.cell);   // 點一下某顆泡泡（沒拖）＝自動瞄準那一串、發射
  };
  field.addEventListener("pointerup", up); field.addEventListener("pointercancel", up); field.addEventListener("lostpointercapture", up);
  fire.addEventListener("click", () => shoot());

  // ---------- 一局 ----------
  const rndOf = () => (typeof api.seed === "number" ? mulberry(api.seed * 7919 + starts) : Math.random);
  const live = (R, st) => run === R && !R.done && R.step === st;
  function emit(kind, text, cb, okAnyway) {              // 念一句：只准 ALLOWED（＋有錄音的整句算式）；6 級以上只念稱讚／打氣
    const R = run, fine = okAnyway || (ALLOWED.has(text) && (R && R.lv <= VOICE_LV_MAX || [LINES.good, LINES.wow, LINES.great, LINES.cheer, LINES.cheer2].includes(text)));
    if (!fine) { if (cb) later(cb, 0); return false; }
    if (R) R.ev.push({ i: R.i, k: kind, text, t: Math.round(now()) });
    try { (kind === "talk" && api.talk ? api.talk : api.say)(text, cb); } catch (e) { if (cb) later(cb, 0); }
    return true;
  }
  function wait(R, st, ms) {                              // 本局計時器（skip() 會讓這一步剩下的等待全部變 0）
    return new Promise(res => { const done = () => { R.pend.delete(done); res(); }; R.pend.add(done); later(done, R.fast === st ? 0 : Math.max(0, ms)); });
  }

  // 一題的盤面：三串＝這題的三個選項，位置（左中右）和顏色每題洗牌
  function makeBoard(R) {
    const q = R.q, ch = (q.choices || [q.ans]).slice(0, 3);
    R.g = emptyGrid(); R.col = new Map(); R.slotOf = new Map(); R.dead = new Set();
    const order = [0, 1, 2]; for (let i = 2; i > 0; i--) { const j = Math.floor(R.rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    let tri = TRIADS[Math.floor(R.rnd() * TRIADS.length)]; if (R.lastTri === tri) tri = TRIADS[(TRIADS.indexOf(tri) + 1) % TRIADS.length];
    R.lastTri = tri;
    ch.forEach((v, k) => {
      const s = SLOTS[order[k]], cells = s.base.map(c => c.slice());
      if (s.side && R.rnd() < 0.5) cells.push(s.side.slice());
      if (R.rnd() < 0.65) cells.push(s.low[Math.floor(R.rnd() * 2)].slice());
      for (const [r, c] of cells) R.g[r][c] = v;
      R.col.set(v, tri[k]); R.slotOf.set(v, order[k]);
    });
  }

  function start(lv = 1, opts = {}) {
    stop(); lv = Math.min(LV_MAX, Math.max(1, Math.floor(+lv) || 1)); starts++;
    const rnd = rndOf();
    begin(lv, makeRound("pop", lv, N_DEFAULT, rnd), rnd, opts);
  }
  function normRound(list) {
    return list.map(x => { const c = x.op === "+" ? x.a + x.b : x.a - x.b; return { op: x.op, a: x.a, b: x.b, c, ask: "c", ans: c, choices: (x.choices || [c, c + 1, c + 2]).slice() }; });
  }
  function begin(lv, round, rnd) {
    run = { lv, round, rnd, g: emptyGrid(), col: new Map(), slotOf: new Map(), dead: new Set(), lastTri: null, i: 0, q: null, right: 0, wrong: 0, wrongQ: 0, streak: 0, praiseN: 0, praiseAt: 2,
      step: 0, fast: -1, pend: new Set(), phase: "start", done: false, aim: Math.PI / 2, aimed: false, demoLine: false, shots: 0, misses: 0, extra: 0, ignored: 0,
      results: [], ev: [], won: null, glow: [], dim: false, popped: 0, saved: 0, hint: null, hasDots: false };
    const R = run;
    layer.textContent = ""; bmap.clear();
    wrap.classList.remove("pp-end"); layer.classList.remove("pp-dim");
    for (const d of dotEls) d.className = "pp-dot";
    fire.classList.remove("pp-hint"); pill.classList.remove("pp-hide"); pal.classList.remove("pp-hide"); clearHint();
    pillT.textContent = ""; pillC.textContent = "";
    layout(); drawAim("");
    const st = ++R.step;
    later(() => { if (live(R, st)) question(R); }, 250);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (fly) { fly.remove(); fly = null; }
    if (run) { run.done = true; run.pend.clear(); run = null; }
    drag = null; layer.textContent = ""; bmap.clear(); fx.textContent = ""; aimSvg.textContent = ""; ring.classList.remove("on");
    finger.classList.add("pp-hide"); fire.classList.remove("pp-hint"); layer.classList.remove("pp-dim"); wrap.classList.remove("pp-end");
    clearHint(); pillT.textContent = ""; pillC.textContent = ""; for (const d of dotEls) d.className = "pp-dot";
    try { for (const e of [finger, pill, fire, pal]) for (const a of e.getAnimations()) a.cancel(); } catch (e) {}
  }

  // ---------- 一題 ----------
  async function question(R) {
    const st = ++R.step; R.q = R.round[R.i]; R.wrongQ = 0; R.phase = "build"; R.demoLine = false; R.aim = Math.PI / 2; R.aimed = false; R.hint = null;
    setGlow(R, []); layer.classList.remove("pp-dim"); R.dim = false; clearHint();
    R.hasDots = setPill(R.q, false);
    anim(pill, [{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.08)", opacity: 1, offset: 0.7 }, { transform: "translate(-50%,-50%)", opacity: 1 }], { duration: mv(360), easing: "ease-out" });
    dotEls.forEach((d, k) => d.classList.toggle("pp-cur", k === R.i));
    makeBoard(R); renderBoard(R); play("whoosh", 1.2);
    await wait(R, st, mv(T.first)); if (!live(R, st)) return;
    if (R.i === 0 && !SEEN.has(R.lv)) { SEEN.add(R.lv); await showHow(R, st); if (!live(R, st)) return; }
    await wait(R, st, T.ready); if (!live(R, st)) return;
    R.phase = "input"; R.ev.push({ i: R.i, k: "ready", t: Math.round(now()) }); showAim();
  }
  // 手指示範（每一級這次開機的第一題）：手指移到答案那一串、點一下（金色線＋發亮圈）。不真的發射
  async function showHow(R, st) {
    R.phase = "finger"; R.ev.push({ i: R.i, k: "finger", t: Math.round(now()) });
    const wr = wrap.getBoundingClientRect();
    const fp = (x, y) => { const fr = field.getBoundingClientRect(); return [fr.left - wr.left + x * U, fr.top - wr.top + y * U]; };
    const at = ([x, y]) => { finger.style.left = x.toFixed(1) + "px"; finger.style.top = y.toFixed(1) + "px"; };
    finger.classList.remove("pp-hide", "pp-tap");
    at(fp(SHOOT_X, SHOOT_Y - 2.6)); R.aim = Math.PI / 2; R.demoLine = false; drawAim("aim");
    await wait(R, st, mv(T.finger)); if (!live(R, st)) { finger.classList.add("pp-hide"); return; }
    const ans = bestOf(reachMap(R.g).filter(e => e.v === R.q.ans && e.run >= MIN_RUN));
    if (ans) {
      at(fp(cellX(...ans.cell), cellY(ans.cell[0]))); R.aim = ans.angle; R.demoLine = true; drawAim("demo"); setGlow(R, cellsOf(R, R.q.ans));
      R.ev.push({ i: R.i, k: "fingerAns", cell: ans.cell.slice() });
      await wait(R, st, mv(T.finger * 1.2)); if (!live(R, st)) { finger.classList.add("pp-hide"); return; }
      finger.classList.add("pp-tap"); play("tap", 1.2);
      await wait(R, st, mv(T.finger * 2));
    }
    finger.classList.add("pp-hide"); finger.classList.remove("pp-tap");
    if (!live(R, st)) return;
    R.aim = Math.PI / 2; R.demoLine = false; setGlow(R, []); drawAim("");
  }

  // ---------- 發射、飛行 ----------
  const sameCell = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const cellsOf = (R, v) => { const out = []; each(R.g, (r, c, w) => { if (w === v) out.push([r, c]); }); return out; };
  function tapBubble(cell) {                             // 點一串：瞄準那一串最好打的角度直接發射。已經淘汰的那串：搖一下、不發射
    const R = run; if (!canAct()) return "locked";
    const v = R.g[cell[0]][cell[1]];
    if (R.dead.has(v)) { R.ev.push({ i: R.i, k: "tapDead", v }); for (const c of cellsOf(R, v)) wiggle(bmap.get(key(...c))); play("pop", 0.6); return "dead"; }
    const map = reachMap(R.g);
    const b = bestOf(map.filter(e => sameCell(e.cell, cell))) || bestOf(map.filter(e => e.v === v));
    R.ev.push({ i: R.i, k: "tap", cell: cell.slice(), v, ok: !!b });
    if (!b) return "unreachable";
    R.aim = b.angle; R.demoLine = false; R.aimed = true; return shoot();
  }
  function assist(R) {                                   // 瞄準線會打空或打到已經淘汰的那串、但離答案串 4° 以內＝吸過去
    const tr = trace(R.g, R.aim);
    if (tr.hit && !R.dead.has(R.g[tr.hit[0]][tr.hit[1]])) return;   // 已經瞄到某一串（小孩自己選的）：不動
    let best = null, bd = Infinity;
    for (const e of reachMap(R.g)) {
      if (e.v !== R.q.ans) continue;
      const d = Math.max(0, Math.abs(e.angle - R.aim) - e.run * STEP / 2);
      if (d <= SNAP && d < bd) { bd = d; best = e; }
    }
    if (best) { R.ev.push({ i: R.i, k: "snap", from: +R.aim.toFixed(4), to: +best.angle.toFixed(4) }); R.aim = best.angle; }
  }
  function shoot() {
    const R = run; if (!R || R.done) return "nogame";
    if (!canAct()) { R.ignored++; return "locked"; }
    if (!R.aimed && !R.demoLine) { nudge(R); return "noaim"; }   // 還沒瞄準（沒點泡泡、沒拖）就按 🚀／算式牌：不發射、不算錯，三串跳一下提醒「點泡泡」
    assist(R);
    const tr = trace(R.g, R.aim), prev = R.phase, st = ++R.step;
    R.phase = "fly"; R.shots++; drag = null; drawAim(""); ring.classList.remove("on");
    try { if (api.stopVoice) api.stopVoice(); } catch (e) {}
    play("tap", 1.35); R.ev.push({ i: R.i, k: "fire", aim: +R.aim.toFixed(4), hit: tr.hit && tr.hit.slice(), t: Math.round(now()) });
    anim(pal, [{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-38%) scale(1.12,.86)", offset: 0.3 }, { transform: "translate(-50%,-62%)", offset: 0.6 }, { transform: "translate(-50%,-50%)" }], { duration: mv(360) });
    const v = tr.hit ? R.g[tr.hit[0]][tr.hit[1]] : null;
    const good = tr.hit && v === R.q.ans;
    const path = good ? tr.pts : tr.pts.concat(tr.pts.slice(0, -1).reverse());   // 答錯／沒打到：飛過去再原路彈回來
    const len = pathLen(tr.pts), ms = Math.round(mv(Math.max(240, len / SPEED * 1000)) * (good ? 1 : 1 + 1 / T.back));
    flyAlong(path, ms, len);
    wait(R, st, ms).then(() => { if (!live(R, st)) return; endFly(); land(R, st, tr, v, prev); });
    return tr.hit ? "fired" : "fired-miss";
  }
  function nudge(R) {
    R.ev.push({ i: R.i, k: "noaim" }); play("select", 1.1);
    each(R.g, (r, c, v) => { if (!R.dead.has(v)) { const e = bmap.get(key(r, c)); if (e) anim(e, [{ translate: "0 0" }, { translate: "0 -16%" }, { translate: "0 0" }, { translate: "0 -9%" }, { translate: "0 0" }], { duration: mv(560), delay: mv((R.slotOf.get(v) || 0) * 90), easing: "ease-out" }); } });
  }
  function pathLen(p) { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }
  function flyAlong(pts, ms, hitAt) {                     // hitAt＝走到這個距離時碰到泡泡（彈回來的那一下「啵」）
    endFly();
    const e = el("div", "pp-b pp-fly"); e.appendChild(el("span", "pp-n", "?")); e.style.setProperty("--x", pts[0][0]); e.style.setProperty("--y", pts[0][1]); field.appendChild(e); fly = e;
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = cum[cum.length - 1] || 1; let elp = 0, last = now(), bumped = false;
    const step = t => {
      raf = 0; if (fly !== e) return;
      const dt = Math.min(50, t - last); last = t; if (!paused()) elp += dt;
      const d = Math.min(1, elp / ms) * total;
      if (!bumped && d >= hitAt - 1e-6 && hitAt < total) { bumped = true; play("pop", 0.7); }
      let i = 1; while (i < pts.length - 1 && cum[i] < d) i++;
      const f = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      e.style.setProperty("--x", pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f);
      e.style.setProperty("--y", pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f);
      if (d < total) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  function endFly() { if (raf) cancelAnimationFrame(raf); raf = 0; if (fly) { fly.remove(); fly = null; } }

  function land(R, st, tr, v, prev) {
    if (!tr.hit) {                                         // 從空隙直接飛到天花板：彈回來、不算錯
      R.misses++; R.ev.push({ i: R.i, k: "miss" }); play("whoosh", 0.9);
      R.phase = prev; showAim(); return;
    }
    if (R.dead.has(v)) {                                   // 打到已經淘汰的那一串：只彈回來、不算錯
      R.extra++; R.ev.push({ i: R.i, k: "again", v }); play("pop", 0.6);
      for (const c of cellsOf(R, v)) wiggle(bmap.get(key(...c)));
      R.phase = prev; showAim(); return;
    }
    R.ev.push({ i: R.i, k: "hit", v, cell: tr.hit.slice(), ok: v === R.q.ans });
    if (v === R.q.ans) right(R, tr.hit); else wrong(R, tr.hit);
  }
  const wiggle = e => e && anim(e, [{ translate: "0 0" }, { translate: "-14% 0" }, { translate: "11% 0" }, { translate: "-6% 0" }, { translate: "0 0" }], { duration: mv(420), easing: "ease-out" });
  function setGlow(R, cells) {                            // 發亮的答案泡泡
    for (const e of layer.querySelectorAll(".pp-glow")) e.classList.remove("pp-glow");
    R.glow = cells.map(c => c.slice()); for (const c of cells) { const e = bmap.get(key(...c)); if (e) e.classList.add("pp-glow"); }
  }

  async function right(R, cell) {
    const st = ++R.step, q = R.q, first = R.wrongQ === 0, i = R.i; R.phase = "feedback";
    if (first) { R.right++; R.streak++; } else R.streak = 0;
    R.saved++;
    R.results.push({ op: q.op, a: q.a, b: q.b, c: q.c, first, wrongQ: R.wrongQ });
    setGlow(R, []); layer.classList.remove("pp-dim"); R.dim = false; R.demoLine = false;
    // 整串連環破（漣漪順序、音一顆比一顆高）；另外兩串往上飄走
    const grp = flood(R.g, [cell], (a, b) => R.g[a][b] === q.ans);
    for (const [a, b] of grp) R.g[a][b] = NONE;
    const rest = []; each(R.g, (a, b) => rest.push([a, b])); for (const [a, b] of rest) R.g[a][b] = NONE;
    R.popped += grp.length;
    R.ev.push({ i, k: "right", first, popped: grp.length });
    setPill(q, true); play("ok"); clearHint();
    const c0 = bmap.get(key(...cell)); if (c0) plus(c0, grp.length);
    grp.forEach(([a, b], k) => later(() => { if (run === R && R.q === q) { popEl(a, b); play("pop", Math.min(2.2, 1 + k * 0.18)); } }, mv(40 + k * T.popStep)));
    driftEls(rest);
    anim(pal, [{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-95%) rotate(-14deg)", offset: 0.35 }, { transform: "translate(-50%,-50%) rotate(8deg)", offset: 0.7 }, { transform: "translate(-50%,-50%)" }], { duration: mv(620), easing: "ease-out" });
    const tPop = mv(40 + grp.length * T.popStep);
    later(() => { if (run === R) dotOn(R, i, first); }, tPop);
    let said = false;
    if (first && R.streak % 3 === 0) { streakFx(R); emit("talk", LINES.great); }
    else if (eqOK(q, R.lv)) said = emit("say", eqText(q), null, true);
    else if (first) { R.praiseN++; if (R.praiseN >= R.praiseAt) { R.praiseN = 0; R.praiseAt = 2 + Math.floor(R.rnd() * 2); emit("talk", R.rnd() < 0.5 ? LINES.good : LINES.wow); R.ev.push({ i, k: "praise" }); } }
    await wait(R, st, tPop + (said ? T.afterSay : T.after)); if (!live(R, st)) return;
    next(R);
  }
  async function wrong(R, cell) {
    const st = ++R.step, v = R.g[cell[0]][cell[1]];
    R.wrong++; R.wrongQ++; R.streak = 0; play("ng");
    R.dead.add(v);                                         // 這一串淘汰：變灰縮小
    for (const c of cellsOf(R, v)) { const e = bmap.get(key(...c)); if (e) { e.classList.add("pp-dead"); wiggle(e); } }
    anim(pal, [{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-50%) rotate(-12deg)" }, { transform: "translate(-50%,-50%) rotate(12deg)" }, { transform: "translate(-50%,-50%) rotate(-7deg)" }, { transform: "translate(-50%,-50%)" }], { duration: mv(520) });
    R.ev.push({ i: R.i, k: "wrong", v, n: R.wrongQ });
    R.aimed = false; showAim();
    if (R.wrongQ === 1) {                                  // 第 1 次：教學畫面（不直接給答案），教完再射
      R.phase = "demo";
      const h = hintOf(R.q, R.hasDots); R.hint = h; R.ev.push({ i: R.i, k: "hint", kind: h.kind });
      emit("talk", h.kind === "count" && R.lv <= CNT_LV ? LINES.count : LINES.cheer);
      await wait(R, st, mv(450)); if (!live(R, st)) return;
      if (!(await (h.kind === "count" ? hintCount : h.kind === "frames" ? hintFrames : hintLines)(R, st, h))) return;
      await wait(R, st, mv(T.hintEnd)); if (!live(R, st)) return;
      R.ev.push({ i: R.i, k: "hintEnd", t: Math.round(now()) });
      R.phase = "input"; showAim();
    } else {                                              // 第 2 次：另外兩串都淘汰了，只剩答案串發亮＋金色線；自己射中才過
      R.phase = "demo"; clearHint();
      for (const w of R.q.choices) if (w !== R.q.ans && !R.dead.has(w)) { R.dead.add(w); for (const c of cellsOf(R, w)) { const e = bmap.get(key(...c)); if (e) e.classList.add("pp-dead"); } }
      const cells = cellsOf(R, R.q.ans), best = bestOf(reachMap(R.g).filter(e => e.v === R.q.ans));
      setGlow(R, cells); layer.classList.add("pp-dim"); R.dim = true;
      if (best) { R.aim = best.angle; R.demoLine = true; }
      emit("talk", LINES.cheer2); play("select"); R.ev.push({ i: R.i, k: "forced", n: cells.length, aim: best && +best.angle.toFixed(4) });
      await wait(R, st, mv(T.forced)); if (!live(R, st)) return;
      R.phase = "forced"; showAim();
    }
  }

  // ---------- 教學畫面 ----------
  function clearHint() { hint.textContent = ""; hint.className = "pp-hint pp-hide noann"; for (const d of pillC.querySelectorAll(".pp-lit")) d.classList.remove("pp-lit"); }
  const popKf = [{ transform: "scale(.3)", opacity: 0 }, { transform: "scale(1.15)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }];
  // 數算式牌上的小圓點：一顆一顆亮、大數字跟著跳（1～3 級念一～十）；減法只數沒被拿走的
  async function hintCount(R, st) {
    const ds = [...pillC.querySelectorAll(".pp-cd:not(.pp-cx)")];
    hint.className = "pp-hint pp-h-count noann"; hint.textContent = "";
    const big = el("b", "pp-h-big", ""); hint.appendChild(big);
    for (let k = 0; k < ds.length; k++) {
      ds[k].classList.add("pp-lit"); big.textContent = String(k + 1); anim(big, popKf, { duration: mv(220), easing: "ease-out" });
      play("tap", 0.8 + 0.07 * k); R.ev.push({ i: R.i, k: "count", n: k + 1 });
      if (R.lv <= CNT_LV && k < 10) emit("say", NUMS[k]);
      await wait(R, st, mv(T.cnt) + (R.lv <= CNT_LV ? 120 : 0)); if (!live(R, st)) return false;
    }
    if (!ds.length) { big.textContent = "0"; }
    return true;
  }
  // 兩個十格框：湊十（從第二框搬幾顆補滿第一框）／拆十（先拿零頭、再從滿的那框拿）
  async function hintFrames(R, st, h) {
    hint.className = "pp-hint pp-h-frames noann"; hint.textContent = "";
    const row = el("div", "pp-h-row"), mk = () => { const f = el("div", "pp-tf"), cells = []; for (let i = 0; i < 10; i++) { const s = el("i", "pp-tc"); f.appendChild(s); cells.push(s); } row.appendChild(f); return cells; };
    const A = mk(), B = mk(); hint.appendChild(row);
    const put = (cell, cls) => { const d = el("b", "pp-td " + cls); cell.appendChild(d); return d; };
    const d1 = [], d2 = [];
    for (let i = 0; i < h.f1; i++) d1.push(put(A[i], "pp-ca"));
    for (let i = 0; i < h.f2; i++) d2.push(put(B[i], h.op === "+" && i >= h.f2a ? "pp-cb" : "pp-ca"));
    anim(hint, popKf, { duration: mv(260), easing: "ease-out" });
    await wait(R, st, mv(650)); if (!live(R, st)) return false;
    for (let k = 0; k < h.move; k++) {                    // 湊十：第二框最後面的一顆一顆搬到第一框的空格
      const d = d2.pop(), to = A[h.f1 + k], from = d.getBoundingClientRect();
      to.appendChild(d); d1.push(d);
      const now_ = d.getBoundingClientRect();
      anim(d, [{ transform: `translate(${(from.left - now_.left).toFixed(1)}px, ${(from.top - now_.top).toFixed(1)}px)` }, { transform: "none" }], { duration: mv(240), easing: "ease-in-out" });
      play("pop", 1 + 0.12 * k); R.ev.push({ i: R.i, k: "frameMove", n: k + 1 });
      await wait(R, st, mv(T.frame + 110)); if (!live(R, st)) return false;
    }
    const takeFrom = async (list, n) => {
      for (let k = 0; k < n; k++) {
        const d = list.pop(); d.classList.add("pp-taken"); play("pop", 1.3 - 0.08 * k); R.ev.push({ i: R.i, k: "frameTake" });
        await wait(R, st, mv(T.frame)); if (!live(R, st)) return false;
      }
      return true;
    };
    if (!(await takeFrom(d2, h.take2))) return false;
    if (h.take2 && h.take1) { await wait(R, st, mv(300)); if (!live(R, st)) return false; }
    if (!(await takeFrom(d1, h.take1))) return false;
    if (h.op === "+" && h.f1 + h.move === 10) { row.firstChild.classList.add("pp-full"); play("coin", 1.1); }
    if (h.cap) {
      await wait(R, st, mv(350)); if (!live(R, st)) return false;
      const cap = el("div", "pp-h-cap", h.cap + " = ?"); hint.appendChild(cap); anim(cap, popKf, { duration: mv(260), easing: "ease-out" });
    }
    return true;
  }
  // 二位數：拆成十位、個位幾行，一行一行冒出來；最後一行是比較簡單的算式（不含答案）
  async function hintLines(R, st, h) {
    hint.className = "pp-hint pp-h-lines noann"; hint.textContent = "";
    anim(hint, popKf, { duration: mv(260), easing: "ease-out" });
    const tones = h.tones || (h.lines.length > 1 ? ["t", "o"] : [h.lines[0].length <= 9 && /^\d \S \d = /.test(h.lines[0]) ? "o" : "t"]);   // 十位那行金色、個位那行銀色、拆開那行白底
    const all = [...h.lines.map((t, k) => [t, "pp-h-ln pp-h-" + (tones[k] || "s")]), [h.last + " = ?", "pp-h-ln pp-h-last"]];
    for (let k = 0; k < all.length; k++) {
      const ln = el("div", all[k][1], all[k][0]); hint.appendChild(ln); anim(ln, popKf, { duration: mv(240), easing: "ease-out" });
      play("select", 1 + 0.1 * k); R.ev.push({ i: R.i, k: "line", text: all[k][0] });
      if (k < all.length - 1) { await wait(R, st, mv(T.line)); if (!live(R, st)) return false; }
      else anim(ln, [{ transform: "none" }, { transform: "scale(1.14)" }, { transform: "none" }, { transform: "scale(1.14)" }, { transform: "none" }], { duration: mv(900), delay: mv(260), easing: "ease-in-out" });
    }
    return true;
  }

  async function next(R) {
    const st = ++R.step; R.phase = "next";
    dotEls[R.i].classList.remove("pp-cur");
    R.i++;
    if (R.i >= R.round.length) { finish(R); return; }
    await wait(R, st, 50); if (!live(R, st)) return;
    question(R);
  }
  async function finish(R) {                              // 結算：救到的小動物排一排＋星星
    const st = ++R.step; R.phase = "end"; drawAim(""); setGlow(R, []); layer.classList.remove("pp-dim"); clearHint();
    layer.textContent = ""; bmap.clear();
    pill.classList.add("pp-hide"); pal.classList.add("pp-hide"); wrap.classList.add("pp-end");
    const stars = starsOf(R.right, R.round.length);
    const bn = el("div", "pp-banner noann"), sr = el("div", "pp-bn-stars"), pr = el("div", "pp-bn-pets");
    for (let k = 0; k < 3; k++) { const s = el("span", k < stars ? "on" : "", "★"); s.style.setProperty("--d", mv(350 + 260 * k) + "ms"); sr.appendChild(s); }
    dotEls.forEach((d, k) => { const p = el("span", d.classList.contains("pp-on") ? "on" : "help", ANIMALS[k % ANIMALS.length]); p.style.setProperty("--d", mv(120 * k) + "ms"); pr.appendChild(p); });
    bn.append(sr, pr); fx.appendChild(bn); play("win");
    for (let k = 0; k < 16; k++) { const c = el("i", "pp-conf pp-c" + (k % 9)); c.style.left = (6 + (k * 61) % 88) + "%"; c.style.setProperty("--d", (k * 90) % 700 + "ms"); c.addEventListener("animationend", () => c.remove(), { once: true }); fx.appendChild(c); }
    emit("talk", stars === 3 ? LINES.great : LINES.good);
    await wait(R, st, T.endWin); if (!live(R, st)) return;
    R.done = true; R.phase = "done";
    const r = { lv: R.lv, stars, right: R.right, wrong: R.wrong, total: R.round.length }; R.won = r;
    try { api.onWin(r); } catch (e) { console.warn("[pop]", e); }
  }

  // ---------- 特效 ----------
  function popEl(a, b) {
    const e = bmap.get(key(a, b)); if (!e) return; bmap.delete(key(a, b));
    sparks(e, 7);
    const an = anim(e, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.4)", opacity: 0.8, offset: 0.4 }, { transform: "scale(.2)", opacity: 0 }], { duration: mv(300), easing: "ease-out", fill: "forwards" });
    if (an) an.onfinish = () => e.remove(); else e.remove();
  }
  function driftEls(list) {                               // 另外兩串：往上飄走
    list.forEach(([a, b], i) => {
      const e = bmap.get(key(a, b)); if (!e) return; bmap.delete(key(a, b));
      const an = anim(e, [{ transform: "translateY(0) scale(1)", opacity: 0.9 }, { transform: `translateY(${(-(cellY(a) + 2.5) * U).toFixed(1)}px) scale(.8)`, opacity: 0 }],
        { duration: mv(520), delay: mv(160 + (i % 4) * 40), easing: "ease-in", fill: "forwards" });
      if (an) an.onfinish = () => e.remove(); else e.remove();
    });
  }
  function fxAt(e) { const wr = wrap.getBoundingClientRect(), er = e.getBoundingClientRect(); return { x: er.left + er.width / 2 - wr.left, y: er.top + er.height / 2 - wr.top, w: er.width }; }
  function sparks(e, n) {
    const p = fxAt(e);
    for (let i = 0; i < n; i++) {
      const s = el("i", "pp-spark"); s.style.left = p.x + "px"; s.style.top = p.y + "px";
      const a = i / n * Math.PI * 2 + 0.4; s.style.setProperty("--sx", Math.cos(a) * p.w * 0.9 + "px"); s.style.setProperty("--sy", Math.sin(a) * p.w * 0.9 + "px");
      s.addEventListener("animationend", () => s.remove(), { once: true }); fx.appendChild(s);
    }
  }
  function plus(e, n) {                                    // 加分特效：＋N 往上飄
    const p = fxAt(e), t = el("div", "pp-plus noann", "+" + n); t.style.left = p.x + "px"; t.style.top = p.y + "px";
    t.addEventListener("animationend", () => t.remove(), { once: true }); fx.appendChild(t);
  }
  function streakFx(R) {                                   // 連對 3 題：發射台冒一圈彩色星星
    R.ev.push({ i: R.i, k: "streak" }); play("ev_sparkle");
    const p = fxAt(pill);
    for (let i = 0; i < 12; i++) {
      const s = el("i", "pp-star pp-c" + (i % 9), "★"); s.style.left = p.x + "px"; s.style.top = p.y + "px";
      const a = i / 12 * Math.PI * 2; s.style.setProperty("--sx", Math.cos(a) * p.w * 0.6 + "px"); s.style.setProperty("--sy", Math.sin(a) * p.w * 0.36 - p.w * 0.2 + "px");
      s.addEventListener("animationend", () => s.remove(), { once: true }); fx.appendChild(s);
    }
    anim(pill, [{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-50%) scale(1.12) rotate(-3deg)", offset: 0.4 }, { transform: "translate(-50%,-50%) rotate(2deg)", offset: 0.7 }, { transform: "translate(-50%,-50%)" }], { duration: mv(600) });
  }
  function dotOn(R, i, first) {                            // 救出一隻小動物（第一次就答對＝金色；看過教學才答對＝藍色）
    const d = dotEls[i]; d.classList.add(first ? "pp-on" : "pp-help"); d.classList.remove("pp-cur");
    play("coin", first ? 1.1 : 0.9); sparks(d, 6);
    anim(d, [{ transform: "scale(1)" }, { transform: "scale(1.6) rotate(-10deg)", offset: 0.45 }, { transform: "scale(.95) rotate(6deg)", offset: 0.75 }, { transform: "scale(1)" }], { duration: mv(520) });
  }

  // 💬 再念一次：題目不念（看算式），算式牌跳一下就好
  function sayCurrent() {
    const R = run; if (!R || R.done || !R.q) return false;
    anim(pill, [{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-50%) scale(1.12)", offset: 0.4 }, { transform: "translate(-50%,-50%)" }], { duration: mv(380), easing: "ease-out" });
    return true;
  }

  // ---------- 測試掛鉤 ----------
  function boardList() { const R = run, out = []; if (R && R.g) each(R.g, (r, c, v) => out.push([r, c, v])); return out; }
  function state() {
    const R = run; if (!R) return null;
    const reach = R.g && R.q ? reachMap(R.g).filter(e => e.run >= MIN_RUN) : [];
    return { lv: R.lv, i: R.i, n: R.round.length, q: R.q && { op: R.q.op, a: R.q.a, b: R.q.b, c: R.q.c, ans: R.q.ans, choices: R.q.choices.slice() },
      phase: R.phase, right: R.right, wrong: R.wrong, wrongQ: R.wrongQ, streak: R.streak, shots: R.shots, misses: R.misses, extra: R.extra, ignored: R.ignored, done: R.done, won: R.won,
      aim: R.aim, demoLine: R.demoLine, glow: R.glow.slice(), dim: R.dim, count: R.g ? countOf(R.g) : 0, board: boardList(), dead: [...R.dead], saved: R.saved,
      colors: [...R.col.entries()], hint: R.hint, hintShown: !hint.classList.contains("pp-hide"), hintText: hint.textContent, hasDots: R.hasDots,
      reachAns: reach.filter(e => R.q && e.v === R.q.ans).length, reach: reach.map(e => ({ cell: e.cell, v: e.v, run: e.run, bounces: e.bounces, angle: e.angle })),
      pill: pillT.textContent, results: R.results.slice(), popped: R.popped, dots: dotEls.map(d => (d.classList.contains("pp-on") ? 2 : d.classList.contains("pp-help") ? 1 : 0)) };
  }
  // 瞄準某一串再發射（target：數字＝那一串裡最好打的一顆；[r,c]＝那一格）。走正常的 shoot()（鎖住時回 "locked"）
  function shootAt(target) {
    const R = run; if (!R || R.done) return "nogame";
    if (!canAct()) { R.ignored++; return "locked"; }
    const map = reachMap(R.g);
    const cand = Array.isArray(target) ? map.filter(e => sameCell(e.cell, target)) : map.filter(e => e.v === target);
    const b = bestOf(cand); if (!b) return "unreachable";
    R.aim = b.angle; R.demoLine = false; R.aimed = true; showAim();
    return shoot();
  }
  const debug = {
    answer: () => (run && run.q ? shootAt(run.q.ans) : "nogame"),
    shootAt,
    // 射一串還沒淘汰的錯誤答案（都淘汰了就射已經淘汰的那串＝只彈回來）
    shootWrong: () => { const R = run; if (!R || !R.q) return "nogame"; const map = reachMap(R.g).filter(e => e.v !== R.q.ans); const b = bestOf(map.filter(e => !R.dead.has(e.v))) || bestOf(map); return b ? shootAt(b.cell) : "unreachable"; },
    tap: cell => tapBubble(cell),
    aim: a => { if (!run) return null; run.aim = Math.min(A_MAX, Math.max(A_MIN, a)); run.demoLine = false; run.aimed = true; const tr = showAim(); return tr && tr.hit ? tr.hit.slice() : null; },
    fire: () => shoot(),
    predict: () => { if (!run || !run.g) return null; const t = trace(run.g, run.aim); return { hit: t.hit, bounces: t.bounces, v: t.hit ? run.g[t.hit[0]][t.hit[1]] : null }; },
    skip: () => { const R = run; if (!R) return false; R.fast = R.step; for (const d of [...R.pend]) d(); return true; },
    play: (lv, list) => { stop(); lv = Math.min(LV_MAX, Math.max(1, lv | 0 || 1)); starts++; const rnd = rndOf(); begin(lv, list ? normRound(list) : makeRound("pop", lv, N_DEFAULT, rnd), rnd); return true; },
    round: () => (run ? run.round.map(q => ({ op: q.op, a: q.a, b: q.b, c: q.c, ans: q.ans, choices: q.choices.slice() })) : null),
    events: () => (run ? run.ev.slice() : []),
    tune: o => Object.assign(T, o || {}),
    seen: () => [...SEEN], forget: () => SEEN.clear(),
    layout: () => ({ u: U, land: wrap.classList.contains("pp-land"), rot: !rot.classList.contains("pp-hide") }),
    geom: { FIELD_W, FIELD_H, SHOOT_X, SHOOT_Y, ROWS: MAXR },
    sim: { trace, reachMap, hintOf },
  };
  const api_ = { start, stop, sayCurrent, relayout: layout, state, debug };
  window.__zyPop = { state, ...debug, game: api_ };
  layout();
  return api_;
}
