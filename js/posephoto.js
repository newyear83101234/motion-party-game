// 姿勢模仿秀 — 畫面與流程（看姿勢 → 拍照 → 比對打分 → 再來一次）
// 三種玩法：自由玩 free、闖關 stage（連續 5 關）、多人比分 party（2～4 人、3 回合）
// 照片只在這台裝置上處理，不會上傳。
import * as C from "./posephoto-core.js?v=3";

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
// 畫風：鏤空紙板 kraft / craft / white / blue / yellow；立體人偶 wood；剪影 board；線條 line
const STYLE = qs.get("style") || "craft";   // 阿葉 2027-01-01 選的：牛皮紙板＋白邊
const FRAME = { x0: -0.44, x1: 0.44, y0: -0.64, y1: 0.52 }; // 人形固定畫框（換姿勢時大小不會跳）
const BOARD = { w: 1.04, h: 1.26 };                           // 紙板的寬高（單位同人形）

// ---------- 小工具 ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};
let muted = store.get("pp_mute") === "1", actx = null;
function beep(f, d = 0.12, type = "triangle", vol = 0.25, when = 0) {
  if (muted) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(f, t); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
  } catch (e) {}
}
function loadBest() { try { const o = JSON.parse(store.get("pp_best") || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
let best = loadBest();
const saveBest = () => store.set("pp_best", JSON.stringify(best));
const starStr = (n) => "⭐".repeat(n);
function fitCanvas(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
  if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; cv._key = ""; }
  return cv.getContext("2d");
}

// ---------- 畫人形 ----------
// fat：把每一段加粗（鏤空的洞要像真人的輪廓，比木頭人偶胖）
const FLOOR_Y = 0.425;                                        // 站著時腳踝的高度（蹲的、側面站的都對齊這條地板線）
const layCache = new Map();
// 一般姿勢照原位畫；蹲的往下放到地板；側面／地板的姿勢太寬就整個縮小、置中
function layoutOf(pose) {
  if (!pose.side && !pose.crouch) return { s: 1, dx: 0, dy: 0 };
  if (pose.id && layCache.has(pose.id)) return layCache.get(pose.id);
  const J = C.poseJoints(pose), pts = [J.chest, J.pel, { x: J.head.x - 0.07, y: J.head.y - 0.07 }, { x: J.head.x + 0.07, y: J.head.y + 0.07 }];
  for (const S of J.side) pts.push(S.elbow, S.wrist, S.knee, S.ankle);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  let L;
  if (!pose.side) L = { s: 1, dx: 0, dy: FLOOR_Y - Math.max(J.side[0].ankle.y, J.side[1].ankle.y) };
  else {
    const pad = 0.06, s = Math.min(1, (FRAME.x1 - FRAME.x0) * 0.98 / (x1 - x0 + pad * 2), (FRAME.y1 - FRAME.y0) * 0.95 / (y1 - y0 + pad * 2));
    L = { s, dx: -(x0 + x1) / 2 * s, dy: pose.cat === "floor" ? -(y0 + y1) / 2 * s : FLOOR_Y - y1 * s };
  }
  if (pose.id) layCache.set(pose.id, L);
  return L;
}
function figureParts(pose, ox, oy, u, fat = 1) {
  const L = layoutOf(pose), k = u * L.s * fat, side = !!pose.side;
  const J = C.poseJoints(pose), T = (q) => ({ x: ox + (q.x * L.s + L.dx) * u, y: oy + (q.y * L.s + L.dy) * u }), parts = [];
  const cap = (a, b, r1, r2, kind = "limb") => parts.push({ t: "cap", a: T(a), b: T(b), r1: r1 * k, r2: r2 * k, k: kind });
  const ball = (c, r) => parts.push({ t: "ball", c: T(c), r: r * k });
  const lerp = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  J.side.forEach((S, i) => {                       // 腳
    const s = i ? 1 : -1;
    cap(S.hip, S.knee, 0.047, 0.037); cap(S.knee, S.ankle, 0.034, 0.024);
    let toe = { x: S.ankle.x + s * 0.05, y: S.ankle.y + 0.014 };
    if (side) {   // 側面：小腿直直往下時腳掌朝前（畫的時候一律臉朝右），不然腳掌順著小腿
      const dx = S.ankle.x - S.knee.x, dy = S.ankle.y - S.knee.y, l = Math.hypot(dx, dy) || 1;
      toe = dy / l > 0.7 ? { x: S.ankle.x + 0.05, y: S.ankle.y + 0.014 } : { x: S.ankle.x + dx / l * 0.045, y: S.ankle.y + dy / l * 0.045 };
    }
    cap(S.ankle, toe, 0.025, 0.021);
    ball(S.knee, 0.036);
  });
  cap(J.side[0].hip, J.side[1].hip, 0.056, 0.056, "body");                    // 骨盆
  cap(lerp(J.pel, J.chest, 0.8), lerp(J.pel, J.chest, 0.3), side ? 0.078 : 0.1, side ? 0.064 : 0.07, "body"); // 胸（側面比較薄）
  cap(J.chest, J.head, 0.024, 0.024);                                          // 脖子
  J.side.forEach((S) => {                          // 手
    cap(S.shoulder, S.elbow, 0.035, 0.028); cap(S.elbow, S.wrist, 0.027, 0.02);
    ball(S.shoulder, 0.04); ball(S.elbow, 0.03);
    const dx = S.wrist.x - S.elbow.x, dy = S.wrist.y - S.elbow.y, l = Math.hypot(dx, dy) || 1;
    ball({ x: S.wrist.x + dx / l * 0.018, y: S.wrist.y + dy / l * 0.018 }, 0.029);
  });
  const hf = (fat > 1 ? 1 + (fat - 1) * 0.45 : 1) * L.s;   // 頭不用胖那麼多
  parts.push({ t: "head", c: T(J.head), rx: 0.056 * u * hf, ry: 0.067 * u * hf, rot: (pose.lean || 0) * Math.PI / 180 });
  return parts;
}
function pathPart(ctx, p, grow = 0) {
  ctx.beginPath();
  if (p.t === "cap") {
    const a = Math.atan2(p.b.y - p.a.y, p.b.x - p.a.x);
    ctx.arc(p.a.x, p.a.y, p.r1 + grow, a + Math.PI / 2, a - Math.PI / 2); ctx.arc(p.b.x, p.b.y, p.r2 + grow, a - Math.PI / 2, a + Math.PI / 2); ctx.closePath();
  } else if (p.t === "ball") ctx.arc(p.c.x, p.c.y, p.r + grow, 0, 7);
  else ctx.ellipse(p.c.x, p.c.y, p.rx + grow, p.ry + grow, p.rot, 0, 7);
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// 鏤空紙板的幾種樣子：paint 畫板面，edge 是紙板厚度的顏色，ring 是洞口外圍的描邊
function kraftPaint(c, g, u) {
  c.fillStyle = "#d3a76f"; c.fillRect(g.bx, g.by, g.bw, g.bh);
  c.fillStyle = "rgba(120,76,30,.085)"; for (let x = g.bx; x < g.bx + g.bw; x += u * 0.03) c.fillRect(x, g.by, u * 0.009, g.bh); // 瓦楞紋
  c.fillStyle = "rgba(255,236,200,.18)"; c.fillRect(g.bx, g.by, g.bw, g.bh * 0.12);
}
const CUT = {
  kraft: { paint: kraftPaint, edge: "#8c6236", line: "rgba(110,70,30,.55)" },
  craft: { paint: kraftPaint, edge: "#8c6236", ring: "#fffaf0", ringW: 0.022, line: "rgba(110,70,30,.35)" },
  white: { edge: "#c9bfae", ring: "#ff7a59", ringW: 0.016, line: "rgba(160,70,40,.4)", paint(c, g, u) {
    c.fillStyle = "#fffdf7"; c.fillRect(g.bx, g.by, g.bw, g.bh);
    c.strokeStyle = "#ffd2c4"; c.lineWidth = u * 0.014; c.setLineDash([u * 0.05, u * 0.035]); rrect(c, g.bx + u * 0.035, g.by + u * 0.035, g.bw - u * 0.07, g.bh - u * 0.07, u * 0.03); c.stroke(); c.setLineDash([]);
  } },
  blue: { edge: "#1c4f94", ring: "#ffe066", ringW: 0.018, line: "rgba(10,40,90,.45)", paint(c, g, u) {
    const gr = c.createLinearGradient(0, g.by, 0, g.by + g.bh); gr.addColorStop(0, "#55b6ff"); gr.addColorStop(1, "#2b7fe0"); c.fillStyle = gr; c.fillRect(g.bx, g.by, g.bw, g.bh);
    c.fillStyle = "rgba(255,255,255,.2)"; const s = u * 0.13;
    for (let j = 0, y = g.by + s / 2; y < g.by + g.bh; y += s, j++) for (let x = g.bx + (j % 2 ? s : s / 2); x < g.bx + g.bw; x += s) { c.beginPath(); c.arc(x, y, u * 0.017, 0, 7); c.fill(); }
  } },
  yellow: { edge: "#c98a12", ring: "#ff8a3d", ringW: 0.02, line: "rgba(150,90,0,.4)", paint(c, g, u) {
    c.fillStyle = "#ffd65a"; c.fillRect(g.bx, g.by, g.bw, g.bh);
    c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = u * 0.04;
    for (let k = -g.bh; k < g.bw; k += u * 0.16) { c.beginPath(); c.moveTo(g.bx + k, g.by + g.bh); c.lineTo(g.bx + k + g.bh, g.by); c.stroke(); } // 斜條紋
  } },
};
const tmpCv = [document.createElement("canvas"), document.createElement("canvas")];
function tmp(i, w, h) { const c = tmpCv[i]; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = "source-over"; x.globalAlpha = 1; x.clearRect(0, 0, w, h); return x; }
// 鏤空紙板：一塊板子中間挖出人形的洞。opt.full＝板子蓋滿整塊區域（拍照頁用）；opt.through＝洞是透明的（看得到後面的鏡頭）
function drawCutout(ctx, pose, x, y, w, h, opt) {
  const v = CUT[opt.style] || CUT.kraft, W = ctx.canvas.width, H = ctx.canvas.height;
  let g;
  if (opt.full) { const u = Math.min(w / BOARD.w, h * 0.76 / (FRAME.y1 - FRAME.y0)); g = { bx: x, by: y, bw: w, bh: h, u, r: 0 }; }
  else { const u = Math.min(w / (BOARD.w + 0.04), h / (BOARD.h + 0.06)); g = { bw: u * BOARD.w, bh: u * BOARD.h, u, r: u * 0.05 }; g.bx = x + (w - g.bw) / 2; g.by = y + (h - g.bh) / 2 - u * 0.012; }
  const u = g.u, ox = g.bx + g.bw / 2, oy = g.by + g.bh / 2 - (FRAME.y0 + FRAME.y1) / 2 * u;
  const parts = figureParts(pose, ox, oy, u, 1.45);
  const o = tmp(0, W, H);
  o.save(); rrect(o, g.bx, g.by, g.bw, g.bh, g.r); o.clip(); v.paint(o, g, u);
  if (v.ring) { o.fillStyle = v.ring; for (const p of parts) { pathPart(o, p, u * v.ringW); o.fill(); } }
  o.restore();
  o.globalCompositeOperation = "destination-out"; o.fillStyle = "#000"; for (const p of parts) { pathPart(o, p); o.fill(); }
  o.globalCompositeOperation = "source-atop"; o.strokeStyle = v.line; o.lineWidth = u * 0.008; for (const p of parts) { pathPart(o, p); o.stroke(); } // 洞口的切線
  const d = tmp(1, W, H);                              // 同形狀的深色版，錯開一點當紙板厚度
  d.drawImage(tmpCv[0], 0, 0); d.globalCompositeOperation = "source-in"; d.fillStyle = v.edge; d.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = opt.alpha ?? 1;
  if (!opt.full && opt.shadow !== false) { ctx.fillStyle = "rgba(36,80,74,.2)"; ctx.beginPath(); ctx.ellipse(ox, g.by + g.bh + u * 0.012, g.bw * 0.46, u * 0.022, 0, 0, 7); ctx.fill(); }
  if (!opt.through) { ctx.fillStyle = opt.inside || "#2f5a52"; rrect(ctx, g.bx + 1, g.by + 1, g.bw - 2, g.bh - 2, g.r); ctx.fill(); }
  const off = Math.max(1.5, u * 0.014);
  ctx.drawImage(tmpCv[1], off, off * 1.2); ctx.drawImage(tmpCv[0], 0, 0);
  ctx.restore();
}
// 畫在 (x,y,w,h) 這塊區域裡
export function drawFigure(ctx, pose, x, y, w, h, opt = {}) {
  const style = opt.style || STYLE;
  if (CUT[style]) return drawCutout(ctx, pose, x, y, w, h, { ...opt, style });
  const u = Math.min(w / (FRAME.x1 - FRAME.x0), h / (FRAME.y1 - FRAME.y0)) * (opt.full ? 0.76 : 1);
  const ox = x + w / 2 - (FRAME.x0 + FRAME.x1) / 2 * u, oy = y + h / 2 - (FRAME.y0 + FRAME.y1) / 2 * u;
  const parts = figureParts(pose, ox, oy, u);
  ctx.save(); ctx.lineJoin = "round"; ctx.globalAlpha = opt.alpha ?? 1;
  if (!opt.full && opt.shadow !== false) { ctx.fillStyle = "rgba(36,80,74,.16)"; ctx.beginPath(); ctx.ellipse(ox, oy + 0.475 * u, 0.24 * u, 0.035 * u, 0, 0, 7); ctx.fill(); }
  if (style === "wood") {
    for (const p of parts) {
      const c = p.t === "cap" ? { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 } : p.c;
      const r = p.t === "cap" ? Math.max(p.r1, Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y) / 2) : (p.r || p.ry);
      const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.1, c.x, c.y, r * 1.25);
      if (p.t === "ball") { g.addColorStop(0, "#d9a566"); g.addColorStop(1, "#a9733a"); }
      else { g.addColorStop(0, "#fbe3b8"); g.addColorStop(0.6, "#e8bd80"); g.addColorStop(1, "#cf9c5c"); }
      pathPart(ctx, p); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = Math.max(1.2, u * 0.006); ctx.strokeStyle = "#8a5a2c"; ctx.stroke();
    }
  } else if (style === "board") {
    ctx.lineWidth = u * 0.035; ctx.strokeStyle = "#fff"; for (const p of parts) { pathPart(ctx, p); ctx.stroke(); }
    ctx.fillStyle = "#25b7a0"; for (const p of parts) { pathPart(ctx, p); ctx.fill(); }
  } else {
    ctx.lineCap = "round"; ctx.strokeStyle = "#24504a"; ctx.lineWidth = u * 0.05;
    for (const p of parts) if (p.t === "cap") { ctx.beginPath(); ctx.moveTo(p.a.x, p.a.y); ctx.lineTo(p.b.x, p.b.y); ctx.stroke(); }
    const hd = parts[parts.length - 1]; ctx.fillStyle = "#ffd36b"; ctx.beginPath(); ctx.arc(hd.c.x, hd.c.y, hd.ry, 0, 7); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function mixPose(a, b, f) {
  const o = { lean: (a.lean || 0) + ((b.lean || 0) - (a.lean || 0)) * f };
  for (const k of ["ua", "fa", "th", "sh"]) o[k] = [0, 1].map((i) => a[k][i] + (b[k][i] - a[k][i]) * f);
  return o;
}

// ---------- 狀態與換頁 ----------
const PLAYERS = [{ e: "🐶", n: "小狗" }, { e: "🐱", n: "小貓" }, { e: "🐰", n: "兔子" }, { e: "🐻", n: "小熊" }];
const who = (i) => PLAYERS[i].e + " " + PLAYERS[i].n;
let state = "sHome", pose = C.POSES[0], played = new Set(), lastResult = null;
let game = { mode: "free" };
function show(id) {
  if (state === "sCam" && id !== "sCam") stopCam();
  if (state === "sScore" && id !== "sScore") runId++;   // 離開分數頁：還在跑的比對、動畫一律作廢
  document.querySelectorAll(".scr").forEach((s) => s.classList.toggle("on", s.id === id));
  state = id; closeView();
  if (id === "sPose") renderPoseInfo();
  if (id === "sPick") renderGrid();
  if (id === "sCam") startCam();
}
function setPose(id) { pose = C.poseById(id); played.add(pose.id); $("cvPose")._key = ""; }
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
let freeN = 0;
function nextPose(first) {   // 自由玩：隨機出題，沒玩過的優先；一進來的第一題挑正面站著的簡單姿勢
  let pool = C.POSES.filter((p) => !played.has(p.id));
  if (!pool.length) { played = new Set([pose.id]); pool = C.POSES.filter((p) => p.id !== pose.id); }
  if (first) freeN = 0;
  const narrow = (f) => { const q = pool.filter(f); if (q.length) pool = q; };
  if (first) narrow((p) => p.lv === 1 && !p.side && !p.crouch);
  else {
    if (freeN < 3) narrow((p) => p.lv <= 2 && p.cat !== "floor");   // 前幾題先不出最難的、不用趴地板
    if (pose.cat === "floor") narrow((p) => p.cat !== "floor");      // 地板題不連著出
  }
  freeN++; setPose(rnd(pool).id);
}
function swapStagePose() {   // 闖關遇到地板題、家裡沒地方趴：換一題同難度、不用趴的
  const pool = C.POSES.filter((p) => p.lv === pose.lv && p.cat !== "floor" && !game.list.includes(p.id));
  if (!pool.length) return;
  game.list[game.i] = rnd(pool).id; setPose(game.list[game.i]); renderPoseInfo();
}
function pickPlan(plan) {   // plan：[難度, 類別]；依序各抽一個不重複的姿勢，類別抽不到就只看難度
  const used = new Set();
  return plan.map(([lv, cat]) => {
    let pool = C.POSES.filter((p) => p.lv === lv && !used.has(p.id) && (!cat || p.cat === cat));
    if (!pool.length) pool = C.POSES.filter((p) => p.lv === lv && !used.has(p.id));
    const p = rnd(pool); used.add(p.id); return p.id;
  });
}
function startFree() { game = { mode: "free" }; played = new Set(); nextPose(true); show("sPose"); }
// 闖關 5 關：站、蹲、站、地板、隨機，由易到難
function startStage() { game = { mode: "stage", list: pickPlan([[1, "stand"], [1, "squat"], [2, "stand"], [2, "floor"], [3, null]]), i: 0, scores: [0, 0, 0, 0, 0], tries: 0 }; setPose(game.list[0]); show("sPose"); }
function startParty(n) {
  game = { mode: "party", n, rounds: 3, list: pickPlan([[1, "stand"], [2, "squat"], [3, null]]), round: 0, turn: 0, total: Array(n).fill(0), stars: Array(n).fill(0) };
  setPose(game.list[0]); show("sPose");
}
function renderPoseInfo() {
  $("pName").textContent = pose.name;
  $("pLv").textContent = C.CAT_LABEL[pose.cat] + "・" + (pose.tip || ["", "簡單", "普通", "有點難"][pose.lv]);
  const free = game.mode === "free", b = best[pose.id];
  $("pBest").textContent = free ? (b != null ? `最高 ${b} 分 ${starStr(C.starsOf(b))}` : "")
    : game.mode === "stage" ? `第 ${game.i + 1}／${game.list.length} 關`
    : `第 ${game.round + 1}／${game.rounds} 回合　輪到 ${who(game.turn)}`;
  const canSwap = game.mode === "stage" && pose.cat === "floor" && game.tries === 0;
  $("bNextPose").style.display = free || canSwap ? "" : "none";
  $("bNextPose").textContent = free ? "🎲 隨機換一個" : "沒地方趴？換一題";
  $("bPick").classList.toggle("hid", !free);
  $("bCam").textContent = game.mode === "party" ? `📷 ${PLAYERS[game.turn].n}擺好了，拍照！` : "📷 擺好了，拍照！";
}

// ---------- 首頁 / 看姿勢 的人形 ----------
const demoOrder = ["tpose", "handsup", "hips", "star", "wave", "tree", "goalpost", "robot"].map(C.poseById);
function tick(t) {
  requestAnimationFrame(tick);
  if (state === "sHome") {
    const cv = $("cvHome"), ctx = fitCanvas(cv); if (!cv.width) return;
    const T = t / 1700, i = Math.floor(T) % demoOrder.length, f = T % 1, e = f < 0.7 ? 0 : (1 - Math.cos((f - 0.7) / 0.3 * Math.PI)) / 2;
    const key = i + ":" + e.toFixed(3); if (cv._key === key) return; cv._key = key;   // 沒在變形就不重畫
    ctx.clearRect(0, 0, cv.width, cv.height);
    drawFigure(ctx, mixPose(demoOrder[i], demoOrder[(i + 1) % demoOrder.length], e), 0, 0, cv.width, cv.height);
  } else if (state === "sPose") {
    const cv = $("cvPose"), ctx = fitCanvas(cv); if (!cv.width) return;
    const still = !!CUT[STYLE], sway = still ? 0 : Math.sin(t / 900) * 1.2;   // 立體人偶會輕輕晃；紙板不動
    const key = pose.id + (still ? "" : ":" + sway.toFixed(2)); if (cv._key === key) return; cv._key = key;
    ctx.clearRect(0, 0, cv.width, cv.height);
    drawFigure(ctx, { ...pose, lean: (pose.lean || 0) + sway }, 0, 0, cv.width, cv.height);
  }
}

// ---------- 選姿勢 ----------
let pickCat = "all"; const cells = new Map();
function renderGrid() {
  const g = $("grid"); g.innerHTML = "";
  document.querySelectorAll("#tabs .tab").forEach((b) => b.classList.toggle("sel", b.dataset.cat === pickCat));
  for (const p of C.POSES) {
    if (pickCat !== "all" && p.cat !== pickCat) continue;
    let c = cells.get(p.id);
    if (!c) {   // 每個姿勢的小圖只畫一次，換分頁時重複用
      c = document.createElement("button"); c.className = "cell";
      const cv = document.createElement("canvas"); cv.width = 208; cv.height = 252;
      drawFigure(cv.getContext("2d"), p, 0, 0, 208, 252, { shadow: false });
      const n = document.createElement("div"); n.className = "n"; n.textContent = p.name;
      const s = document.createElement("div"); s.className = "s";
      c.append(cv, n, s); c.onclick = () => { setPose(p.id); beep(660, 0.08); show("sPose"); };
      cells.set(p.id, c);
    }
    c.lastChild.textContent = best[p.id] != null ? starStr(C.starsOf(best[p.id])) + " " + best[p.id] + "分" : "";
    g.append(c);
  }
}

// ---------- 鏡頭 ----------
let stream = null, facing = "environment", timerSec = 3, timerTouched = false, counting = false, camToken = 0;
function stopStream() { if (stream) { try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {} stream = null; } }
function stopCam() { camToken++; counting = false; $("cnt").classList.remove("on"); stopStream(); $("vid").srcObject = null; }
async function startCam() {
  const my = ++camToken;
  counting = false; $("cnt").classList.remove("on");   // 倒數到一半換鏡頭：把倒數收乾淨，快門才不會卡住
  $("camErr").classList.remove("on"); $("sCam").classList.remove("err");
  const floor = pose.cat === "floor";
  const how = floor ? "手機打橫，從側面拍，整個人都要拍到" : pose.side ? "請他側面對著鏡頭，整個人都要拍到" : pose.crouch ? "請他蹲進洞洞裡，全身都要拍到" : "請他站進洞洞裡，全身都要拍到";
  $("camTip").textContent = game.mode === "party" ? `輪到 ${who(game.turn)}　${floor ? "手機打橫，從側面拍" : pose.side ? "側面對著鏡頭" : pose.crouch ? "蹲進洞洞裡" : "站進洞洞裡"}` : how;
  if (!timerTouched) timerSec = facing === "user" ? (floor ? 10 : 5) : 3;   // 自拍要跑回去擺姿勢；地板題多給一點時間
  setTimer(timerSec); drawGhost(); stopStream();
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("no camera api");
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    if (my !== camToken) { s.getTracks().forEach((t) => t.stop()); return; } // 等待期間已經離開這頁
    stream = s; const v = $("vid"); v.srcObject = s; v.classList.toggle("mir", facing === "user");
    s.getVideoTracks().forEach((tr) => (tr.onended = () => { if (stream === s && state === "sCam") camFail(); })); // 被系統中斷（來電等）
    await v.play().catch(() => {});
  } catch (e) { if (my === camToken) camFail(); }   // camFail 會讓 token 前進，這次啟動到此結束
}
function camFail() { camToken++; counting = false; $("cnt").classList.remove("on"); stopStream(); $("camErr").classList.add("on"); $("sCam").classList.add("err"); }
function drawGhost() {
  const cv = $("cvGhost"), ctx = fitCanvas(cv);
  if (cv.width) { ctx.clearRect(0, 0, cv.width, cv.height); drawFigure(ctx, pose, 0, 0, cv.width, cv.height, { full: true, through: true, alpha: CUT[STYLE] ? 0.5 : 0.45 }); }
  const cc = $("cvCoach"), c2 = fitCanvas(cc);   // 角落的小範本：拍的人看著它指揮
  if (cc.width) { c2.clearRect(0, 0, cc.width, cc.height); drawFigure(c2, pose, 0, 0, cc.width, cc.height, { shadow: false }); }
}
function setTimer(sec) { timerSec = sec; $("tLab").textContent = sec ? sec + " 秒" : "不倒數"; }
async function shoot() {
  if (counting || !stream) return;
  const my = camToken;
  if (timerSec) {
    counting = true; const c = $("cnt"); c.classList.add("on");
    for (let n = timerSec; n > 0; n--) {
      c.textContent = ""; const sp = document.createElement("span"); sp.textContent = n; c.append(sp); beep(n <= 3 ? 880 : 660, 0.12);
      await new Promise((r) => setTimeout(r, 1000));
      if (my !== camToken) return;
    }
    c.classList.remove("on"); counting = false;
  }
  const v = $("vid"); if (!v.videoWidth) return;
  // 只截螢幕上看得到的那一塊（所見即所得）
  const ew = v.clientWidth, eh = v.clientHeight, sc = Math.max(ew / v.videoWidth, eh / v.videoHeight);
  const sw = ew / sc, sh = eh / sc, sx = (v.videoWidth - sw) / 2, sy = (v.videoHeight - sh) / 2;
  const k = Math.min(1, 1280 / Math.max(sw, sh)), cv = document.createElement("canvas");
  cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
  const ctx = cv.getContext("2d");
  if (facing === "user") { ctx.translate(cv.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  const fl = $("flash"); fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go");
  beep(1400, 0.05, "square", 0.15); beep(900, 0.08, "square", 0.12, 0.06);
  await new Promise((r) => setTimeout(r, 180));
  if (my !== camToken) return;                       // 閃光那一下已經按了返回
  camToken++;                                        // 這張已經送去比對，之後晚到的相簿照片不收
  runAnalyze(cv);
}
async function fileToCanvas(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    const loaded = new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    loaded.catch(() => {});
    img.src = url;
    try { await img.decode(); } catch (e) { await loaded; }   // 有些手機對大照片 decode 會誤報失敗，退回等 onload
    if (!img.naturalWidth) throw new Error("bad image");
    const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } finally { URL.revokeObjectURL(url); }
}
async function onFile(ev) {
  const f = ev.target.files && ev.target.files[0]; ev.target.value = "";
  if (!f || state !== "sCam") return;
  camToken++; counting = false; $("cnt").classList.remove("on");   // 倒數中又選了相簿：倒數作廢，不然同一個人會被記兩次分
  const tok = camToken;
  let cv;
  try { cv = await fileToCanvas(f); }
  catch (e) { if (state !== "sCam" || tok !== camToken) return; show("sScore"); runId++; clearPhoto(); $("bView").classList.add("hid"); lastResult = { ok: false, reason: "badfile" }; showFail("這張照片打不開，換一張試試"); return; }
  if (state !== "sCam" || tok !== camToken) return;   // 解碼期間已經離開拍照頁或按了快門
  runAnalyze(cv);
}
function runAnalyze(cv) { analyze(cv).catch((e) => { console.warn("比對失敗", e); lastResult = { ok: false, reason: "error" }; if (state === "sScore") showFail("比對失敗了，再拍一次試試"); }); }

// ---------- 姿勢偵測（MediaPipe，鎖版本；單張照片模式）----------
const VISION_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
let lmPromise = null, lmFails = 0, forceCpu = false;
function getLandmarker() {
  if (!lmPromise) lmPromise = (async () => {
    // 上次載入失敗過：網址加個尾巴，避免瀏覽器記住那次失敗
    const vision = await import(`${VISION_CDN}/vision_bundle.mjs${lmFails ? "?retry=" + lmFails : ""}`);
    const fs = await vision.FilesetResolver.forVisionTasks(`${VISION_CDN}/wasm`);
    const mk = (delegate) => vision.PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL_URL, delegate }, runningMode: "IMAGE", numPoses: 3 });
    if (!forceCpu) { try { return await mk("GPU"); } catch (e) { console.warn("GPU 不能用，改用 CPU", e); } }
    return await mk("CPU");
  })().catch((e) => { lmPromise = null; lmFails++; throw e; });
  return lmPromise;
}
function pickPerson(list) {   // 照片裡有好幾個人時，取最大的那一個
  let bestI = -1, bestA = 0;
  list.forEach((lm, i) => {
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const q of lm) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const a = (x1 - x0) * (y1 - y0); if (a > bestA) { bestA = a; bestI = i; }
  });
  return bestI < 0 ? null : list[bestI];
}

// ---------- 剛拍的照片：可以點開看、存到相簿、之後再看上一張 ----------
// 只放在這一頁的記憶體裡（重新整理就沒了），不上傳
let lastShot = null, toastT = 0;
function keepShot(cv, target) {
  if (lastShot && lastShot.url) URL.revokeObjectURL(lastShot.url);
  const shot = lastShot = { cv, name: target.name, who: game.mode === "party" ? who(game.turn) : "", res: null, blob: null, url: "" };
  cv.toBlob((b) => { if (!b) { shot.failed = true; return; } shot.blob = b; if (lastShot === shot) { shot.url = URL.createObjectURL(b); paintThumbs(); } }, "image/jpeg", 0.92);
  paintThumbs();
  return shot;
}
function paintThumbs() {
  document.querySelectorAll(".thumb").forEach((b) => { b.classList.toggle("hid", !lastShot); b.style.backgroundImage = lastShot && lastShot.url ? `url(${lastShot.url})` : ""; });
  $("bView").classList.toggle("hid", !lastShot);
}
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// LINE、FB、IG 裡面點連結開的小瀏覽器：多半不能下載，按了也不會有檔案
const inApp = ["Line/", "FBAN", "FBAV", "Instagram", "; wv)"].some((k) => navigator.userAgent.includes(k));
let viewHist = false;
function shotFile(s) {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const name = `姿勢模仿秀-${s.name}-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.jpg`;
  try { return new File([s.blob], name, { type: "image/jpeg" }); } catch (e) { return null; }
}
const canShareFile = (f) => { try { return !!(f && navigator.canShare && navigator.share && navigator.canShare({ files: [f] })); } catch (e) { return false; } };
function openView() {
  const s = lastShot; if (!s) return;
  $("vwImg").src = s.url || s.cv.toDataURL("image/jpeg", 0.9);
  const r = s.res;
  $("vwCap").textContent = (s.who ? s.who + "　" : "") + s.name + (r ? (r.ok ? `　${r.score} 分 ${starStr(r.stars)}` : "（這張沒有比對到）") : "");
  // iPhone／iPad 的網頁不能直接寫進相簿，要經過「分享」選單；其他裝置直接下載
  $("vwHint").textContent = isIOS ? "按下去會跳出選單，選「儲存影像」就會進相簿" : inApp ? "這裡不能直接存：長按照片存起來，或改用 Chrome 開這個網頁" : "會下載到手機的「下載」資料夾，相簿裡找得到";
  $("ovView").classList.add("on");
  if (!viewHist) { try { history.pushState({ ppView: 1 }, ""); viewHist = true; } catch (e) {} }   // 手機按「返回」是關大圖，不是離開整頁
}
function closeView() {
  const o = $("ovView"); if (!o || !o.classList.contains("on")) return;
  o.classList.remove("on");
  if (viewHist) { viewHist = false; try { history.back(); } catch (e) {} }
}
addEventListener("popstate", () => { if (viewHist) { viewHist = false; $("ovView").classList.remove("on"); } });
function toast(txt) {
  const t = $("toast"); t.textContent = txt; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200);
}
async function savePhoto() {
  const s = lastShot; if (!s) return;
  if (s.failed) return toast("長按照片，把它存起來");
  if (!s.blob) return toast("照片還在準備，等一下再按一次");
  const file = shotFile(s);
  if (isIOS) {
    if (canShareFile(file)) {
      try { await navigator.share({ files: [file] }); }
      catch (e) { if (!e || e.name !== "AbortError") toast("存不進去的話，長按照片選「儲存到照片」"); }
      return;
    }
    return toast("長按照片，選「儲存到照片」");
  }
  if (inApp) return toast("這裡存不了：長按照片存，或用 Chrome 開這個網頁");
  try {
    const a = document.createElement("a"); a.href = s.url; a.download = file ? file.name : "pose.jpg";
    document.body.append(a); a.click(); a.remove();
    toast("已經開始下載，到相簿的「下載」看看");
  } catch (e) { toast("存不進去的話，長按照片選「下載圖片」"); }
}

// ---------- 比對、打分、顯示 ----------
let runId = 0;
function setButtons(kind) {   // kind: wait / fail / done
  const r = $("bRetry"), n = $("bNext"), free = game.mode === "free";
  $("bScoreBack").classList.toggle("hid", !(free || kind === "fail"));
  if (kind === "wait") { r.style.display = n.style.display = "none"; return; }
  if (kind === "fail") {   // 闖關／多人一直拍不成功時可以跳過（這一次算 0 分），不會卡住整局
    r.style.display = ""; r.textContent = "再拍一次"; n.style.display = free ? "none" : "";
    n.textContent = game.mode === "stage" ? (game.tries > 0 ? (game.i < game.list.length - 1 ? "下一關" : "看成績") : "跳過這關") : "跳過";
    return;
  }
  n.style.display = "";
  if (free) { r.style.display = ""; r.textContent = "再拍一次"; n.textContent = "下一個"; }
  else if (game.mode === "stage") {
    const left = 2 - game.tries; r.style.display = left > 0 ? "" : "none"; r.textContent = "再拍一次";
    n.textContent = game.i < game.list.length - 1 ? "下一關" : "看成績";
  } else {
    r.style.display = "none";
    const lastTurn = game.turn === game.n - 1;
    n.textContent = !lastTurn ? `換 ${who(game.turn + 1)}` : game.round < game.rounds - 1 ? "下一回合" : "看排名";
  }
}
function showWait(txt) { $("scWait").style.display = ""; $("scDone").style.display = "none"; $("scFail").style.display = "none"; $("scWaitTxt").textContent = txt; setButtons("wait"); }
function showFail(txt, soft) {
  $("scWait").style.display = "none"; $("scDone").style.display = "none"; $("scFail").style.display = ""; $("scFailTxt").textContent = txt;
  setButtons("fail"); if (soft) beep(520, 0.12, "sine", 0.12); else beep(220, 0.25, "sawtooth", 0.1);
}
function clearPhoto() { const cv = $("cvPhoto"); cv.width = 300; cv.height = 400; }
function drawPhoto(cvSrc, res) {
  const cv = $("cvPhoto"); cv.width = cvSrc.width; cv.height = cvSrc.height;
  const ctx = cv.getContext("2d"); ctx.drawImage(cvSrc, 0, 0);
  if (!res || !res.ok || !res.m) return;
  const lw = Math.max(5, Math.min(cv.width, cv.height) * 0.014), S = res.m.sides;
  const col = (s) => s >= 0.8 ? "#3fe08a" : s >= 0.45 ? "#ffd23f" : "#ff5468";
  const find = (limb, side) => res.parts.find((p) => p.limb === limb && p.side === side); // side 就是照片上的左右
  const segs = [];
  S.forEach((sd, i) => segs.push([sd.shoulder, sd.elbow, find("ua", i)], [sd.elbow, sd.wrist, find("fa", i)], [sd.hip, sd.knee, find("th", i)], [sd.knee, sd.ankle, find("sh", i)]));
  ctx.lineCap = "round";
  const body = [[S[0].shoulder, S[1].shoulder], [S[0].shoulder, S[0].hip], [S[1].shoulder, S[1].hip], [S[0].hip, S[1].hip]];
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = lw * 0.7;
  for (const [a, b] of body) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  for (const pass of [0, 1]) for (const [a, b, p] of segs) {
    if (!p || !p.seen) continue;
    ctx.strokeStyle = pass ? col(p.s) : "#fff"; ctx.lineWidth = pass ? lw : lw * 1.7;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.fillStyle = "#fff";
  for (const sd of S) for (const k of ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"]) if (sd[k].v >= 0.5) { ctx.beginPath(); ctx.arc(sd[k].x, sd[k].y, lw * 0.62, 0, 7); ctx.fill(); }
}
function drawMini(target) {
  const cv = $("cvMini"), ctx = fitCanvas(cv); if (!cv.width) return;
  ctx.clearRect(0, 0, cv.width, cv.height); drawFigure(ctx, target, 0, 0, cv.width, cv.height, { shadow: false });
}
let miniPose = pose;
async function analyze(cvSrc) {
  show("sScore");
  const my = ++runId, target = pose; lastResult = null; miniPose = target;   // 之後一律用 target，不讀會變的全域 pose
  $("scPose").textContent = game.mode === "party" ? `${who(game.turn)}　${target.name}` : target.name;
  const shot = keepShot(cvSrc, target);
  showWait("比對中…"); drawPhoto(cvSrc, null); drawMini(target);
  const slow = setTimeout(() => { if (my === runId) $("scWaitTxt").textContent = "第一次要下載比對工具，請稍等…"; }, 8000);
  let lmk;
  try {
    lmk = await Promise.race([getLandmarker(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 60000))]);
  } catch (e) {
    clearTimeout(slow); lmPromise = null; lmFails++;   // 卡住的那次不要了，下次重新載
    shot.res = { ok: false };
    if (my === runId) { lastResult = { ok: false, reason: "offline" }; showFail("比對工具載不進來，請確認有連上網路，再拍一次"); }
    return;
  }
  clearTimeout(slow);
  if (my !== runId) return;
  await new Promise((r) => setTimeout(r, 30)); // 先讓「比對中」畫出來
  let lm = null;
  try { const out = lmk.detect(cvSrc); lm = pickPerson(out.landmarks || []); }
  catch (e) {   // 偵測器本身壞了（多半是手機的繪圖加速掛掉）：丟掉它，下次改用比較慢但穩的方式重建
    console.warn("偵測失敗", e); lmPromise = null; forceCpu = true; try { lmk.close(); } catch (e2) {}
    shot.res = { ok: false };
    if (my === runId) { lastResult = { ok: false, reason: "detector" }; showFail("比對工具出了點問題，請再拍一次"); }
    return;
  }
  if (my !== runId) return;
  const m = lm ? C.measure(lm, cvSrc.width, cvSrc.height) : null, res = C.scorePose(m, target);
  res.m = m; res.poseId = target.id; shot.res = res;
  if (!res.ok) { lastResult = res; showFail(res.reason === "partial" ? (target.side ? "看不清楚耶！從側面、整個人都拍進去再試一次" : "沒拍到全身喔！退後一點再拍一次") : "找不到人耶，全身都要拍進去喔", true); return; }
  record(res, target);
  lastResult = res;
  drawPhoto(cvSrc, res);
  reveal(res, my);
}
// 成績在比對完當下就記（不等動畫），每張照片只記一次
function record(res, target) {
  res.isBest = best[target.id] != null && res.score > best[target.id] && res.score > 0;
  if (best[target.id] == null || res.score > best[target.id]) { best[target.id] = res.score; saveBest(); }
  if (game.mode === "stage") { game.tries++; game.scores[game.i] = Math.max(game.scores[game.i], res.score); }
  else if (game.mode === "party") { game.total[game.turn] += res.score; game.stars[game.turn] += res.stars; }
}
function reveal(res, my) {
  $("scWait").style.display = "none"; $("scFail").style.display = "none"; $("scDone").style.display = "";
  setButtons("done");
  const num = $("scNum"), stars = [...$("scStars").children]; stars.forEach((s) => s.classList.remove("on"));
  num.classList.toggle("low", res.score < 40);
  $("scTxt").textContent = ""; $("scHint").textContent = ""; $("newBest").style.display = "none";
  const t0 = performance.now(), dur = 500 + res.score * 9; let lastTick = -1;
  const step = (t) => {
    if (my !== runId) return;
    const f = Math.min(1, (t - t0) / dur), v = Math.round(res.score * (1 - Math.pow(1 - f, 2.2)));
    num.firstChild.nodeValue = v;
    if (v !== lastTick && v % 4 === 0) { lastTick = v; beep(400 + v * 6, 0.03, "square", 0.06); }
    if (f < 1) return requestAnimationFrame(step);
    num.firstChild.nodeValue = res.score;
    stars.forEach((s, i) => { if (i < res.stars) setTimeout(() => { if (my === runId) { s.classList.add("on"); beep(880 + i * 220, 0.14); } }, 180 + i * 260); });
    setTimeout(() => {
      if (my !== runId) return;
      $("scTxt").textContent = C.praise(res.score);
      $("scHint").textContent = res.hint || "";
      if (res.isBest && game.mode === "free") $("newBest").style.display = "inline-block";
      if (res.stars >= 3) [1047, 1319, 1568, 2093].forEach((f2, i) => beep(f2, 0.16, "triangle", 0.22, i * 0.09));
    }, 180 + res.stars * 260 + 120);
  };
  requestAnimationFrame(step);
}
function goNext() {
  beep(660, 0.08);
  if (game.mode === "free") { nextPose(); return show("sPose"); }
  if (game.mode === "stage") {
    game.i++; game.tries = 0;
    if (game.i >= game.list.length) return showEnd();
    setPose(game.list[game.i]); return show("sPose");
  }
  game.turn++;
  if (game.turn >= game.n) { game.turn = 0; game.round++; }
  if (game.round >= game.rounds) return showEnd();
  setPose(game.list[game.round]); show("sPose");
}

// ---------- 結算 ----------
function erow(left, sub, right, win) {
  const d = document.createElement("div"); d.className = "erow" + (win ? " win" : "");
  const g = document.createElement("div"); g.className = "g"; g.textContent = left;
  if (sub) { const t = document.createElement("div"); t.className = "t"; t.textContent = sub; g.append(t); }
  const p = document.createElement("div"); p.className = "p"; p.textContent = right; d.append(g, p); return d;
}
function showEnd() {
  const list = $("endList"); list.innerHTML = "";
  if (game.mode === "stage") {
    const stars = game.scores.reduce((n, s) => n + C.starsOf(s), 0), sum = game.scores.reduce((a, b) => a + b, 0), max = game.list.length * 3;
    $("endHead").textContent = "闖關完成！"; $("endBig").textContent = `⭐ ${stars}／${max}`;
    $("endTitle").textContent = (stars >= 11 ? "模仿大師" : stars >= 7 ? "模仿高手" : stars >= 4 ? "模仿新星" : "加油小將") + `　總分 ${sum}`;
    game.list.forEach((id, i) => list.append(erow(C.poseById(id).name, "", `${starStr(C.starsOf(game.scores[i])) || "—"} ${game.scores[i]}分`)));
    const old = parseInt(store.get("pp_stage") || "0", 10) || 0; if (stars > old) store.set("pp_stage", String(stars));
    game.result = { stars, sum };
  } else {
    const rank = game.total.map((t, i) => ({ i, t, s: game.stars[i] })).sort((a, b) => b.s - a.s || b.t - a.t);
    const tie = rank.length > 1 && rank[0].s === rank[1].s && rank[0].t === rank[1].t;
    $("endHead").textContent = "比賽結束！"; $("endBig").textContent = tie ? "🤝 平手！" : `👑 ${PLAYERS[rank[0].i].e}`;
    $("endTitle").textContent = tie ? "大家一樣厲害" : `${PLAYERS[rank[0].i].n}最像！`;
    const titles = ["模仿王", "好厲害獎", "好努力獎", "搞笑王"];
    rank.forEach((r, k) => list.append(erow(who(r.i), tie ? "" : k === 0 ? "模仿王" : k === rank.length - 1 ? "搞笑王" : titles[k], `⭐×${r.s}　${r.t}分`, k === 0 && !tie)));
    game.result = { rank };
  }
  show("sEnd"); [784, 988, 1175, 1568].forEach((f, i) => beep(f, 0.18, "triangle", 0.22, i * 0.12));
}

// ---------- 按鈕 ----------
const warm = () => getLandmarker().catch(() => {});   // 先在背景把比對工具載好
document.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => show(b.dataset.go)));
$("bFree").onclick = () => { beep(660, 0.08); startFree(); warm(); };
$("bStage").onclick = () => { beep(660, 0.08); startStage(); warm(); };
let partyN = 2;
function renderPartyN() { document.querySelectorAll(".nbtn").forEach((b) => b.classList.toggle("sel", +b.dataset.n === partyN)); $("pList").textContent = PLAYERS.slice(0, partyN).map((p) => p.e).join(" "); }
$("bParty").onclick = () => { beep(660, 0.08); renderPartyN(); show("sParty"); warm(); };
document.querySelectorAll(".nbtn").forEach((b) => (b.onclick = () => { partyN = +b.dataset.n; beep(520 + partyN * 60, 0.07); renderPartyN(); }));
$("bPartyGo").onclick = () => { beep(660, 0.08); startParty(partyN); };
$("bPoseBack").onclick = () => { if (game.mode === "free") show("sHome"); else $("ovQuit").classList.add("on"); };
$("bQuitNo").onclick = () => $("ovQuit").classList.remove("on");
$("bQuitYes").onclick = () => { $("ovQuit").classList.remove("on"); game = { mode: "free" }; show("sHome"); };
$("bPick").onclick = () => show("sPick");
document.querySelectorAll("#tabs .tab").forEach((b) => (b.onclick = () => { pickCat = b.dataset.cat; beep(560, 0.05); renderGrid(); $("sPick").scrollTop = 0; }));
document.querySelectorAll(".thumb").forEach((b) => (b.onclick = () => { if (counting) return; beep(660, 0.06); openView(); }));   // 倒數中不開，免得時間到把正在看的那張換掉
$("bView").onclick = $("cvPhoto").onclick = () => { if (lastShot && !$("bView").classList.contains("hid")) { beep(660, 0.06); openView(); } };
$("bSave").onclick = savePhoto;
$("bVwClose").onclick = closeView;
$("ovView").onclick = (e) => { if (e.target === $("ovView")) closeView(); };
$("bNextPose").onclick = () => { beep(520, 0.06); if (game.mode === "stage") return swapStagePose(); nextPose(); renderPoseInfo(); };
$("bCam").onclick = () => { beep(660, 0.08); show("sCam"); };
$("bCamBack").onclick = () => show("sPose");
$("bFlip").onclick = () => { facing = facing === "user" ? "environment" : "user"; startCam(); };
$("bTimer").onclick = () => { timerTouched = true; setTimer(timerSec === 0 ? 3 : timerSec === 3 ? 5 : timerSec === 5 ? 10 : 0); };
$("bShot").onclick = shoot;
$("bAlbum").onclick = $("bAlbum2").onclick = () => $("fAlbum").click();
$("bSysCam").onclick = () => $("fCam").click();
$("fAlbum").onchange = $("fCam").onchange = onFile;
$("bRetry").onclick = () => show("sCam");
$("bScoreBack").onclick = () => show("sPose");
$("bNext").onclick = goNext;
$("bAgain").onclick = () => { beep(660, 0.08); if (game.mode === "party") startParty(game.n); else startStage(); };
$("bEndHome").onclick = () => { game = { mode: "free" }; show("sHome"); };
const sndIcon = () => ($("bSnd").textContent = muted ? "🔇" : "🔊");
$("bSnd").onclick = () => { muted = !muted; store.set("pp_mute", muted ? "1" : "0"); sndIcon(); beep(660, 0.08); };
sndIcon();
addEventListener("resize", () => { if (state === "sCam") drawGhost(); if (state === "sScore") drawMini(miniPose); });
document.addEventListener("visibilitychange", () => { if (state !== "sCam") return; if (document.hidden) stopCam(); else startCam(); });
if (qs.get("pose")) { setPose(qs.get("pose")); show("sPose"); }
requestAnimationFrame(tick);

// 測試用
window.__pp = {
  get state() { return state; }, get pose() { return pose.id; }, get result() { return lastResult; }, get best() { return best; }, get game() { return game; },
  setPose(id) { setPose(id); show("sPose"); }, show, core: C, draw: drawFigure, reset() { lastResult = null; }, style: STYLE, landmarker: getLandmarker, pick: pickPerson,
  get last() { const s = lastShot; return s ? { name: s.name, who: s.who, ready: !!s.blob, url: s.url, ok: s.res ? !!s.res.ok : null, score: s.res && s.res.ok ? s.res.score : null } : null; },
};
