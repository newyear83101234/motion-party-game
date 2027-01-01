// 姿勢模仿秀 — 核心（不碰畫面以外的東西，node 也能直接測）
// 角度規則：0 度＝往下、90 度＝往身體外側水平、180 度＝往上；負的或超過 180＝往身體內側彎。
// 每個姿勢的陣列是 [畫面左邊那一側, 畫面右邊那一側]。

export const NEUTRAL = { ua: [8, 8], fa: [5, 5], th: [3, 3], sh: [2, 2], lean: 0 };

export const POSES = [
  { id: "tpose",     name: "T 字站",     lv: 1, ua: [90, 90],   fa: [90, 90],   th: [4, 4],   sh: [2, 2] },
  { id: "handsup",   name: "萬歲",       lv: 1, ua: [165, 165], fa: [172, 172], th: [4, 4],   sh: [2, 2] },
  { id: "star",      name: "大字",       lv: 1, ua: [125, 125], fa: [125, 125], th: [36, 36], sh: [34, 34], tip: "腳也要打開喔" },
  { id: "onehand",   name: "我會！",     lv: 1, ua: [170, 10],  fa: [176, 4],   th: [4, 4],   sh: [2, 2] },
  { id: "goalpost",  name: "舉重選手",   lv: 2, ua: [92, 92],   fa: [178, 178], th: [14, 14], sh: [8, 8] },
  { id: "scarecrow", name: "稻草人",     lv: 2, ua: [90, 90],   fa: [2, 2],     th: [4, 4],   sh: [2, 2] },
  { id: "hips",      name: "叉腰",       lv: 2, ua: [42, 42],   fa: [-58, -58], th: [10, 10], sh: [6, 6] },
  { id: "airplane",  name: "飛機",       lv: 2, ua: [128, 52],  fa: [128, 52],  th: [4, 4],   sh: [2, 2] },
  { id: "wave",      name: "打招呼",     lv: 2, ua: [95, 10],   fa: [172, 4],   th: [4, 4],   sh: [2, 2] },
  { id: "robot",     name: "機器人",     lv: 2, ua: [90, 90],   fa: [178, 2],   th: [4, 4],   sh: [2, 2] },
  { id: "teapot",    name: "茶壺",       lv: 3, ua: [42, 95],   fa: [-58, 150], th: [4, 4],   sh: [2, 2] },
  { id: "rainbow",   name: "彩虹",       lv: 3, ua: [196, 150], fa: [202, 144], th: [4, 4],   sh: [2, 2], lean: 18, tip: "身體往旁邊彎" },
  { id: "heart",     name: "頭上比愛心", lv: 3, ua: [150, 150], fa: [222, 222], th: [4, 4],   sh: [2, 2] },
  { id: "tree",      name: "大樹",       lv: 3, ua: [90, 90],   fa: [90, 90],   th: [0, 52],  sh: [0, -48], tip: "抬起來的膝蓋要往旁邊開" },
];
export const poseById = (id) => POSES.find((p) => p.id === id) || POSES[0];

const LIMBS = ["ua", "fa", "th", "sh"];
const WEIGHT = { ua: 1.5, fa: 1.2, th: 1.2, sh: 0.8, lean: 0.6 };
export const LIMB_LABEL = { ua: "上手臂", fa: "前手臂", th: "大腿", sh: "小腿", lean: "身體" };
const D2R = Math.PI / 180;

export function mirrorPose(p) {
  const o = { ...p, lean: -(p.lean || 0) };
  for (const k of LIMBS) o[k] = [p[k][1], p[k][0]];
  return o;
}

// 人偶的身體比例（單位＝大約一個身高）
const B = { torso: 0.27, shW: 0.105, hipW: 0.062, ua: 0.15, fa: 0.14, th: 0.215, sh: 0.21, neck: 0.055, headR: 0.062 };

// 由姿勢算出各關節位置（y 往下為正，骨盆中心在原點）
export function poseJoints(p) {
  const lean = (p.lean || 0) * D2R;
  const up = { x: Math.sin(lean), y: -Math.cos(lean) }, rt = { x: Math.cos(lean), y: Math.sin(lean) };
  const pel = { x: 0, y: 0 };
  const chest = { x: up.x * B.torso, y: up.y * B.torso };
  const head = { x: chest.x + up.x * (B.neck + B.headR), y: chest.y + up.y * (B.neck + B.headR) };
  const J = { pel, chest, head, side: [] };
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1;
    const dir = (a) => ({ x: s * Math.sin(a * D2R), y: Math.cos(a * D2R) });
    const add = (o, d, l) => ({ x: o.x + d.x * l, y: o.y + d.y * l });
    const shoulder = { x: chest.x + rt.x * s * B.shW, y: chest.y + rt.y * s * B.shW };
    const hip = { x: s * B.hipW, y: 0 };
    const elbow = add(shoulder, dir(p.ua[i]), B.ua), wrist = add(elbow, dir(p.fa[i]), B.fa);
    const knee = add(hip, dir(p.th[i]), B.th), ankle = add(knee, dir(p.sh[i]), B.sh);
    J.side.push({ shoulder, elbow, wrist, hip, knee, ankle });
  }
  return J;
}
export function poseBounds(p) {
  const J = poseJoints(p), pts = [J.head, J.chest, J.pel];
  for (const s of J.side) pts.push(s.shoulder, s.elbow, s.wrist, s.hip, s.knee, s.ankle);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  const m = 0.06;
  return { x0: x0 - m, x1: x1 + m, y0: Math.min(y0, J.head.y - B.headR) - m * 0.5, y1: y1 + m };
}

// ---- 從照片的關節點量出各段肢體的角度 ----
// lm：MediaPipe 的 33 個點（x、y 是 0～1 的比例），w、h：照片寬高（一定要給，不然直式照片角度會歪）
const SIDE_IDX = [
  { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
];
const VIS = 0.5;
export function measure(lm, w = 1, h = 1) {
  if (!lm || lm.length < 29) return null;
  const P = (i) => ({ x: lm[i].x * w, y: lm[i].y * h, v: lm[i].visibility ?? 1, inside: lm[i].x > -0.03 && lm[i].x < 1.03 && lm[i].y > -0.03 && lm[i].y < 1.03 });
  let sides = SIDE_IDX.map((ix) => { const o = {}; for (const k in ix) o[k] = P(ix[k]); return o; });
  if (sides[0].shoulder.x > sides[1].shoulder.x) sides = [sides[1], sides[0]]; // [畫面左, 畫面右]
  const ok = (a, b) => a.v >= VIS && b.v >= VIS && a.inside && b.inside;
  if (!ok(sides[0].shoulder, sides[1].shoulder)) return null;
  const ang = (a, b, s) => Math.atan2(s * (b.x - a.x), b.y - a.y) / D2R;
  const m = { ua: [], fa: [], th: [], sh: [], vis: { ua: [], fa: [], th: [], sh: [] }, sides };
  sides.forEach((S, i) => {
    const s = i === 0 ? -1 : 1;
    m.ua[i] = ang(S.shoulder, S.elbow, s); m.vis.ua[i] = ok(S.shoulder, S.elbow);
    m.fa[i] = ang(S.elbow, S.wrist, s);    m.vis.fa[i] = ok(S.elbow, S.wrist);
    m.th[i] = ang(S.hip, S.knee, s);       m.vis.th[i] = ok(S.hip, S.knee);
    m.sh[i] = ang(S.knee, S.ankle, s);     m.vis.sh[i] = ok(S.knee, S.ankle);
  });
  const hipsOk = ok(sides[0].hip, sides[1].hip);
  const sm = { x: (sides[0].shoulder.x + sides[1].shoulder.x) / 2, y: (sides[0].shoulder.y + sides[1].shoulder.y) / 2 };
  const hm = { x: (sides[0].hip.x + sides[1].hip.x) / 2, y: (sides[0].hip.y + sides[1].hip.y) / 2 };
  m.lean = hipsOk ? Math.atan2(sm.x - hm.x, hm.y - sm.y) / D2R : 0;
  m.leanVis = hipsOk;
  m.visCount = LIMBS.reduce((n, k) => n + m.vis[k].filter(Boolean).length, 0);
  return m;
}

export function angDiff(a, b) { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
// 差 12 度內算滿分，差到 75 度以上算 0，中間平滑遞減
export function limbScore(d) { if (d <= 12) return 1; if (d >= 75) return 0; return 0.5 * (1 + Math.cos(Math.PI * (d - 12) / 63)); }

// 這個姿勢「跟站著不動差多少」：差越多的肢體越是重點，權重越高
const PARENT = { fa: "ua", sh: "th" };
function distinct(p, k, i) { // 前手臂跟著上手臂、小腿跟著大腿一起算重點（手舉起來了，手肘彎不彎就很重要）
  const d = 1 - limbScore(angDiff(p[k][i], NEUTRAL[k][i]));
  return PARENT[k] ? Math.max(d, 1 - limbScore(angDiff(p[PARENT[k]][i], NEUTRAL[PARENT[k]][i]))) : d;
}
function rawScore(m, p) {
  let sum = 0, tot = 0, keyAll = 0, keySeen = 0; const parts = [], key = [], all = [];
  for (const k of LIMBS) for (let i = 0; i < 2; i++) {
    const seen = m.vis[k][i], dz = distinct(p, k, i), isKey = dz > 0.2;
    const s = seen ? limbScore(angDiff(m[k][i], p[k][i])) : 0;
    parts.push({ limb: k, side: i, s, seen, key: isKey, a: m[k][i], t: p[k][i] }); // side＝照片上的左(0)右(1)
    if (isKey) { keyAll++; if (seen) keySeen++; }
    if (!seen && !isKey && (k === "th" || k === "sh")) continue; // 姿勢不看腳、腳又沒拍到（客廳退不夠遠）→ 不扣分
    const wt = WEIGHT[k] * (1 + 1.2 * dz);
    sum += s * wt; tot += wt;
    if (isKey) key.push(s); else if (seen) all.push(s);
  }
  const leanKey = Math.abs(p.lean || 0) > 8;
  const ls = m.leanVis ? limbScore(angDiff(m.lean, p.lean || 0) * (leanKey ? 3.5 : 2.2)) : 0; // 身體歪比較敏感
  const lw = WEIGHT.lean * (leanKey ? 3 : 0.6);
  if (m.leanVis || leanKey) { sum += ls * lw; tot += lw; }
  parts.push({ limb: "lean", side: -1, s: ls, seen: m.leanVis, key: leanKey, a: m.lean, t: p.lean || 0 });
  if (leanKey) key.push(ls);
  key.sort((x, y) => x - y);
  const worst = key.length ? (key[0] + (key[1] ?? key[0])) / 2 : 1; // 重點肢體裡最差的兩段
  all.sort((x, y) => x - y);
  const extra = all.length ? (all[0] + (all[1] ?? all[0])) / 2 : 1;  // 不是重點的部位卻做了別的事（要 T 字卻抬腳）
  return { raw: sum / tot, parts, worst, extra, keyAll, keySeen };
}
// 把「完全照姿勢擺」的量測值做出來（給站著不動的基準分、也給測試用）
export function idealMeasure(p) {
  const all = [true, true];
  return { ua: p.ua.slice(), fa: p.fa.slice(), th: p.th.slice(), sh: p.sh.slice(), lean: p.lean || 0, leanVis: true,
    vis: { ua: all, fa: all, th: all, sh: all }, visCount: 8 };
}

// 回傳 0～100 分。站著不動＝0 分（扣掉「什麼都沒做也會對到」的部分），左右相反也算對。
export function scorePose(m, pose) {
  if (!m) return { ok: false, reason: "noperson", score: 0 };
  const a = rawScore(m, pose), b = rawScore(m, mirrorPose(pose));
  const best = b.raw > a.raw ? b : a;
  // 這個姿勢的重點部位（舉起來的手、打開的腳）大半沒拍到 → 請重拍，不硬給分
  if (m.visCount < 3 || best.keySeen < Math.ceil(best.keyAll * 0.6)) return { ok: false, reason: "partial", score: 0 };
  const base = Math.min(0.9, rawScore(idealMeasure(NEUTRAL), pose).raw);
  // 重點肢體有一兩段完全沒做到（例如紅鶴沒抬腳），整體再打折
  const v = Math.max(0, (best.raw - base) / (1 - base)) * (0.6 + 0.4 * best.worst) * (0.85 + 0.15 * best.extra);
  const score = Math.round(100 * Math.pow(v, 0.9));
  const res = { ok: true, score, stars: starsOf(score), mirrored: best === b, parts: best.parts, raw: best.raw, base };
  res.hint = hintFor(res);
  return res;
}
// 給小孩聽得懂的一句提示：找重點部位裡最差的一段，說「往哪邊改」
// 角度規則同上：0 往下、90 往外、180 往上。side 是照片上的左右，小孩不用分，所以只說「手／腳」
export function hintFor(res) {
  const badParts = res.parts.filter((p) => p.seen && p.s < 0.8).sort((x, y) => (x.s - (x.key ? 0.3 : 0)) - (y.s - (y.key ? 0.3 : 0)));
  let c = badParts[0];
  if (c && PARENT[c.limb]) c = badParts.find((p) => p.limb === PARENT[c.limb] && p.side === c.side) || c; // 上手臂也歪就先講上手臂
  if (!c) return res.parts.some((p) => !p.seen && p.limb !== "lean") ? "下次全身都拍進去，分數會更準" : "";
  if (c.limb === "lean") return Math.abs(c.t) > 8 ? "身體再往旁邊彎一點" : "身體站直一點";
  const R = Math.PI / 180, up = -Math.cos(c.t * R) + Math.cos(c.a * R), out = Math.sin(c.t * R) - Math.sin(c.a * R);
  const arm = c.limb === "ua" || c.limb === "fa", who = c.limb === "ua" ? "手" : c.limb === "fa" ? "手掌" : c.limb === "th" ? "腳" : "腳掌";
  if (Math.abs(up) >= Math.abs(out) || Math.abs(up) > 0.3) return up > 0 ? `${who}再${arm ? "舉" : "抬"}高一點` : `${who}再放低一點`;
  return out > 0 ? `${who}再往外打開一點` : `${who}再往裡面收一點`;
}
export function starsOf(score) { return score >= 85 ? 3 : score >= 65 ? 2 : score >= 40 ? 1 : 0; }
export function praise(score) {
  if (score >= 95) return "一模一樣！";
  if (score >= 85) return "超像的！";
  if (score >= 65) return "很不錯！";
  if (score >= 40) return "有點像了";
  return "還不太像，再試一次！";
}

// ---- 把姿勢做成假的 33 點（測試用：可加偏差、縮放、位移、左右相反）----
export function fakeLandmarks(p, { scale = 0.6, cx = 0.5, cy = 0.55, w = 720, h = 1280, jitter = 0, flip = false } = {}) {
  const pp = { ...p }; for (const k of LIMBS) pp[k] = p[k].map((a) => a + jitter);
  const J = poseJoints(pp), lm = [];
  for (let i = 0; i < 33; i++) lm.push({ x: cx, y: cy, z: 0, visibility: 0 });
  const put = (i, q) => { lm[i] = { x: cx + (flip ? -1 : 1) * q.x * scale * h / w, y: cy + q.y * scale, z: 0, visibility: 0.99 }; };
  J.side.forEach((S, i) => { const ix = SIDE_IDX[i]; for (const k in ix) put(ix[k], S[k]); });
  put(0, J.head);
  return lm;
}
