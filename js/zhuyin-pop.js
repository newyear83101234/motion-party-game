// ===================== 注音小島：🫧 射泡泡算算看（v12 數學島；docs/zhuyin-math-plan.md §8.2）=====================
// 一局 10 題（出題一律 js/zhuyin-math-core.js makeRound("pop", lv)）。給 5～8 歲小孩在 iPad／手機用手指玩，整局不會輸（沒有天花板下壓、沒有滿盤失敗）。
// 畫面：中間是泡泡場地（上面黏著寫數字的泡泡，每個數字固定一個顏色），下面發射台是一顆「算式泡泡」（大字，例如 47 + 38）；
//   場地旁邊（橫放在右邊、直放在上面）10 個小點＝進度；🚀 發射鈕（橫放在右邊、直放在下面）。
// 發射手感照抄泡泡救援灣（js/zhuyin-bubble.js）：在場地上拖曳瞄準（瞄準線、撞牆反彈），按 🚀 或點一下算式泡泡發射。
//   幾何（六角格、trace 撞牆反彈、碰撞距離 1.7）從 bubble.js 複製過來（它沒有 export 這幾支；不改 bubble.js）。
// 規則：飛出去第一下碰到的泡泡就是「答案」：
//   碰到寫答案的 → 那顆＋相連、同數字的一起破，跟天花板斷開的整片掉下來（＋N 特效、音效）。射出去的泡泡不會黏上去。
//   碰到別的數字 → 泡泡彈回發射台（不黏上去）＝答錯。第 1 次：自動畫出射向一顆答案泡泡的金色瞄準線、那顆發亮（示範），小孩再射；
//   第 2 次：只剩答案泡泡亮、其他變暗，小孩要自己瞄、自己射中才過（再射歪只彈回來，不再算錯）。只有第一次就射中算 right。
//   什麼都沒碰到（從空隙直接飛到天花板）→ 彈回來、不算錯。
// 每題出題前保證：盤面上至少一顆答案泡泡射得到（直線或撞牆一次，用同一支 trace 判斷，而且要有 ≥ 1.5° 的角度範圍，手抖也打得中）；
//   沒有就把一顆射得到的泡泡改成答案。這題的干擾答案（choices）沒在盤面上就補到射得到的位置。泡泡太少（< 14 顆）先把上面 4 排補滿。
// 干擾數字＝這題的 choices＋其他題的答案。開局 4～6 排。回饋／示範／飛行期間鎖輸入（拖不動、發射不了）。
// 連對 3 題：發射台冒彩色星星（小特效）＋「太厲害了！」。結算：剩下的泡泡全部掉下來＋星星，api.onWin({ lv, stars, right, wrong, total })。
// 語音：只念這五句已錄好的（ALLOWED）：「好棒！」「哇！」「太厲害了！」「一起加油！」「加油！加油！」；其他任何字串都不丟給 api.say／api.talk（emit 有守門）。
//   題目不念（看算式）；6 級以上沒有任何語音提示，只有稱讚／打氣。每一級「這次開機第一次玩」的第一題：手指示範一次怎麼拖、怎麼按 🚀（不洩答案）。
// 畫面上沒有中文字（數字、+ − = ？ ★ 和 emoji 而已）；aria-label 不顯示。圖片只用 CSS／emoji。
//
// 介面（主程式照這個接，同 js/zhuyin-fruit.js）：createPopGame(root, api) → { start(lv, opts), stop(), sayCurrent(), relayout(), state(), debug }
//   api：say(text, onEnd) talk(text, onEnd) stopVoice() play(name, rate) later(fn, ms)（所有計時器都用它，暫停會凍結）paused() onWin(r)；可選 seed（測試固定亂數）
//   左上 110px 留給主程式的 🏠🎵：橫放時場地兩側至少留 120px、直放時上面留 17vmin。
// 測試掛鉤：window.__zyPop（state／answer／shootAt／shootWrong／aim／fire／skip／play／round／events／tune／layout，見檔尾）。

import { makeRound, starsOf, N_DEFAULT, LV_MAX } from "./zhuyin-math-core.js?v=3";

// ---------- 只准念的五句（都已錄好） ----------
export const LINES = { good: "好棒！", wow: "哇！", great: "太厲害了！", cheer: "一起加油！", cheer2: "加油！加油！" };
export const ALLOWED = new Set(Object.values(LINES));
export function voiceLines() { return { say: [], talk: [...ALLOWED] }; }

// ---------- 幾何（照抄 js/zhuyin-bubble.js 的座標：泡泡半徑＝1 單位、場地寬 16、偶數列 8 格、奇數列 7 格往右移半格、列距 √3） ----------
const NONE = -1;
const ROWS = 8;                          // 盤面最多 8 排（只會變少；補泡泡只補上面 4 排）
const MAXR = 9;
const RH = Math.sqrt(3);
const COLL = 1.7;                        // 飛行碰撞距離（同 bubble.js）
const ZONE_Y = 1 + (ROWS - 1) * RH + 1.45;   // 發射區（沙灘色）從這裡開始
const SHOOT_X = 8, SHOOT_Y = ZONE_Y + 2.35;
const FIELD_W = 16, FIELD_H = SHOOT_Y + 1.85;
const PILL_W = 9.4, PILL_H = 2.75;       // 發射台的算式泡泡（橢圓）
const A_MIN = 10 * Math.PI / 180, A_MAX = Math.PI - A_MIN;
const SPEED = 34;                        // 飛行速度（單位／秒）
const STEP = 0.5 * Math.PI / 180;        // 掃角度：0.5° 一步
const CNT_LV = 3;                         // 1～3 級算式下面有小圓點
const SNAP = 4 * Math.PI / 180;           // 12-07 櫻木：瞄準線離答案泡泡「打得到的角度」4° 以內＝吸過去（小孩手指瞄不了 1.5° 那麼準）
const MIN_RUN = 3;                       // 射得到＝至少連續 3 個角度（1.5°）都打得中
const LOW = 14;                          // 泡泡少於這麼多就先補滿上面 4 排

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

const mulberry = s => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const colorOf = v => "pp-c" + (((v % 9) + 9) % 9);   // 每個數字固定一個顏色（差 1、差 10 都不同色）
const digitsOf = v => (v >= 100 ? 3 : v >= 10 ? 2 : 1);
const SEEN = new Set();                                  // 這次開機已經做過手指示範的等級
// 時間（毫秒；動畫的部分 prefers-reduced-motion 時縮短）
const T = { first: 350, ready: 250, popStep: 80, drop: 700, after: 650, demo: 1500, forced: 600, finger: 520, endDrop: 1000, endWin: 2300, back: 1.35 };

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
  const pill = el("div", "pp-pill noann"); pill.setAttribute("role", "button"); pill.setAttribute("aria-label", "發射");
  pill.style.setProperty("--x", SHOOT_X); pill.style.setProperty("--y", SHOOT_Y);
  const pillT = el("span", "pp-pill-t"); const pillC = el("span", "pp-cnt"); pill.append(pillT, pillC);   // pillC：12-07 櫻木 1～3 級算式下面畫小圓點（可以數）
  field.append(zone, aimSvg, layer, ring, pill);
  const dots = el("div", "pp-dots"), dotEls = [];
  for (let i = 0; i < N_DEFAULT; i++) { const d = el("i", "pp-dot"); dots.appendChild(d); dotEls.push(d); }
  const fire = el("button", "pp-fire"); fire.type = "button"; fire.setAttribute("aria-label", "發射"); fire.appendChild(el("span", "pp-fire-ic", "🚀"));
  const finger = el("div", "pp-finger pp-hide", "👆"); finger.setAttribute("aria-hidden", "true");
  const fx = el("div", "pp-fx");
  const rot = el("div", "pp-rotate pp-hide"); rot.appendChild(el("div", "pp-rot-ico", "📱"));
  wrap.append(field, dots, fire, fx, finger, rot); root.appendChild(wrap);
  const bmap = new Map();                                  // key(r,c) → 泡泡元素
  let U = 30;                                              // 1 單位幾 px

  // ---------- 排版：橫放＝場地在中間、右邊進度＋🚀；直放＝上面進度、中間場地、下面 🚀 ----------
  function layout() {
    const rc = root.getBoundingClientRect(), W = rc.width || innerWidth, H = rc.height || innerHeight, vm = Math.min(W, H) / 100;
    const land = W >= H * 1.1;
    wrap.classList.toggle("pp-land", land); wrap.classList.toggle("pp-port", !land);
    wrap.style.setProperty("--vm", vm + "px");
    let u, fl, ft;
    const place = (e, x, y) => { e.style.left = x.toFixed(1) + "px"; e.style.top = y.toFixed(1) + "px"; };
    if (land) {
      const side = Math.max(124, 25 * vm);
      u = Math.min((H - 4 * vm) / FIELD_H, (W - 2 * side) / FIELD_W);
      fl = (W - FIELD_W * u) / 2; ft = (H - FIELD_H * u) / 2;
      const fr = fl + FIELD_W * u, pw = W - fr - 3 * vm, cx = fr + (W - fr) / 2;
      const ds = Math.max(14, Math.min(pw / 6.4, 7 * vm));
      wrap.style.setProperty("--ds", ds + "px"); dots.classList.add("pp-two");
      place(dots, cx, H * 0.27);
      const fs = Math.max(64, Math.min(pw * 0.78, 21 * vm, H * 0.3));
      wrap.style.setProperty("--fs", fs + "px"); place(fire, cx, H * 0.66);
    } else {
      const top = 17 * vm, bot = 24 * vm;
      u = Math.min((H - top - bot - 2 * vm) / FIELD_H, (W - 4 * vm) / FIELD_W);
      fl = (W - FIELD_W * u) / 2; ft = top + (H - top - bot - FIELD_H * u) / 2;
      const avail = W - 32 * vm - 3 * vm, ds = Math.max(12, Math.min(avail / 11.5, 6.5 * vm));
      wrap.style.setProperty("--ds", ds + "px"); dots.classList.remove("pp-two");
      place(dots, 32 * vm + avail / 2, 8.5 * vm);
      const fb = ft + FIELD_H * u, fs = Math.max(64, Math.min((H - fb) * 0.78, 20 * vm));
      wrap.style.setProperty("--fs", fs + "px"); place(fire, W / 2 + Math.min(W * 0.3, PILL_W * u * 0.5 + fs * 0.7), fb + (H - fb) / 2);
    }
    Object.assign(field.style, { left: fl + "px", top: ft + "px", width: FIELD_W * u + "px", height: FIELD_H * u + "px" });
    wrap.style.setProperty("--u", u + "px"); U = u;
    rot.classList.toggle("pp-hide", u >= 13);
    if (run && !run.done) showAim();
  }
  try { new ResizeObserver(() => layout()).observe(root); } catch (e) {}

  // ---------- 泡泡元素 ----------
  function paint(e, v) {
    e.className = "pp-b " + colorOf(v) + " pp-d" + digitsOf(v); e.dataset.v = v; e.textContent = "";
    e.appendChild(el("span", "pp-n", String(v)));
  }
  function bubbleEl(v, r, c) {
    const e = el("div", ""); paint(e, v); e.style.setProperty("--x", cellX(r, c)); e.style.setProperty("--y", cellY(r));
    layer.appendChild(e); bmap.set(key(r, c), e); return e;
  }
  function renderBoard(R) { layer.textContent = ""; bmap.clear(); each(R.g, (r, c, v) => bubbleEl(v, r, c)); }
  const popIn = e => anim(e, [{ transform: "scale(.2)", opacity: 0 }, { transform: "scale(1.12)", opacity: 1, offset: 0.7 }, { transform: "none", opacity: 1 }], { duration: mv(320), easing: "ease-out" });
  function setPill(q, shown) {
    const t = `${q.a} ${q.op === "+" ? "+" : "−"} ${q.b}${shown ? " = " + q.ans : ""}`;
    pillT.textContent = t; pill.style.setProperty("--k", Math.min(1.5, 13.2 / ([...t].length + 1.2)).toFixed(3));
    pill.classList.toggle("pp-shown", !!shown);
    const cnt = !!run && run.lv <= CNT_LV && q.a <= 10 && q.b <= 10;   // 1～3 級（10 以內）：加＝兩種顏色的點；減＝a 個點、最後 b 個變空心（拿走）
    pill.classList.toggle("pp-hascnt", cnt); pillC.textContent = "";
    if (cnt) {
      const dot = cls => pillC.appendChild(el("i", "pp-cd " + cls));
      if (q.op === "+") { for (let i = 0; i < q.a; i++) dot("pp-ca"); pillC.appendChild(el("b", "pp-cgap")); for (let i = 0; i < q.b; i++) dot("pp-cb"); }
      else for (let i = 0; i < q.a; i++) dot(i >= q.a - q.b ? "pp-cx" : "pp-ca");
      pill.style.setProperty("--k", Math.min(1.05, 13.2 / ([...t].length + 1.2)).toFixed(3));
    }
  }

  // ---------- 瞄準線 ----------
  function drawAim(mode) {                               // mode：aim＝自己瞄（白點）、demo＝示範（金色點＋那顆發亮的圈）、""＝不畫
    aimSvg.textContent = ""; ring.classList.remove("on");
    for (const e of layer.querySelectorAll(".pp-aimed")) e.classList.remove("pp-aimed");
    const R = run; if (!mode || !R) return null;
    const tr = trace(R.g, R.aim), pts = tr.pts;
    if (tr.hit) { const he = bmap.get(key(...tr.hit)); if (he) he.classList.add("pp-aimed"); }   // 瞄到的那顆描一圈白邊（看得出會打到哪一顆）
    const g = document.createElementNS(SVGNS, "g"); g.setAttribute("class", "pp-dotsln" + (mode === "demo" ? " pp-gold" : ""));
    let carry = 1.9;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], L = Math.hypot(x1 - x0, y1 - y0);
      let d = carry;
      for (; d < L; d += 0.95) { const c = document.createElementNS(SVGNS, "circle"); c.setAttribute("cx", (x0 + (x1 - x0) * d / L).toFixed(3)); c.setAttribute("cy", (y0 + (y1 - y0) * d / L).toFixed(3)); c.setAttribute("r", mode === "demo" ? 0.25 : 0.2); g.appendChild(c); }
      carry = d - L;
    }
    aimSvg.appendChild(g);
    const ar = document.createElementNS(SVGNS, "path");   // 發射口的小箭頭
    const a = R.aim, ux = Math.cos(a), uy = -Math.sin(a), px = -uy, py = ux, R0 = PILL_H * 0.5 + 0.15;
    const tip = [SHOOT_X + ux * (R0 + 0.8), SHOOT_Y + uy * (R0 + 0.8)], b1 = [SHOOT_X + ux * R0 + px * 0.55, SHOOT_Y + uy * R0 + py * 0.55], b2 = [SHOOT_X + ux * R0 - px * 0.55, SHOOT_Y + uy * R0 - py * 0.55];
    ar.setAttribute("d", `M${tip.join(",")}L${b1.join(",")}L${b2.join(",")}Z`); ar.setAttribute("class", "pp-arrow"); aimSvg.appendChild(ar);
    if (mode === "demo" && tr.hit) { ring.style.setProperty("--x", cellX(...tr.hit)); ring.style.setProperty("--y", cellY(tr.hit[0])); ring.classList.add("on"); }
    return tr;
  }
  const canAct = () => !!run && !run.done && (run.phase === "input" || run.phase === "forced") && !paused();
  function showAim() { const R = run; if (!R || R.done) return drawAim(""); return drawAim(canAct() || R.phase === "demo" || R.phase === "finger" ? (R.demoLine ? "demo" : "aim") : ""); }

  // ---------- 操作：拖曳瞄準、按 🚀（或點一下算式泡泡）發射 ----------
  let drag = null;                                         // { pid, onPill, x, y, moved }
  function cellAt(R, x, y) {                               // 半徑 1 單位內最近的那顆
    let best = null, bd = 1.05; each(R.g, (r, c) => { const d = Math.hypot(x - cellX(r, c), y - cellY(r)); if (d < bd) { bd = d; best = [r, c]; } }); return best;
  }
  const toUnits = e => { const r = field.getBoundingClientRect(); return [(e.clientX - r.left) / U, (e.clientY - r.top) / U]; };
  function aimAt(x, y) {
    const dx = x - SHOOT_X, dy = SHOOT_Y - y;
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return;
    let a = Math.atan2(dy, dx); if (a < 0) a = dx < 0 ? A_MAX : A_MIN;
    run.aim = Math.min(A_MAX, Math.max(A_MIN, a));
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
    drag.moved = true; if (Math.hypot(u[0] - drag.x, u[1] - drag.y) > 0.6) drag.far = true; run.demoLine = false; aimAt(...u); showAim();
  });
  const up = e => {
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.pid)) return;
    const d = drag; drag = null;
    if (d.onPill && !d.moved && e && e.type === "pointerup") shoot();   // 點一下算式泡泡（沒拖）＝發射
    else if (d.cell && !d.far && e && e.type === "pointerup") tapBubble(d.cell);   // 12-07 點一下某顆泡泡（沒拖）＝自動瞄準它、發射
  };
  field.addEventListener("pointerup", up); field.addEventListener("pointercancel", up); field.addEventListener("lostpointercapture", up);
  fire.addEventListener("click", () => shoot());

  // ---------- 一局 ----------
  const rndOf = () => (typeof api.seed === "number" ? mulberry(api.seed * 7919 + starts) : Math.random);
  const live = (R, st) => run === R && !R.done && R.step === st;
  function emit(kind, text, cb) {                        // 念一句：只准 ALLOWED 那五句（其他的一律不念）
    if (!ALLOWED.has(text)) { if (cb) later(cb, 0); return; }
    if (run) run.ev.push({ i: run.i, k: kind, text, t: Math.round(now()) });
    try { (kind === "talk" && api.talk ? api.talk : api.say)(text, cb); } catch (e) { if (cb) later(cb, 0); }
  }
  function wait(R, st, ms) {                              // 本局計時器（skip() 會讓這一步剩下的等待全部變 0）
    return new Promise(res => { const done = () => { R.pend.delete(done); res(); }; R.pend.add(done); later(done, R.fast === st ? 0 : Math.max(0, ms)); });
  }

  // 盤面：4～6 排。每格的數字從 P（這局的答案＋選項）抽；三成機會跟旁邊已經放好的一樣（會有一串一起破的爽感）
  function fillCell(R, r, c) {
    const nb = nbrs(r, c).filter(([a, b]) => R.g[a][b] !== NONE);
    R.g[r][c] = nb.length && R.rnd() < 0.3 ? R.g[nb[0][0]][nb[0][1]] : R.pool[Math.floor(R.rnd() * R.pool.length)];
  }
  function makeBoard(R) {
    R.g = emptyGrid(); const k = 4 + Math.floor(R.rnd() * 3);
    for (let r = 0; r < k; r++) for (let c = 0; c < rowLen(r); c++) if (r < k - 1 || R.rnd() < 0.6) fillCell(R, r, c);
  }
  function refill(R) {                                    // 泡泡太少：上面 4 排的空格補滿（第 0 排一定滿＝全部黏在天花板上）
    const add = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < rowLen(r); c++) if (R.g[r][c] === NONE) { fillCell(R, r, c); add.push([r, c]); }
    return add;
  }
  // 出題前：保證至少一顆答案泡泡射得到；這題的干擾答案沒在盤面上就補到射得到的位置。回傳改過／新增的格子
  function ensure(R) {
    const q = R.q, changed = [];
    if (countOf(R.g) < LOW) { changed.push(...refill(R)); R.ev.push({ i: R.i, k: "refill", n: changed.length }); }
    let map = reachMap(R.g).filter(e => e.run >= MIN_RUN);
    let ans = map.filter(e => e.v === q.ans);
    if (!ans.length) {
      const pick = bestOf(map.filter(e => e.bounces === 0)) || bestOf(map);
      if (pick) { R.g[pick.cell[0]][pick.cell[1]] = q.ans; changed.push(pick.cell); R.ev.push({ i: R.i, k: "ensure", cell: pick.cell.slice() }); }
      map = reachMap(R.g).filter(e => e.run >= MIN_RUN); ans = map.filter(e => e.v === q.ans);
    }
    const present = new Set(); each(R.g, (r, c, v) => present.add(v));
    const keepK = new Set(ans.map(e => key(...e.cell)));
    for (const w of (q.choices || []).filter(v => v !== q.ans)) {
      if (present.has(w)) continue;
      const spots = map.filter(e => e.v !== q.ans && !keepK.has(key(...e.cell)));
      const s = spots.length ? spots[Math.floor(R.rnd() * spots.length)] : null;
      if (!s) continue;
      R.g[s.cell[0]][s.cell[1]] = w; present.add(w); keepK.add(key(...s.cell)); changed.push(s.cell);
    }
    return changed;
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
    const pool = []; for (const q of round) for (const v of [q.ans, ...(q.choices || [])]) if (!pool.includes(v)) pool.push(v);
    run = { lv, round, rnd, pool, g: null, i: 0, q: null, right: 0, wrong: 0, wrongQ: 0, streak: 0, praiseN: 0, praiseAt: 2, step: 0, fast: -1, pend: new Set(), phase: "start", done: false,
      aim: Math.PI / 2, demoLine: false, shots: 0, misses: 0, extra: 0, ignored: 0, results: [], ev: [], won: null, glow: [], dim: false, popped: 0, dropped: 0 };
    const R = run;
    makeBoard(R); renderBoard(R);
    wrap.classList.remove("pp-end"); layer.classList.remove("pp-dim");
    for (const d of dotEls) d.className = "pp-dot";
    fire.classList.remove("pp-hint"); pill.classList.remove("pp-hide");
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
    pillT.textContent = ""; for (const d of dotEls) d.className = "pp-dot";
    try { for (const e of [finger, pill, fire]) for (const a of e.getAnimations()) a.cancel(); } catch (e) {}
  }

  // ---------- 一題 ----------
  async function question(R) {
    const st = ++R.step; R.q = R.round[R.i]; R.wrongQ = 0; R.phase = "build"; R.demoLine = false; R.aim = Math.PI / 2;
    setGlow(R, []); layer.classList.remove("pp-dim"); R.dim = false;
    setPill(R.q, false); anim(pill, [{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1.08)", opacity: 1, offset: 0.7 }, { transform: "translate(-50%,-50%)", opacity: 1 }], { duration: mv(360), easing: "ease-out" });
    dotEls.forEach((d, k) => d.classList.toggle("pp-cur", k === R.i));
    const changed = ensure(R);
    for (const [r, c] of changed) { const old = bmap.get(key(r, c)); if (old) { paint(old, R.g[r][c]); popIn(old); } else popIn(bubbleEl(R.g[r][c], r, c)); }
    if (changed.length) play("select", 1.2);
    await wait(R, st, T.first); if (!live(R, st)) return;
    if (R.i === 0 && !SEEN.has(R.lv)) { SEEN.add(R.lv); await showHow(R, st); if (!live(R, st)) return; }
    await wait(R, st, T.ready); if (!live(R, st)) return;
    R.phase = "input"; R.ev.push({ i: R.i, k: "ready", t: Math.round(now()) }); showAim();
  }
  // 手指示範（每一級這次開機的第一題）：手指在場地上拖一拖（瞄準線跟著動），停在答案泡泡上（金色線），再點一下 🚀（不真的發射）
  async function showHow(R, st) {
    R.phase = "finger"; R.ev.push({ i: R.i, k: "finger", t: Math.round(now()) });
    const wr = wrap.getBoundingClientRect();
    const fp = (x, y) => { const fr = field.getBoundingClientRect(); return [fr.left - wr.left + x * U, fr.top - wr.top + y * U]; };
    const at = ([x, y]) => { finger.style.left = x.toFixed(1) + "px"; finger.style.top = y.toFixed(1) + "px"; };
    finger.classList.remove("pp-hide", "pp-tap");
    for (const deg of [90, 128, 58, 90]) {
      const a = deg * Math.PI / 180, d = 5.8;
      at(fp(SHOOT_X + Math.cos(a) * d, SHOOT_Y - Math.sin(a) * d)); R.aim = a; R.demoLine = false; drawAim("aim");
      await wait(R, st, mv(T.finger)); if (!live(R, st)) { finger.classList.add("pp-hide"); return; }
    }
    const ans = bestOf(reachMap(R.g).filter(e => e.v === R.q.ans && e.run >= MIN_RUN));   // 12-07 櫻木：最後手指指到「寫著答案的那顆」（金色線＋發亮圈），教「要射答案」
    if (ans) {
      at(fp(cellX(...ans.cell), cellY(ans.cell[0]))); R.aim = ans.angle; R.demoLine = true; drawAim("demo"); setGlow(R, [ans.cell]);
      R.ev.push({ i: R.i, k: "fingerAns", cell: ans.cell.slice() });
      await wait(R, st, mv(T.finger * 2.2)); if (!live(R, st)) { finger.classList.add("pp-hide"); return; }
    }
    const fb = fire.getBoundingClientRect(); at([fb.left - wr.left + fb.width / 2, fb.top - wr.top + fb.height * 0.55]);
    finger.classList.add("pp-tap"); fire.classList.add("pp-hint"); play("tap", 1.2);
    await wait(R, st, mv(T.finger * 2)); finger.classList.add("pp-hide"); finger.classList.remove("pp-tap"); fire.classList.remove("pp-hint");
    if (!live(R, st)) return;
    R.aim = Math.PI / 2; R.demoLine = false; setGlow(R, []); drawAim("");
  }

  // ---------- 發射、飛行 ----------
  function tapBubble(cell) {                             // 點的那顆射得到：瞄準它最好打的角度直接發射；射不到：只留瞄準線（不發射）
    const R = run; if (!canAct()) return "locked";
    const b = bestOf(reachMap(R.g).filter(e => sameCell(e.cell, cell)));
    R.ev.push({ i: R.i, k: "tap", cell: cell.slice(), ok: !!b });
    if (!b) return "unreachable";
    R.aim = b.angle; R.demoLine = false; return shoot();
  }
  function assist(R) {                                   // 瞄準線會打空或打到別題的數字、但離答案泡泡 4° 以內＝吸過去
    const tr = trace(R.g, R.aim);
    if (tr.hit && (R.q.choices || [R.q.ans]).includes(R.g[tr.hit[0]][tr.hit[1]])) return;   // 已經瞄到答案或這題的選項（小孩自己選的）：不動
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
    assist(R);
    const tr = trace(R.g, R.aim), prev = R.phase, st = ++R.step;
    R.phase = "fly"; R.shots++; drag = null; drawAim(""); setGlowRing(false);
    try { if (api.stopVoice) api.stopVoice(); } catch (e) {}
    play("tap", 1.35); R.ev.push({ i: R.i, k: "fire", aim: +R.aim.toFixed(4), hit: tr.hit && tr.hit.slice(), t: Math.round(now()) });
    const v = tr.hit ? R.g[tr.hit[0]][tr.hit[1]] : null;
    const good = tr.hit && v === R.q.ans;
    const path = good ? tr.pts : tr.pts.concat(tr.pts.slice(0, -1).reverse());   // 答錯／沒打到：飛過去再原路彈回來
    const len = pathLen(tr.pts), ms = Math.round(mv(Math.max(240, len / SPEED * 1000)) * (good ? 1 : 1 + 1 / T.back));
    flyAlong(path, ms, len);
    wait(R, st, ms).then(() => { if (!live(R, st)) return; endFly(); land(R, st, tr, v, prev); });
    return tr.hit ? "fired" : "fired-miss";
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
    if (v !== R.q.ans && !(R.q.choices || []).includes(v)) {   // 12-07 打到的不是這題的選項（別題的數字）：彈回來、不算錯
      R.misses++; R.ev.push({ i: R.i, k: "other", v, cell: tr.hit.slice() }); play("pop", 0.6);
      R.phase = prev; showAim(); return;
    }
    R.ev.push({ i: R.i, k: "hit", v, cell: tr.hit.slice(), ok: v === R.q.ans });
    if (v === R.q.ans) right(R, tr.hit); else wrong(R, tr.hit, prev);
  }
  const sameCell = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  function setGlow(R, cells) {                            // 發亮的答案泡泡
    for (const e of layer.querySelectorAll(".pp-glow")) e.classList.remove("pp-glow");
    R.glow = cells.map(c => c.slice()); for (const c of cells) { const e = bmap.get(key(...c)); if (e) e.classList.add("pp-glow"); }
  }
  function setGlowRing(on) { if (!on) ring.classList.remove("on"); }

  async function right(R, cell) {
    const st = ++R.step, q = R.q, first = R.wrongQ === 0, i = R.i; R.phase = "feedback";
    if (first) { R.right++; R.streak++; } else R.streak = 0;
    R.results.push({ op: q.op, a: q.a, b: q.b, c: q.c, first, wrongQ: R.wrongQ });
    setGlow(R, []); layer.classList.remove("pp-dim"); R.dim = false; R.demoLine = false;
    // 破：那顆＋相連、同數字的（漣漪順序）；再把跟天花板斷開的掉下來
    const grp = flood(R.g, [cell], (a, b) => R.g[a][b] === q.ans);
    for (const [a, b] of grp) R.g[a][b] = NONE;
    const roots = []; for (let c = 0; c < 8; c++) if (R.g[0][c] !== NONE) roots.push([0, c]);
    const keep = new Set(flood(R.g, roots, (a, b) => R.g[a][b] !== NONE).map(([a, b]) => key(a, b)));
    const dropped = []; each(R.g, (a, b, w) => { if (!keep.has(key(a, b))) { dropped.push([a, b]); R.g[a][b] = NONE; } });
    R.popped += grp.length; R.dropped += dropped.length;
    R.ev.push({ i, k: "right", first, popped: grp.length, dropped: dropped.length });
    setPill(q, true); play("ok");
    const c0 = bmap.get(key(...cell)); if (c0) plus(c0, grp.length + dropped.length);
    grp.forEach(([a, b], k) => later(() => { if (run === R) { popEl(a, b); play("pop", Math.min(2.2, 1 + k * 0.15)); } }, mv(60 + k * T.popStep)));
    const tDrop = mv(80 + grp.length * T.popStep);
    if (dropped.length) later(() => { if (run === R) { play("flip"); dropEls(dropped); } }, tDrop);
    dotOn(R, i, first);
    if (first && R.streak % 3 === 0) { streakFx(R); emit("talk", LINES.great); }
    else if (first) { R.praiseN++; if (R.praiseN >= R.praiseAt) { R.praiseN = 0; R.praiseAt = 2 + Math.floor(R.rnd() * 2); emit("talk", R.rnd() < 0.5 ? LINES.good : LINES.wow); R.ev.push({ i, k: "praise" }); } }
    await wait(R, st, tDrop + mv(dropped.length ? T.drop : 250) + T.after); if (!live(R, st)) return;
    next(R);
  }
  async function wrong(R, cell, prev) {
    const st = ++R.step, e0 = bmap.get(key(...cell));
    if (e0) anim(e0, [{ transform: "translateX(0)" }, { transform: "translateX(-14%)" }, { transform: "translateX(11%)" }, { transform: "translateX(-6%)" }, { transform: "translateX(0)" }], { duration: mv(420), easing: "ease-out" });
    if (prev === "forced") {                               // 錯兩次以後再射歪：只彈回來、不再算錯；答案泡泡繼續亮
      R.extra++; R.ev.push({ i: R.i, k: "again" }); play("whoosh", 0.8);
      R.phase = "forced"; showAim(); return;
    }
    R.wrong++; R.wrongQ++; R.streak = 0; play("ng");
    R.ev.push({ i: R.i, k: "wrong", v: R.g[cell[0]][cell[1]], n: R.wrongQ });
    if (R.wrongQ === 1) {                                  // 第 1 次：示範——金色瞄準線自動指向一顆答案泡泡、那顆發亮；小孩再射
      R.phase = "demo"; emit("talk", LINES.cheer);
      const best = bestOf(reachMap(R.g).filter(e => e.v === R.q.ans));
      if (best) { R.aim = best.angle; R.demoLine = true; setGlow(R, [best.cell]); }
      showAim(); play("select");
      R.ev.push({ i: R.i, k: "demo", cell: best && best.cell.slice(), aim: best && +best.angle.toFixed(4) });
      await wait(R, st, mv(T.demo)); if (!live(R, st)) return;
      R.phase = "input"; showAim();
    } else {                                              // 第 2 次：只剩答案泡泡亮、其他變暗；自己瞄、自己射中才過
      R.phase = "demo"; R.demoLine = false; R.aim = Math.PI / 2;
      const cells = []; each(R.g, (r, c, v) => { if (v === R.q.ans) cells.push([r, c]); });
      setGlow(R, cells); layer.classList.add("pp-dim"); R.dim = true; drawAim("");
      emit("talk", LINES.cheer2); R.ev.push({ i: R.i, k: "forced", n: cells.length });
      await wait(R, st, mv(T.forced)); if (!live(R, st)) return;
      R.phase = "forced"; showAim();
    }
  }
  async function next(R) {
    const st = ++R.step; R.phase = "next";
    dotEls[R.i].classList.remove("pp-cur");
    R.i++;
    if (R.i >= R.round.length) { finish(R); return; }
    await wait(R, st, 50); if (!live(R, st)) return;
    question(R);
  }
  async function finish(R) {                              // 結算：剩下的泡泡全部掉下來＋星星
    const st = ++R.step; R.phase = "end"; drawAim(""); setGlow(R, []); layer.classList.remove("pp-dim");
    const all = []; each(R.g, (a, b) => all.push([a, b])); for (const [a, b] of all) R.g[a][b] = NONE;
    play("flip"); dropEls(all); pill.classList.add("pp-hide"); wrap.classList.add("pp-end");
    await wait(R, st, mv(T.endDrop)); if (!live(R, st)) return;
    const stars = starsOf(R.right, R.round.length);
    const bn = el("div", "pp-banner noann"); for (let k = 0; k < 3; k++) bn.appendChild(el("span", k < stars ? "on" : "", "★"));
    fx.appendChild(bn); play("win");
    for (let k = 0; k < 16; k++) { const c = el("i", "pp-conf " + colorOf(k)); c.style.left = (6 + (k * 61) % 88) + "%"; c.style.setProperty("--d", (k * 90) % 700 + "ms"); c.addEventListener("animationend", () => c.remove(), { once: true }); fx.appendChild(c); }
    await wait(R, st, T.endWin); if (!live(R, st)) return;
    layer.textContent = ""; bmap.clear();                  // 掉落動畫早就播完了；保險起見清掉
    R.done = true; R.phase = "done";
    const r = { lv: R.lv, stars, right: R.right, wrong: R.wrong, total: R.round.length }; R.won = r;
    try { api.onWin(r); } catch (e) { console.warn("[pop]", e); }
  }

  // ---------- 特效 ----------
  function popEl(a, b) {
    const e = bmap.get(key(a, b)); if (!e) return; bmap.delete(key(a, b));
    sparks(e, 6);
    const an = anim(e, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.35)", opacity: 0.8, offset: 0.4 }, { transform: "scale(.2)", opacity: 0 }], { duration: mv(300), easing: "ease-out", fill: "forwards" });
    if (an) an.onfinish = () => e.remove(); else e.remove();
  }
  function dropEls(list) {
    list.forEach(([a, b], i) => {
      const e = bmap.get(key(a, b)); if (!e) return; bmap.delete(key(a, b));
      const dist = (FIELD_H - cellY(a) + 3) * U, rot2 = (i % 2 ? 1 : -1) * (20 + (i * 37) % 50);
      const an = anim(e, [{ transform: "translate(0,0) rotate(0deg)", opacity: 1 }, { transform: `translate(${((i * 53) % 7 - 3) * 0.3 * U}px, ${dist}px) rotate(${rot2}deg)`, opacity: 0.2 }],
        { duration: mv(620 + (i % 4) * 60), delay: mv((i % 5) * 25), easing: "cubic-bezier(.4,0,.9,.6)", fill: "forwards" });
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
      const s = el("i", "pp-star " + colorOf(i), "★"); s.style.left = p.x + "px"; s.style.top = p.y + "px";
      const a = i / 12 * Math.PI * 2; s.style.setProperty("--sx", Math.cos(a) * p.w * 0.75 + "px"); s.style.setProperty("--sy", Math.sin(a) * p.w * 0.45 - p.w * 0.25 + "px");
      s.addEventListener("animationend", () => s.remove(), { once: true }); fx.appendChild(s);
    }
    anim(pill, [{ transform: "translate(-50%,-50%)" }, { transform: "translate(-50%,-50%) scale(1.15) rotate(-4deg)", offset: 0.4 }, { transform: "translate(-50%,-50%) rotate(3deg)", offset: 0.7 }, { transform: "translate(-50%,-50%)" }], { duration: mv(600) });
  }
  function dotOn(R, i, first) {
    const d = dotEls[i]; d.classList.add(first ? "pp-on" : "pp-help"); d.classList.remove("pp-cur");
    if (first) play("coin", 1.1);
    anim(d, [{ transform: "scale(1)" }, { transform: "scale(1.5)", offset: 0.5 }, { transform: "scale(1)" }], { duration: mv(380) });
  }

  // 💬 再念一次：題目不念（看算式），算式泡泡跳一下就好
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
      aim: R.aim, demoLine: R.demoLine, glow: R.glow.slice(), dim: R.dim, count: R.g ? countOf(R.g) : 0, board: boardList(), maxRow: Math.max(-1, ...boardList().map(x => x[0])),
      reachAns: reach.filter(e => R.q && e.v === R.q.ans).length, reach: reach.map(e => ({ cell: e.cell, v: e.v, run: e.run, bounces: e.bounces, angle: e.angle })),
      pill: pillT.textContent, results: R.results.slice(), popped: R.popped, dropped: R.dropped, dots: dotEls.map(d => (d.classList.contains("pp-on") ? 2 : d.classList.contains("pp-help") ? 1 : 0)) };
  }
  // 瞄準某一顆再發射（target：數字＝那個數字裡最好打的一顆；[r,c]＝那一格）。走正常的 shoot()（鎖住時回 "locked"）
  function shootAt(target) {
    const R = run; if (!R || R.done) return "nogame";
    if (!canAct()) { R.ignored++; return "locked"; }
    const map = reachMap(R.g);
    const cand = Array.isArray(target) ? map.filter(e => sameCell(e.cell, target)) : map.filter(e => e.v === target);
    const b = bestOf(cand); if (!b) return "unreachable";
    R.aim = b.angle; R.demoLine = false; showAim();
    return shoot();
  }
  const debug = {
    answer: () => (run && run.q ? shootAt(run.q.ans) : "nogame"),
    shootAt,
    shootWrong: () => { const R = run; if (!R || !R.q) return "nogame"; const map = reachMap(R.g).filter(e => e.v !== R.q.ans); const b = bestOf(map.filter(e => (R.q.choices || []).includes(e.v))) || bestOf(map); return b ? shootAt(b.cell) : "unreachable"; },
    aim: a => { if (!run) return null; run.aim = Math.min(A_MAX, Math.max(A_MIN, a)); run.demoLine = false; const tr = showAim(); return tr && tr.hit ? tr.hit.slice() : null; },
    fire: () => shoot(),
    predict: () => { if (!run || !run.g) return null; const t = trace(run.g, run.aim); return { hit: t.hit, bounces: t.bounces, v: t.hit ? run.g[t.hit[0]][t.hit[1]] : null }; },
    skip: () => { const R = run; if (!R) return false; R.fast = R.step; for (const d of [...R.pend]) d(); return true; },
    play: (lv, list) => { stop(); lv = Math.min(LV_MAX, Math.max(1, lv | 0 || 1)); starts++; const rnd = rndOf(); begin(lv, list ? normRound(list) : makeRound("pop", lv, N_DEFAULT, rnd), rnd); return true; },
    round: () => (run ? run.round.map(q => ({ op: q.op, a: q.a, b: q.b, c: q.c, ans: q.ans, choices: q.choices.slice() })) : null),
    events: () => (run ? run.ev.slice() : []),
    tune: o => Object.assign(T, o || {}),
    seen: () => [...SEEN], forget: () => SEEN.clear(),
    layout: () => ({ u: U, land: wrap.classList.contains("pp-land"), rot: !rot.classList.contains("pp-hide") }),
    geom: { FIELD_W, FIELD_H, SHOOT_X, SHOOT_Y, ROWS },
    sim: { trace, reachMap },
  };
  const api_ = { start, stop, sayCurrent, relayout: layout, state, debug };
  window.__zyPop = { state, ...debug, game: api_ };
  layout();
  return api_;
}
