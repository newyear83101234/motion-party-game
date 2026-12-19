// 數獨小森林：畫面與玩法（出題邏輯在 sudoku-core.js）
import { CFG, rng, makePuzzle, nextMove, unitCells, peersOf, conflictOf, boxOf } from "./sudoku-core.js?v=2";
import * as RK from "./sudoku-rank.js?v=3";

const $ = (id) => document.getElementById(id);
const KEY = "sudokuKids.v2";
const N = 9;
const MAX_MISS = 3;   // 12-19 阿葉：每關只能錯 3 次（第 3 次錯就要重來），避免亂按也能過

// 三個地方都是正統 9×9 數獨（數字 1～9），差別只在空格多少
const WORLDS = [
  { id: "a", name: "小花園", icon: "🌷", age: "新手", desc: "空格比較少，第一次玩從這裡", blanks: [12, 14, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26] },
  { id: "b", name: "大森林", icon: "🌳", age: "進階", desc: "空格變多了，要多想一下", blanks: [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38] },
  { id: "c", name: "星星山", icon: "⛰️", age: "高手", desc: "空格很多，數獨小高手來挑戰", blanks: [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50] },
];
const worldOf = (id) => WORLDS.find((x) => x.id === id);
const UNIT_NAME = { row: "橫排", col: "直行", box: "框框" };

// ───── 存檔 ─────
// 12-19 阿葉定案：名字就是帳號。輸入名字就帶出這個名字上次玩到的地方（星星、玩到一半的那一局、看過教學沒）。
// 最上層的 stars／cur／seenTut 是「現在這位」的；其他名字的收在 accts 裡，換名字時互換。雲端也用名字同步星星（只會合併變多）。
const DEF = { stars: {}, sound: true, seenTut: false, cur: null, name: "", accts: {}, pendT: [], pendP: false };
const MAX_ACCTS = 12, MAX_PEND = 30;
const okKey = (k) => { const m = /^([abc])-(\d{1,2})$/.exec(k), w = m && worldOf(m[1]); return !!w && +m[2] < w.blanks.length; };   // 只收真的有的關卡
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function cleanStars(o) {
  const out = {};
  if (o && typeof o === "object") for (const k in o) { const v = o[k]; if (okKey(k) && Number.isInteger(v) && v >= 1 && v <= 3) out[k] = v; }
  return out;
}
function loadSave() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    const s = Object.assign({}, DEF, o && typeof o === "object" ? o : {});
    s.stars = cleanStars(s.stars);
    s.sound = s.sound !== false; s.seenTut = !!s.seenTut;
    s.name = RK.cut8(typeof s.name === "string" ? s.name : "");
    const accts = Object.create(null);   // 名字是使用者輸入的：不要讓 toString 這種名字撞到物件內建的東西
    if (s.accts && typeof s.accts === "object" && !Array.isArray(s.accts)) {
      for (const k of Object.keys(s.accts).slice(0, MAX_ACCTS)) {
        const a = s.accts[k], nm = RK.cut8(k);
        if (!nm || nm !== k || !a || typeof a !== "object") continue;
        accts[nm] = { stars: cleanStars(a.stars), cur: a.cur || null, seenTut: !!a.seenTut, t: Number.isFinite(a.t) && a.t > 0 ? a.t : 0 };
      }
    }
    s.accts = accts;
    s.pendT = Array.isArray(s.pendT) ? s.pendT.filter((p) => p && typeof p === "object" && RK.cut8(p.n) && RK.LEVEL_RE.test(p.l) && Number.isInteger(p.s) && p.s >= RK.MIN_SECS && p.s <= RK.MAX_SECS).slice(-MAX_PEND).map((p) => ({ n: RK.cut8(p.n), l: p.l, s: p.s })) : [];
    s.pendP = !!s.pendP;
    for (const k of ["pts", "dev", "me", "pend", "speech"]) delete s[k];   // 舊版留下的欄位
    return s;
  } catch (e) { return Object.assign({}, DEF, { stars: {}, accts: Object.create(null), pendT: [] }); }
}
const save = loadSave();
function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* 無痕模式存不了就算了 */ } }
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
    const p = makePuzzle(N, w.blanks[level], rng(20261219 + WORLDS.indexOf(w) * 1000 + level * 7));   // 每一關固定同一題：大家解同一題，比時間才公平
    G.sol = p.sol; G.grid = p.grid.slice(); G.given = p.grid.map((v) => (v ? 1 : 0)); G.notes = p.grid.map(() => 0); G.bad = p.grid.map(() => 0);
    G.mistakes = 0; G.hints = 0; G.secs = 0;
  }
  G.sel = -1; G.hintAt = -1; G.noteMode = false; G.busy = false;
  $("gName").textContent = w.name + " " + (level + 1);
  $("game").classList.remove("tut", "tut-talk");
  $("gSkip").hidden = true; $("coachBtn").hidden = true;
  $("noteBtn").setAttribute("aria-pressed", "false");
  buildBoard(); buildPal(); meter(); showTime();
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
    if (good && !(Number.isInteger(c.mistakes) && c.mistakes >= 0)) c.mistakes = 0;
    if (good && c.mistakes >= MAX_MISS) return false;   // 已經錯滿的局不能再接著玩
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
  const p = G.mistakes + G.hints * 2;   // 最多只能錯 2 次還活著，所以門檻跟著變嚴：幾乎沒錯才三顆星
  return p <= 1 ? 3 : p <= 4 ? 2 : 1;
}
function meter() {
  const s = starsNow();
  $("gStars").innerHTML = [1, 2, 3].map((k) => '<i class="' + (k <= s ? "" : "off") + '">★</i>').join("");
  const left = Math.max(0, MAX_MISS - G.mistakes);
  $("gLives").innerHTML = [1, 2, 3].map((k) => '<i class="' + (k <= left ? "" : "off") + '">♥</i>').join("");
  $("gLives").setAttribute("aria-label", "還可以錯 " + left + " 次");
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
  if (G.tut < 0 && G.mistakes >= MAX_MISS) { lose(); return; }
  const left = G.tut < 0 && !again ? MAX_MISS - G.mistakes : 0, warn = left === 1 ? "（只剩 1 次機會，想清楚再放！）" : left === 2 ? "（還可以錯 2 次）" : "";
  const cf = conflictOf(G.grid, G.cfg, i, v);
  if (cf) { flash(cellEls[cf.i], "clash", 900); say("這個" + UNIT_NAME[cf.type] + "已經有 {0} 了喔，換一個數字試試！" + warn, "oops", [v]); }
  else say("{0} 放這裡的話，別的格子會卡住。再想想看！" + warn, "oops", [v]);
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
// 錯滿 3 次：這一題結束，換一題重來（不算過關、不給分）
function lose() {
  G.busy = true;
  save.cur = null; persist();
  const tok = ++winTok;
  say("哎呀，錯 3 次了！", "oops");
  setTimeout(() => {
    if (tok !== winTok || !$("game").classList.contains("on")) return;
    modal("fail", true);
  }, 800);
}
function win() {
  G.busy = true;
  const s = starsNow(), key = lvKey(G.world, G.level);
  save.stars[key] = Math.max(save.stars[key] | 0, s);
  const hintFills = G.hints, total = RK.finalSecs(G.secs, hintFills), who = save.name;
  save.cur = null; save.pendP = true; persist();
  const sent = sendTime(who, key, total);
  syncProgress();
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
    $("winPts").textContent = "用了 " + RK.fmtTime(total) + (hintFills ? "（提示代填 " + hintFills + " 次，加 " + hintFills * RK.HINT_SECS + " 秒）" : "");
    $("winRank").textContent = "🌏 上傳成績到排行榜…";
    sent.then((r) => {
      if (tok !== winTok) return;
      $("winRank").textContent = !who ? "寫了名字才會上榜喔" : !r ? "沒網路，成績等等會補上傳" :
        (r.rank === 1 ? "🥇 這一關第一名！" : "🏆 這一關第 " + r.rank + " 名") + "（共 " + r.players + " 人）" + (r.best < total ? "・你最快 " + RK.fmtTime(r.best) : "");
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
// ───── 名字（帳號）、進度同步、每一關的時間排行 ─────
// 換成這個名字：把現在這位的進度收起來，拿出那個名字的進度
function setPlayer(name) {
  name = RK.cut8(name);
  if (!name || name === save.name) return;
  const nk = RK.nameKey(name);
  if (save.name && RK.nameKey(save.name) === nk) { save.name = name; persist(); return; }   // 只是大小寫不同：同一個帳號
  if (save.name) save.accts[save.name] = { stars: save.stars, cur: save.cur, seenTut: save.seenTut, t: Date.now() };
  // 還沒取過名字就玩過的舊進度：送給第一個名字。之後換名字，沒玩過的名字就從頭開始
  const hit = Object.keys(save.accts).find((k) => RK.nameKey(k) === nk);   // 英文不分大小寫
  const a = hit !== undefined ? save.accts[hit] : save.name ? { stars: {}, cur: null, seenTut: false } : { stars: save.stars, cur: save.cur, seenTut: save.seenTut };
  if (hit !== undefined) delete save.accts[hit];
  for (let keys = Object.keys(save.accts); keys.length >= MAX_ACCTS; keys = Object.keys(save.accts)) {   // 這台記太多名字了：最久沒玩的那個只留在雲端
    delete save.accts[keys.reduce((m, k) => ((save.accts[k].t || 0) < (save.accts[m].t || 0) ? k : m), keys[0])];
  }
  save.name = name; save.stars = cleanStars(a.stars); save.cur = validCur(a.cur) ? a.cur : null; save.seenTut = !!a.seenTut;
  save.pendP = true;
  persist();
}
const sameWho = (n) => RK.nameKey(save.name) === RK.nameKey(n);
// 跟雲端對一次星星（兩邊取比較多的）。回 true＝有連上
let syncing = null;
function syncProgress() {
  const name = save.name;
  if (!name) return Promise.resolve(false);
  if (syncing) return syncing.then(() => syncProgress());
  syncing = RK.idFor(name).then((id) => (sameWho(name) ? RK.progSync(id, name, save.stars) : null)).then((cloud) => {
    syncing = null;
    if (!cloud) { if (sameWho(name)) { save.pendP = true; persist(); } return false; }
    if (!sameWho(name)) return true;
    const c = cleanStars(cloud);
    let more = false;
    for (const k in c) { if (c[k] > (save.stars[k] | 0)) { save.stars[k] = c[k]; more = true; } }
    save.pendP = false; persist();
    if (more && $("map").classList.contains("on") && $("who").hidden) openMap();   // 晚到的雲端進度：選關畫面補上星星
    return true;
  }, () => { syncing = null; return false; });
  return syncing;
}
// 送這一關的時間；沒送成功就記在 pendT，之後補送
function sendTime(name, level, secs) {
  if (!name) return Promise.resolve(null);
  return RK.idFor(name).then((id) => RK.submit(id, name, level, secs)).then((r) => {
    if (!r) {
      const old = save.pendT.find((p) => RK.nameKey(p.n) === RK.nameKey(name) && p.l === level);
      if (old) old.s = Math.min(old.s, secs); else save.pendT.push({ n: name, l: level, s: secs });
      while (save.pendT.length > MAX_PEND) save.pendT.shift();
      persist();
    }
    return r;
  }, () => null);
}
let flushing = false;
async function flushPending() {
  if (flushing) return;
  flushing = true;
  try {
    for (const p of save.pendT.slice()) {
      const secs = p.s, id = await RK.idFor(p.n), r = await RK.submitEx(id, p.n, p.l, secs);
      if (!r.ok && !r.drop) break;   // 還是沒網路，下次再說
      const i = save.pendT.indexOf(p); if (i >= 0 && p.s === secs) save.pendT.splice(i, 1);
      persist();
    }
    if (save.pendP && save.name) await syncProgress();
  } catch (e) { /* 補送失敗不影響玩 */ } finally { flushing = false; }
}

// 開始玩之前：先寫名字
function openWho() {
  $("whoName").value = save.name;
  $("whoMsg").textContent = "";
  const box = $("whoList"); box.textContent = "";
  const names = [save.name].concat(Object.keys(save.accts)).filter((n, i, a) => n && a.findIndex((m) => RK.nameKey(m) === RK.nameKey(n)) === i).slice(0, 6);
  if (names.length > 1 || (names.length === 1 && !save.name)) {
    for (const n of names) { const b = document.createElement("button"); b.type = "button"; b.className = "chip link"; b.textContent = n; b.addEventListener("click", () => { $("whoName").value = n; sfx.tap(); }); box.appendChild(b); }
  }
  $("whoOk").disabled = false; $("whoOk").textContent = "開始！";
  modal("who", true);
}
let whoTok = 0;
async function confirmWho() {
  const name = RK.cut8($("whoName").value);
  $("whoName").value = name;
  if (!name) { $("whoMsg").textContent = "先寫一個名字喔！"; sfx.bad(); $("whoName").focus(); return; }
  sfx.tap();
  setPlayer(name);
  const tok = ++whoTok;
  $("whoOk").disabled = true; $("whoOk").textContent = "讀取中…";
  try { await Promise.race([syncProgress(), new Promise((r) => setTimeout(r, 3500))]); } catch (e) { /* 連不上就先用這台記得的進度 */ }   // 最多等 3.5 秒
  if (tok !== whoTok || $("who").hidden) return;
  modal("who", false);
  flushPending();
  if (!save.seenTut && totalStars() === 0) modal("ask", true); else openMap();
}
function closeWho() { whoTok++; modal("who", false); }

// 排行榜：選一關，看這一關最快的五位
let rankRows = null, rankTok = 0, rankKey = "a-0";
function renderRank(emptyMsg) {
  const ol = $("rankList"); ol.textContent = "";
  const add = (cls, txt, li) => { const e = document.createElement("span"); e.className = cls; e.textContent = txt; li.appendChild(e); };
  if (!rankRows || !rankRows.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = emptyMsg || "這一關還沒有人上榜，快來當第一名！"; ol.appendChild(li); return; }
  rankRows.forEach((r, i) => {
    const li = document.createElement("li"); if (r.is_me) li.className = "me";
    add("md", ["🥇", "🥈", "🥉"][i] || String(i + 1), li); add("nm", r.name || "玩家", li); add("sc", RK.fmtTime(r.secs), li);
    ol.appendChild(li);
  });
}
async function loadRank() {
  const tok = ++rankTok, key = rankKey, name = save.name;
  rankRows = null; renderRank("讀取中…");
  $("rankMe").textContent = name ? "" : "按「開始玩」寫名字，過關後就會上榜";
  await Promise.race([flushPending(), new Promise((r) => setTimeout(r, 2500))]);
  const id = name ? await RK.idFor(name) : null;
  const both = await Promise.all([RK.board(key, id), id ? RK.me(key, id) : Promise.resolve(null)]);
  if (tok !== rankTok) return;
  const rows = both[0], m = both[1];
  if (rows) { rankRows = rows; renderRank(); } else { renderRank("連不上網路，等等再看看"); return; }
  if (!id) return;
  $("rankMe").textContent = m ? name + " 這一關第 " + m.rank + " 名（共 " + m.players + " 人）・最快 " + RK.fmtTime(m.best) : m === false ? name + " 這一關還沒有成績" : "";
}
function openRank(key) {
  if (key && okKey(key)) rankKey = key;
  const m = /^([abc])-(\d+)$/.exec(rankKey);
  $("rankWorld").value = m[1]; $("rankLv").value = m[2];
  modal("rank", true);
  loadRank();
}
function closeRank() { rankTok++; modal("rank", false); }
function pickRank() { const k = $("rankWorld").value + "-" + $("rankLv").value; if (okKey(k)) { rankKey = k; loadRank(); } }
function showTime() { $("gTime").textContent = RK.fmtTime(G.secs); }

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
  if (!save.name) { winTok++; tutTok++; show("home"); openWho(); } else openMap();   // 從首頁按「怎麼玩」進來的，還沒寫名字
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
  openWho();   // 每次開始都先確認名字（換人玩就改名字）
});
$("whoOk").addEventListener("click", confirmWho);
$("whoCancel").addEventListener("click", () => { sfx.tap(); closeWho(); });
$("whoName").addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) confirmWho(); });
$("askYes").addEventListener("click", () => { modal("ask", false); save.seenTut = true; persist(); sfx.tap(); startTutorial(); });
$("askNo").addEventListener("click", () => { modal("ask", false); save.seenTut = true; persist(); sfx.tap(); openMap(); });
$("howBtn").addEventListener("click", () => { ac(); sfx.tap(); startTutorial(); });
$("sndBtn").addEventListener("click", toggleSound);
$("gSnd").addEventListener("click", toggleSound);
$("mapBack").addEventListener("click", () => { sfx.tap(); show("home"); });
$("resumeBtn").addEventListener("click", () => { sfx.tap(); const c = save.cur; if (validCur(c)) startLevel(c.world, c.level, c); else { save.cur = null; persist(); openMap(); } });
$("gBack").addEventListener("click", () => { sfx.tap(); if (G.tut >= 0) { endTutorial(); return; } if (!G.busy && save.cur && G.grid.includes(0)) saveCur(); openMap(); });
$("hintBtn").addEventListener("click", hint);
$("noteBtn").addEventListener("click", toggleNotes);
$("eraseBtn").addEventListener("click", erase);
$("winAgain").addEventListener("click", () => { modal("win", false); sfx.tap(); startLevel(G.world, G.level); });
$("winNext").addEventListener("click", () => { modal("win", false); sfx.tap(); startLevel(G.world, G.level + 1); });
$("winMap").addEventListener("click", () => { modal("win", false); sfx.tap(); openMap(); });
$("winRank").addEventListener("click", () => { sfx.tap(); openRank(lvKey(G.world, G.level)); });
$("failAgain").addEventListener("click", () => { modal("fail", false); sfx.tap(); startLevel(G.world, G.level); });
$("failMap").addEventListener("click", () => { modal("fail", false); sfx.tap(); openMap(); });
$("rankBtn").addEventListener("click", () => { ac(); sfx.tap(); openRank(); });
$("rankClose").addEventListener("click", () => { sfx.tap(); closeRank(); });
$("rankWorld").addEventListener("change", pickRank);
$("rankLv").addEventListener("change", pickRank);
$("rankWorld").innerHTML = WORLDS.map((w) => '<option value="' + w.id + '">' + w.name + "</option>").join("");
$("rankLv").innerHTML = WORLDS[0].blanks.map((b, i) => '<option value="' + i + '">第 ' + (i + 1) + " 關</option>").join("");

// 鍵盤（電腦上玩）：數字鍵填數字、方向鍵移動、Backspace 擦掉
addEventListener("keydown", (e) => {
  if (!$("game").classList.contains("on") || !$("win").hidden || !$("rank").hidden || !$("fail").hidden) return;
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
setInterval(() => { if ($("game").classList.contains("on") && !document.hidden && !G.busy && G.tut < 0 && $("win").hidden && $("rank").hidden && $("ask").hidden && $("fail").hidden && G.secs < 86400) { G.secs++; showTime(); } }, 1000);
if (save.pendT.length || (save.pendP && save.name)) flushPending();   // 上次沒傳成功的成績與進度，開遊戲時補傳

// 測試用（線上不影響）
window.__sudoku = { G, save, TUT, WORLDS, startLevel, startTutorial, hint, pick, erase, RK, openRank, setPlayer, syncProgress, flushPending, openWho };
