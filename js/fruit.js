// 水果合合樂：畫面、操作、特效、音效（規則與物理在 fruit-core.js）
import { World, R, BH, TOP, DROP_Y, NAMES, DROP_TIERS, COOL, OVER_T, attackOf, mergeScore } from "./fruit-core.js?v=1";

const $ = (id) => document.getElementById(id);
const cv = $("cv"), ctx = cv.getContext("2d");
const store = {
  get(k, d) { try { const v = localStorage.getItem("fm_" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("fm_" + k, JSON.stringify(v)); } catch (e) { /* 存不了就算了 */ } },
  del(k) { try { localStorage.removeItem("fm_" + k); } catch (e) { /* 同上 */ } },
};
const FONT = '"Arial Rounded MT Bold","PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
const STEP = 1 / 60;
// 一個玩家的畫面範圍（盒子座標）：上面留一條放分數與「下一個」，再來是放水果的空間，然後是盒子
const LX0 = -0.05, LX1 = 1.05, LY0 = -0.47, LY1 = BH + 0.05, LW = LX1 - LX0, LH = LY1 - LY0, LCY = (LY0 + LY1) / 2;
const TEAM = [{ name: "紅隊", wall: "#f0605a", dot: "🔴" }, { name: "藍隊", wall: "#4d9bff", dot: "🔵" }];
const SOLO_WALL = "#d99a5b";

let W = 0, H = 0, DPR = 1, bg = null;
let best = Math.max(0, store.get("best", 0) | 0), soundOn = !!store.get("snd", 1);
let mode = "demo";        // demo（主選單背景自動玩）| solo | vs
let state = "menu";       // menu | play | pause | ending | over
let P = [];               // 玩家
let acc = 0, last = 0, runId = 0, saveT = 0, winner = -1, bestAtStart = best, soloAsk = 0;
const keys = Object.create(null);
const fixedSeed = +new URLSearchParams(location.search).get("seed") || 0;
const newSeed = () => fixedSeed || ((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0) || 1;

// ---------- 水果圖 ----------
const COL = ["#5b6ee1", "#9460d6", "#ff4f64", "#ff9a2e", "#ffe04a", "#e8408f", "#ee4b37", "#ffb09c", "#f4c531", "#c6e68c", "#43b14e"];
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16), f = (c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`;
}
function leaf(c, x, y, len, ang, col = "#5cc25a") {
  c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col; c.strokeStyle = shade("#3c8f3e", -0.1); c.lineWidth = len * 0.1;
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -len * 0.42, len, 0); c.quadraticCurveTo(len * 0.5, len * 0.42, 0, 0); c.fill(); c.stroke(); c.restore();
}
function stem(c, r, x0, y0, x1, y1, col = "#8a5a2b") {
  c.strokeStyle = col; c.lineWidth = r * 0.09; c.lineCap = "round"; c.beginPath(); c.moveTo(x0 * r, y0 * r); c.quadraticCurveTo(x0 * r, y1 * r, x1 * r, y1 * r); c.stroke();
}
function drawFruit(c, t, r) {
  const col = COL[t], dark = shade(col, -0.42), circle = (rr = r) => { c.beginPath(); c.arc(0, 0, rr, 0, 6.2832); };
  // 畫在身體後面的東西
  if (t === 5) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 - 1.2; leaf(c, Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, r * 0.46, a + 0.5, "#8fd45f"); }
  if (t === 8) for (let i = -2; i <= 2; i++) leaf(c, i * r * 0.1, -r * 0.82, r * (0.52 - Math.abs(i) * 0.07), -1.5708 + i * 0.42, "#4fb658");
  if (t === 4) { c.fillStyle = col; c.strokeStyle = dark; c.lineWidth = r * 0.06; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * r * 0.98, 0, r * 0.14, r * 0.17, 0, 0, 6.2832); c.fill(); c.stroke(); } }
  // 身體
  const g = c.createRadialGradient(-r * 0.3, -r * 0.38, r * 0.08, 0, 0, r);
  g.addColorStop(0, shade(col, 0.42)); g.addColorStop(0.55, col); g.addColorStop(1, shade(col, -0.2));
  circle(); c.fillStyle = g; c.fill();
  // 花紋（剪在圓裡面）
  c.save(); circle(); c.clip();
  if (t === 2) { c.fillStyle = "#ffe9a0"; for (const [x, y] of [[-0.62, -0.08], [0.62, -0.08], [-0.3, -0.42], [0.3, -0.42], [0, -0.2], [-0.5, 0.56], [0.5, 0.56], [0, 0.7], [-0.78, 0.3], [0.78, 0.3]]) { c.beginPath(); c.ellipse(x * r, y * r, r * 0.035, r * 0.058, 0, 0, 6.2832); c.fill(); } }
  if (t === 3 || t === 4) { c.fillStyle = shade(col, -0.14); for (let i = 0; i < 16; i++) { const a = i * 2.4, d = r * (0.3 + (i * 37 % 60) / 100); c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d - r * 0.1, r * 0.022, 0, 6.2832); c.fill(); } }
  if (t === 7) { const g2 = c.createRadialGradient(0, r * 0.7, 0, 0, r * 0.7, r); g2.addColorStop(0, "rgba(255,226,140,.75)"); g2.addColorStop(1, "rgba(255,226,140,0)"); c.fillStyle = g2; c.fillRect(-r, -r, 2 * r, 2 * r);
    c.strokeStyle = shade(col, -0.25); c.lineWidth = r * 0.045; c.lineCap = "round"; c.beginPath(); c.moveTo(r * 0.04, -r); c.quadraticCurveTo(-r * 0.36, -r * 0.6, -r * 0.3, -r * 0.24); c.stroke(); }
  if (t === 8) { c.strokeStyle = "rgba(160,105,20,.55)"; c.lineWidth = r * 0.04; for (let i = -6; i <= 6; i++) { c.beginPath(); c.moveTo(i * r * 0.36 - r, -r); c.lineTo(i * r * 0.36 + r, r); c.moveTo(i * r * 0.36 + r, -r); c.lineTo(i * r * 0.36 - r, r); c.stroke(); } }
  if (t === 9) { c.strokeStyle = "rgba(246,252,224,.85)"; c.lineWidth = r * 0.035; for (let i = -3; i <= 3; i++) { c.beginPath(); for (let k = -10; k <= 10; k++) { const u = k / 10 * r, w = i * r * 0.34 + Math.sin(k * 0.9 + i) * r * 0.05; if (k === -10) c.moveTo(w, u); else c.lineTo(w, u); } c.stroke(); c.beginPath(); for (let k = -10; k <= 10; k++) { const u = k / 10 * r, w = i * r * 0.34 + Math.cos(k * 0.8 + i * 2) * r * 0.05; if (k === -10) c.moveTo(u, w); else c.lineTo(u, w); } c.stroke(); } }
  if (t === 10) { c.fillStyle = "#1f7d38"; for (let i = -2; i <= 2; i++) { const x = i * r * 0.42, bw = r * 0.085; c.beginPath(); c.moveTo(x * 0.25 - bw * 0.4, -r); for (let k = -9; k <= 10; k++) { const u = k / 10, bul = Math.sqrt(Math.max(0, 1 - u * u)); c.lineTo(x * (0.25 + 0.95 * bul) + bw + ((k & 1) ? bw * 0.7 : 0), u * r); } for (let k = 10; k >= -10; k--) { const u = k / 10, bul = Math.sqrt(Math.max(0, 1 - u * u)); c.lineTo(x * (0.25 + 0.95 * bul) - bw - ((k & 1) ? 0 : bw * 0.7), u * r); } c.closePath(); c.fill(); } }
  c.restore();
  circle(r - r * 0.03); c.lineWidth = r * 0.06; c.strokeStyle = dark; c.stroke();
  // 蒂頭、葉子
  if (t === 0) { c.fillStyle = shade(col, -0.5); c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832 - 1.5708, d = r * (i & 1 ? 0.09 : 0.21); c.lineTo(Math.cos(a) * d, -r * 0.56 + Math.sin(a) * d); } c.closePath(); c.fill(); }
  if (t === 1) { stem(c, r, 0, -0.9, 0.16, -1.2); leaf(c, r * 0.1, -r * 1.08, r * 0.42, -0.25); }
  if (t === 2) { c.fillStyle = "#4fb658"; c.strokeStyle = "#2f8f43"; c.lineWidth = r * 0.04; c.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.2832 - 1.5708, d = i & 1 ? 0.16 : 0.44; c.lineTo(Math.cos(a) * d * r, -r * 0.84 + Math.sin(a) * d * r * 0.55); } c.closePath(); c.fill(); c.stroke(); }
  if (t === 3 || t === 4) { c.fillStyle = "#5a8f3a"; c.beginPath(); c.arc(0, -r * 0.88, r * 0.07, 0, 6.2832); c.fill(); leaf(c, r * 0.04, -r * 0.92, r * 0.44, -0.5); }
  if (t === 6) { c.strokeStyle = shade(col, -0.3); c.lineWidth = r * 0.05; c.beginPath(); c.arc(0, -r * 1.02, r * 0.26, 0.9, 2.24); c.stroke(); stem(c, r, 0, -0.78, 0.1, -1.16); leaf(c, r * 0.08, -r * 1.02, r * 0.46, -0.35); }
  if (t === 7) leaf(c, r * 0.06, -r * 0.94, r * 0.46, -0.4);
  if (t === 9) { c.strokeStyle = "#7f9a4a"; c.lineWidth = r * 0.09; c.lineCap = "round"; c.beginPath(); c.moveTo(0, -r * 0.9); c.lineTo(0, -r * 1.1); c.moveTo(-r * 0.16, -r * 1.1); c.lineTo(r * 0.16, -r * 1.1); c.stroke(); }
  if (t === 10) { c.strokeStyle = "#2f8f43"; c.lineWidth = r * 0.06; c.lineCap = "round"; c.beginPath(); c.moveTo(0, -r * 0.94); c.bezierCurveTo(r * 0.02, -r * 1.14, r * 0.26, -r * 1.02, r * 0.18, -r * 1.14); c.stroke(); }
  // 反光
  c.save(); c.translate(-r * 0.4, -r * 0.5); c.rotate(-0.65); c.fillStyle = "rgba(255,255,255,.38)"; c.beginPath(); c.ellipse(0, 0, r * 0.24, r * 0.12, 0, 0, 6.2832); c.fill(); c.restore();
  // 臉：瞇瞇眼＋小嘴＋腮紅
  const ink = t === 4 || t === 7 || t === 8 || t === 9 ? "#6b3d1e" : "#3b2318";
  c.fillStyle = "rgba(255,110,130,.42)"; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * r * 0.44, r * 0.27, r * 0.11, r * 0.065, 0, 0, 6.2832); c.fill(); }
  c.strokeStyle = ink; c.lineWidth = r * 0.055; c.lineCap = "round";
  for (const s of [-1, 1]) { c.beginPath(); c.arc(s * r * 0.25, r * 0.13, r * 0.085, 3.4, 6.02); c.stroke(); }
  c.beginPath(); c.arc(0, r * 0.2, r * 0.1, 0.35, 2.79); c.stroke();
}
const sprites = new Map();
function sprite(t, px) {
  const q = Math.max(8, Math.ceil(px / 6) * 6), k = t + "|" + q; let s = sprites.get(k);
  if (!s) { const size = Math.ceil(q * 2.7); s = document.createElement("canvas"); s.width = s.height = size; const c = s.getContext("2d"); c.translate(size / 2, size / 2); drawFruit(c, t, q); s.q = q; sprites.set(k, s); }
  return s;
}
function putFruit(c, t, x, y, px, ang = 0, alpha = 1) {
  const s = sprite(t, px * DPR), k = px * DPR / s.q * s.width / 2 / DPR;   // 用實際像素大小做圖，高解析螢幕才不會糊
  c.save(); c.translate(x, y); if (ang) c.rotate(ang); if (alpha < 1) c.globalAlpha = alpha; c.drawImage(s, -k, -k, k * 2, k * 2); c.restore();
}

// ---------- 音效 ----------
let ac = null;
function au() {
  if (!soundOn || document.hidden) return null;
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (ac.state !== "running") ac.resume().catch(() => {});
  return ac;
}
function tone(f, d, type = "sine", v = 0.18, at = 0, f2 = 0) {
  const a = au(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(v, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + d + 0.03);
}
const NOTE = [392, 440, 523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];
const sfx = {
  drop() { tone(380, 0.1, "sine", 0.12, 0, 210); },
  merge(k) { const f = NOTE[Math.min(k, NOTE.length - 1)]; tone(f, 0.16, "triangle", 0.2); tone(f * 1.5, 0.2, "sine", 0.12, 0.05); if (k >= 7) { tone(f * 2, 0.3, "sine", 0.1, 0.12); tone(f * 0.5, 0.3, "triangle", 0.12); } },
  garb() { tone(170, 0.12, "square", 0.05, 0, 120); },
  warn() { tone(200, 0.12, "triangle", 0.1); },
  over() { [523, 440, 349, 262].forEach((f, i) => tone(f, 0.26, "triangle", 0.16, i * 0.17)); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, "triangle", 0.17, i * 0.1)); },
  tap() { tone(660, 0.06, "sine", 0.1); },
};

// ---------- 版面 ----------
function mkPlayer(i, seed) {
  return { i, w: new World(seed), aim: 0.5, ptr: null, q: 0, fx: [], shake: 0, shown: 0, chain: 0, chainT: 0, view: null, warnT: 0, banner: "" };
}
function layout() {
  W = window.innerWidth; H = window.innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 2);
  for (const p of P) { p.ptr = null; p.q = 0; }   // 轉螢幕時正在瞄準的手指作廢
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  const fit = (p, rx, ry, rw, rh, rot) => { const s = Math.min(rw * 0.96 / LW, rh * 0.985 / LH); p.view = { cx: rx + rw / 2, cy: ry + rh / 2, s, rot, rx, ry, rw, rh }; };
  if (mode === "vs" && P.length === 2) {
    if (H >= W) { fit(P[0], 0, 0, W, H / 2, Math.PI); fit(P[1], 0, H / 2, W, H / 2, 0); }   // 直的拿：面對面坐，上面那位的畫面倒過來
    else { fit(P[0], 0, 0, W / 2 - 26, H, 0); fit(P[1], W / 2 + 26, 0, W / 2 - 26, H, 0); }
  } else if (P[0]) {
    const top = 6, strip = Math.max(34, Math.min(58, H * 0.07));
    fit(P[0], 0, top, W, H - top - strip - 4, 0); P[0].strip = strip;
    const v = P[0].view;   // 右上角的暫停鈕會蓋到「下一個」時，整個往下讓
    if (mode === "solo" && v.cx + 0.55 * v.s > W - 58 && v.cy + (LY0 - LCY) * v.s + 0.18 * v.s > 0 && v.cy + (LY0 - LCY) * v.s < 56) fit(P[0], 0, 54, W, H - 54 - strip - 4, 0);
  }
  // 背景：暖色漸層＋淡淡的圓點
  bg = document.createElement("canvas"); bg.width = cv.width; bg.height = cv.height;
  const c = bg.getContext("2d"), g = c.createLinearGradient(0, 0, 0, bg.height);
  g.addColorStop(0, "#fff4d8"); g.addColorStop(1, "#ffd3a6"); c.fillStyle = g; c.fillRect(0, 0, bg.width, bg.height);
  c.fillStyle = "rgba(255,255,255,.35)"; const d = 46 * DPR;
  for (let y = 0, r = 0; y < bg.height + d; y += d, r++) for (let x = (r & 1) * d / 2; x < bg.width + d; x += d) { c.beginPath(); c.arc(x, y, 5 * DPR, 0, 6.2832); c.fill(); }
  sprites.clear();
  setPauseBtn();
}
function toLocal(p, sx, sy) {
  const v = p.view, dx = sx - v.cx, dy = sy - v.cy, co = Math.cos(v.rot), si = Math.sin(v.rot);
  return { x: (dx * co + dy * si) / v.s + 0.5, y: (-dx * si + dy * co) / v.s + LCY };
}
function playerAt(sx, sy) {
  if (mode !== "vs") return P[0];
  for (const p of P) { const v = p.view; if (sx >= v.rx && sx <= v.rx + v.rw && sy >= v.ry && sy <= v.ry + v.rh) return p; }
  return null;
}

// ---------- 特效 ----------
function burst(p, x, y, tier, n) {
  const col = COL[Math.min(tier, TOP)];
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.2832, sp = 0.4 + Math.random() * 1.3; p.fx.push({ k: 0, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.5, life: 0.5 + Math.random() * 0.35, max: 0.85, col: i % 3 ? col : shade(col, 0.45), r: 0.012 + Math.random() * 0.016 }); }
  p.fx.push({ k: 1, x, y, r: R[Math.min(tier, TOP)], life: 0.35, max: 0.35, col });
}
function floatText(p, x, y, str, col, size, life = 0.9) { p.fx.push({ k: 2, x: Math.min(0.88, Math.max(0.12, x)), y, str, col, size, life, max: life }); }
function updateFx(dt) {
  for (const p of P) {
    if (p.shake > 0) p.shake = Math.max(0, p.shake - dt * 3);
    for (const f of p.fx) { f.life -= dt; if (f.k === 0) { f.vy += 3.2 * dt; f.x += f.vx * dt; f.y += f.vy * dt; } else if (f.k === 2) f.y -= dt * 0.16; }
    if (p.fx.length) p.fx = p.fx.filter((f) => f.life > 0);
    p.shown += (p.w.score - p.shown) * Math.min(1, dt * 12); if (Math.abs(p.w.score - p.shown) < 0.5) p.shown = p.w.score;
  }
}

// ---------- 遊戲流程 ----------
const SCREENS = ["sMenu", "sVsHelp", "sPause", "sOver"];
function show(id) { for (const s of SCREENS) $(s).classList.toggle("on", s === id); }
function setPauseBtn() { $("bPause").className = (state === "play" ? "on " : "") + (mode === "vs" ? "vs" : "solo"); }
function refreshMenu() {
  $("menuBest").textContent = best.toLocaleString();
  const sv = store.get("save", null), ok = sv && World.load(sv, 1);
  $("bCont").style.display = ok ? "" : "none";
  if (ok) $("contInfo").textContent = "上次玩到 " + ok.score.toLocaleString() + " 分";
  clearTimeout(soloAsk); soloAsk = 0; $("bSolo").textContent = ok ? "重新開始一局" : "一個人玩";
  $("bSound").textContent = "聲音：" + (soundOn ? "開" : "關");
}
function toMenu() {
  runId++; mode = "demo"; state = "menu"; P = [mkPlayer(0, newSeed())]; winner = -1;
  layout(); refreshMenu(); show("sMenu"); setPauseBtn();
}
function startSolo(resume) {
  runId++; mode = "solo"; state = "play"; winner = -1; acc = 0; bestAtStart = best;
  const p = mkPlayer(0, newSeed());
  if (resume) { const w = World.load(store.get("save", null), newSeed()); if (w) { p.w = w; p.shown = w.score; } }
  else store.del("save");
  P = [p]; layout(); show(null); setPauseBtn();
}
function startVs() {
  runId++; mode = "vs"; state = "play"; winner = -1; acc = 0;
  const seed = newSeed(); P = [mkPlayer(0, seed), mkPlayer(1, seed)];   // 同一顆種子：兩邊拿到的水果順序一樣
  layout(); show(null); setPauseBtn();
}
// 最高分隨時記（不等結束畫面）：破紀錄後按重新開始、或結束演出時關掉網頁，紀錄都還在
function recordBest() { if (mode === "solo" && P[0] && P[0].w.score > best) { best = P[0].w.score; store.set("best", best); } }
function saveSolo() { recordBest(); if (mode === "solo" && (state === "play" || state === "pause") && !P[0].w.over && P[0].w.drops > 0) store.set("save", P[0].w.save()); }
function pause() {
  if (state !== "play") return;
  state = "pause"; for (const p of P) { p.ptr = null; p.q = 0; } saveSolo();
  $("bSound").textContent = "聲音：" + (soundOn ? "開" : "關"); show("sPause"); setPauseBtn();
}
function resume() { if (state !== "pause") return; state = "play"; acc = 0; show(null); setPauseBtn(); }
function finish(win) {
  if (state !== "play") return;
  state = "ending"; winner = win; setPauseBtn(); const id = runId;
  for (const p of P) { p.ptr = null; p.q = 0; }
  if (mode === "solo") { recordBest(); store.del("save"); P[0].banner = "結束囉！"; sfx.over(); }
  else { P.forEach((p, i) => { p.banner = win < 0 ? "平手！" : i === win ? "贏了！" : "滿出來了…"; if (i === win) for (let k = 0; k < 5; k++) burst(p, 0.15 + Math.random() * 0.7, 0.2 + Math.random() * 0.7, 2 + k * 2, 10); }); sfx.win(); }
  setTimeout(() => { if (id === runId && state === "ending") showOver(); }, 1500);
}
function showOver() {
  state = "over";
  const solo = mode === "solo", w0 = P[0].w;
  $("maxRow").style.display = solo ? "flex" : "none"; $("newRec").style.display = "none";
  if (solo) {
    recordBest(); const rec = w0.score > bestAtStart;
    $("overTitle").textContent = "結束囉！"; $("overScore").textContent = w0.score.toLocaleString();
    $("overInfo").textContent = "最高分 " + best.toLocaleString(); $("newRec").style.display = rec && w0.score > 0 ? "block" : "none";
    const mt = Math.max(w0.maxTier, ...w0.bodies.map((b) => b.t), 0), c = $("maxCv").getContext("2d");
    c.clearRect(0, 0, 88, 88); putFruit(c, mt, 44, 48, 30); $("maxName").textContent = NAMES[mt];
    $("bAgain").textContent = "再玩一次";
  } else {
    $("overTitle").textContent = winner < 0 ? "平手！" : TEAM[winner].dot + " " + TEAM[winner].name + "獲勝！";
    $("overScore").textContent = P[0].w.score.toLocaleString() + " : " + P[1].w.score.toLocaleString();
    $("overInfo").textContent = TEAM[0].dot + " " + TEAM[0].name + "　　" + TEAM[1].name + " " + TEAM[1].dot;
    $("bAgain").textContent = "再比一次";
  }
  show("sOver");
}

function onEvents(p) {
  const w = p.w, ev = w.events; if (!ev.length) return; w.events = [];
  if (mode === "demo") return;
  for (const e of ev) {
    if (e.type === "drop") sfx.drop();
    else if (e.type === "garbage") sfx.garb();
    else if (e.type === "merge") {
      const k = e.tier, now = performance.now();
      p.chain = now - p.chainT < 1300 ? p.chain + 1 : 1; p.chainT = now;
      burst(p, e.x, e.y, Math.min(k, TOP), 8 + k * 2); sfx.merge(k);
      floatText(p, e.x, e.y - R[Math.min(k, TOP)] * 0.6, "+" + mergeScore(k), "#fff", 0.05 + k * 0.004);
      if (k >= 6) p.shake = Math.min(1, 0.25 + (k - 6) * 0.15);
      if (e.gone) floatText(p, 0.5, BH * 0.45, "西瓜合體！", "#ffe04a", 0.12, 1.6);
      else if (k === TOP) floatText(p, 0.5, BH * 0.45, "大西瓜！", "#ffe04a", 0.13, 1.6);
      else if (p.chain >= 2) floatText(p, 0.5, BH * 0.3, "連鎖 ×" + p.chain, "#ffe04a", 0.085, 1.0);
      if (mode === "vs") { const n = attackOf(k), o = P[1 - p.i]; if (n && !o.w.over) { o.w.addGarbage(n); floatText(o, 0.5, 0.12, "小藍莓來了！", "#ff6b6b", 0.07, 1.1); } }
    }
  }
}
function stepAll() {
  for (const p of P) {
    const w = p.w;
    if (mode === "demo") { if (w.over || w.bodies.length > 34) p.w = new World(newSeed()); else if (w.canDrop() && Math.random() < 0.05) w.drop(Math.random()); }
    else {
      let dir = 0, fire = false;
      if (mode === "solo") { dir = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0); fire = keys.Space || keys.ArrowDown || keys.KeyS; }
      else if (p.i === 0) { dir = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); fire = keys.KeyS; }
      else { dir = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0); fire = keys.ArrowDown; }
      if (dir) p.aim += dir * 0.85 * STEP;
      p.aim = w.clampX(p.aim);
      if (fire && w.canDrop()) w.drop(p.aim);
      if (p.q && performance.now() - p.q < 260 && w.canDrop()) { w.drop(p.aim); p.q = 0; }
    }
    p.w.tick(); onEvents(p);
    if (p.w.overT > 0 && mode !== "demo") { p.warnT -= STEP; if (p.warnT <= 0) { p.warnT = 0.45; sfx.warn(); } } else p.warnT = 0;
  }
  if (state === "play") {
    if (mode === "solo" && P[0].w.over) finish(0);
    else if (mode === "vs" && (P[0].w.over || P[1].w.over)) {
      const a = P[0].w.over, b = P[1].w.over;
      finish(a && b ? (P[0].w.score === P[1].w.score ? -1 : P[0].w.score > P[1].w.score ? 0 : 1) : a ? 1 : 0);
    }
  }
}

// ---------- 畫面 ----------
function txt(str, x, y, size, col, align = "center", stroke = "rgba(120,60,20,.55)") {
  ctx.font = `900 ${Math.max(8, size)}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = "middle";
  if (stroke) { ctx.lineJoin = "round"; ctx.lineWidth = Math.max(2, size * 0.16); ctx.strokeStyle = stroke; ctx.strokeText(str, x, y); }
  ctx.fillStyle = col; ctx.fillText(str, x, y);
}
function drawPlayer(p, now) {
  const v = p.view, s = v.s, w = p.w, X = (lx) => (lx - 0.5) * s, Y = (ly) => (ly - LCY) * s;
  const sh = p.shake * s * 0.012;
  ctx.save(); ctx.translate(v.cx + (Math.random() - 0.5) * sh, v.cy + (Math.random() - 0.5) * sh); ctx.rotate(v.rot);
  const wall = mode === "vs" ? TEAM[p.i].wall : SOLO_WALL, t = 0.032 * s, danger = w.danger && mode !== "demo", pulse = 0.5 + 0.5 * Math.sin(now / 110);
  // 盒子
  ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fillRect(X(0), Y(0), s, BH * s);
  ctx.fillStyle = "rgba(255,255,255,.22)"; ctx.fillRect(X(0), Y(-0.29), s, 0.29 * s);
  if (w.overT > 0 && mode !== "demo") { ctx.fillStyle = `rgba(255,60,60,${0.1 + 0.25 * w.overT / OVER_T * (0.6 + 0.4 * pulse)})`; ctx.fillRect(X(0), Y(-0.29), s, (BH + 0.29) * s); }
  ctx.lineWidth = t; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = wall;
  ctx.beginPath(); ctx.moveTo(X(0) - t / 2, Y(-0.29)); ctx.lineTo(X(0) - t / 2, Y(BH) + t / 2); ctx.lineTo(X(1) + t / 2, Y(BH) + t / 2); ctx.lineTo(X(1) + t / 2, Y(-0.29)); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,.4)"; ctx.lineWidth = t * 0.22;
  ctx.beginPath(); ctx.moveTo(X(0) - t * 0.62, Y(-0.27)); ctx.lineTo(X(0) - t * 0.62, Y(BH) - t); ctx.stroke();
  // 警戒線
  ctx.setLineDash([0.035 * s, 0.028 * s]); ctx.lineWidth = Math.max(2, 0.009 * s);
  ctx.strokeStyle = danger ? `rgba(255,50,60,${0.55 + 0.45 * pulse})` : "rgba(226,86,47,.5)";
  ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(1), Y(0)); ctx.stroke(); ctx.setLineDash([]);
  // 手上的水果與落點引導線
  if (mode !== "demo" && !w.over && w.cool <= COOL - 0.22) {
    const r = R[w.cur], ax = w.clampX(p.aim), k = Math.min(1, (COOL - 0.22 - w.cool) / 0.12 + 0.3);
    ctx.strokeStyle = "rgba(160,100,46,.35)"; ctx.lineWidth = Math.max(2, 0.008 * s); ctx.setLineDash([0.02 * s, 0.03 * s]);
    ctx.beginPath(); ctx.moveTo(X(ax), Y(DROP_Y + r)); ctx.lineTo(X(ax), Y(BH)); ctx.stroke(); ctx.setLineDash([]);
    putFruit(ctx, w.cur, X(ax), Y(DROP_Y + Math.sin(now / 260) * 0.006), r * s * Math.min(1, k));
  }
  // 水果
  for (const b of w.bodies) putFruit(ctx, b.t, X(b.x), Y(b.y), b.r * s, b.a);
  // 特效
  for (const f of p.fx) {
    const a = Math.max(0, f.life / f.max);
    if (f.k === 0) { ctx.globalAlpha = a; ctx.fillStyle = f.col; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * s * (0.5 + a * 0.5), 0, 6.2832); ctx.fill(); ctx.globalAlpha = 1; }
    else if (f.k === 1) { ctx.globalAlpha = a * 0.8; ctx.strokeStyle = "#fff"; ctx.lineWidth = 0.02 * s * a + 1; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * s * (1 + (1 - a) * 0.8), 0, 6.2832); ctx.stroke(); ctx.globalAlpha = 1; }
    else { const k = Math.min(1, (f.max - f.life) / 0.12); ctx.globalAlpha = Math.min(1, a * 2.5); txt(f.str, X(f.x), Y(f.y), f.size * s * (0.6 + 0.4 * k), f.col); ctx.globalAlpha = 1; }
  }
  // 上面那一條：分數、下一個
  if (mode !== "demo") {
    const hy = Y(-0.385);
    txt(Math.round(p.shown).toLocaleString(), X(0), hy - (mode === "solo" ? 0.02 * s : 0), 0.105 * s, "#fff", "left", "rgba(150,80,30,.75)");
    if (mode === "solo") txt("最高 " + Math.max(best, w.score).toLocaleString(), X(0.005), hy + 0.068 * s, 0.04 * s, "#a0642e", "left", null);
    else if (w.garbage > 0) txt("🫐×" + w.garbage, X(0.5), hy, 0.055 * s, "#e2562f", "center", null);
    txt("下一個", X(0.8), hy, 0.042 * s, "#a0642e", "right", null);
    ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); ctx.arc(X(0.91), hy, 0.082 * s, 0, 6.2832); ctx.fill();
    putFruit(ctx, w.next, X(0.91), hy, R[w.next] * s * 0.68);
    if (p.banner) { ctx.fillStyle = "rgba(90,50,22,.45)"; ctx.fillRect(X(0), Y(BH * 0.36), s, 0.2 * s); txt(p.banner, X(0.5), Y(BH * 0.36) + 0.1 * s, 0.11 * s, i2col(p), "center"); }
  }
  ctx.restore();
}
const i2col = (p) => (mode === "vs" && winner >= 0 && p.i !== winner ? "#ffd0d0" : "#ffe04a");
function drawStrip(p) {
  // 單人：下面一排「水果長大順序」，還沒合出來的比較淡
  const n = TOP + 1, h = p.strip, cw = Math.min(W / n, h * 1.25, 56), x0 = (W - cw * n) / 2, y = H - h / 2 - 2, got = Math.max(p.w.maxTier, DROP_TIERS - 1);
  ctx.fillStyle = "rgba(255,255,255,.4)"; const rr = h * 0.46;
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0 - 6, y - rr, cw * n + 12, rr * 2, rr) : ctx.rect(x0 - 6, y - rr, cw * n + 12, rr * 2); ctx.fill();
  for (let i = 0; i < n; i++) putFruit(ctx, i, x0 + cw * (i + 0.5), y + 1, Math.min(cw, h) * (0.24 + i * 0.012), 0, i <= got ? 1 : 0.32);
}
function render(now) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (bg) ctx.drawImage(bg, 0, 0, W, H);
  for (const p of P) if (p.view) drawPlayer(p, now);
  if (mode === "solo" && P[0] && P[0].strip) drawStrip(P[0]);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (state === "play" || state === "menu") { acc += dt; let n = 0; while (acc >= STEP && n < 4) { acc -= STEP; n++; stepAll(); } if (n === 4) acc = 0; }
  if (state !== "pause") updateFx(dt);
  if (state === "play" && mode === "solo") { saveT += dt; if (saveT > 5) { saveT = 0; saveSolo(); } }
  render(now);
}

// ---------- 操作 ----------
cv.addEventListener("pointerdown", (e) => {
  if (state !== "play") return; au();
  const p = playerAt(e.clientX, e.clientY); if (!p || p.ptr !== null) return;
  p.ptr = e.pointerId; p.aim = p.w.clampX(toLocal(p, e.clientX, e.clientY).x);
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 沒差 */ }
});
cv.addEventListener("pointermove", (e) => {
  if (state !== "play") return;
  for (const p of P) if (p.ptr === e.pointerId) { p.aim = p.w.clampX(toLocal(p, e.clientX, e.clientY).x); return; }
  if (e.pointerType === "mouse" && mode === "solo" && P[0].ptr === null) P[0].aim = P[0].w.clampX(toLocal(P[0], e.clientX, e.clientY).x);
});
function release(e, drop) {
  for (const p of P) if (p.ptr === e.pointerId) {
    p.ptr = null; if (!drop || state !== "play") return;
    p.aim = p.w.clampX(toLocal(p, e.clientX, e.clientY).x);
    if (p.w.canDrop()) p.w.drop(p.aim); else p.q = performance.now();   // 太快按：0.26 秒內輪到就幫你放
  }
}
cv.addEventListener("pointerup", (e) => release(e, true));
cv.addEventListener("pointercancel", (e) => release(e, false));
cv.addEventListener("lostpointercapture", (e) => release(e, false));   // 系統手勢吃掉放開事件時，不讓這根手指卡住
cv.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("keydown", (e) => {
  if (e.code === "Escape" || e.code === "KeyP") { if (state === "play") pause(); else if (state === "pause") resume(); return; }
  if (state === "play") {
    if (!e.repeat) { const c = e.code, t = performance.now();   // 快按一下也算數（不用按住到下一格畫面）
      if (mode === "solo" ? (c === "Space" || c === "ArrowDown" || c === "KeyS") : c === "KeyS") P[0].q = t;
      else if (mode === "vs" && c === "ArrowDown") P[1].q = t; }
    keys[e.code] = true; if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault(); au();
  }
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
window.addEventListener("resize", () => { layout(); drawTitleRow(); });
window.addEventListener("orientationchange", () => setTimeout(() => { layout(); drawTitleRow(); }, 200));
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (state === "play") pause(); else saveSolo(); if (ac && ac.state === "running") ac.suspend().catch(() => {}); } });
window.addEventListener("pagehide", saveSolo);

const click = (id, fn) => $(id).addEventListener("click", () => { sfx.tap(); fn(); });
click("bCont", () => startSolo(true));
click("bSolo", () => {
  if ($("bCont").style.display !== "none" && !soloAsk) {   // 有上次的進度：先問一次，免得誤按就不見
    $("bSolo").textContent = "上次的進度會不見，再按一次"; soloAsk = setTimeout(refreshMenu, 3500); return;
  }
  clearTimeout(soloAsk); soloAsk = 0; startSolo(false);
});
click("bVs", () => {
  $("vsHelpTxt").innerHTML = (window.innerHeight >= window.innerWidth
    ? "把手機<b>平放在桌上</b>，兩個人面對面坐。<br>🔴 紅隊在上面、🔵 藍隊在下面，各玩自己那一半。"
    : "🔴 紅隊在左邊、🔵 藍隊在右邊，各玩自己那一半。<br>用鍵盤也可以：紅隊 A／D 移動、S 放下；藍隊 ←／→ 移動、↓ 放下。")
    + "<br><br>兩邊拿到的水果順序一樣。<br><b>先疊到超過紅線的人輸！</b><br>合出檸檬以上的大水果，會丟<b>小藍莓</b>到對面搗蛋。";
  show("sVsHelp");
});
click("bVsGo", startVs);
click("bVsBack", () => show("sMenu"));
click("bHome", () => { location.href = "index.html"; });
click("bPause", pause);
click("bResume", resume);
click("bRestart", () => { recordBest(); if (mode === "vs") startVs(); else startSolo(false); });
click("bSound", () => { soundOn = !soundOn; store.set("snd", soundOn ? 1 : 0); $("bSound").textContent = "聲音：" + (soundOn ? "開" : "關"); if (soundOn) sfx.tap(); });
click("bQuit", () => { recordBest(); toMenu(); });
click("bAgain", () => { if (mode === "vs") startVs(); else startSolo(false); });
click("bOverMenu", toMenu);

// 主選單標題下面那一排水果
function drawTitleRow() {
  const c = $("titleRow"), w = c.clientWidth || 300, h = c.clientHeight || 54, d = Math.min(window.devicePixelRatio || 1, 2);
  c.width = w * d; c.height = h * d; const x = c.getContext("2d"); x.scale(d, d);
  const pick = [0, 2, 3, 4, 6, 8, 10], n = pick.length; let cx = 0; const rs = pick.map((t, i) => h * (0.2 + i * 0.035)), total = rs.reduce((a, r) => a + r * 2 + 4, 0);
  cx = (w - total) / 2; pick.forEach((t, i) => { putFruit(x, t, cx + rs[i], h - rs[i] - 3, rs[i]); cx += rs[i] * 2 + 4; });
}

// 測試用
window.__fm = {
  get state() { return state; }, get mode() { return mode; }, get best() { return best; }, get winner() { return winner; },
  info: () => P.map((p) => ({ score: p.w.score, n: p.w.bodies.length, over: p.w.over, cur: p.w.cur, next: p.w.next, aim: p.aim, garbage: p.w.garbage, cool: p.w.cool, overT: p.w.overT, view: p.view, tiers: p.w.bodies.map((b) => b.t) })),
  world: (i) => P[i].w, put: putFruit, fast: (n) => { for (let i = 0; i < n; i++) stepAll(); }, startSolo, startVs, toMenu,
};

toMenu(); drawTitleRow();
requestAnimationFrame(frame);
