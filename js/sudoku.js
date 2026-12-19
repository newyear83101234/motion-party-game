// 數獨小森林：畫面與玩法（出題邏輯在 sudoku-core.js）
import { CFG, rng, makePuzzle, nextMove, unitCells, peersOf, conflictOf, boxOf } from "./sudoku-core.js?v=2";
import * as RK from "./sudoku-rank.js?v=1";

const $ = (id) => document.getElementById(id);
const KEY = "sudokuKids.v2";
const N = 9;

// 三個地方都是正統 9×9 數獨（數字 1～9），差別只在空格多少
const WORLDS = [
  { id: "a", name: "小花園", icon: "🌷", age: "新手", desc: "空格比較少，第一次玩從這裡", blanks: [12, 14, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26] },
  { id: "b", name: "大森林", icon: "🌳", age: "進階", desc: "空格變多了，要多想一下", blanks: [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38] },
  { id: "c", name: "星星山", icon: "⛰️", age: "高手", desc: "空格很多，數獨小高手來挑戰", blanks: [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50] },
];
const worldOf = (id) => WORLDS.find((x) => x.id === id);
const UNIT_NAME = { row: "橫排", col: "直行", box: "框框" };

// ───── 存檔 ─────
const DEF = { stars: {}, pts: {}, sound: true, seenTut: false, cur: null, dev: "", name: "", me: null, pend: false };
function loadSave() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    const s = Object.assign({}, DEF, o && typeof o === "object" ? o : {});
    if (!s.stars || typeof s.stars !== "object") s.stars = {};
    // 排行榜用的分數：每關最好的一次。壞掉的值丟掉；以前玩過、只有星星沒有分數的關，補「難度分 × 星星」（沒有速度加分）
    const pts = {};
    const okKey = (k) => { const m = /^([abc])-(\d{1,2})$/.exec(k), w = m && worldOf(m[1]); return !!w && +m[2] < w.blanks.length; };   // 只收真的有的關卡
    if (s.pts && typeof s.pts === "object") for (const k in s.pts) { const v = s.pts[k]; if (okKey(k) && Number.isInteger(v) && v > 0 && v <= RK.MAX_PER_LEVEL) pts[k] = v; }
    for (const k in s.stars) { const st = s.stars[k] | 0; if (st > 0 && !pts[k] && okKey(k)) pts[k] = RK.WORLD_PTS[k[0]] * Math.min(3, st); }
    s.pts = pts;
    s.name = RK.cut8(typeof s.name === "string" ? s.name : "");
    if (!RK.okId(s.dev)) s.dev = "";
    s.me = s.me && Number.isFinite(s.me.rank) && Number.isFinite(s.me.best) && Number.isFinite(s.me.players) ? { rank: s.me.rank, best: s.me.best, players: s.me.players } : null;
    s.pend = !!s.pend;
    return s;
  } catch (e) { return Object.assign({}, DEF, { stars: {}, pts: {} }); }
}
const save = loadSave();
function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 無痕模式存不了就算了 */ } }
function totalPts() { let t = 0; for (const k in save.pts) t += save.pts[k] | 0; return t; }
function levelsDone() { let n = 0; for (const k in save.pts) if ((save.pts[k] | 0) > 0) n++; return n; }
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
function totalStars() { let t = 0; for (const k in save.stars) t += save.stars[k] | 0; return t; }

// ───── 小熊波波 ─────
const BEAR = '<svg viewBox="0 0 120 108" aria-hidden="true">' +
  '<circle cx="27" cy="24" r="17" fill="#b9743a"/><circle cx="93" cy="24" r="17" fill="#b9743a"/>' +
  '<circle cx="27" cy="25" r="8.5" fill="#f6cfa8"/><circle cx="93" cy="25" r="8.5" fill="#f6cfa8"/>' +
  '<ellipse cx="60" cy="60" rx="47" ry="43" fill="#d08d50"/>' +
  '<ellipse cx="60" cy="33" rx="30" ry="10" fill="#dc9d62" opacity=".7"/>' +
  '<circle cx="28" cy="74" r="8" fill="#ff9d8a" opacity=".65"/><circle cx="92" cy="74" r="8" fill="#ff9d8a" opacity=".65"/>' +
  '<ellipse cx="60" cy="76" rx="21" ry="16" fill="#fde7c8"/>' +
  '<ellipse cx="60" cy="67" rx="7" ry="5" fill="#4b2e1e"/>' +
  '<g class="e-open" fill="#4b2e1e"><circle cx="41" cy="55" r="5.5"/><circle cx="79" cy="55" r="5.5"/><circle cx="43" cy="53" r="1.8" fill="#fff"/><circle cx="81" cy="53" r="1.8" fill="#fff"/></g>' +
  '<g class="e-happy" fill="none" stroke="#4b2e1e" stroke-width="4" stroke-linecap="round"><path d="M34 58q7-9 14 0"/><path d="M72 58q7-9 14 0"/></g>' +
  '<g class="e-oops" fill="none" stroke="#4b2e1e" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M35 50l10 5-10 5"/><path d="M85 50l-10 5 10 5"/></g>' +
  '<path class="m-idle" d="M52 78q8 7 16 0" fill="none" stroke="#4b2e1e" stroke-width="3.5" stroke-linecap="round"/>' +
  '<path class="m-happy" d="M49 77q11 15 22 0z" fill="#e2544a" stroke="#4b2e1e" stroke-width="3" stroke-linejoin="round"/>' +
  '<circle class="m-think" cx="60" cy="82" r="3.5" fill="#4b2e1e"/>' +
  "</svg>";
document.querySelectorAll(".bear").forEach((b) => { b.innerHTML = BEAR; });

// ───── 聲音（全部現場合成，不用音檔） ─────
let AC = null;
function ac() {
  if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (C) AC = new C(); }
  if (AC && AC.state !== "running") AC.resume();   // iOS 被來電打斷後是 interrupted
  return AC;
}
function tone(freq, dur, type, vol, when) {
  if (!save.sound) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime + (when || 0);
  const o = a.createOscillator(), g = a.createGain();
  o.type = type || "triangle"; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol || 0.14, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.03);
}
const SCALE = [523, 587, 659, 698, 784, 880, 988, 1047, 1175];
const sfx = {
  tap() { tone(700, 0.06, "triangle", 0.07); },
  place(v) { tone(SCALE[v - 1], 0.2, "triangle", 0.16); tone(SCALE[v - 1] * 2, 0.14, "sine", 0.05, 0.04); },
  bad() { tone(220, 0.16, "sine", 0.16); tone(175, 0.22, "sine", 0.14, 0.11); },
  unit() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.16, "triangle", 0.12, i * 0.07)); },
  star(i) { tone(880 + i * 220, 0.3, "sine", 0.15); tone(1760 + i * 220, 0.2, "sine", 0.05, 0.05); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, "triangle", 0.15, i * 0.11)); },
  hint() { [988, 1319, 1568].forEach((f, i) => tone(f, 0.18, "sine", 0.1, i * 0.06)); },
};

// ───── 數字（每個數字一種顏色） ─────
function sym(v) { v = v | 0; return '<span class="num n' + v + '">' + v + "</span>"; }
function symName(v) { return String(v | 0); }

// 波波說話：tpl 裡的 {0}{1} 換成彩色數字
function say(tpl, mood, vals) {
  const vs = vals || [];
  $("bubble").innerHTML = tpl.replace(/\{(\d)\}/g, (m, k) => sym(vs[k]));
  const bear = $("coachBear");
  bear.dataset.mood = mood || "idle";
  bear.classList.remove("hop"); void bear.offsetWidth; bear.classList.add("hop");
}

// ───── 畫面切換 ─────
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("on", s.id === id));
}
function modal(id, on) { $(id).hidden = !on; }

// ───── 首頁 ─────
function initHome() {
  const box = $("floaters");
  const spots = [[6, 10], [84, 8], [3, 46], [88, 40], [10, 78], [80, 74], [30, 90], [66, 92]];
  box.innerHTML = spots.map((p, i) => {
    const s = 44 + ((i * 17) % 30);
    return '<span style="left:' + p[0] + "%;top:" + p[1] + "%;--s:" + s + "px;--r:" + (((i * 37) % 30) - 15) + "deg;--t:" + (4 + (i % 4)) +
      "s;--dx:" + (((i * 13) % 16) - 8) + "px;--dy:" + (10 + ((i * 7) % 10)) + 'px">' + sym(((i * 5) % 9) + 1) + "</span>";
  }).join("");
  syncToggles();
}
function syncToggles() {
  for (const id of ["sndBtn", "gSnd"]) $(id).setAttribute("aria-pressed", String(!!save.sound));
}
function toggleSound() { save.sound = !save.sound; persist(); syncToggles(); if (save.sound) sfx.tap(); }

// ───── 選關 ─────
function lvKey(wid, lv) { return wid + "-" + lv; }
function lvOpen(wid, lv) { return lv === 0 || save.stars[lvKey(wid, lv - 1)] > 0; }
function openMap() {
  winTok++; tutTok++;
  $("totalStars").textContent = totalStars();
  const cur = save.cur;
  const rb = $("resumeBtn");
  if (validCur(cur)) {
    const w = worldOf(cur.world);
    rb.hidden = false; rb.textContent = "繼續上次：" + w.name + " 第 " + (cur.level + 1) + " 關";
  } else rb.hidden = true;
  $("worlds").innerHTML = WORLDS.map((w) => {
    let firstNew = true;
    const lvs = w.blanks.map((b, i) => {
      const st = save.stars[lvKey(w.id, i)] | 0, open = lvOpen(w.id, i);
      const isNext = open && !st && firstNew;
      if (isNext) firstNew = false;
      return '<button class="lv' + (open ? "" : " lock") + (isNext ? " next" : "") + '" data-w="' + w.id + '" data-lv="' + i + '"' +
        ' aria-label="' + w.name + "第 " + (i + 1) + " 關" + (open ? "" : "（還沒打開）") + '">' + (open ? i + 1 : "") +
        '<span class="s">' + [1, 2, 3].map((k) => (k <= st ? "<b>★</b>" : "★")).join("") + "</span></button>";
    }).join("");
    return '<div class="world w' + w.id + '"><h3><span class="em">' + w.icon + "</span>" + w.name + "<small>" + w.age + "</small></h3><p>" + w.desc +
      '</p><div class="levels">' + lvs + "</div></div>";
  }).join("");
  show("map");
}
$("worlds").addEventListener("click", (e) => {
  const b = e.target.closest(".lv");
  if (!b) return;
  if (b.classList.contains("lock")) { sfx.bad(); b.classList.remove("nope"); void b.offsetWidth; b.classList.add("nope"); return; }
  sfx.tap();
  startLevel(b.dataset.w, +b.dataset.lv);
});

// ───── 一局遊戲的狀態 ─────
// grid 只放「對的」數字；放錯的數字記在 bad（紅字留在格子裡，可以改掉或擦掉）
const G = { world: "a", cfg: CFG[N], level: 0, sol: [], grid: [], given: [], notes: [], bad: [], mistakes: 0, hints: 0, secs: 0, sel: -1, hintAt: -1, noteMode: false, tut: -1, busy: false };
let cellEls = [];
let winTok = 0, tutTok = 0;   // 畫面切走後，還在等的計時器就不要再動畫面

function startLevel(wid, level, resume) {
  const w = worldOf(wid);
  if (!w) return;
  G.world = wid; G.cfg = CFG[N]; G.level = level; G.tut = -1;
  if (resume) {
    Object.assign(G, { sol: resume.sol, grid: resume.grid, given: resume.given, notes: resume.notes, bad: resume.bad, mistakes: resume.mistakes | 0, hints: resume.hints | 0, secs: Number.isFinite(resume.secs) && resume.secs > 0 ? Math.floor(resume.secs) : 0 });
  } else {
    const p = makePuzzle(N, w.blanks[level], rng((Date.now() ^ (Math.random() * 1e9)) >>> 0));
    G.sol = p.sol; G.grid = p.grid.slice(); G.given = p.grid.map((v) => (v ? 1 : 0)); G.notes = p.grid.map(() => 0); G.bad = p.grid.map(() => 0);
    G.mistakes = 0; G.hints = 0; G.secs = 0;
  }
  G.sel = -1; G.hintAt = -1; G.noteMode = false; G.busy = false;
  $("gName").textContent = w.name + " " + (level + 1);
  $("game").classList.remove("tut", "tut-talk");
  $("gSkip").hidden = true; $("coachBtn").hidden = true;
  $("noteBtn").setAttribute("aria-pressed", "false");
  buildBoard(); buildPal(); meter();
  winTok++; tutTok++;
  show("game");
  say(resume ? "歡迎回來！我們繼續吧。" : "點一個空格，再選數字！", "idle");
}
function saveCur() {
  if (G.tut >= 0) return;
  save.cur = { world: G.world, level: G.level, sol: G.sol, grid: G.grid, given: G.given, notes: G.notes, bad: G.bad, mistakes: G.mistakes, hints: G.hints, secs: G.secs };
  persist();
}
function validCur(c) {
  try {
    if (!c) return false;
    const w = worldOf(c.world), len = N * N;
    const ok = (a, f) => Array.isArray(a) && a.length === len && a.every(f);
    const good = !!w && Number.isInteger(c.level) && c.level >= 0 && c.level < w.blanks.length &&
      ok(c.sol, (v) => Number.isInteger(v) && v >= 1 && v <= N) &&
      ok(c.grid, (v, i) => v === 0 || v === c.sol[i]) &&
      ok(c.given, (v) => v === 0 || v === 1) &&
      ok(c.notes, (v) => Number.isInteger(v) && v >= 0) && c.grid.includes(0);
    if (good && !ok(c.bad, (v) => Number.isInteger(v) && v >= 0 && v <= N)) c.bad = new Array(len).fill(0);
    return good;
  } catch (e) { return false; }
}

function buildBoard() {
  const { n, bw, bh } = G.cfg;
  const board = $("board");
  board.innerHTML = '<div class="cells" style="--n:' + n + '"></div>';
  const wrap = board.firstChild;
  cellEls = [];
  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n), c = i % n;
    const b = document.createElement("button");
    b.className = "cell" + (G.given[i] ? " given" : "") + ((c + 1) % bw === 0 && c < n - 1 ? " er" : "") + ((r + 1) % bh === 0 && r < n - 1 ? " eb" : "");
    b.dataset.i = i;
    wrap.appendChild(b); cellEls.push(b);
    paint(i);
  }
}
function paint(i, pop) {
  const el = cellEls[i], v = G.grid[i], bad = v ? 0 : G.bad[i];
  el.classList.toggle("wrong", !!bad);
  if (bad) { el.innerHTML = '<span class="v' + (pop ? " pop" : "") + '">' + sym(bad) + "</span>"; el.setAttribute("aria-label", "寫錯的 " + bad); return; }
  if (v) { el.innerHTML = '<span class="v' + (pop ? " pop" : "") + '">' + sym(v) + "</span>"; el.setAttribute("aria-label", symName(v)); return; }
  el.setAttribute("aria-label", "空格");
  const m = G.notes[i];
  if (!m) { el.innerHTML = ""; return; }
  const n = G.cfg.n;
  let h = '<span class="notes" style="--nc:3">';
  for (let k = 1; k <= n; k++) h += "<span>" + (m & (1 << k) ? sym(k) : "") + "</span>";
  el.innerHTML = h + "</span>";
}
function buildPal() {
  const n = G.cfg.n, pal = $("pal");
  pal.className = "pal n" + n; pal.style.setProperty("--pn", n);
  let h = "";
  for (let v = 1; v <= n; v++) h += '<button class="pb" data-v="' + v + '" aria-label="' + symName(v) + '">' + sym(v) + "<em></em></button>";
  pal.innerHTML = h; palCounts();
}
function palCounts() {
  const n = G.cfg.n, cnt = new Array(n + 1).fill(0);
  for (const v of G.grid) cnt[v]++;
  $("pal").querySelectorAll(".pb").forEach((b) => {
    const left = n - cnt[+b.dataset.v];
    b.classList.toggle("done", left === 0);
    b.querySelector("em").textContent = left;
  });
}
function starsNow() {
  const n = G.cfg.n, p = G.mistakes + G.hints * 2;
  return p <= Math.floor(n / 3) ? 3 : p <= n ? 2 : 1;
}
function meter() {
  const s = starsNow();
  $("gStars").innerHTML = [1, 2, 3].map((k) => '<i class="' + (k <= s ? "" : "off") + '">★</i>').join("");
}
function clearMarks() { for (const el of cellEls) el.classList.remove("hl", "target"); G.hintAt = -1; }
function refreshSel() {
  for (const el of cellEls) el.classList.remove("sel", "peer", "same");
  const i = G.sel;
  if (i < 0) return;
  cellEls[i].classList.add("sel");
  for (const j of peersOf(G.cfg, i)) cellEls[j].classList.add("peer");
  const v = G.grid[i];
  if (v) G.grid.forEach((x, j) => { if (x === v && j !== i) cellEls[j].classList.add("same"); });
}
function flash(el, cls, ms) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }

// ───── 玩家操作 ─────
$("board").addEventListener("click", (e) => {
  const b = e.target.closest(".cell");
  if (!b || G.busy) return;
  const i = +b.dataset.i;
  if (G.tut >= 0) {
    const st = TUT[G.tut];
    if (st.target === undefined) return;
    if (i !== st.target) { say("點那個亮亮的格子喔！", "think"); flash(cellEls[st.target], "shake", 400); return; }
  } else if (G.hintAt >= 0 && i !== G.hintAt) clearMarks();
  G.sel = i; sfx.tap(); refreshSel();
});
$("pal").addEventListener("click", (e) => {
  const b = e.target.closest(".pb");
  if (b) pick(+b.dataset.v);
});
function pick(v) {
  if (G.busy || v < 1 || v > N) return;
  const i = G.sel;
  if (i < 0 || G.grid[i]) { say(G.tut >= 0 ? "先點亮亮的格子，再選數字喔！" : "先點一個空空的格子喔！", "think"); sfx.tap(); return; }
  if (G.noteMode) { G.bad[i] = 0; G.notes[i] ^= 1 << v; paint(i); sfx.tap(); saveCur(); return; }
  if (G.sol[i] === v) { place(i, v); return; }
  // 放錯了：跟一般數獨一樣，數字會留在格子裡（紅色），可以直接改成別的數字，或用橡皮擦擦掉
  const again = G.bad[i] === v;
  G.bad[i] = v; G.notes[i] = 0; paint(i, !again);
  if (G.tut < 0) { if (!again) G.mistakes++; meter(); saveCur(); }
  sfx.bad(); flash(cellEls[i], "shake", 400);
  const cf = conflictOf(G.grid, G.cfg, i, v);
  if (cf) { flash(cellEls[cf.i], "clash", 900); say("這個" + UNIT_NAME[cf.type] + "已經有 {0} 了喔，換一個數字試試！", "oops", [v]); }
  else say("{0} 放這裡的話，別的格子會卡住。再想想看！", "oops", [v]);
}
function erase() {
  if (G.busy) return;
  const i = G.sel;
  sfx.tap();
  if (i < 0) { say("先點一格寫錯的數字，我再幫你擦掉。", "think"); return; }
  if (G.given[i]) { say("這是題目給的數字，不能擦喔！", "think"); return; }
  if (G.grid[i]) { say("這格已經答對了，不用擦喔！", "happy"); return; }
  if (!G.bad[i] && !G.notes[i]) { say("這格是空的，沒有東西可以擦。", "think"); return; }
  G.bad[i] = 0; G.notes[i] = 0; paint(i); saveCur();
  say("擦掉了，再試一次！", "idle");
}
const PRAISE = ["答對了！", "好棒！", "就是這樣！", "你好厲害！", "沒錯！"];
function place(i, v, byHint) {
  G.grid[i] = v; G.notes[i] = 0; G.bad[i] = 0;
  for (const j of peersOf(G.cfg, i)) { if (G.notes[j] & (1 << v)) { G.notes[j] &= ~(1 << v); paint(j); } }
  clearMarks(); paint(i, true); palCounts(); sfx.place(v); refreshSel();
  // 排／行／框排滿了就亮一下
  const n = G.cfg.n, r = Math.floor(i / n), c = i % n;
  const lit = new Set();
  let doneUnits = 0;
  for (const [type, idx] of [["row", r], ["col", c], ["box", boxOf(G.cfg, r, c)]]) {
    const cells = unitCells(G.cfg, type, idx);
    if (cells.every((j) => G.grid[j])) { doneUnits++; cells.forEach((j) => lit.add(j)); }
  }
  if (lit.size) {
    setTimeout(() => sfx.unit(), 120);
    [...lit].forEach((j, k) => { cellEls[j].style.setProperty("--d", k * 0.04 + "s"); flash(cellEls[j], "spark", 700 + k * 40); });
  }
  if (G.tut >= 0) { tutPlaced(); return; }
  saveCur();
  if (G.grid.indexOf(0) === -1) { win(); return; }
  if (byHint) say("我幫你放好了！下一個換你試試看。", "happy");
  else if (doneUnits) say("哇！一整個排滿了，好漂亮！", "happy");
  else say(PRAISE[Math.floor(Math.random() * PRAISE.length)], "happy");
}

// ───── 提示：第一次告訴你看哪裡、為什麼；再按一次才幫忙放 ─────
function hint() {
  if (G.busy || G.tut >= 0) return;
  const m = nextMove(G.grid, G.cfg);
  if (!m) return;
  if (G.hintAt === m.i) { G.hints++; meter(); place(m.i, m.v, true); return; }
  clearMarks();
  G.hintAt = m.i; G.sel = m.i; refreshSel(); sfx.hint();
  if (m.unit) for (const j of unitCells(G.cfg, m.unit.type, m.unit.idx)) cellEls[j].classList.add("hl");
  cellEls[m.i].classList.add("target");
  const tail = "<br>想不到的話，再按一次提示。";
  if (m.why === "last") say("看亮亮的這個" + UNIT_NAME[m.unit.type] + "，只剩一格空的！少了哪個數字呢？" + tail, "think");
  else if (m.why === "only") say("看這一格！它的橫排、直行和框框裡，別的數字都出現過了，只剩一個能放。" + tail, "think");
  else say("在亮亮的這個" + UNIT_NAME[m.unit.type] + "裡，{0} 只有這一格可以放喔！", "think", [m.v]);
}
function toggleNotes() {
  G.noteMode = !G.noteMode;
  $("noteBtn").setAttribute("aria-pressed", String(G.noteMode));
  sfx.tap();
  say(G.noteMode ? "小筆記打開了：先把「可能是幾」小小的記在格子裡，不算答錯喔。" : "小筆記關掉了，現在選的數字會直接填上去。", "idle");
}

// ───── 過關 ─────
function win() {
  G.busy = true;
  const s = starsNow(), key = lvKey(G.world, G.level);
  save.stars[key] = Math.max(save.stars[key] | 0, s);
  const w0 = worldOf(G.world), secs = G.secs, got = RK.levelPts(G.world, w0.blanks[G.level], s, secs), old = save.pts[key] | 0;
  if (got > old) { save.pts[key] = got; save.pend = true; }
  save.cur = null; persist();
  const tok = ++winTok;
  cellEls.forEach((el, k) => { el.style.setProperty("--d", (k % G.cfg.n) * 0.05 + Math.floor(k / G.cfg.n) * 0.05 + "s"); flash(el, "spark", 1600); });
  say("全部填好了！", "happy");
  setTimeout(() => {
    if (tok !== winTok || !$("game").classList.contains("on")) return;
    sfx.win(); confetti();
    $("winStars").innerHTML = [1, 2, 3].map((k) => '<i class="' + (k <= s ? "on" : "") + '" style="--d:' + (0.25 + k * 0.28) + 's">★</i>').join("");
    for (let k = 0; k < s; k++) setTimeout(() => sfx.star(k), 900 + k * 280);
    const title = s === 3 ? "太厲害了！" : s === 2 ? "過關了，好棒！" : "過關了！";
    $("winTitle").textContent = title;
    let msg = s === 3 ? "拿到三顆星星，你是數獨小高手！" : "再玩一次，試試看能不能拿三顆星星！";
    $("winAgain").hidden = s === 3;
    $("winMsg").innerHTML = msg;
    const w = worldOf(G.world);
    $("winNext").hidden = G.level + 1 >= w.blanks.length;
    const mm = Math.floor(secs / 60), ss = secs % 60;
    $("winPts").textContent = "用了 " + (mm ? mm + " 分 " : "") + ss + " 秒・這一關 " + fmt(got) + " 分" + (got > old && old > 0 ? "（新紀錄！）" : "") + "・總分 " + fmt(totalPts());
    $("winRank").textContent = "🌏 上傳成績到排行榜…";
    pushScore().then((r) => {
      if (tok !== winTok) return;
      $("winRank").textContent = !r ? "沒網路，成績等等會補上傳" : r.rank === 1 ? "🥇 排行第一名！（共 " + r.players + " 人）" : "🏆 排行第 " + r.rank + " 名（共 " + r.players + " 人）";
    });
    modal("win", true);
  }, 900);
}

// ───── 彩帶 ─────
let fxRun = 0;
function confetti() {
  const cv = $("fx"), ctx = cv.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr;
  const colors = ["#ff7a59", "#4fc6a4", "#ffc83a", "#63bdf2", "#e85d9a", "#ffffff"];
  const ps = [];
  for (let i = 0; i < 130; i++) {
    ps.push({ x: W / 2 + (Math.random() - 0.5) * W * 0.5, y: H * 0.35, vx: (Math.random() - 0.5) * 16 * dpr, vy: (-Math.random() * 15 - 4) * dpr,
      s: (6 + Math.random() * 8) * dpr, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[i % colors.length], round: i % 3 === 0 });
  }
  const run = ++fxRun, t0 = performance.now();
  (function step(now) {
    if (run !== fxRun) return;
    ctx.clearRect(0, 0, W, H);
    const life = (now - t0) / 2600;
    if (life >= 1) { cv.width = cv.height = 0; return; }
    ctx.globalAlpha = life > 0.7 ? (1 - life) / 0.3 : 1;
    for (const p of ps) {
      p.vy += 0.42 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, 6.3); ctx.fill(); } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    requestAnimationFrame(step);
  })(t0);
}

// ───── 教學（可看可不看；隨時可以跳過） ─────
// ───── 排行榜（網路上所有玩家的總分；不用註冊，取個名字就能上榜） ─────
function devId() { if (!RK.okId(save.dev)) { save.dev = RK.newId(); persist(); } return save.dev; }
let pushing = null;
function pushScore() {   // 送總分上去；沒網路就記著（pend），下次開遊戲或打開排行榜時補送
  const t = totalPts(), nm = save.name;
  if (t <= 0) return Promise.resolve(null);
  if (pushing) return pushing.then((r) => (save.pend ? pushScore() : r));   // 等前一次送完；這段時間分數或名字又變了才再送一次
  pushing = RK.submit(devId(), nm, t, levelsDone()).then((r) => {
    pushing = null;
    if (r) { save.me = r; if (totalPts() <= t && save.name === nm) save.pend = false; } else save.pend = true;
    persist(); return r;
  });
  return pushing;
}
function meText(m) {
  const who = save.name || "玩家";
  return m && m.best > 0 ? who + " 現在第 " + m.rank + " 名（共 " + m.players + " 人）・總分 " + fmt(m.best) + " 分" : totalPts() > 0 ? who + " 的成績還沒傳上去，連上網路就會自動補傳" : who + " 還沒上榜，過一關就會上去喔！";
}
let rankRows = null, rankTok = 0;
function renderRank(emptyMsg) {
  const ol = $("rankList"); ol.textContent = "";
  const add = (cls, txt, li) => { const e = document.createElement("span"); e.className = cls; e.textContent = txt; li.appendChild(e); };
  if (!rankRows || !rankRows.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = emptyMsg || "還沒有人上榜，快來當第一名！"; ol.appendChild(li); return; }
  rankRows.forEach((r, i) => {
    const li = document.createElement("li"); if (r.is_me) li.className = "me";
    add("md", ["🥇", "🥈", "🥉"][i] || String(i + 1), li); add("nm", r.name || "玩家", li); add("sc", fmt(r.score), li); add("lvn", r.levels + " 關", li);
    ol.appendChild(li);
  });
}
async function loadRank() {
  const tok = ++rankTok;
  if (save.pend || (totalPts() > 0 && !save.me)) await pushScore();
  const rows = await RK.board(devId());
  if (tok !== rankTok) return;
  if (rows) { rankRows = rows; renderRank(); } else { rankRows = null; renderRank("連不上網路，等等再看看"); }
  if (totalPts() > 0) {
    const m = await RK.me(devId());
    if (tok !== rankTok) return;
    if (m) { save.me = m; persist(); }
    if (m !== null) $("rankMe").textContent = meText(m || null);
  }
}
function openRank() {
  $("rankName").value = save.name;
  renderRank("讀取中…");
  $("rankMe").textContent = meText(save.me);
  modal("rank", true);
  loadRank();
}
function closeRank() { rankTok++; modal("rank", false); }
function renameMe() {   // 改完名字（離開輸入框）才送出，不要每打一個字就送一次
  const v = RK.cut8($("rankName").value);
  $("rankName").value = v;
  if (v === save.name) return;
  save.name = v; save.pend = totalPts() > 0; persist();
  $("rankMe").textContent = meText(save.me);
  if (rankRows) { rankRows.forEach((r) => { if (r.is_me) r.name = v || "玩家"; }); renderRank(); }
  if (!$("rank").hidden) loadRank();
}

const TUT_SOL = "534678912672195348198342567859761423426853791713924856961537284287419635345286179".split("").map(Number);
const TUT_BLANK = [8, 72, 40];
const TUT = [
  { say: "嗨！我是小熊波波！數獨就是把 1 到 9 填進格子的遊戲，我教你玩！", mood: "happy" },
  { say: "規則一：每一個橫排，1 到 9 每個數字只能出現一次。", hl: ["row", 1] },
  { say: "規則二：每一個直行，也是每個數字只能出現一次。", hl: ["col", 1] },
  { say: "規則三：粗粗的框框裡，也是每個數字只能出現一次。", hl: ["box", 0] },
  { say: "換你試試看！這個橫排少了哪個數字？先點亮亮的格子，再點數字。", hl: ["row", 0], target: 8 },
  { say: "答對了！再來，這個直行少了哪個數字呢？", hl: ["col", 0], target: 72, mood: "happy" },
  { say: "好棒！最後一個，這個框框裡少了哪個數字？", hl: ["box", 4], target: 40, mood: "happy" },
  { say: "你學會了！卡住就按「提示」；寫錯了可以直接改，或用「橡皮擦」擦掉。準備好了嗎？", mood: "happy", end: true },
];
function startTutorial() {
  G.cfg = CFG[N]; G.level = 0; G.sol = TUT_SOL.slice();
  G.grid = TUT_SOL.map((v, i) => (TUT_BLANK.includes(i) ? 0 : v));
  G.given = G.grid.map((v) => (v ? 1 : 0)); G.notes = G.grid.map(() => 0); G.bad = G.grid.map(() => 0);
  G.mistakes = 0; G.hints = 0; G.sel = -1; G.hintAt = -1; G.noteMode = false; G.busy = false;
  winTok++; tutTok++;
  $("gName").textContent = "小教學";
  $("gSkip").hidden = false;
  $("noteBtn").setAttribute("aria-pressed", "false");
  buildBoard(); buildPal(); meter();
  show("game");
  tutStep(0);
}
function tutStep(k) {
  G.tut = k;
  const st = TUT[k];
  const talk = st.target === undefined;
  $("game").classList.add("tut");
  $("game").classList.toggle("tut-talk", talk);
  clearMarks(); G.sel = -1; refreshSel();
  if (st.hl) for (const j of unitCells(G.cfg, st.hl[0], st.hl[1])) cellEls[j].classList.add("hl");
  if (!talk) cellEls[st.target].classList.add("target");
  const btn = $("coachBtn");
  btn.hidden = !talk; btn.textContent = st.end ? "開始玩！" : "下一步";
  say(st.say, st.mood || "idle");
}
function tutPlaced() {
  G.busy = true;
  const tok = ++tutTok;
  setTimeout(() => {
    if (tok !== tutTok || G.tut < 0) return;
    G.busy = false; tutStep(G.tut + 1);
    if (TUT[G.tut].end) confetti();
  }, 800);
}
function endTutorial() {
  G.tut = -1; save.seenTut = true; persist();
  $("game").classList.remove("tut", "tut-talk");
  $("gSkip").hidden = true; $("coachBtn").hidden = true;
  openMap();
}
$("coachBtn").addEventListener("click", () => {
  if (G.tut < 0) return;
  sfx.tap();
  if (TUT[G.tut].end) endTutorial(); else tutStep(G.tut + 1);
});
$("gSkip").addEventListener("click", () => { sfx.tap(); endTutorial(); });

// ───── 按鈕接線 ─────
$("playBtn").addEventListener("click", () => {
  ac(); sfx.tap();
  if (!save.seenTut) modal("ask", true); else openMap();
});
$("askYes").addEventListener("click", () => { modal("ask", false); save.seenTut = true; persist(); sfx.tap(); startTutorial(); });
$("askNo").addEventListener("click", () => { modal("ask", false); save.seenTut = true; persist(); sfx.tap(); openMap(); });
$("howBtn").addEventListener("click", () => { ac(); sfx.tap(); startTutorial(); });
$("sndBtn").addEventListener("click", toggleSound);
$("gSnd").addEventListener("click", toggleSound);
$("mapBack").addEventListener("click", () => { sfx.tap(); show("home"); });
$("resumeBtn").addEventListener("click", () => { sfx.tap(); const c = save.cur; if (validCur(c)) startLevel(c.world, c.level, c); else { save.cur = null; persist(); openMap(); } });
$("gBack").addEventListener("click", () => { sfx.tap(); if (G.tut >= 0) endTutorial(); else openMap(); });
$("hintBtn").addEventListener("click", hint);
$("noteBtn").addEventListener("click", toggleNotes);
$("eraseBtn").addEventListener("click", erase);
$("winAgain").addEventListener("click", () => { modal("win", false); sfx.tap(); startLevel(G.world, G.level); });
$("winNext").addEventListener("click", () => { modal("win", false); sfx.tap(); startLevel(G.world, G.level + 1); });
$("winMap").addEventListener("click", () => { modal("win", false); sfx.tap(); openMap(); });
$("winRank").addEventListener("click", () => { sfx.tap(); openRank(); });
$("rankBtn").addEventListener("click", () => { ac(); sfx.tap(); openRank(); });
$("rankClose").addEventListener("click", () => { sfx.tap(); closeRank(); });
$("rankName").addEventListener("change", renameMe);
$("rankName").addEventListener("blur", renameMe);
$("rankName").addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") e.target.blur(); });

// 鍵盤（電腦上玩）：數字鍵填數字、方向鍵移動、Backspace 擦掉
addEventListener("keydown", (e) => {
  if (!$("game").classList.contains("on") || !$("win").hidden || !$("rank").hidden) return;
  if (/^[1-9]$/.test(e.key)) { pick(+e.key); return; }
  if ((e.key === "Backspace" || e.key === "Delete") && G.tut < 0) { e.preventDefault(); erase(); return; }
  const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (!d || G.tut >= 0 || G.busy) return;
  e.preventDefault();
  const n = G.cfg.n, i = G.sel < 0 ? 0 : G.sel;
  const r = Math.min(n - 1, Math.max(0, Math.floor(i / n) + d[0])), c = Math.min(n - 1, Math.max(0, (i % n) + d[1]));
  G.sel = G.sel < 0 ? 0 : r * n + c; refreshSel();
});

if (!validCur(save.cur)) save.cur = null;
initHome();
// 這一關玩了幾秒（只算真的在玩的時間：畫面切走、教學、過關動畫都不算）
setInterval(() => { if ($("game").classList.contains("on") && !document.hidden && !G.busy && G.tut < 0 && $("win").hidden && $("rank").hidden && $("ask").hidden && G.secs < 86400) G.secs++; }, 1000);
if (save.pend && totalPts() > 0) pushScore();   // 上次沒傳成功的成績，開遊戲時補傳

// 測試用（線上不影響）
window.__sudoku = { G, save, TUT, WORLDS, startLevel, startTutorial, hint, pick, erase, RK, totalPts, pushScore, openRank };
