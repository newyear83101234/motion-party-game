// 方塊爆破 — 畫面、拖曳操作、特效、音效、存檔（遊戲規則全在 blocks-core.js）
import * as C from "./blocks-core.js?v=11";

const $ = id => document.getElementById(id);
const cv = $("cv"), ctx = cv.getContext("2d");
const bgCv = $("bg"), bgx = bgCv.getContext("2d", { alpha: false });
let W = 0, H = 0, DPR = 1, now = 0, bgT = -1e9;
const L = {};                 // 版面（layout() 算）
let game = null;              // createGame() 回傳的一局
let locked = false;           // 結束／過關演出中不能操作

// ── 存檔（localStorage 可能被擋，一律 try）──
const store = {
  get(k, d) { try { const v = localStorage.getItem("bb_" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("bb_" + k, JSON.stringify(v)); } catch { /* 存不了就算了 */ } },
  del(k) { try { localStorage.removeItem("bb_" + k); } catch { /* 同上 */ } },
};
const opts = Object.assign({ music: true, sound: true, vib: true }, store.get("opts", {}));
let best = 0;                 // 現在這位玩家的最高分（玩到一半破紀錄時先記在這裡，結束才記到玩家名下）
const adv = Object.assign({ done: [] }, store.get("adv", {}));   // done：過了的關卡號碼
if (!Array.isArray(adv.done)) adv.done = [];
adv.done = adv.done.filter(n => Number.isInteger(n));
if (!Number.isFinite(adv.wins)) adv.wins = 0;
let runId = 0;               // 每開一局 +1：結束／過關演出的計時器回來時比對，不是這局的就不演
let bestAtStart = 0, recordShown = false;

const cut8 = v => [...String(v || "")].slice(0, 8).join("");
let myName = "";              // 現在這位玩家的名字（見下面「玩家」）
// ── 每日挑戰進度：done = 過了的日期（20261015 這種數字）；連續天數從今天（或昨天）往回數 ──
const daily = Object.assign({ done: [] }, store.get("daily", {}));
if (!Array.isArray(daily.done)) daily.done = [];
daily.done = daily.done.filter(n => Number.isInteger(n));
function dayKeyOffset(off) { const d = new Date(); d.setDate(d.getDate() - off); return C.dateKey(d); }
function dailyStreak() {
  let off = daily.done.includes(dayKeyOffset(0)) ? 0 : 1, n = 0;   // 今天還沒玩不算斷
  while (daily.done.includes(dayKeyOffset(off))) { n++; off++; }
  return n;
}
// ── 統計（排行榜頁下面顯示）──
const stats = Object.assign({ games: 0, lines: 0, blocks: 0, bestCombo: 0, maxLines: 0, allClears: 0 }, store.get("stats", {}));
for (const k of Object.keys(stats)) if (!Number.isFinite(stats[k])) stats[k] = 0;

// ── 排行榜（雲端：Supabase 專案 block-blast-rank，東京）──
// 這把是 Supabase 的「publishable key」：設計上就是公開給網頁用的，不是秘密。
// 資料表本身不給讀寫；只能呼叫 bb_submit / bb_board / bb_me 三個函式（伺服器檢查分數範圍、名字長度、每個身分只留最高分）
const NET = { url: "https://vtfkmvnksnzxrlpmhidv.supabase.co/rest/v1/rpc/", key: "sb_publishable_v9oBuj-TyonYOCt0IzPDnA_73o1DPNT" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TEST_PRE = "00000000-0000-4000-8000-";   // 測試用身分（伺服器不讓它上榜）；測試時新增的玩家也要用這個開頭
function randHex(n) { return [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, "0")).join(""); }
function newId(testLike) {
  if (testLike) return TEST_PRE + randHex(6);
  try { return crypto.randomUUID(); } catch {
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
}
// ── 玩家：同一台手機／平板可能有好幾個人玩，每個人有自己的身分，上榜各算各的 ──
// 每位：{ id 雲端身分（隨機、只存在這台）, n 名字, b 最高分, me 上次查到的名次, pend 還沒傳上去的成績 }
const MAX_PLAYERS = 10;
const okMe = me => me && Number.isFinite(me.rank) && Number.isFinite(me.best) && Number.isFinite(me.players) ? { rank: me.rank, best: me.best, players: me.players } : null;
const okPend = p => p && Number.isFinite(p.s) && p.s > 0 ? { s: p.s, m: Number.isFinite(p.m) ? p.m : 0 } : null;
const okBest = b => Number.isFinite(b) && b > 0 ? b : 0;
let players = (() => {
  const raw = store.get("players", null);
  let list = Array.isArray(raw) ? raw.filter(p => p && typeof p.id === "string" && UUID_RE.test(p.id))
    .map(p => ({ id: p.id, n: cut8(cleanName(p.n)), b: okBest(p.b), me: okMe(p.me), pend: okPend(p.pend) })).slice(0, MAX_PLAYERS) : [];
  if (!list.length) {
    // 舊版（一台手機只有一個人）搬過來：原本的身分、名字、最高分都留給第一位玩家
    let d = store.get("dev", null);
    if (typeof d !== "string" || !UUID_RE.test(d)) d = newId(false);
    const first = { id: d, n: cut8(cleanName(store.get("name", ""))), b: okBest(store.get("best", 0)), me: okMe(store.get("me_cache", null)), pend: okPend(store.get("pending", null)) };
    // 有雲端榜之前就玩過的最高分：補上傳一次
    if (!store.get("synced", false) && first.b > 0 && !first.pend) first.pend = { s: first.b, m: stats.blocks };
    store.set("synced", true);
    list = [first];
  }
  return list;
})();
let curIdx = Math.max(0, players.findIndex(p => p.id === store.get("cur", null)));
let deviceId = "";            // 現在這位玩家的雲端身分
const P = () => players[curIdx];
function savePlayers() { store.set("players", players); store.set("cur", P().id); }
function usePlayer(i) {
  curIdx = i; const p = P();
  deviceId = p.id; myName = p.n; best = p.b; onlineMe = p.me;
  savePlayers();
}
function pickPlayer(i) {
  if (i !== curIdx && onlineTop) onlineTop.rows.forEach(r => { r.is_me = false; });   // 榜上「我」的標記是上一位的
  usePlayer(i);
}
// 把一筆成績記到某位玩家名下（先記在本機，再上傳）
function creditScore(p, s, m) {
  if (s > p.b) p.b = s;
  if (!p.pend || s > p.pend.s) p.pend = { s, m };
  if (p === P()) best = p.b;
  savePlayers();
}
// 新玩家：同名就是同一個人；還沒取名也沒成績的空位直接拿來用
function addPlayer(name) {
  const n = cut8(cleanName(name));
  if (!n) return -1;
  let i = players.findIndex(p => p.n === n);
  if (i >= 0) return i;
  i = players.findIndex(p => !p.n && !p.b && !p.me && !p.pend);
  if (i >= 0) { players[i].n = n; savePlayers(); return i; }
  if (players.length >= MAX_PLAYERS) { toast("這台最多 " + MAX_PLAYERS + " 位玩家"); return -1; }
  players.push({ id: newId(players[0].id.startsWith(TEST_PRE)), n, b: 0, me: null, pend: null });
  savePlayers();
  return players.length - 1;
}
// 改現在這位玩家的名字（雲端榜上的名字也跟著改；停手 1.2 秒才送，打字中不一直送）
function setName(v) {
  const p = P(); p.n = cut8(cleanName(v)); if (p === P()) myName = p.n; savePlayers();
  clearTimeout(setName.t); if (p.b > 0 || p.me) setName.t = setTimeout(() => netSubmit(0, 0, p), 1200);
}
// 玩家名牌列：點名字選人、「＋新玩家」打名字。opt = { label, sel 亮哪一位, locked 不能再改, onPick(i) }
function renderWho(box, opt) {
  box.innerHTML = "";
  const lab = document.createElement("span"); lab.className = "wholab"; lab.textContent = opt.label; box.appendChild(lab);
  players.forEach((p, i) => {
    const b = document.createElement("button"); b.className = "chip" + (i === opt.sel ? " on" : ""); b.textContent = p.n || "未取名";
    b.disabled = !!opt.locked; b.onclick = () => opt.onPick(i); box.appendChild(b);
  });
  if (opt.locked) return;
  const add = document.createElement("button"); add.className = "chip add"; add.textContent = "＋新玩家"; box.appendChild(add);
  add.onclick = () => {
    const inp = document.createElement("input"); inp.className = "chipin"; inp.maxLength = 8; inp.placeholder = "輸入名字"; inp.autocomplete = "off"; inp.enterKeyHint = "done";
    add.replaceWith(inp); inp.focus();
    let done = false, cancel = false;
    // 打到一半改點別人的名牌 → 當作取消（不要用半截名字建立玩家），而且不重畫名牌，那一下點擊才不會落空
    const onDown = e => { if (e.target !== inp && e.target.closest && e.target.closest(".chip")) cancel = true; };
    box.addEventListener("pointerdown", onDown, true);
    const fin = () => {
      if (done) return; done = true; box.removeEventListener("pointerdown", onDown, true);
      if (cancel || !cleanName(inp.value)) { inp.replaceWith(add); return; }
      const i = addPlayer(inp.value); if (i >= 0) opt.onPick(i); else renderWho(box, opt);
    };
    inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) inp.blur(); });   // 注音選字的 Enter 不算
    inp.addEventListener("blur", fin);
  };
}
async function rpc(fn, body, ms = 7000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(NET.url + fn, { method: "POST", headers: { apikey: NET.key, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    if (!r.ok) throw new Error(fn + " HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
let onlineTop = store.get("top_cache", null);   // { rows, at } 上次抓到的前五名（離線時顯示）
// 快取壞掉（rows 不是陣列、裡面有空的）就當作沒有，免得點名牌或畫排行時當掉
if (!onlineTop || !Array.isArray(onlineTop.rows) || onlineTop.rows.some(r => !r || typeof r !== "object")) onlineTop = null;
let onlineMe = null;                            // 現在這位玩家的名次 { rank, best, players }
usePlayer(curIdx);
// 上次結束畫面還沒選「這局是誰玩的」就關掉了：記給當時那位玩家
{ const w = okPend(store.get("over_wait", null)); if (w) creditScore(P(), w.s, w.m); store.del("over_wait"); }
// 送分數（預設送現在這位玩家的）：失敗（沒網路）就記下來，下次開遊戲／打開排行榜時補送
async function netSubmit(score, moves, p = P()) {
  try {
    const r = await rpc("bb_submit", { p_device: p.id, p_name: p.n || "玩家", p_score: Math.max(0, Math.round(score)), p_moves: Math.max(0, moves | 0) });
    const b = r[0] ? r[0].best : 0;
    if (p.pend && p.pend.s <= b) p.pend = null;
    if (b > 0) p.me = { rank: r[0].rank, best: b, players: r[0].players };
    if (p === P()) onlineMe = p.me;
    savePlayers();
    return b > 0 ? p.me : null;
  } catch (err) {
    if (score > 0 && (!p.pend || score > p.pend.s)) { p.pend = { s: score, m: moves }; savePlayers(); }
    return null;
  }
}
async function netBoard() {
  const id = deviceId;
  try {
    const rows = await rpc("bb_board", { p_limit: 5, p_device: id });
    if (id !== deviceId) return null;   // 等的時候換人了，這份的「我」標記不對
    onlineTop = { rows, at: Date.now(), dev: id }; store.set("top_cache", onlineTop); return onlineTop;
  } catch { return null; }
}
async function netMe() {
  const p = P();
  try { const r = await rpc("bb_me", { p_device: p.id }); p.me = r[0] ? { rank: r[0].rank, best: r[0].best, players: r[0].players } : null; if (p === P()) onlineMe = p.me; savePlayers(); return p.me; }
  catch { return p.me; }
}
function flushPending() {
  return Promise.all(players.filter(p => p.pend && p.pend.s > 0).map(p => netSubmit(p.pend.s, p.pend.m, p)));
}
flushPending();
// 名字顯示前去掉看不見的字元（控制字元、零寬、左右方向控制），用字元編號判斷
function invisibleChar(ch) {
  const n = ch.codePointAt(0);
  return n < 32 || n === 127 || (n >= 0x200b && n <= 0x200f) || (n >= 0x202a && n <= 0x202e) || (n >= 0x2060 && n <= 0x2064) || (n >= 0x2066 && n <= 0x2069) || n === 0xfeff;
}
function cleanName(v) { return [...String(v || "")].filter(ch => !invisibleChar(ch)).join("").trim(); }
function fmtDay(iso) { const d = new Date(iso); return isNaN(d) ? "" : (d.getMonth() + 1) + "/" + d.getDate(); }
function renderOnline(ol, top, msgIfEmpty) {
  ol.innerHTML = "";
  const rows = top && Array.isArray(top.rows) ? top.rows : null;
  if (!rows || !rows.length) {
    const li = document.createElement("li"); li.className = "empty";
    li.textContent = rows ? "還沒有人上榜，當第一名吧！" : (msgIfEmpty || "連不上網路，等等再看看");
    ol.appendChild(li); return;
  }
  rows.forEach((e, i) => {
    const li = document.createElement("li"); if (e.is_me) li.className = "me";
    const cell = (cls, txt) => { const s = document.createElement("span"); s.className = cls; s.textContent = txt; li.appendChild(s); };
    cell("md", ["🥇", "🥈", "🥉"][i] || String(i + 1)); cell("nm", cleanName(e.name) || "玩家"); cell("sc", Number(e.score || 0).toLocaleString()); cell("dt", fmtDay(e.updated_at));
    ol.appendChild(li);
  });
}
function meText(me) {
  const who = myName || "你";
  return me && me.best > 0 ? `${who} 目前第 ${me.rank} 名（共 ${me.players} 人）・最高 ${Number(me.best).toLocaleString()} 分` : `${who} 還沒上榜，玩一局經典模式就會上去`;
}
function toast(msg) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = msg; document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

// ── 色票：原版那種亮色寶石方塊；最後一個是結束時的灰 ──
const PAL = ["#f2453d", "#f7942b", "#f8cf2f", "#4fc43a", "#2ec2ea", "#3a6fe8", "#a453e4", "#7d86a8"];
const GRAY = 7;
function mix(hex, f) {   // f > 0 混白變亮、f < 0 混黑變暗
  const n = parseInt(hex.slice(1), 16), t = f < 0 ? 0 : 255, p = Math.abs(f);
  const ch = v => Math.round(v + (t - v) * p);
  return `rgb(${ch(n >> 16)},${ch(n >> 8 & 255)},${ch(n & 255)})`;
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

// 方塊圖（每種顏色×大小畫一次存起來）
const sprites = new Map();
const qpx = s => Math.max(4, Math.round(s * DPR / 4) * 4);   // 量化成 4 的倍數（動畫中每幀尺寸不同，不量化會一直新建 canvas）
function blockSprite(k, s) {
  const px = qpx(s), key = "b" + k + "|" + px;
  let cvs = sprites.get(key); if (cvs) return cvs;
  cvs = document.createElement("canvas"); cvs.width = cvs.height = px;
  const g = cvs.getContext("2d"), base = PAL[k], e = px * 0.035, b = px * 0.15;
  g.fillStyle = mix(base, -0.5); rrect(g, 0, 0, px, px, px * 0.1); g.fill();
  const x0 = e, x1 = px - e;
  const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
  poly([[x0, x0], [x1, x0], [x1 - b, x0 + b], [x0 + b, x0 + b]], mix(base, 0.5));    // 上斜面（最亮）
  poly([[x0, x0], [x0 + b, x0 + b], [x0 + b, x1 - b], [x0, x1]], mix(base, 0.22));   // 左
  poly([[x1, x0], [x1, x1], [x1 - b, x1 - b], [x1 - b, x0 + b]], mix(base, -0.18));  // 右
  poly([[x0, x1], [x0 + b, x1 - b], [x1 - b, x1 - b], [x1, x1]], mix(base, -0.34));  // 下（最暗）
  const gr = g.createLinearGradient(0, x0 + b, 0, x1 - b);
  gr.addColorStop(0, mix(base, 0.14)); gr.addColorStop(1, mix(base, -0.04));
  g.fillStyle = gr; g.fillRect(x0 + b, x0 + b, x1 - x0 - 2 * b, x1 - x0 - 2 * b);
  g.fillStyle = "rgba(255,255,255,.38)"; g.beginPath(); g.ellipse(px * 0.34, px * 0.3, px * 0.12, px * 0.06, -0.6, 0, Math.PI * 2); g.fill();
  sprites.set(key, cvs); return cvs;
}
// emoji 圖（畫一次存起來）
function emojiSprite(ch, s) {
  const px = qpx(s), key = ch + "|" + px;
  let cvs = sprites.get(key); if (cvs) return cvs;
  cvs = document.createElement("canvas"); cvs.width = cvs.height = px;
  const g = cvs.getContext("2d"); g.font = `${Math.round(px * 0.82)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(ch, px / 2, px * 0.54);
  sprites.set(key, cvs); return cvs;
}
// 柔光圓（畫一次存起來；取代每幀做模糊的 shadowBlur，手機上差很多）
function drawGlow(col, x, y, r, a) {
  const key = "w" + col;
  let cvs = sprites.get(key);
  if (!cvs) {
    cvs = document.createElement("canvas"); cvs.width = cvs.height = 128;
    const g = cvs.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, col); gr.addColorStop(0.35, col + "99"); gr.addColorStop(1, col + "00");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); sprites.set(key, cvs);
  }
  const old = ctx.globalAlpha; ctx.globalAlpha = old * a; ctx.drawImage(cvs, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = old;
}
// 寶石圖示
const GEM_COL = { r: "#ff3b5c", b: "#3aa7ff", g: "#2fd27a", y: "#ffcc1f" };
function gemSprite(t, s) {
  const px = qpx(s), key = "g" + t + "|" + px;
  let cvs = sprites.get(key); if (cvs) return cvs;
  cvs = document.createElement("canvas"); cvs.width = cvs.height = px;
  const g = cvs.getContext("2d"), c = GEM_COL[t], m = px / 2;
  g.fillStyle = "rgba(10,16,50,.5)"; g.beginPath(); g.arc(m, m, px * 0.47, 0, Math.PI * 2); g.fill();
  g.lineJoin = "round"; g.lineWidth = Math.max(1.5, px * 0.07); g.strokeStyle = "rgba(255,255,255,.95)";
  g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = px * 0.08; g.shadowOffsetY = px * 0.04;
  g.beginPath();
  if (t === "b") {          // 藍鑽：上梯形＋下三角
    g.moveTo(px * 0.3, px * 0.2); g.lineTo(px * 0.7, px * 0.2); g.lineTo(px * 0.9, px * 0.4); g.lineTo(m, px * 0.88); g.lineTo(px * 0.1, px * 0.4);
  } else if (t === "r") {   // 紅寶石：直立菱形
    g.moveTo(m, px * 0.08); g.lineTo(px * 0.86, m); g.lineTo(m, px * 0.92); g.lineTo(px * 0.14, m);
  } else if (t === "g") {   // 綠翡翠：八角形
    for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; g.lineTo(m + Math.cos(a) * px * 0.4, m + Math.sin(a) * px * 0.4); }
  } else {                  // 金星
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? px * 0.2 : px * 0.44; g.lineTo(m + Math.cos(a) * rr, m + px * 0.04 + Math.sin(a) * rr); }
  }
  g.closePath();
  const gr = g.createLinearGradient(0, 0, 0, px); gr.addColorStop(0, mix(c, 0.45)); gr.addColorStop(1, mix(c, -0.25));
  g.fillStyle = gr; g.fill(); g.shadowColor = "transparent"; g.stroke();
  g.fillStyle = "rgba(255,255,255,.6)"; g.beginPath(); g.ellipse(px * 0.4, px * 0.36, px * 0.1, px * 0.05, -0.6, 0, Math.PI * 2); g.fill();
  sprites.set(key, cvs); return cvs;
}

// ── 版面 ──
const probe = document.createElement("div");
probe.style.cssText = "position:fixed;top:0;left:0;height:0;padding-top:env(safe-area-inset-top);visibility:hidden";
document.body.appendChild(probe);
let lastDpr = 0;
function layout() {
  const w0 = window.innerWidth, h0 = window.innerHeight, d0 = window.devicePixelRatio || 1;
  if (L.B && w0 === W && h0 === H && d0 === lastDpr) { wake(); return; }
  lastDpr = d0; W = w0; H = h0;
  // 畫布像素上限約 400 萬：手機不受影響（維持最高 2.5 倍），平板這種大螢幕才降一點，不然每幀要塗的面積太大會掉幀、發燙
  DPR = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(4e6 / Math.max(1, W * H))));
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  bgCv.width = Math.ceil(W / 2); bgCv.height = Math.ceil(H / 2); bgT = -1e9;
  const sa = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  const hud = Math.min(170, Math.max(104, H * 0.17)) + sa;
  const BS = Math.max(120, Math.floor(Math.min(W - 20, (H - hud - 16) / 1.42, 700)));
  // 橫放的手機：上下疊會讓棋盤只剩半個畫面高 → 改成「分數在左、棋盤滿高置中、三塊直排在右」
  const BW = Math.max(120, Math.floor(Math.min(H - sa - 16, 620, W - 300)));
  const side = W > H * 1.25 && BW > BS * 1.15;
  const B = side ? BW : BS;
  const pad = Math.round(B * 0.025);
  const cell = (B - pad * 2) / C.N;
  const T = cell * 3.3;
  const free = Math.max(0, H - hud - B - T);
  Object.assign(L, { sa, hud, B, pad, cell, T, side });
  if (side) {
    const col = (W - B) / 2, t0 = sa + 64, sh = (H - t0 - 8) / 3;   // 右欄上面留給齒輪
    L.bx = Math.round(col); L.by = Math.round(sa + (H - sa - B) / 2);
    L.slotW = col - 24; L.slotH = sh;
    L.sx = [0, 1, 2].map(() => L.bx + B + col / 2);
    L.sy = [0, 1, 2].map(i => t0 + sh * (i + 0.5));
    L.hx = col / 2; L.colW = col; L.hud = sa + H * 0.72; L.scoreMax = col * 0.3;
  } else {
    L.bx = Math.round((W - B) / 2); L.by = Math.round(hud + Math.min(free * 0.6, Math.max(free * 0.25, 24)));   // 至少留 24 給連擊提示條
    const rem = H - L.by - B, ty = L.by + B + Math.max(T / 2, Math.min(rem * 0.46, rem - T / 2 - 6));
    L.slotW = B / 3; L.slotH = T;
    L.sx = [0, 1, 2].map(i => L.bx + L.slotW * (i + 0.5));
    L.sy = [ty, ty, ty];
    L.hx = W / 2; L.colW = W; L.scoreMax = 64;
  }
  L.ty = L.sy[0];
  L.gx = L.bx + pad; L.gy = L.by + pad;
  L.tc = cell * (side ? 0.6 : 0.7);          // 托盤方塊每格大小（太寬、太高的形狀見 trayCS 自己縮）
  L.small = !side && H < 700;
  L.gear = L.small ? { x: W - 28, y: sa + 26, r: 18 } : { x: W - 34, y: sa + 36, r: 22 };
  sprites.clear(); textCache.clear(); boardImg = null; bgGrad = null;
  wake();
}
// 視窗大小改變（網址列收合會連續觸發）：同一幀只重排一次；轉向後尺寸常晚一拍，再補排一次
let relayoutId = 0;
function relayout() {
  if (document.activeElement && document.activeElement.tagName === "INPUT") return;   // 鍵盤彈出不重排
  cancelAnimationFrame(relayoutId); relayoutId = requestAnimationFrame(layout);
}
window.addEventListener("resize", relayout);
window.addEventListener("orientationchange", () => setTimeout(relayout, 250));
document.addEventListener("focusout", e => { if (e.target.tagName === "INPUT") setTimeout(layout, 300); });   // 鍵盤收起後補排一次

// ── 音效（Web Audio 合成，不用音檔）──
const AU = { ctx: null, out: null };
function au() {
  if (!AU.ctx) {
    try {
      AU.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = AU.ctx.createDynamicsCompressor(); comp.connect(AU.ctx.destination);
      AU.out = AU.ctx.createGain(); AU.out.gain.value = 0.7; AU.out.connect(comp);
    } catch { return null; }
  }
  if (AU.ctx.state !== "running" && !document.hidden) AU.ctx.resume().catch(() => { /* 要等使用者下一次點擊 */ });
  return AU.ctx;
}
function tone(freq, dur, { type = "sine", vol = 0.3, at = 0, to = 0, attack = 0.005 } = {}) {
  if (!opts.sound) return; const a = au(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(AU.out); o.start(t); o.stop(t + dur + 0.02);
}
const noiseBuf = new Map();
let gemAt = 0;
function noise(dur, vol, freq) {
  if (!opts.sound) return; const a = au(); if (!a) return;
  // 同樣長度的雜音只做一次（連消時不用每次重新產生）
  let buf = noiseBuf.get(dur);
  if (!buf) {
    const n = Math.floor(a.sampleRate * dur); buf = a.createBuffer(1, n, a.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    noiseBuf.set(dur, buf);
  }
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = "bandpass"; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(AU.out); s.start();
}
const semi = (f, n) => f * 2 ** (n / 12);
const sfx = {
  pick() { tone(880, 0.05, { type: "triangle", vol: 0.12 }); },
  place() { tone(196, 0.1, { vol: 0.45, to: 150 }); noise(0.05, 0.5, 2200); },
  back() { tone(330, 0.12, { type: "triangle", vol: 0.12, to: 220 }); },
  clear(lines, combo) {
    const root = semi(523.25, Math.min(combo - 1, 12));   // 連擊越高音越高
    [0, 4, 7, 12, 16].slice(0, 2 + Math.min(lines, 3)).forEach((n, i) => tone(semi(root, n), 0.32, { type: "triangle", vol: 0.22, at: i * 0.055 }));
    noise(0.25, 0.25, 5000);
  },
  praise() { [0, 5, 9, 12, 17, 21].forEach((n, i) => tone(semi(1046.5, n), 0.18, { vol: 0.08, at: 0.12 + i * 0.04 })); },
  over() { [0, -3, -7, -12].forEach((n, i) => tone(semi(392, n), 0.35, { type: "triangle", vol: 0.2, at: i * 0.18 })); },
  win() { [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => tone(semi(523.25, n), 0.28, { type: "triangle", vol: 0.22, at: i * 0.11 })); },
  warn() { tone(660, 0.09, { type: "triangle", vol: 0.16 }); tone(660, 0.09, { type: "triangle", vol: 0.16, at: 0.13 }); },   // 連擊快斷了
  lost() { tone(294, 0.2, { type: "triangle", vol: 0.14, to: 196 }); },
  tense() { tone(98, 0.16, { vol: 0.3, to: 70 }); tone(98, 0.16, { vol: 0.24, to: 70, at: 0.24 }); },   // 快沒位置了：兩下低音心跳
  mile() { [0, 7, 12, 16, 19, 24].forEach((n, i) => tone(semi(659.25, n), 0.22, { type: "triangle", vol: 0.15, at: 0.1 + i * 0.05 })); },
  deal() { [0, 1, 2].forEach(i => tone(semi(740, i * 2), 0.045, { vol: 0.05, at: 0.08 + i * 0.07 })); },
  gem() { const t = performance.now(); if (t - gemAt < 60) return; gemAt = t; tone(1568, 0.12, { vol: 0.12 }); tone(2093, 0.15, { vol: 0.1, at: 0.05 }); },   // 一次收很多顆不要同時疊響
};
let hapEl = null, hapBusy = false;
function iosTick() {
  if (!hapEl) {
    hapEl = document.createElement("label"); hapEl.style.cssText = "position:fixed;left:-99px;top:0;opacity:0;pointer-events:none";
    const i = document.createElement("input"); i.type = "checkbox"; i.setAttribute("switch", ""); hapEl.appendChild(i); document.body.appendChild(hapEl);
  }
  hapBusy = true; try { hapEl.click(); } finally { hapBusy = false; }
}
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const vib = ms => {
  if (!opts.vib) return;
  try { if (navigator.vibrate) navigator.vibrate(ms); else if (isIOS) iosTick(); } catch { /* 不支援 */ }
};

// ── 背景音樂（Suno 生，tools/audio/bb_music.py 剪成無縫循環；ls/le = 循環起點／終點秒數）──
const BGM = {
  // 2026-10-15 Suno v6 各生 2 首、Gemini 聽過挑高分（tools/audio/candidates/bb/result.json）
  menu: { src: "audio/bb/menu.mp3?v=1", ls: 0.5, le: 58.1163 },        // menu_b：明亮 synth-pop
  classic: { src: "audio/bb/classic.mp3?v=1", ls: 0.5, le: 60.4887 },  // classic_b：放鬆 lo-fi
  adventure: { src: "audio/bb/adventure.mp3?v=1", ls: 0.5, le: 61.3247 }, // adventure_b：熱帶叢林 marimba
};
const MUS = { buf: {}, loading: {}, failed: {}, cur: null, src: null, gain: null, want: null, level: 1 };
const MUSIC_VOL = 0.42;
function fetchTrack(name) {
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000);
  return fetch(BGM[name].src, { signal: ac.signal }).then(r => { if (!r.ok) throw new Error("BGM " + r.status + " " + BGM[name].src); return r.arrayBuffer(); }).finally(() => clearTimeout(tm));
}
function loadTrack(name) {
  if (MUS.buf[name]) return Promise.resolve(MUS.buf[name]);
  if (MUS.loading[name]) return MUS.loading[name];
  if (MUS.failed[name] && Date.now() - MUS.failed[name] < 30000) return Promise.reject(new Error("failed recently"));   // 剛失敗過 30 秒內不重抓
  const a = au(); if (!a) return Promise.reject(new Error("no audio"));
  MUS.loading[name] = fetchTrack(name)
    .then(ab => new Promise((ok, bad) => a.decodeAudioData(ab, ok, bad)))
    .then(b => (MUS.buf[name] = b))
    .catch(err => { console.warn(err); delete MUS.loading[name]; MUS.failed[name] = Date.now(); throw err; });
  return MUS.loading[name];
}
// 換曲：舊的淡出、新的淡入；同一首就只調音量
function music(name, level = 1) {
  MUS.want = name; MUS.level = level;
  const a = AU.ctx;
  if (!a) return;                                  // 還沒有使用者點擊過 → 等第一次點擊（見下面 pointerdown）
  const t = a.currentTime;
  if (MUS.cur === name && MUS.gain) { MUS.gain.gain.cancelScheduledValues(t); MUS.gain.gain.setTargetAtTime(opts.music ? MUSIC_VOL * level : 0, t, 0.25); return; }
  if (MUS.src) { const g = MUS.gain, s = MUS.src; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.25); setTimeout(() => { try { s.stop(); } catch { /* 已停 */ } }, 1500); }
  MUS.cur = name; MUS.src = null; MUS.gain = null;
  if (!name || !opts.music) { MUS.cur = null; return; }
  loadTrack(name).then(buf => {
    if (MUS.want !== name || MUS.cur !== name || MUS.src) return;   // 載好時已經換別首了
    const s = a.createBufferSource(), g = a.createGain();
    s.buffer = buf; s.loop = true;
    const tr = BGM[name];
    if (tr.le > tr.ls) { s.loopStart = tr.ls; s.loopEnd = tr.le; }
    g.gain.value = 0; g.connect(AU.ctx.destination); s.connect(g);
    s.start(0, 0);
    g.gain.setTargetAtTime(MUSIC_VOL * MUS.level, a.currentTime, 0.4);
    MUS.src = s; MUS.gain = g;
    // 只留「選單曲＋現在這首」：每次回選單都會用到選單曲，留著就不用重新下載、解碼
    for (const k of Object.keys(MUS.buf)) if (k !== name && k !== "menu") { delete MUS.buf[k]; delete MUS.loading[k]; }
  }).catch(() => { if (MUS.cur === name) MUS.cur = null; });
}
// 第一次點畫面任何地方：建立音效引擎、把該放的音樂放出來（iOS 一定要在點擊裡）
["pointerdown", "pointerup", "touchend", "click"].forEach(evn => document.addEventListener(evn, () => {
  if (hapBusy) return;   // 觸覺回饋用的假點擊，不算
  const had = !!AU.ctx, a = au();
  if (!had || !MUS.cur || (a && a.state !== "running")) music(MUS.want, MUS.level);
}, true));

// ── 特效狀態 ──
const pops = new Map();      // 剛放下的格子 → 開始時間（彈一下）
let bursts = [];             // 消掉的格子（閃一下再碎掉）
let parts = [];              // 碎片
let texts = [];              // 飄字
let flyGems = [];            // 飛去目標欄的寶石
let trayIn = [0, 0, 0];      // 新方塊滑進來的開始時間
let overT = -1, dispScore = 0, gotDisp = {}, chipBump = {};
let scoreTw = null;          // 分數滾動：{ from, to, t0, dur }（原版是先慢後快滾上去，大加分滾 1~2 秒）
let stickers = [];           // 消 2 條以上：剛放的格子冒 👍 泡泡再炸成星芒（原版 9.6.8）
let patT = -1e9, patCells = [];   // Pattern Finished!：盤面格子變發光白框
let titleT = -1e9, titleTxt = "";  // 冒險／每日開局的目標標題卡
let gemShow = 0;             // 分數後面那顆連擊鑽石的顯示大小（0 = 沒有）
let beams = [];              // 消行光束
let rings = [];              // 消行時從落點往外擴的衝擊波
let badgeT = -1e9, comboLostT = -1e9;   // 連擊提示條：剛加連擊（彈一下）、剛斷掉（淡出）的時間
let bannerFree = 0;          // 大橫幅字（加成／超過誰／新紀錄）一個一個出，不要疊在一起
let trauma = 0;              // 震動量（大事件加，每幀衰減；位移 = trauma² × 上限）
let heat = 0;                // 連擊熱度 0~1（背景變暖、棋盤框發光）
let introT = -1e9, scorePulse = -1e9, flashT = -1e9;
// 背景飄浮的光點（很淡，讓畫面靜止時也有一點動態）
const bokeh = Array.from({ length: 14 }, (_, i) => ({ x: Math.random(), y: Math.random(), r: 0.03 + Math.random() * 0.07, v: 0.00004 + Math.random() * 0.00008, a: 0.025 + Math.random() * 0.035, ph: i }));
// 主選單背景慢慢飄落的方塊
let menuPieces = [];
let drag = null;             // { i, px, py, t0, snap, pv }
let backAnim = null;         // 放不下 → 飛回托盤
const ease = t => 1 - (1 - t) ** 3;
const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
function shownScore() {
  if (!scoreTw) return dispScore;
  const t = Math.min(1, Math.max(0, (now - scoreTw.t0) / scoreTw.dur));
  return scoreTw.from + (scoreTw.to - scoreTw.from) * easeIO(t);
}
function scoreTo(target, gain, delay) {
  const from = shownScore();
  scoreTw = { from, to: target, t0: now + delay, dur: Math.min(2200, Math.max(300, 380 + 430 * Math.log10(gain + 1))) };
}
const lerp = (a, b, t) => a + (b - a) * t;

// ── 開局 ──
function resetFx() {
  runId++;
  pops.clear(); bursts = []; parts = []; texts = []; flyGems = []; beams = []; drag = null; backAnim = null;
  trauma = 0; heat = 0; rings = []; badgeT = comboLostT = -1e9; bannerFree = 0; introT = now; scoreTw = null; stickers = []; patT = -1e9; gemShow = 0; titleT = -1e9;
  trayIn = [now, now + 70, now + 140]; overT = -1; locked = false; tut = null; tightOn = false;
}
// 新手第一局（這台裝置從沒玩過）：底下一排只差三格、第一塊剛好補滿 → 第一步就消除，馬上懂玩法
let tut = null;   // { step: 1 教拖曳／2 講連擊, t0 }
function tutBoard() {
  const S = game.S;
  for (let r = 0; r < C.N; r++) for (let c = 0; c < C.N; c++)
    S.grid[r][c] = r === 7 && (c < 2 || c > 4) ? { k: (c * 3) % 7, gem: null } : r === 6 && (c === 0 || c === 7) ? { k: 4, gem: null } : null;
  S.tray = [{ id: "i3h", k: 2, gems: null }, { id: "o2", k: 5, gems: null }, { id: "l3a", k: 0, gems: null }];
}
function drawTut() {
  if (!tut || overT >= 0) return;
  const t = (now - tut.t0) / 1000;
  if (tut.step === 2 && t > 7) { tut = null; return; }
  const lines = tut.step === 1 ? ["把下面的方塊拖進棋盤", "排滿一整排或一整列就消除"] : ["連續消除＝Combo，分數加倍！", "連 3 塊都沒消，Combo 才會斷"];
  const fs = Math.max(13, L.cell * 0.36), cx = L.bx + L.B / 2, cy = L.gy + L.cell * 2.6, h = fs * 3.4;
  ctx.save(); ctx.font = font(fs, 800); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const w = Math.min(L.B - 12, Math.max(...lines.map(s => ctx.measureText(s).width)) + fs * 2);
  ctx.globalAlpha = Math.min(1, t * 3) * (tut.step === 2 ? Math.max(0, Math.min(1, (7 - t) * 2)) : 1);
  ctx.fillStyle = "rgba(14,20,60,.88)"; rrect(ctx, cx - w / 2, cy - h / 2, w, h, fs * 0.9); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = "#ffe36a"; ctx.stroke();
  lines.forEach((s, i) => { ctx.fillStyle = i ? "#ffe36a" : "#fff"; ctx.fillText(s, cx, cy + (i - 0.5) * fs * 1.4 + 1, w - fs); });
  // 手指從第一塊滑到缺口，一直重播到玩家自己動手
  const p0 = game.S.tray[0];
  if (tut.step === 1 && !drag && !backAnim && p0 && p0.id === "i3h" && game.canPlace(0, 7, 2)) {
    const u = (now % 2200) / 2200, k = easeIO(Math.min(1, u / 0.65)), s = C.SHAPE_BY_ID.i3h, [tx, ty] = cellXY(7, 3), hs = L.cell * 1.05;
    const x = lerp(L.sx[0], tx + liftX(s), k), y = lerp(L.sy[0], ty + lift(s), k);
    ctx.globalAlpha = u > 0.85 ? (1 - u) / 0.15 : Math.min(1, u * 8);
    if (k > 0.05) drawPiece(p0, x - liftX(s), y - lift(s), lerp(trayCS(s), L.cell, k), ctx.globalAlpha * 0.55);
    ctx.drawImage(emojiSprite("👆", 48), x - hs / 2, y - hs * 0.08, hs, hs);
  }
  ctx.restore();
}
function startClassic(fresh) {
  const saved = !fresh && store.get("save_classic", null);
  game = null;
  if (saved && !saved.over) try { game = C.createGame({ saved }); } catch { store.del("save_classic"); }   // 存檔壞了就開新局
  let first = false;
  const newbie = !stats.blocks && !store.get("tut", 0);   // 還沒放過任何一塊、也沒完成過教學
  if (game && newbie && !game.S.moves) game = null;       // 上次教學一步都沒走就離開 → 重新給教學盤
  if (!game) { first = newbie; game = C.createGame({ mode: "classic" }); stats.games++; store.set("stats", stats); }
  if (first) tutBoard();
  bestAtStart = best = P().b; recordShown = game.S.score > bestAtStart;   // 接著玩的那局已經破過紀錄就不再放一次煙火
  dispScore = game.S.score; resetFx(); if (first) tut = { step: 1, t0: now }; show(null); saveGame();
  if (!onlineTop || onlineTop.dev !== deviceId || !(Date.now() - onlineTop.at < 600000)) netBoard();   // 畫面上「差幾分超過誰」用；10 分鐘內抓過就不重抓
}
// ── 追分目標：比現在分數高的人裡最近的一位（或自己的最高分）。名字與分數都是排行榜上真的 ──
function rivals() { return onlineTop && onlineTop.dev === deviceId ?   // 換人後要等重抓，不然會把自己當成對手
  onlineTop.rows.filter(r => !r.is_me && Number(r.score) > 0).map(r => ({ n: cleanName(r.name) || "玩家", s: Number(r.score) })) : []; }
function nextRival(score) { return rivals().filter(r => r.s >= score).sort((a, b) => a.s - b.s)[0] || null; }
let goalKey = "", goalTxt = "";
function goalText() {
  const s = game.S.score, key = s + "|" + bestAtStart + "|" + (onlineTop ? onlineTop.at : 0) + "|" + deviceId;
  if (key === goalKey) return goalTxt;
  goalKey = key;
  const r = nextRival(s), own = bestAtStart >= s && bestAtStart > 0;
  if (own && (!r || bestAtStart <= r.s)) goalTxt = "🎯 差 " + (bestAtStart - s + 1).toLocaleString() + " 分破紀錄";
  else if (r) goalTxt = "🎯 差 " + (r.s - s + 1).toLocaleString() + " 分超過 " + r.n;
  else goalTxt = rivals().length ? "🥇 目前全部最高分！" : "";
  return goalTxt;
}
// 大橫幅字：排隊出現；y 選跟消除字相反的那半邊
function banner(str, y, fx) {
  const t0 = Math.max(now + 320, bannerFree), rid = runId; bannerFree = t0 + 1150;
  texts.push({ kind: "mile", str, x: L.bx + L.B / 2, y, size: L.cell * 0.82, t0, dur: 1500 });
  wake(t0 - now + 3000);
  if (fx) setTimeout(() => { if (rid === runId && !current) fx(); }, t0 - now);
}
function startLevel(n, fresh, mode = "adventure") {
  const key = mode === "daily" ? "save_daily" : "save_adv";
  const saved = !fresh && store.get(key, null);
  game = null;
  if (saved && saved.mode === mode && saved.level === n && !saved.over && !saved.won) try { game = C.createGame({ saved }); } catch { store.del(key); }
  if (!game) game = C.createGame({ mode, level: n });
  gotDisp = {}; chipBump = {};
  game.S.goals.forEach(g => { if (g.t === "gem") gotDisp[g.gem] = g.got; });
  dispScore = game.S.score; resetFx(); show(null); saveGame();
  titleT = now; titleTxt = mode === "daily" ? "每日挑戰" : game.S.goals[0].t === "score" ? "目標：分數達標" : "目標：收集寶石";
}
function saveGame() {
  if (!game) return;
  const k = "save_" + (game.S.mode === "adventure" ? "adv" : game.S.mode);
  if (game.S.over || game.S.won) { store.del(k); return; }
  if (game.S.mode === "adventure" && !game.S.moves) { const o = store.get(k, null); if (o && o.level !== game.S.level) return; }   // 剛點進另一關、還沒動：不蓋掉玩到一半那一關
  store.set(k, game.serialize());
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { saveGame(); drag = null; backAnim = null; if (AU.ctx) AU.ctx.suspend().catch(() => {}); }
  else { wake(); if (AU.ctx) au(); if (current === "sMenu") refreshMenu(); }
});
window.addEventListener("pagehide", saveGame);   // iOS 滑掉 App 時不一定有 visibilitychange，多存一次

// ── 拖曳 ──
// 方塊浮在手指上方，手指不會擋住。橫放時棋盤貼到螢幕底，往上浮會讓最底一列放不到 → 改成浮在手指左邊（托盤在右，手本來就從右邊來）
function lift(s) { return L.side ? 0 : s.h * L.cell / 2 + L.cell * 0.9; }
function liftX(s) { return L.side ? s.wd * L.cell / 2 + L.cell * 0.9 : 0; }
function hitGear(x, y) { return Math.hypot(x - L.gear.x, y - L.gear.y) < L.gear.r + 12; }
cv.addEventListener("contextmenu", e => e.preventDefault());
cv.addEventListener("pointerdown", e => {
  au();
  if (!game || locked || current || drag || e.button) return;
  const x = e.clientX, y = e.clientY;
  if (hitGear(x, y)) { show("sPause"); return; }
  if (L.side ? x < L.bx + L.B + 4 || y < L.sy[0] - L.slotH / 2 - 10 : y < L.by + L.B + 4) return;
  const i = Math.max(0, Math.min(2, Math.floor(L.side ? (y - (L.sy[0] - L.slotH / 2)) / L.slotH : (x - L.bx) / L.slotW)));
  if (!game.S.tray[i]) return;
  drag = { i, px: x, py: y, t0: now, snap: null, pv: null, pid: e.pointerId };
  backAnim = null;
  try { cv.setPointerCapture(e.pointerId); } catch { /* 舊瀏覽器 */ }
  sfx.pick(); updateSnap();
});
cv.addEventListener("pointermove", e => { if (!drag || e.pointerId !== drag.pid) return; drag.px = e.clientX; drag.py = e.clientY; updateSnap(); });
const endDrag = (e, cancel) => {
  if (!drag || (e && e.pointerId !== drag.pid)) return;
  const d = drag; drag = null;
  au();
  if (current || locked) return;                // 拖曳中跳出暫停等畫面 → 不放
  if (d.snap && !cancel) { const sh = game.slotShape(d.i); doPlace(d.i, d.snap.r, d.snap.c, { x: d.px - liftX(sh), y: d.py - lift(sh) }); }
  else { const sh = game.slotShape(d.i); backAnim = { i: d.i, x: d.px - liftX(sh), y: d.py - lift(sh), t0: now }; if (L.side ? d.px < L.bx + L.B : d.py < L.by + L.B) sfx.back(); }
};
cv.addEventListener("pointerup", e => endDrag(e, false));
cv.addEventListener("pointercancel", e => endDrag(e, true));   // 系統取消觸控（來電、邊緣手勢）→ 飛回托盤，不放
// 找最近的合法位置（容許差 0.8 格，跟原版一樣不用對很準）
function updateSnap() {
  const s = game.slotShape(drag.i);
  const fx = (drag.px - liftX(s) - s.wd * L.cell / 2 - L.gx) / L.cell;
  const fy = (drag.py - lift(s) - s.h * L.cell / 2 - L.gy) / L.cell;
  let bestP = null, bd = 0.8 * 0.8;
  for (let r = Math.floor(fy) - 1; r <= Math.ceil(fy) + 1; r++) for (let c = Math.floor(fx) - 1; c <= Math.ceil(fx) + 1; c++) {
    const d2 = (r - fy) ** 2 + (c - fx) ** 2;
    if (d2 <= bd && game.canPlace(drag.i, r, c)) { bd = d2; bestP = { r, c }; }
  }
  const changed = !bestP !== !drag.snap || (bestP && (bestP.r !== drag.snap.r || bestP.c !== drag.snap.c));
  drag.snap = bestP;
  if (changed) drag.pv = bestP ? game.preview(drag.i, bestP.r, bestP.c) : null;
}

// ── 放下 ──
function cellXY(r, c) { return [L.gx + (c + 0.5) * L.cell, L.gy + (r + 0.5) * L.cell]; }
// from：放手時方塊中心在畫面上的位置（有給就從那裡滑進格子，不會瞬間跳過去）
function doPlace(i, r, c, from) {
  wake(4500);
  const p = game.S.tray[i], s = C.SHAPE_BY_ID[p.id];
  const prevCombo = game.S.combo, prevScore = game.S.score;
  const ev = game.place(i, r, c);
  if (!ev) return;
  sfx.place(); vib(8);
  if (tut) {
    if (ev.lines && tut.step === 1) { tut = { step: 2, t0: now }; store.set("tut", 1); }
    else if (!ev.lines && game.S.moves >= 8) { tut = null; store.set("tut", 1); }
  }
  stats.blocks++; stats.lines += ev.lines; stats.bestCombo = Math.max(stats.bestCombo, ev.combo); stats.maxLines = Math.max(stats.maxLines, ev.lines);
  if (ev.allClear) stats.allClears++;
  store.set("stats", stats);
  const [cx, cy] = cellXY(r + (s.h - 1) / 2, c + (s.wd - 1) / 2);
  const dx = from ? from.x - cx : 0, dy = from ? from.y - cy : 0;
  ev.placed.forEach(q => pops.set(q.r * C.N + q.c, { t0: now, dx, dy }));
  let bannerY = L.gy + L.cell * 1.1;
  if (ev.lines) {
    const cr = r + s.h / 2, cc = c + s.wd / 2;
    for (const q of ev.cleared) {
      const delay = Math.hypot(q.r + 0.5 - cr, q.c + 0.5 - cc) * 26;
      bursts.push({ r: q.r, c: q.c, k: p.k, gem: q.gem, t0: now + delay, spawned: false });
      if (q.gem && game.S.mode !== "classic") flyGems.push({ gem: q.gem, r: q.r, c: q.c, t0: now + delay + 140 });
    }
    ev.clearRows.forEach(rr => beams.push({ row: true, i: rr, k: p.k, t0: now }));
    ev.clearCols.forEach(cc2 => beams.push({ row: false, i: cc2, k: p.k, t0: now }));
    sfx.clear(ev.lines, ev.combo); vib(ev.lines >= 3 ? [30, 40, 30] : ev.lines >= 2 ? 30 : 18);
    // 原版排法（實機影片）：「+N」在最上面 → 稱讚字 → Combo；橫向跟著消掉的位置、縱向在消掉區域的上緣，都限制在棋盤裡
    const Cs = ev.comboShown, gain = ev.pts.total;
    const mx = ev.cleared.reduce((a, q) => a + q.c, 0) / ev.cleared.length, top = Math.min(...ev.cleared.map(q => q.r));
    const ax = Math.min(L.gx + L.cell * 5.5, Math.max(L.gx + L.cell * 2.5, L.gx + (mx + 0.5) * L.cell));
    const ay = L.gy + Math.min(4.6, Math.max(0.45, top - 0.2)) * L.cell;
    if (ay < L.gy + L.cell * 3) bannerY = L.gy + L.cell * 6.8;
    badgeT = now;
    rings.push({ x: cx, y: cy, R: L.cell * (2.2 + ev.lines * 1.1 + Math.min(10, Cs) * 0.12), k: p.k, t0: now });
    if (ev.lines >= 3) rings.push({ x: cx, y: cy, R: L.cell * (3 + ev.lines * 1.3), k: p.k, t0: now + 110 });
    texts.push({ kind: "gain", str: "+" + gain.toLocaleString(), x: ax, y: ay, size: L.cell * Math.min(0.85, 0.48 + 0.07 * Math.log10(gain + 1)), t0: now + 60, dur: 1100 });
    let yy = ay + L.cell * (ev.lines >= 4 ? 1.05 : 0.72);
    if (ev.praise) { texts.push({ kind: "praise", str: ev.praise, x: ax, y: yy, size: L.cell * 0.82, t0: now + 90, dur: 1300 }); sfx.praise(); yy += L.cell * 0.95; }
    if (Cs >= 1) texts.push({ kind: "combo", str: Cs >= 2 ? String(Cs) : "", x: ax, y: Math.min(yy, L.gy + L.cell * 7.2), size: L.cell * 0.8, t0: now + 120, dur: 1150 });
    // 👍：消 2 條以上，剛放的那幾格冒 👍 泡泡、再炸成星芒
    if (ev.lines >= 2) for (const q of ev.placed) if (ev.cleared.some(x => x.r === q.r && x.c === q.c)) stickers.push({ r: q.r, c: q.c, t0: now + 40 });
    // 大消除或高連擊：棋盤四周飛亮片
    if (ev.lines >= 3 || Cs >= 5) edgeSparks(18 + Math.min(30, Cs * 2));
    // 每 5 連擊：加成升一級
    if (Cs >= 5 && Cs % 5 === 0 && !ev.won) banner("連擊加成 ×" + C.comboBonus(Cs) + "！", bannerY, () => { sfx.mile(); vib([20, 30, 20, 30, 40]); edgeSparks(36); flashT = now; });
    if (ev.allClear) { texts.push({ kind: "praise", str: "Board Clear!", x: W / 2, y: L.gy + L.cell * 5.9, size: L.cell * 0.9, t0: now + 250, dur: 1700 }); confetti(70, L.by + L.B / 2); }
    if (ev.patternDone) {
      patT = now + 120; patCells = ev.cleared.map(q => [q.r, q.c]);
      texts.push({ kind: "pattern", str: "Pattern Finished!", x: W / 2, y: L.gy + L.cell * 4.2, size: L.cell * 0.9, t0: now + 150, dur: 1800 });
      const rid = runId; setTimeout(() => { if (rid === runId) sfx.win(); }, 150);
    }
    if (ev.allClear || ev.patternDone) bannerFree = Math.max(bannerFree, now + 1700);
    trauma = Math.min(1, trauma + (ev.lines >= 3 ? 0.32 + 0.12 * (ev.lines - 3) : 0) + (ev.allClear ? 0.45 : 0));
    if (ev.lines >= 4 || ev.allClear) flashT = now;
    if (ev.pts.total >= 150) scorePulse = now + 380;
  }
  scoreTo(game.S.score, ev.pts.total, ev.lines ? 380 : 0);
  if (ev.refilled) { trayIn = [now + 60, now + 130, now + 200]; if (!ev.over) sfx.deal(); }
  // 連擊提示：只剩最後一塊機會 → 提醒；斷了 → 提示條淡出
  if (!ev.lines && !ev.over) {
    if (ev.combo >= 1 && C.SCORE.comboGrace - game.S.sinceClear === 1) { sfx.warn(); vib([12, 60, 12]); }
    else if (prevCombo >= 2 && !ev.combo) { comboLostT = now; sfx.lost(); }
  }
  // 這一步超過了排行榜上的誰（一次超過好幾位就講最高的那位）
  if (game.S.mode === "classic") {
    const beat = rivals().filter(x => x.s >= prevScore && x.s < game.S.score).sort((a, b) => b.s - a.s)[0];
    if (beat && !ev.over) banner("超過 " + beat.n + "！", bannerY, () => { sfx.praise(); confetti(36, L.sa + 40); });
  }
  if (game.S.mode === "classic" && game.S.score > best) {
    best = game.S.score;   // 只先記在畫面上；結束時確定是誰玩的，才記到那個人名下（commitOver）
    if (!recordShown && bestAtStart > 0) {
      recordShown = true;
      banner("New Best!", bannerY, () => { confetti(60, L.sa + 40); sfx.win(); });
    }
  }
  // 先記進度再演（演出中關掉 App 也不會白打）
  if (ev.won && game.S.mode === "adventure" && !adv.done.includes(game.S.level)) { adv.done.push(game.S.level); store.set("adv", adv); }
  if (ev.won && game.S.mode === "daily" && !daily.done.includes(game.S.level)) { daily.done.push(game.S.level); daily.done = daily.done.slice(-400); store.set("daily", daily); }
  saveGame();
  const id = runId;
  if (ev.won) { locked = true; setTimeout(() => { if (id === runId) winSeq(); }, 900); }
  else if (ev.over) {
    locked = true;
    if (game.S.mode === "classic") {
      over = game.S.score > 0 ? { s: game.S.score, m: game.S.moves, to: -1, locked: false } : null;
      if (over) store.set("over_wait", { s: over.s, m: over.m });   // 還沒選是誰玩的就關掉 → 下次開啟記給現在這位
    }
    setTimeout(() => { if (id === runId) overSeq(); }, 450);
  }
}
// 這局（經典）結束的成績：to＝記給第幾位玩家（-1 還沒決定）、locked＝已經破了那個人的紀錄，不能再改給別人
let over = null;
function renderOverWho() {
  if (over) renderWho($("overWho"), { label: over.locked ? "這局成績記在：" : over.to >= 0 ? "記在下面這位，不是的話點別人：" : "這局是誰玩的？", sel: over.to, locked: over.locked, onPick: commitOver });
}
function commitOver(i) {
  if (!over || over.locked) return;
  pickPlayer(i);
  const p = P(), o = over, isNew = o.s > p.b;
  o.to = i; if (isNew) o.locked = true;
  creditScore(p, o.s, o.m); store.del("over_wait");
  $("overBest").textContent = "👑 " + p.b.toLocaleString();
  $("overNew").style.display = isNew ? "" : "none";
  renderNear();
  $("overRankMsg").textContent = "🌏 上傳成績到排行榜…";
  renderOverWho();
  netSubmit(o.s, o.m, p).then(me => me ? netBoard().then(top => ({ me, top })) : null).then(res => {
    if (over !== o || o.to !== i || current !== "sOver") return;
    if (!res) { $("overRankMsg").textContent = "沒網路，成績等等會補上傳"; return; }
    const who = p.n ? p.n + " " : "";
    $("overRankMsg").textContent = res.me.rank === 1 ? `🥇 ${who}排行第一名！（共 ${res.me.players} 人）` : `🌏 ${who}排行第 ${res.me.rank} 名（共 ${res.me.players} 人）`;
    if (res.top) { renderOnline($("overRank"), res.top); renderNear(); }
  });
}
// 結束畫面：這局的亮點＋離下一個目標多近（都是真的數字；差太遠的紀錄不提，改講最近的一位）
function renderNear() {
  const S = game.S, b = P().b, r = nextRival(S.score);
  $("overStat").textContent = [S.maxCombo ? "🔥 最高 Combo " + S.maxCombo : "", S.lines ? "💥 消了 " + S.lines + " 條" : ""].filter(Boolean).join("　");
  $("overNear").textContent = b > S.score && S.score >= b * 0.6 ? "只差 " + (b - S.score + 1).toLocaleString() + " 分就破紀錄！"
    : r ? "再 " + (r.s - S.score + 1).toLocaleString() + " 分就超過 " + r.n : "";
}
// 離開結束畫面時還沒選人：就記給現在這位
function settleOver() { if (over && over.to < 0) commitOver(curIdx); over = null; }
function overSeq() {
  wake(4500);
  overT = now; sfx.over(); vib(60);
  if (game.S.mode === "adventure") { adv.wins = 0; store.set("adv", adv); }
  const id = runId;
  setTimeout(() => {
    if (id !== runId) return;
    if (game.S.mode === "classic") {
      $("overScore").textContent = game.S.score.toLocaleString();
      const isNew = game.S.score > P().b;
      $("overBest").textContent = "👑 " + Math.max(P().b, game.S.score).toLocaleString();
      $("overNew").style.display = isNew ? "" : "none";
      $("overRankBox").style.display = over ? "" : "none";
      $("overRank").innerHTML = ""; renderNear();
      show("sOver");
      if (over) {
        // 破紀錄的成績一上傳就改不回來，所以先問是誰玩的；沒破紀錄的直接記給現在這位（點別的名字可以改）
        if (isNew) { $("overRankMsg").textContent = "點名字，把成績傳上排行榜 👇"; renderOverWho(); }
        else commitOver(curIdx);
      }
    } else {
      $("resTitle").textContent = "差一點點！";
      $("resStars").textContent = "💪";
      $("resInfo").textContent = (game.S.mode === "daily" ? "今天的挑戰" : "第 " + game.S.level + " 關") + "，再試一次！";
      $("bNext").style.display = "none"; $("bRetry").style.display = ""; $("bResLevels").textContent = game.S.mode === "daily" ? "回主選單" : "關卡列表";
      show("sResult");
    }
  }, 1200);
}
function confetti(n, y) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 7;
    parts.push({ x: W / 2, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, s: 5 + Math.random() * 7, col: PAL[k % 7], t0: now, life: 1500 + Math.random() * 600, rot: Math.random() * 6 });
  }
}
function winSeq() {
  wake(6000);
  sfx.win(); vib(40);
  confetti(90, L.by + L.B * 0.45);
  const n = game.S.level, id = runId;
  setTimeout(() => {
    if (id !== runId) return;
    const isDaily = game.S.mode === "daily";
    if (!isDaily) { adv.wins = (adv.wins || 0) + 1; store.set("adv", adv); }
    $("resTitle").textContent = isDaily ? "今日挑戰完成！" : "過關！";
    $("resStars").textContent = isDaily ? "🔥 " + dailyStreak() : "👑 連勝 ×" + adv.wins;
    $("resInfo").textContent = (isDaily ? "連續 " + dailyStreak() + " 天，明天再來！\n" : "第 " + n + " 關・") + "放了 " + game.S.moves + " 塊・" + game.S.score.toLocaleString() + " 分";
    $("bNext").style.display = !isDaily && n < C.LEVEL_COUNT ? "" : "none";
    $("bRetry").style.display = isDaily ? "none" : ""; $("bResLevels").textContent = isDaily ? "回主選單" : "關卡列表";
    show("sResult");
  }, 1300);
}

// ── 畫面 ──
function mixHex(a, b, t) {
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16), ch = sh => Math.round(lerp(A >> sh & 255, B >> sh & 255, t));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
let bgGrad = null, bgKey = -1;   // 背景漸層：熱度沒明顯變就沿用
function drawBG() {
  ctx.clearRect(0, 0, W, H);
  const step = (now - bgT) / 16.67; if (step < 2.8) return;   // 光點飄得很慢，每秒更新 20 次就夠
  bgT = now;
  const w = bgCv.width, h = bgCv.height, key = Math.round(heat * 60);
  if (!bgGrad || key !== bgKey) {
    bgKey = key; bgGrad = bgx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, mixHex("#4b70d8", "#8b4fd6", key / 60)); bgGrad.addColorStop(1, mixHex("#2a3c8c", "#4a2a86", key / 60));
  }
  bgx.globalAlpha = 1; bgx.fillStyle = bgGrad; bgx.fillRect(0, 0, w, h);
  const R = Math.max(w, h);
  bgx.fillStyle = heat > 0.3 ? "#ffd2a8" : "#bcd0ff";
  for (const b of bokeh) {
    b.y -= b.v * 16.67 * Math.min(6, step); if (b.y < -0.1) { b.y = 1.1; b.x = Math.random(); }
    bgx.globalAlpha = b.a * (0.7 + 0.3 * Math.sin(now / 1500 + b.ph));
    bgx.beginPath(); bgx.arc(b.x * w, b.y * h, b.r * R, 0, Math.PI * 2); bgx.fill();
  }
}
let boardImg = null;          // 棋盤底板（含陰影）：layout 後畫一次，每幀直接貼
function drawBoard() {
  const m = 30;              // 留給陰影的邊
  if (!boardImg) {
    boardImg = document.createElement("canvas");
    boardImg.width = Math.round((L.B + m * 2) * DPR); boardImg.height = Math.round((L.B + m * 2) * DPR);
    const g = boardImg.getContext("2d"); g.scale(DPR, DPR);
    g.save(); g.shadowColor = "rgba(10,16,50,.45)"; g.shadowBlur = 18; g.shadowOffsetY = 6;
    g.fillStyle = "#1c2559"; rrect(g, m, m, L.B, L.B, L.pad * 1.6); g.fill(); g.restore();
    g.fillStyle = "#252f6c";
    const gap = Math.max(1, L.cell * 0.05);
    for (let r = 0; r < C.N; r++) for (let c = 0; c < C.N; c++)
      g.fillRect(m + L.pad + c * L.cell + gap / 2, m + L.pad + r * L.cell + gap / 2, L.cell - gap, L.cell - gap);
  }
  ctx.drawImage(boardImg, L.bx - m, L.by - m, L.B + m * 2, L.B + m * 2);
}
function drawBlock(k, x, y, s, gem) {
  const b = s > L.tc * 1.15 ? L.cell : L.tc;   // 只用「棋盤／托盤」兩種大小的圖來縮放（原本縮小動畫每個尺寸都重畫一張，大消除時會卡）
  ctx.drawImage(blockSprite(k, b), x, y, s, s);
  if (gem) { const gs = s * 0.74; ctx.drawImage(gemSprite(gem, b * 0.74), x + (s - gs) / 2, y + (s - gs) / 2, gs, gs); }
}
function drawCells() {
  const S = game.S, pv = drag && drag.pv, pk = drag && game.S.tray[drag.i] ? game.S.tray[drag.i].k : 0;
  for (let r = 0; r < C.N; r++) for (let c = 0; c < C.N; c++) {
    const x = S.grid[r][c]; if (!x) continue;
    let k = x.k, s = L.cell, ox = 0, oy = 0;
    if (overT >= 0 && now - overT > (C.N - 1 - r) * 35) k = GRAY;       // 結束：由下往上很快變灰
    else if (pv && (pv.rows.includes(r) || pv.cols.includes(c))) k = pk; // 會被消掉的線先換成手上方塊的顏色（原版那樣）
    const it = (now - introT - (C.N - 1 - r) * 45 - c * 12) / 320;
    if (it < 1) {
      if (it <= 0) continue;
      const e = ease(it);
      ctx.save(); ctx.globalAlpha = e;
      drawBlock(k, L.gx + c * L.cell, L.gy + r * L.cell - (1 - e) * L.cell * 2.5, L.cell, x.gem);
      ctx.restore(); continue;
    }
    const pt = pops.get(r * C.N + c);
    if (pt) {
      const t = (now - pt.t0) / 230;
      if (t >= 1) pops.delete(r * C.N + c);
      else {   // 從手上滑進格子（80ms）＋落地輕輕彈一下＋亮一下
        const g = 1 - ease(Math.min(1, Math.max(0, now - pt.t0) / 80)), sc = 1 + 0.12 * Math.cos(Math.max(0, t) * Math.PI * 1.5) * (1 - t);
        s = L.cell * sc; ox = (L.cell - s) / 2 + pt.dx * g; oy = (L.cell - s) / 2 + pt.dy * g;
        drawBlock(k, L.gx + c * L.cell + ox, L.gy + r * L.cell + oy, s, x.gem);
        ctx.globalAlpha = 0.4 * (1 - t); ctx.fillStyle = "#fff"; ctx.fillRect(L.gx + c * L.cell + ox, L.gy + r * L.cell + oy, s, s); ctx.globalAlpha = 1;
        continue;
      }
    }
    drawBlock(k, L.gx + c * L.cell + ox, L.gy + r * L.cell + oy, s, x.gem);
  }
  // 會消掉的線：加一層亮光
  if (pv && (pv.rows.length || pv.cols.length)) {
    ctx.save(); ctx.globalAlpha = 0.18 + 0.1 * Math.sin(now / 90); ctx.fillStyle = "#fff";
    for (const r of pv.rows) ctx.fillRect(L.gx, L.gy + r * L.cell, L.cell * C.N, L.cell);
    for (const c of pv.cols) ctx.fillRect(L.gx + c * L.cell, L.gy, L.cell, L.cell * C.N);
    ctx.restore();
  }
}
function drawGhost() {
  if (!drag || !drag.snap) return;
  const p = game.S.tray[drag.i], s = C.SHAPE_BY_ID[p.id];
  ctx.save();
  s.cells.forEach(([dr, dc]) => {
    const x = L.gx + (drag.snap.c + dc) * L.cell, y = L.gy + (drag.snap.r + dr) * L.cell;
    ctx.globalAlpha = 0.32; drawBlock(p.k, x, y, L.cell, null);
    ctx.globalAlpha = 0.5; ctx.fillStyle = "#0b1030"; ctx.fillRect(x + 1, y + 1, L.cell - 2, L.cell - 2);
  });
  ctx.restore();
}
function drawBursts() {
  bursts = bursts.filter(b => {
    const t = (now - b.t0) / 300;
    if (t < 0) { drawBlock(b.k, L.gx + b.c * L.cell, L.gy + b.r * L.cell, L.cell, b.gem); return true; }  // 還沒輪到：照常顯示
    if (t >= 1) return false;
    if (!b.spawned) {
      b.spawned = true;
      const [x, y] = cellXY(b.r, b.c);
      for (let k = 0; k < 3; k++) { const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 2.5; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, s: L.cell * (0.12 + Math.random() * 0.14), col: PAL[b.k], t0: now, life: 600 + Math.random() * 300, rot: 0 }); }
    }
    const sc = 1 - ease(t) * 0.7, s = L.cell * sc, o = (L.cell - s) / 2;
    ctx.save(); ctx.globalAlpha = 1 - t * 0.6;
    drawBlock(b.k, L.gx + b.c * L.cell + o, L.gy + b.r * L.cell + o, s, null);
    ctx.globalAlpha = Math.max(0, 0.85 - t * 2); ctx.fillStyle = "#fff";
    ctx.fillRect(L.gx + b.c * L.cell + o, L.gy + b.r * L.cell + o, s, s);
    ctx.restore();
    return true;
  });
}
function drawBeams() {
  if (!beams.length) return;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const len = L.cell * C.N;
  beams = beams.filter(b => {
    const t = (now - b.t0) / 420; if (t >= 1) return false;
    const th = L.cell * (1 + t * 0.9), core = L.cell * 0.22 * (1 - t);
    const mid = (b.row ? L.gy : L.gx) + (b.i + 0.5) * L.cell;
    const g = b.row ? ctx.createLinearGradient(0, mid - th / 2, 0, mid + th / 2) : ctx.createLinearGradient(mid - th / 2, 0, mid + th / 2, 0);
    const col = mix(PAL[b.k], 0.45).replace("rgb(", "rgba(").replace(")", ",");
    g.addColorStop(0, col + "0)"); g.addColorStop(0.5, col + "0.75)"); g.addColorStop(1, col + "0)");
    ctx.globalAlpha = 1 - t; ctx.fillStyle = g;
    if (b.row) ctx.fillRect(L.gx - L.cell * 0.3, mid - th / 2, len + L.cell * 0.6, th); else ctx.fillRect(mid - th / 2, L.gy - L.cell * 0.3, th, len + L.cell * 0.6);
    ctx.globalAlpha = 1 - t; ctx.fillStyle = "#fff";
    if (b.row) ctx.fillRect(L.gx - L.cell * 0.3, mid - core / 2, len + L.cell * 0.6, core); else ctx.fillRect(mid - core / 2, L.gy - L.cell * 0.3, core, len + L.cell * 0.6);
    return true;
  });
  ctx.restore();
}
// 衝擊波：從落點往外擴、越來越細
function drawRings() {
  if (!rings.length) return;
  ctx.save();
  rings = rings.filter(q => {
    const t = (now - q.t0) / 480; if (t >= 1) return false; if (t < 0) return true;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.R * ease(t), 0, Math.PI * 2);
    ctx.globalAlpha = 0.3 * (1 - t); ctx.strokeStyle = PAL[q.k]; ctx.lineWidth = L.cell * 0.5 * (1 - t) + 2; ctx.stroke();
    ctx.globalAlpha = 0.75 * (1 - t); ctx.strokeStyle = "#fff"; ctx.lineWidth = L.cell * 0.12 * (1 - t) + 1; ctx.stroke();
    return true;
  });
  ctx.restore();
}
// 每 7 秒一道斜斜的光掃過棋盤
function drawSheen() {
  const t = (now % 7000) / 1300; if (t > 1) return;
  ctx.save(); rrect(ctx, L.bx, L.by, L.B, L.B, L.pad * 1.6); ctx.clip();
  const x = L.bx - L.B * 0.6 + t * L.B * 2.2;
  const g = ctx.createLinearGradient(x - L.B * 0.25, 0, x + L.B * 0.25, 0);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,.07)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.transform(1, 0, -0.35, 1, L.B * 0.2, 0); ctx.fillRect(L.bx - L.B, L.by, L.B * 3, L.B);
  ctx.restore();
}
// 連擊中：棋盤外框發光（越高連越暖）；光框畫一次存起來，每幀只貼圖
function drawComboGlow() {
  const Cs = C.comboShown(game.S.combo); if (Cs < 2 || overT >= 0) return;
  const col = Cs >= 10 ? "#ff5a3d" : Cs >= 5 ? "#ffc23d" : "#5ee7ff", key = "f" + col, m = 16, sz = L.B + m * 2;
  let img = sprites.get(key);
  if (!img) {
    img = document.createElement("canvas"); img.width = img.height = Math.round(sz * DPR);
    const g = img.getContext("2d"); g.scale(DPR, DPR); g.strokeStyle = col;
    rrect(g, m - 2, m - 2, L.B + 4, L.B + 4, L.pad * 1.6 + 2);
    for (const [w, a] of [[26, 0.1], [17, 0.14], [10, 0.25], [4, 1]]) { g.lineWidth = w; g.globalAlpha = a; g.stroke(); }
    sprites.set(key, img);
  }
  ctx.globalAlpha = 0.6 + 0.3 * Math.sin(now / 170);
  const e = m + Math.ceil(L.pad * 2), k = img.width / sz, x = L.bx - m, y = L.by - m;
  const strip = (sx, sy, w, h) => ctx.drawImage(img, sx * k, sy * k, w * k, h * k, x + sx, y + sy, w, h);
  strip(0, 0, sz, e); strip(0, sz - e, sz, e); strip(0, e, e, sz - 2 * e); strip(sz - e, e, e, sz - 2 * e);
  ctx.globalAlpha = 1;
}
function edgeSparks(n) {
  for (let k = 0; k < n; k++) {
    const side = k % 4, u = Math.random();
    const x = side === 0 ? L.bx + u * L.B : side === 1 ? L.bx + L.B : side === 2 ? L.bx + u * L.B : L.bx;
    const y = side === 0 ? L.by : side === 1 ? L.by + u * L.B : side === 2 ? L.by + L.B : L.by + u * L.B;
    const a = Math.atan2(y - (L.by + L.B / 2), x - (L.bx + L.B / 2)), v = 0.6 + Math.random() * 1.4;
    parts.push({ spark: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 4 + Math.random() * 6, col: "#fff", t0: now + Math.random() * 200, life: 700 + Math.random() * 500, rot: 0 });
  }
}
// 四角星（亮片）
function star4(x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.28 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
}
// 👍 泡泡 → 星芒
function drawStickers() {
  stickers = stickers.filter(st => {
    const t = now - st.t0; if (t < 0) return true; if (t > 700) return false;
    const [x, y] = cellXY(st.r, st.c), R = L.cell * 0.46;
    ctx.save();
    if (t < 380) {
      const sc = t < 120 ? ease(t / 120) * 1.1 : 1.1 - 0.1 * Math.min(1, (t - 120) / 80);
      ctx.globalAlpha = 0.85; ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, R * sc, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1; const ts = L.cell * 0.68 * sc;
      ctx.drawImage(emojiSprite("👍", L.cell * 0.68), x - ts / 2, y - ts / 2, ts, ts);
    } else {
      const u = (t - 380) / 320;
      ctx.globalAlpha = 1 - u; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
      for (let k = 0; k < 10; k++) {
        const a = k * Math.PI / 5 + st.r, r0 = R * (0.3 + u * 0.7), r1 = R * (0.75 + u * 0.9) * (k % 2 ? 0.75 : 1);
        ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); ctx.stroke();
      }
      ctx.fillStyle = "#fff"; star4(x, y, R * 0.5 * (1 - u));
    }
    ctx.restore(); return true;
  });
}
// Pattern Finished!：消掉的格子變成發光白框
function drawPattern() {
  const t = (now - patT) / 900; if (t < 0 || t >= 1) return;
  ctx.save();
  ctx.beginPath();
  for (const [r, c] of patCells) { const x = L.gx + c * L.cell + 4, y = L.gy + r * L.cell + 4, w = L.cell - 8; ctx.moveTo(x + 5, y); ctx.arcTo(x + w, y, x + w, y + w, 5); ctx.arcTo(x + w, y + w, x, y + w, 5); ctx.arcTo(x, y + w, x, y, 5); ctx.arcTo(x, y, x + w, y, 5); ctx.closePath(); }
  ctx.globalAlpha = 0.35 * (1 - t); ctx.strokeStyle = "#bfe8ff"; ctx.lineWidth = 8; ctx.stroke();
  ctx.globalAlpha = 1 - t; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.restore();
}
// 連擊中：分數後面一顆藍綠色鑽石，連越多越大（原版 9.6.8）
function drawComboGem(cx, cy) {
  const Cs = C.comboShown(game.S.combo), want = Cs >= 1 && overT < 0 ? 1 + Math.min(14, Cs) * 0.05 : 0;
  gemShow = lerp(gemShow, want, Math.min(1, 0.18 * dt));
  if (gemShow < 0.03) return;
  const R = L.cell * 0.62 * gemShow * (1 + 0.04 * Math.sin(now / 220));
  ctx.save();
  ctx.translate(cx, cy);
  drawGlow("#5ef2ff", 0, 0, R * 2, 0.6);
  const g = ctx.createLinearGradient(0, -R, 0, R); g.addColorStop(0, "#9ffcff"); g.addColorStop(0.5, "#33d6e8"); g.addColorStop(1, "#0d8fb8");
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -R * 1.15); ctx.lineTo(R * 0.85, 0); ctx.lineTo(0, R * 1.15); ctx.lineTo(-R * 0.85, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.45)";
  ctx.beginPath(); ctx.moveTo(0, -R * 1.15); ctx.lineTo(R * 0.85, 0); ctx.lineTo(0, -R * 0.1); ctx.lineTo(-R * 0.85, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}
// 開局目標標題卡（冒險／每日）：從上面滑下來、停一下、再滑走，不擋操作
function drawTitleCard() {
  const t = (now - titleT) / 1500; if (t < 0 || t >= 1) return;
  const k = t < 0.2 ? ease(t / 0.2) : t > 0.8 ? 1 - ease((t - 0.8) / 0.2) : 1;
  const y = L.by + L.B * 0.42 - (1 - k) * L.cell * 2, w = Math.min(W - 40, L.B * 0.9), h = L.cell * 1.15;
  ctx.save(); ctx.globalAlpha = k;
  ctx.fillStyle = "rgba(14,20,60,.82)"; rrect(ctx, W / 2 - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.font = font(L.cell * 0.55, 900); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#ffe36a";
  ctx.fillText(titleTxt, W / 2, y + 1);
  ctx.restore();
}
function drawParts() {
  if (parts.length > 300) parts.splice(0, parts.length - 300);
  parts = parts.filter(p => {
    if (now < p.t0) return true;
    const t = (now - p.t0) / p.life; if (t >= 1) return false;
    p.vy += 0.25 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += 0.15 * dt;
    if (p.spark) { ctx.save(); ctx.globalAlpha = (1 - t) * 0.95; ctx.fillStyle = "#fff"; star4(p.x, p.y, p.s * (1 - t * 0.5)); ctx.restore(); p.vy -= 0.25 * dt; return true; }
    ctx.save(); ctx.globalAlpha = 1 - t; ctx.fillStyle = p.col; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s); ctx.restore();
    return true;
  });
}
function trayCS(s) { return Math.min(L.tc, L.slotW * 0.92 / s.wd, L.slotH * 0.92 / s.h); }
// 托盤上的一塊（中心 cx, cy、每格 cs）；dim = 放不下（變暗）
function drawPiece(p, cx, cy, cs, alpha = 1) {
  const s = C.SHAPE_BY_ID[p.id];
  const x0 = cx - s.wd * cs / 2, y0 = cy - s.h * cs / 2;
  ctx.save(); ctx.globalAlpha = alpha;
  s.cells.forEach(([r, c], j) => drawBlock(p.k, x0 + c * cs, y0 + r * cs, cs, p.gems ? p.gems[j] : null));
  ctx.restore();
}
// 托盤三塊各自「放不放得下、最多能消幾條」：盤面變了才重算，不用每幀算
let trayMemo = { key: "" };
function trayInfo() {
  const S = game.S, key = runId + "|" + S.moves + "|" + S.tray.map(p => p ? p.id : "-").join();
  if (trayMemo.key !== key) {
    const rows = C.gridRows(S.grid), sh = S.tray.map(p => p && C.SHAPE_BY_ID[p.id]);
    trayMemo = { key, fits: sh.map(s => !!s && C.fitsAnywhere(rows, s)), lines: sh.map(s => s ? C.bestLines(rows, s) : 0), fill: C.filledCount(rows) / (C.N * C.N) };
  }
  return trayMemo;
}
// 盤面 72% 以上滿，或手上還有兩塊以上卻只剩一塊放得下 → 快輸了
let tightOn = false, tenseAt = -1e9;
function tightState() {
  if (!game || overT >= 0 || locked || tut) return false;
  const info = trayInfo(), n = game.S.tray.filter(Boolean).length;
  return info.fill >= 0.72 || (n >= 2 && info.fits.filter(Boolean).length <= 1);
}
function drawTight() {
  const on = tightState();
  if (on && !tightOn && now - tenseAt > 8000) { tenseAt = now; sfx.tense(); }   // 盤面一直很擠時不要每輪補牌都響
  tightOn = on; if (!on) return;
  ctx.save(); ctx.globalAlpha = 0.5 + 0.3 * Math.sin(now / 260); ctx.lineWidth = Math.max(3, L.pad * 0.55); ctx.strokeStyle = "#ff5468";
  rrect(ctx, L.bx + 1, L.by + 1, L.B - 2, L.B - 2, L.pad * 1.6); ctx.stroke(); ctx.restore();
}
function comboDanger() { const S = game.S; return S.combo >= 1 && overT < 0 && !locked && C.SCORE.comboGrace - S.sinceClear === 1; }
function drawTray() {
  const info = trayInfo(), danger = comboDanger();
  game.S.tray.forEach((p, i) => {
    if (!p || (drag && drag.i === i)) return;
    let cx = L.sx[i], cy = L.sy[i], a = 1;
    const t = (now - trayIn[i]) / 260;
    if (t < 1) { if (t < 0) return; cx += (1 - ease(t)) * W * 0.35; a = ease(t); }
    if (backAnim && backAnim.i === i) {
      const k = Math.min(1, (now - backAnim.t0) / 180), e = ease(k);
      if (k >= 1) backAnim = null;
      else { const cs = lerp(L.cell, trayCS(C.SHAPE_BY_ID[p.id]), e); drawPiece(p, lerp(backAnim.x, cx, e), lerp(backAnim.y, cy, e), cs); return; }
    }
    const fits = info.fits[i], save = danger && info.lines[i] > 0, sh = C.SHAPE_BY_ID[p.id];
    if (save) drawGlow("#ffe14a", cx, cy, trayCS(sh) * Math.max(sh.wd, sh.h) * 0.5 + L.cell * 0.95, a * (0.75 + 0.25 * Math.sin(now / 150)));
    const br = save ? 1.06 + 0.06 * Math.sin(now / 150) : fits && overT < 0 ? 1 + 0.03 * Math.sin(now / 420 + i * 1.9) : 1;
    drawPiece(p, cx, cy, trayCS(C.SHAPE_BY_ID[p.id]) * br, fits || overT >= 0 ? a : a * 0.35);
  });
}
function drawDrag() {
  if (!drag) return;
  const p = game.S.tray[drag.i]; if (!p) { drag = null; return; }
  const s = C.SHAPE_BY_ID[p.id], k = ease(Math.min(1, (now - drag.t0) / 110));
  const cs = lerp(trayCS(s), L.cell, k);
  const cx = lerp(L.sx[drag.i], drag.px - liftX(s), k), cy = lerp(L.sy[drag.i], drag.py - lift(s), k);
  const x0 = cx - s.wd * cs / 2, y0 = cy - s.h * cs / 2, o = cs * 0.12;
  ctx.fillStyle = "rgba(8,12,40,.32)";
  s.cells.forEach(([r, c]) => { rrect(ctx, x0 + c * cs + o, y0 + r * cs + o * 1.6, cs, cs, cs * 0.12); ctx.fill(); });
  drawPiece(p, cx, cy, cs);
}
const PRAISE_STYLE = {
  "Good!": ["#7dff5a", "#2fb52a", "#14581a"], "Great!": ["#f08bff", "#c43be8", "#4c1170"],
  "Excellent!": ["#fff27a", "#ffbe1f", "#7a3b00"], "Amazing!": ["#ffb35c", "#ff5e3a", "#6e1600"],
  "Unbelievable!": ["rainbow", "rainbow", "#3a1166"], "New Best!": ["rainbow", "rainbow", "#3a1166"], "Board Clear!": ["rainbow", "rainbow", "#3a1166"],
};
// 把一個特效字畫成圖（描邊、漸層、光暈都在這裡做一次）
function textImage(o) {
  const cvs = document.createElement("canvas"), g = cvs.getContext("2d"), Z = DPR * 1.1;
  const combo = o.kind === "combo", it = combo ? "italic " : "";
  g.font = it + font(o.size);
  let w = g.measureText(combo ? "Combo" : o.str).width, w2 = 0;
  if (combo && o.str) { g.font = it + font(o.size * 1.3); w2 = g.measureText(o.str).width + o.size * 0.12; }
  if ((o.kind === "mile" || o.kind === "pattern") && w > L.B * 0.92) { o.size *= L.B * 0.92 / w; w = L.B * 0.92; }   // 名字長也不要超出棋盤
  const sz = o.size, cw = w + w2 + sz * 2.4, ch = sz * 2.6;
  cvs.width = Math.ceil(cw * Z); cvs.height = Math.ceil(ch * Z);
  g.scale(Z, Z); g.translate(cw / 2, ch / 2);
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const vgrad = (c1, c2) => { const q = g.createLinearGradient(0, -sz * 0.5, 0, sz * 0.5); q.addColorStop(0, c1); q.addColorStop(1, c2); return q; };
  if (o.kind === "gain") {
    g.font = font(sz); g.shadowColor = "rgba(255,200,60,.9)"; g.shadowBlur = sz * 0.5 * Z;
    g.lineWidth = sz * 0.2; g.strokeStyle = "#3a2066"; g.strokeText(o.str, 0, 0);
    g.shadowBlur = 0; g.fillStyle = "#fff"; g.fillText(o.str, 0, 0);
  } else if (combo) {
    // 「Combo」斜體白藍＋大一號的金色數字
    const x0 = -(w + w2) / 2, x1 = x0 + w + sz * 0.12;
    g.textAlign = "left"; g.lineWidth = sz * 0.22; g.strokeStyle = "#13286e";
    g.font = it + font(sz); g.strokeText("Combo", x0, 0);
    g.fillStyle = vgrad("#ffffff", "#8fd8ff"); g.fillText("Combo", x0, 0);
    if (o.str) {
      g.font = it + font(sz * 1.3); g.lineWidth = sz * 0.26; g.strokeText(o.str, x1, -sz * 0.06);
      g.fillStyle = vgrad("#fff27a", "#ff9d1f"); g.fillText(o.str, x1, -sz * 0.06);
    }
  } else {
    const [c1, c2, st] = o.kind === "pattern" ? ["#e8ff6a", "#7fe03a", "#1f5a12"] : o.kind === "mile" && o.str !== "New Best!" ? ["#fff27a", "#ff8a2a", "#6e1600"] : (PRAISE_STYLE[o.str] || ["#fff", "#ddd", "#1b2466"]);
    g.font = font(sz);
    // Excellent 以上：後面一道彩虹拱門（原版）
    if (o.str === "Excellent!" || o.str === "Amazing!" || o.str === "Unbelievable!") {
      const cols = ["#ff4d4d", "#ff9d2e", "#ffe04a", "#5fe04a", "#3ab6ff", "#9b5cff"];
      g.lineWidth = sz * 0.1;
      cols.forEach((cc, k) => { g.strokeStyle = cc; g.beginPath(); g.ellipse(0, sz * 0.25, w * 0.46 - k * sz * 0.09, sz * 0.95 - k * sz * 0.09, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); });
    }
    g.lineWidth = sz * 0.24; g.strokeStyle = st; g.strokeText(o.str, 0, 0);
    if (o.kind !== "mile") { g.lineWidth = sz * 0.08; g.strokeStyle = "rgba(255,255,255,.85)"; g.strokeText(o.str, 0, 0); }   // 中文筆畫密，加內白邊會糊
    if (c1 === "rainbow") { const q = g.createLinearGradient(-w / 2, 0, w / 2, 0); for (let k = 0; k <= 6; k++) q.addColorStop(k / 6, `hsl(${k * 55},100%,64%)`); g.fillStyle = q; }
    else g.fillStyle = vgrad(c1, c2);
    g.fillText(o.str, 0, 0);
    // 兩側 👍（Great 以上）
    if (o.kind === "praise" && o.str !== "Good!") {
      const ts = sz * 0.78, tim = emojiSprite("👍", ts);
      g.drawImage(tim, -w / 2 - sz * 0.5 - ts / 2, -ts / 2, ts, ts); g.drawImage(tim, w / 2 + sz * 0.5 - ts / 2, -ts / 2, ts, ts);
    }
  }
  return { cvs, w: cw, h: ch };
}
const textCache = new Map();
function fancyText(o, t) {
  if (!o.img) {
    const key = o.kind === "praise" || o.kind === "combo" ? o.kind + "|" + o.str + "|" + Math.round(o.size) : "";
    o.img = key && textCache.get(key) || textImage(o);
    if (key && document.fonts && document.fonts.status === "loaded") { if (textCache.size > 40) textCache.clear(); textCache.set(key, o.img); }
  }
  const sc = t < 0.16 ? lerp(0.3, 1.18, ease(t / 0.16)) : t < 0.28 ? lerp(1.18, 1, (t - 0.16) / 0.12) : 1 + (t - 0.28) * 0.06;
  const w = o.img.w * sc, h = o.img.h * sc, y = o.y - (o.kind === "gain" ? t * L.cell * 0.5 : 0);
  ctx.globalAlpha = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
  ctx.drawImage(o.img.cvs, o.x - w / 2, y - h / 2, w, h);
  ctx.globalAlpha = 1;
}
function drawTexts() {
  texts = texts.filter(o => {
    const t = (now - o.t0) / o.dur; if (t >= 1) return false; if (t < 0) return true;
    if (o.kind) { fancyText(o, t); return true; }
    const sc = t < 0.18 ? lerp(0.4, 1.15, ease(t / 0.18)) : t < 0.3 ? lerp(1.15, 1, (t - 0.18) / 0.12) : 1;
    const a = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(o.x, o.y - t * L.cell * 0.6); ctx.scale(sc, sc);
    ctx.font = `900 ${o.size}px "Nunito", "Arial Rounded MT Bold", "PingFang TC", "Microsoft JhengHei", sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.lineWidth = o.size * 0.18; ctx.strokeStyle = o.stroke; ctx.strokeText(o.str, 0, 0);
    if (o.color === "rainbow") {
      const w = ctx.measureText(o.str).width, g = ctx.createLinearGradient(-w / 2, 0, w / 2, 0), h0 = (now / 6) % 360;
      for (let k = 0; k <= 6; k++) g.addColorStop(k / 6, `hsl(${(h0 + k * 55) % 360},100%,65%)`);
      ctx.fillStyle = g;
    } else ctx.fillStyle = o.color;
    ctx.fillText(o.str, 0, 0);
    ctx.restore(); return true;
  });
}
function font(sz, w = 900) { return `${w} ${sz}px "Nunito", "Arial Rounded MT Bold", "PingFang TC", "Microsoft JhengHei", sans-serif`; }
function drawGear() {
  const { x, y, r } = L.gear;
  ctx.save(); ctx.fillStyle = "rgba(255,255,255,.26)"; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.beginPath();
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + Math.PI / 16, rr = i % 2 ? r * 0.5 : r * 0.68; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(60,90,190,1)"; ctx.beginPath(); ctx.arc(x, y, r * 0.22, 0, Math.PI * 2); ctx.fill();   // 齒輪中間的洞
  ctx.restore();
}
function drawHUD() {
  const S = game.S, top = L.sa;
  drawGear();
  // 分數滾上去（先慢後快，scoreTo 設定）
  dispScore = shownScore();
  if (scoreTw && now > scoreTw.t0 + scoreTw.dur) { dispScore = scoreTw.to; scoreTw = null; }
  if (!scoreTw && dispScore !== S.score) dispScore = S.score;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (S.mode === "classic") {
    const ks = !L.side && W >= 700 ? 1.3 : 1, ty0 = top + (L.small ? 26 : 36);   // 平板字放大；矮手機整列往上，離大分數遠一點
    ctx.textAlign = "left"; ctx.font = font((L.small ? 17 : 20) * ks); ctx.fillStyle = "#ffd54a";
    const crown = "👑 " + Math.max(best, S.score).toLocaleString();
    ctx.fillText(crown, 16, ty0);
    const crownW = ctx.measureText(crown).width;
    ctx.textAlign = "center";
    const hx = L.hx;   // 分數區的中心：直放＝畫面中間，橫放＝左欄中間
    let sz = Math.min(64, (L.hud - top) * 0.42, L.scoreMax) * (1 + 0.2 * Math.max(0, 1 - (now - scorePulse) / 320));
    ctx.font = font(sz);
    const stw = ctx.measureText(Math.round(dispScore).toLocaleString()).width;
    if (stw > L.colW - 20) sz *= (L.colW - 20) / stw;   // 分數位數多時縮字，不要壓到棋盤
    const y = top + (L.hud - top) * 0.62;
    drawComboGem(hx, y);
    ctx.font = font(sz); ctx.lineJoin = "round"; ctx.lineWidth = sz * 0.12; ctx.strokeStyle = "#1d2a66";
    ctx.strokeText(Math.round(dispScore).toLocaleString(), hx, y); ctx.fillStyle = "#fff"; ctx.fillText(Math.round(dispScore).toLocaleString(), hx, y);
    // 追分目標：直放在皇冠和齒輪中間，橫放在皇冠下面（畫在鑽石之後才不會被蓋到）
    const gt = overT < 0 ? goalText() : "";
    if (gt) {
      const x0 = 16 + crownW + 12, x1 = L.gear.x - L.gear.r - 8;
      ctx.font = font(14 * ks, 800); ctx.fillStyle = "#fff"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(29,42,102,.75)";
      ctx.textAlign = L.side ? "left" : "right";
      const gx = L.side ? 16 : x1, gy = L.side ? top + 62 : ty0, mw = L.side ? L.colW - 28 : Math.max(60, x1 - x0);
      const gw = ctx.measureText(gt).width; if (gw > mw) ctx.font = font(14 * ks * mw / gw, 800);
      ctx.strokeText(gt, gx, gy); ctx.fillText(gt, gx, gy); ctx.textAlign = "center";
    }
  } else {
    const hx = L.hx;
    ctx.font = font(20); ctx.fillStyle = "#dfe6ff"; ctx.fillText(S.mode === "daily" ? "📅 每日挑戰 " + Math.floor(S.level / 100 % 100) + "/" + S.level % 100 : "第 " + S.level + " 關", hx, top + (L.small ? 26 : 36));
    L.goalPos = {};
    const gs = S.goals, chipW = Math.min(110, (L.colW - (L.side ? 8 : 40)) / Math.max(1, gs.length)), y = top + (L.hud - top) * 0.66;
    gs.forEach((g, j) => {
      const x = hx + (L.side ? 8 : 0) + (j - (gs.length - 1) / 2) * chipW;   // 圖示底框偏左畫，窄欄時往右補一點才不會貼邊
      if (g.t === "score") {
        const bw = Math.min(L.side ? L.colW - 24 : W * 0.66, 300), bh = 28, f = Math.min(1, dispScore / g.need);
        ctx.fillStyle = "rgba(0,0,0,.25)"; rrect(ctx, hx - bw / 2, y - bh / 2, bw, bh, bh / 2); ctx.fill();
        ctx.fillStyle = f >= 1 ? "#6fdc4f" : "#ffd54a"; if (f > 0) { rrect(ctx, hx - bw / 2, y - bh / 2, Math.max(bh, bw * f), bh, bh / 2); ctx.fill(); }
        const gtx = "🎯 " + Math.round(dispScore).toLocaleString() + " / " + g.need.toLocaleString();
        ctx.font = font(16); ctx.lineJoin = "round"; ctx.lineWidth = 4; ctx.strokeStyle = "rgba(29,42,102,.9)"; ctx.strokeText(gtx, hx, y + 1); ctx.fillStyle = "#fff"; ctx.fillText(gtx, hx, y + 1);
        return;
      }
      const bump = chipBump[g.gem] ? Math.max(0, 1 - (now - chipBump[g.gem]) / 250) : 0;
      const isz = 36 * (1 + bump * 0.25);
      const gk = Math.min(1, (chipW - 4) / 96), cx = x + (L.side ? -8 : 0);   // 一格完整要 96 寬
      L.goalPos[g.gem] = [cx - 18 * gk, y];
      ctx.save(); ctx.translate(cx, y); ctx.scale(gk, gk);
      ctx.fillStyle = "rgba(0,0,0,.22)"; rrect(ctx, -44, -25, 90, 50, 25); ctx.fill();
      ctx.drawImage(gemSprite(g.gem, 36), -18 - isz / 2, -isz / 2, isz, isz);
      const left = g.need - (gotDisp[g.gem] || 0);
      ctx.font = font(24); ctx.textAlign = "left"; ctx.lineJoin = "round"; ctx.lineWidth = 5; ctx.strokeStyle = "#1d2a66";
      const lt = left <= 0 ? "✓" : String(left);
      ctx.strokeText(lt, 6, 1); ctx.fillStyle = left <= 0 ? "#6fdc4f" : "#fff"; ctx.fillText(lt, 6, 1);
      ctx.restore();
      ctx.textAlign = "center";
    });
  }
}
// 連擊提示條（分數和棋盤中間）：現在幾連、三個點＝還剩幾塊機會、下次消除幾倍；只剩最後一塊時變紅
function drawComboBadge() {
  const S = game.S, lost = (now - comboLostT) / 1000, on = S.combo >= 1 && overT < 0;
  if (!on && !(lost >= 0 && lost < 1 && overT < 0)) return;
  const left = C.SCORE.comboGrace - S.sinceClear, Cs = C.comboShown(S.combo), danger = on && comboDanger();
  const h0 = L.hud - L.sa, under = S.mode === "classic" ? L.sa + h0 * 0.62 + Math.min(64, h0 * 0.42) * 0.42 : L.sa + h0 * 0.66 + (S.goals[0] && S.goals[0].t === "score" ? 16 : 26);
  const two = L.side && on, rowH = L.side ? 32 : Math.max(15, Math.min(34, L.by - under - 6)), h = two ? 62 : rowH, fs = rowH * 0.56;
  const y = L.side ? L.sa + h0 * 0.66 + 44 + h / 2 : Math.min(L.by - h / 2 - 2, Math.max((under + L.by) / 2, under + h / 2));
  const txt = !on ? "連擊斷了，再來！" : danger ? (trayInfo().lines.some(n => n > 0) ? "發亮的能救連擊！" : "連擊快斷了！") : Cs ? "Combo " + Cs : "再消就 Combo";
  const mul = on ? "下次 ×" + C.comboMult(S.combo) : "";
  const col = !on ? "#b9c2e6" : danger ? "#ffffff" : Cs >= 10 ? "#ff9a6a" : Cs >= 5 ? "#ffd54a" : "#8ff3ff";
  ctx.save(); ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.font = font(fs);
  const ic = on ? rowH * 0.72 : 0, w1 = ctx.measureText(txt).width, dots = fs * 0.85 * 3, w2 = mul ? ctx.measureText(mul).width : 0;
  const w = rowH + (two ? Math.max(ic + w1, dots + fs * 0.5 + w2) : ic + w1 + (on ? dots + fs * 0.6 + w2 : 0));
  const pop = 1 + 0.22 * Math.max(0, 1 - (now - badgeT) / 260) + (danger ? 0.03 * Math.sin(now / 110) : 0);
  const sc = Math.min(pop, (L.colW - 12) / w);
  ctx.globalAlpha = on ? 1 : 1 - Math.max(0, lost - 0.5) * 2;
  ctx.translate(L.hx, y); ctx.scale(sc, sc);
  ctx.fillStyle = danger ? "#d8344f" : "rgba(14,20,60,.62)"; rrect(ctx, -w / 2, -h / 2, w, h, rowH / 2); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = danger ? "#ffe14a" : col; ctx.globalAlpha *= danger ? 1 : 0.7; ctx.stroke(); ctx.globalAlpha = on ? 1 : 1 - Math.max(0, lost - 0.5) * 2;
  const y1 = two ? -h * 0.22 : 0, y2 = two ? h * 0.22 : 0;   // 兩行：上面字、下面點和倍率
  let x = two ? -(ic + w1) / 2 : -w / 2 + rowH * 0.5;
  if (on) { ctx.drawImage(emojiSprite("🔥", 26), x - rowH * 0.16, y1 - rowH * 0.36, rowH * 0.7, rowH * 0.7); x += ic; }
  ctx.fillStyle = col; ctx.fillText(txt, x, y1 + 1); x += w1;
  if (on) {
    x = two ? -(dots + fs * 0.5 + w2) / 2 + fs * 0.3 : x + fs * 0.75;
    for (let k = 0; k < C.SCORE.comboGrace; k++) { ctx.beginPath(); ctx.arc(x + k * fs * 0.85, y2, fs * 0.28, 0, Math.PI * 2); ctx.fillStyle = k < left ? (danger ? "#ffe14a" : "#fff") : "rgba(255,255,255,.22)"; ctx.fill(); }
    ctx.fillStyle = "#ffe36a"; ctx.fillText(mul, two ? (dots + fs * 0.5 + w2) / 2 - w2 : w / 2 - rowH * 0.5 - w2, y2 + 1);
  }
  ctx.restore();
}
function drawFlyGems() {
  flyGems = flyGems.filter(f => {
    const t = (now - f.t0) / 520; if (t < 0) return true;
    const [sx, sy] = cellXY(f.r, f.c), tgt = (L.goalPos && L.goalPos[f.gem]) || [W / 2, L.sa + 60];
    if (t >= 1) { gotDisp[f.gem] = (gotDisp[f.gem] || 0) + 1; chipBump[f.gem] = now; sfx.gem(); return false; }
    const e = ease(t), x = lerp(sx, tgt[0], e), y = lerp(sy, tgt[1], e) - Math.sin(Math.PI * t) * L.cell * 1.5, s = L.cell * lerp(0.8, 0.55, t);
    ctx.drawImage(gemSprite(f.gem, s), x - s / 2, y - s / 2, s, s);
    return true;
  });
}
let dt = 1, lastT = 0, frameErr = 0;
// 省電：有人在操作或有特效在跑就全速畫；放著不動時（只剩背景光點慢慢飄）每秒畫 30 次就夠
let busyUntil = 0;
function wake(ms = 3000) { busyUntil = Math.max(busyUntil, performance.now() + ms); }
["pointerdown", "pointermove", "keydown"].forEach(evn => document.addEventListener(evn, () => wake(), { capture: true, passive: true }));
function frame(t) {
  requestAnimationFrame(frame);
  const idle = t > busyUntil && !drag && !backAnim && !parts.length
    && (current || (!texts.length && !bursts.length && !flyGems.length && !stickers.length && !rings.length));
  if (idle && t - lastT < 30) return;
  dt = lastT ? Math.min(3, (t - lastT) / 16.67) : 1; lastT = t;
  now = t;
  try {
    if (current === "sMenu" || current === "sLevels" || current === "sRank") renderMenu(); else render();
  } catch (err) { if (frameErr++ < 3) console.error(err); }
}
function renderMenu() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  heat = 0; drawBG();
  const cs = Math.min(W, H) * 0.06;
  while (menuPieces.length < 9) {
    const sh = C.SHAPES[Math.floor(Math.random() * C.SHAPES.length)];
    menuPieces.push({ p: { id: sh.id, k: Math.floor(Math.random() * 7), gems: null }, x: Math.random() * W, y: menuPieces.length ? -cs * 5 - Math.random() * H * 0.5 : Math.random() * H,
      v: 0.25 + Math.random() * 0.45, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.01, sc: 0.7 + Math.random() * 0.6 });
  }
  menuPieces = menuPieces.filter(m => {
    m.y += m.v * dt; m.rot += m.vr * dt;
    if (m.y > H + cs * 6) return false;
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.rot); drawPiece(m.p, 0, 0, cs * m.sc, 0.28); ctx.restore();
    return true;
  });
}
// 原版結束：棋盤下緣一條深色橫幅「No Space Left」
function drawNoSpace() {
  if (overT < 0) return;
  const t = Math.min(1, (now - overT) / 260), h = L.cell * 1.05, y = L.side ? H - h * 0.62 : L.by + L.B + Math.min(L.T * 0.35, L.cell * 1.2);
  ctx.save(); ctx.globalAlpha = t;
  ctx.fillStyle = "rgba(10,14,40,.78)"; if (L.side) ctx.fillRect(L.bx, y - h / 2, L.B, h); else ctx.fillRect(0, y - h / 2, W, h);   // 橫放只蓋棋盤寬，不蓋到左右欄
  ctx.font = font(L.cell * 0.5); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
  ctx.fillText("沒有空間了", W / 2 + (1 - ease(t)) * -W * 0.3, y + 1);
  ctx.restore();
}
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // 連擊越高背景越暖（2 連開始、10 連最熱），斷了慢慢退回藍色
  const hot = game && !current && overT < 0 ? Math.min(1, Math.max(0, C.comboShown(game.S.combo) - 1) / 9) : 0;
  heat = Math.abs(hot - heat) < 0.005 ? hot : lerp(heat, hot, Math.min(1, 0.06 * dt));
  drawBG();
  if (game && !current) {
    const sh = trauma * trauma * L.cell * 0.35; trauma = Math.max(0, trauma - 0.03 * dt);
    ctx.save(); if (sh > 0.3) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    drawComboGlow(); drawBoard(); drawCells(); drawTight(); drawSheen(); drawGhost(); drawBursts(); drawBeams(); drawRings(); drawPattern(); drawStickers();
    ctx.restore();
    drawTray(); drawParts(); drawHUD(); drawComboBadge(); drawDrag(); drawFlyGems(); drawTut(); drawTexts(); drawTitleCard(); drawNoSpace();
    const ft = (now - flashT) / 220;
    if (ft < 1) { ctx.fillStyle = `rgba(255,255,255,${0.22 * (1 - ft)})`; ctx.fillRect(0, 0, W, H); }
  } else if (game && current) {
    drawBoard(); drawCells(); drawTray(); if (current === "sPause") drawHUD(); drawParts();   // 暫停／結束畫面後面也看得到盤面（結束畫面不畫分數，免得從後面透出來）
  }
}

// ── 畫面切換（DOM 選單）──
let current = "sMenu";
let restartAsk = 0;
const restartLabel = () => { restartAsk = 0; $("bRestart").textContent = "重新開始"; };
function show(id) {
  wake();
  document.querySelectorAll(".screen").forEach(el => el.classList.toggle("on", el.id === id));
  current = id;
  if (id !== "sPause" && restartAsk) { clearTimeout(restartAsk); restartLabel(); }
  if (id === "sMenu") { refreshMenu(); parts = []; }   // 選單不畫碎片，清掉才不會一直全速重畫
  if (id === "sLevels") refreshLevels();
  if (id === "sRank") {
    $("rankName").value = myName;
    renderRankWho();
    loadRank();
    $("statBox").innerHTML = "";
    [["👑 最高分", P().b], ["🎮 經典局數", stats.games], ["🧱 放了幾塊", stats.blocks], ["💥 消了幾條", stats.lines],
     ["🔥 最高連擊", stats.bestCombo], ["⚡ 一次最多消", stats.maxLines + " 條"], ["✨ 全清次數", stats.allClears], ["📅 每日挑戰", daily.done.length + " 天"]]
      .forEach(([k, v]) => { const d = document.createElement("div"); const a = document.createElement("span"); a.textContent = k; const b = document.createElement("b"); b.textContent = typeof v === "number" ? v.toLocaleString() : v; d.append(a, b); $("statBox").appendChild(d); });
  }
  // 音樂：選單類放選單曲；遊戲中照模式；暫停／結束畫面把遊戲曲壓小聲
  if (id === "sMenu" || id === "sLevels" || id === "sRank") music("menu");
  else if (game) music(game.S.mode === "classic" ? "classic" : "adventure", id === null ? 1 : 0.35);
}
// 排行榜只有一種：網路上所有玩家的（同一台手機上的每位玩家各算一個人）
function renderRankWho() {
  renderWho($("rankWho"), { label: "現在誰在玩：", sel: curIdx, onPick: i => { pickPlayer(i); show("sRank"); } });
}
function loadRank() {
  const p = P();
  $("rankSub").textContent = "經典模式前五名（每人算最高分）";
  renderOnline($("rankList"), onlineTop, "讀取中…");
  $("rankMe").textContent = onlineMe ? meText(onlineMe) : "";
  const paint = ([top, me]) => {
    if (current !== "sRank" || p !== P()) return;
    if (top) renderOnline($("rankList"), top);
    else { renderOnline($("rankList"), onlineTop, "連不上網路，等等再看看"); if (onlineTop) $("rankSub").textContent = "（離線，顯示上次的排行）"; }
    $("rankMe").textContent = top ? meText(me) : $("rankMe").textContent;
  };
  Promise.all([netBoard(), netMe()]).then(paint);
  flushPending().then(sent => { if (sent.some(Boolean)) Promise.all([netBoard(), netMe()]).then(paint); });
}
// 傳給朋友：手機用系統分享（LINE 等），電腦複製網址
$("bShare").onclick = async () => {
  const url = location.origin + location.pathname;
  const text = myName ? `${myName} 邀你來玩方塊爆破，比比看誰分數高！` : "來玩方塊爆破，比比看誰分數高！";
  try { if (navigator.share) { await navigator.share({ title: "方塊爆破", text, url }); return; } } catch (err) { if (err && err.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text + " " + url); toast("網址已複製，貼給朋友就好"); }
  catch { prompt("複製這個網址傳給朋友：", url); }
};
function refreshMenu() {
  $("menuBest").textContent = [myName ? "👤 " + myName : "", P().b > 0 ? "👑 最高分 " + P().b.toLocaleString() : ""].filter(Boolean).join("　");
  $("bAdventure").textContent = adv.done.length >= C.LEVEL_COUNT ? "冒險關卡・全破！" : "冒險關卡・第 " + maxUnlocked() + " 關";
  const sv = store.get("save_classic", null);
  $("classicSub").textContent = sv && !sv.over && Number.isFinite(sv.score) && sv.moves > 0 ? "上一局 " + sv.score.toLocaleString() + " 分，接著玩" : "";
  $("menuAdv").textContent = "已過 " + adv.done.length + " / " + C.LEVEL_COUNT + " 關";
  $("bRank").textContent = onlineMe && onlineMe.best > 0 ? `🏆 排行榜・第 ${onlineMe.rank} 名` : "🏆 排行榜";
  const today = C.dateKey(), st = dailyStreak(), doneToday = daily.done.includes(today);
  $("bDaily").textContent = "📅 每日挑戰" + (doneToday ? " ✓" : "");
  $("bDaily").classList.toggle("todo", !doneToday);   // 今天還沒玩：按鈕右上角紅點
  $("dailySub").textContent = (st ? "🔥 連續 " + st + " 天" : "每天一題，連續玩會累積🔥") + (doneToday ? "・今天完成了" : "");
}
function maxUnlocked() { return Math.min(C.LEVEL_COUNT, (adv.done.length ? Math.max(...adv.done) : 0) + 1); }
function refreshLevels() {
  const box = $("levelGrid"); box.innerHTML = "";
  const top = maxUnlocked(), sv = store.get("save_adv", null);
  $("lvSummary").textContent = "已過 " + adv.done.length + " / " + C.LEVEL_COUNT + " 關";
  for (let n = 1; n <= C.LEVEL_COUNT; n++) {
    const b = document.createElement("button");
    const done = adv.done.includes(n), open = n <= top;
    b.className = "lv" + (done ? " done" : open ? "" : " lock") + (n === top && !done ? " cur" : "");
    b.innerHTML = open ? n + (done ? '<span class="st">✓</span>' : sv && sv.level === n ? '<span class="st">進行中</span>' : "") : "🔒";
    if (open) b.onclick = () => startLevel(n);
    box.appendChild(b);
    if (n === top) setTimeout(() => { box.scrollTop = b.offsetTop - box.offsetTop - box.clientHeight / 2 + b.offsetHeight / 2; }, 0);
  }
}
$("bClassic").onclick = () => startClassic(false);
$("bAdventure").onclick = () => show("sLevels");
$("bLvBack").onclick = () => show("sMenu");
$("bContinue").onclick = () => show(null);
$("bRestart").onclick = () => {
  if (game.S.moves > 0 && !restartAsk) {   // 玩到一半：先問一次，免得手滑把整局（甚至新紀錄）丟掉
    $("bRestart").textContent = "這局會不見，再按一次確定"; restartAsk = setTimeout(restartLabel, 3500); return;
  }
  clearTimeout(restartAsk); restartLabel();
  if (game.S.mode === "classic") startClassic(true); else startLevel(game.S.level, true, game.S.mode);
};
$("bHome").onclick = () => { saveGame(); show("sMenu"); };
$("bAgain").onclick = () => { settleOver(); startClassic(true); };
$("bOverHome").onclick = () => { settleOver(); show("sMenu"); };
$("bNext").onclick = () => startLevel(Math.min(C.LEVEL_COUNT, game.S.level + 1), true);
$("bRetry").onclick = () => startLevel(game.S.level, true, game.S.mode);
$("bDaily").onclick = () => startLevel(C.dateKey(), false, "daily");
$("bResLevels").onclick = () => show(game && game.S.mode === "daily" ? "sMenu" : "sLevels");
$("bRank").onclick = () => show("sRank");
$("bRankBack").onclick = () => show("sMenu");
$("rankName").oninput = e => {
  setName(e.target.value);
  renderRankWho(); $("rankMe").textContent = onlineMe ? meText(onlineMe) : "";
  if (onlineTop && onlineTop.rows) { onlineTop.rows.forEach(r => { if (r.is_me) r.name = myName || "玩家"; }); renderOnline($("rankList"), onlineTop); }
};
$("rankName").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) e.target.blur(); });
// 暫停畫面的三顆開關（音樂／音效／震動）
document.querySelectorAll(".tg").forEach(b => {
  const k = b.dataset.opt, paint = () => b.classList.toggle("off", !opts[k]);
  paint();
  b.onclick = () => {
    opts[k] = !opts[k]; store.set("opts", opts); paint();
    if (k === "music") { const w = MUS.want, lv = MUS.level; music(opts.music ? w : null, lv); MUS.want = w; }
    if (k === "sound") sfx.pick();
    if (k === "vib") vib(20);
  };
});

// 測試用：headless 測試直接操作（tools/bb-test/）
window.__bb = { get game() { return game; }, C, L, doPlace, trayInfo, goalText, get danger() { return comboDanger(); }, get tight() { return tightState(); }, get tut() { return tut; }, get banners() { return texts.filter(o => o.kind === "mile").map(o => o.str); },
  startClassic, startLevel, show, get current() { return current; }, get players() { return players; }, get curIdx() { return curIdx; },
  get mus() { return { cur: MUS.cur, want: MUS.want, playing: !!MUS.src, ctx: AU.ctx ? AU.ctx.state : null }; } };

layout();
requestAnimationFrame(frame);
try { show("sMenu"); } catch (err) {   // 選單資料壞掉也不要讓整個遊戲開不起來
  console.error(err);
  ["save_classic", "save_adv", "save_daily"].forEach(k => store.del(k));
  document.getElementById("sMenu").classList.add("on"); current = "sMenu";
}
