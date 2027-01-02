// 姿勢模仿秀 — 核心（不碰畫面以外的東西，node 也能直接測）
// 角度規則：0 度＝往下、90 度＝往身體外側水平、180 度＝往上；負的或超過 180＝往身體內側彎。
// 每個姿勢的陣列是 [畫面左邊那一側, 畫面右邊那一側]。
// 三種姿勢：
//   一般（正面站著）：照手腳角度比。
//   crouch（正面蹲著）：腳的角度不比（膝蓋朝鏡頭時角度量不準），改比「屁股離腳多近」。
//   side（側面拍：側面站、趴、坐、跪）：寫的時候用「臉朝右」的角度（90＝往前、-90＝往後），
//     比對時左右手腳哪一隻在前都算對，被身體擋住的那一側不扣分。

export const NEUTRAL = { ua: [8, 8], fa: [5, 5], th: [3, 3], sh: [2, 2], lean: 0 };
export const CAT_LABEL = { stand: "站著", squat: "蹲著", floor: "地板" };

// 評分鬆緊（2027-01-02 阿葉要求調嚴）：差 full 度內滿分、差到 zero 度以上 0 分；exp 越大中段分數掉越多
// 舊值是 { full: 12, zero: 75, exp: 0.9 }，tools/pose-test/strict.mjs 用它算「改版前後差幾分」
export const RULE = { full: 10, zero: 60, exp: 1.1 };

const F = (id, name, lv, ua, fa, th = [4, 4], sh = [2, 2], x = {}) => ({ id, name, lv, cat: "stand", ua, fa, th, sh, ...x });
const Q = (id, name, lv, ua, fa, x = {}) => ({ id, name, lv, cat: "squat", crouch: true, ua, fa, th: [105, 105], sh: [-5, -5], tip: "屁股蹲低低", ...x });
const two = (v) => (Array.isArray(v[0]) ? v : [v, v]);
// 側面姿勢：arms、legs 寫 [上段, 下段]（兩邊一樣）或 [[上段, 下段], [上段, 下段]]
const S = (id, name, lv, cat, lean, arms, legs, tip) => {
  const a = two(arms), l = two(legs);
  return { id, name, lv, cat, side: true, lean, tip, ua: [-a[0][0], a[1][0]], fa: [-a[0][1], a[1][1]], th: [-l[0][0], l[1][0]], sh: [-l[0][1], l[1][1]] };
};
const LEG1 = { th: [0, 52], sh: [0, -48], tip: "抬起來的膝蓋要往旁邊開" };
const WIDE = { th: [36, 36], sh: [34, 34], tip: "腳也要打開喔" };

export const POSES = [
  // ---- 第一版的 14 個 ----
  F("tpose", "T 字站", 1, [90, 90], [90, 90]),
  F("handsup", "萬歲", 1, [165, 165], [172, 172]),
  F("star", "大字", 1, [125, 125], [125, 125], WIDE.th, WIDE.sh, { tip: WIDE.tip }),
  F("onehand", "我會！", 1, [170, 10], [176, 4]),
  F("goalpost", "舉重選手", 2, [92, 92], [178, 178], [14, 14], [8, 8]),
  F("scarecrow", "稻草人", 2, [90, 90], [2, 2]),
  F("hips", "叉腰", 2, [42, 42], [-58, -58], [10, 10], [6, 6]),
  F("airplane", "飛機", 2, [128, 52], [128, 52]),
  F("wave", "打招呼", 2, [95, 10], [172, 4]),
  F("robot", "機器人", 2, [90, 90], [178, 2]),
  F("teapot", "茶壺", 3, [42, 95], [-58, 150]),
  F("rainbow", "彩虹", 3, [196, 150], [202, 144], [4, 4], [2, 2], { lean: 18, tip: "身體往旁邊彎" }),
  F("heart", "頭上比愛心", 3, [150, 150], [222, 222]),
  F("tree", "大樹", 3, [90, 90], [90, 90], LEG1.th, LEG1.sh, { tip: LEG1.tip }),
  // ---- 正面站著（新增 20 個）----
  F("duck", "小鴨子", 1, [48, 48], [48, 48]),
  F("penguin", "企鵝", 1, [18, 18], [85, 85]),
  F("point", "指路", 1, [90, 8], [90, 5]),
  F("wings", "雞翅膀", 1, [90, 90], [-90, -90]),
  F("pat", "摸摸頭", 1, [8, 110], [5, 245], [4, 4], [2, 2], { tip: "手放在頭頂上，不要放後面" }),
  F("gorilla", "大猩猩", 1, [90, 90], [-90, -90], WIDE.th, WIDE.sh, { tip: WIDE.tip }),
  F("headhands", "手放頭頂", 2, [110, 110], [245, 245], [4, 4], [2, 2], { tip: "手放在頭頂上，不要放後面" }),
  F("hero", "超人", 2, [170, 42], [176, -58]),
  F("police", "交通警察", 2, [90, 90], [90, 178]),
  F("archer", "射箭", 2, [90, 90], [90, -90]),
  F("clock", "時鐘", 2, [175, 90], [178, 90]),
  F("dress", "一手叉腰一手指", 2, [90, 42], [90, -58]),
  F("boxer", "大力士", 2, [30, 30], [168, 168], [4, 4], [2, 2], { tip: "手肘夾著，拳頭舉到肩膀旁邊" }),
  F("butterfly", "蝴蝶", 2, [60, 60], [125, 125]),
  F("eagle", "老鷹", 2, [120, 120], [50, 50]),
  F("model", "模特兒", 2, [110, 42], [245, -58], [4, 4], [2, 2], { tip: "手放在頭頂上，不要放後面" }),
  F("stretch", "伸懶腰", 2, [170, 110], [176, 245], [4, 4], [2, 2], { tip: "手放在頭頂上，不要放後面" }),
  F("sidekick", "側踢", 3, [90, 90], [90, 90], [4, 52], [2, 52], { tip: "一隻腳往旁邊抬高" }),
  F("hipstree", "單腳叉腰", 3, [42, 42], [-58, -58], LEG1.th, LEG1.sh, { tip: LEG1.tip }),
  F("uptree", "單腳萬歲", 3, [165, 165], [172, 172], LEG1.th, LEG1.sh, { tip: LEG1.tip }),
  // ---- 正面蹲著（10 個）----
  Q("frog", "青蛙蹲", 1, [-4, -4], [-4, -4]),
  Q("sq_up", "蹲著萬歲", 1, [165, 165], [172, 172]),
  Q("sq_t", "蹲著 T 字", 1, [90, 90], [90, 90]),
  Q("sq_one", "蹲著舉手", 2, [170, 10], [176, 4]),
  Q("sq_hips", "蹲著叉腰", 2, [42, 42], [-58, -58]),
  Q("sq_head", "蹲著手放頭頂", 2, [110, 110], [245, 245], { tip: "蹲低低，手放頭頂上" }),
  Q("sq_lift", "蹲著舉重", 2, [92, 92], [178, 178]),
  Q("sq_wave", "蹲著打招呼", 2, [95, 10], [172, 4]),
  Q("sq_chick", "小雞蹲", 2, [90, 90], [-90, -90]),
  Q("sq_crab", "小螃蟹", 1, [60, 60], [125, 125]),
  // ---- 側面站著（7 個）----
  S("zombie", "殭屍", 1, "stand", 0, [88, 88], [2, 2], "身體轉向旁邊，側面對鏡頭"),
  S("ninja", "忍者", 1, "stand", 30, [-78, -78], [2, 2], "身體往前、手往後，側面對鏡頭"),
  S("elephant", "大象鼻子", 1, "stand", 80, [2, 2], [-5, 0], "彎腰手垂下來，側面對鏡頭"),
  S("toetouch", "摸腳尖", 3, "stand", 135, [-30, -5], [-4, 0], "身體轉向旁邊，側面對鏡頭"),
  S("lunge", "弓箭步", 2, "stand", 5, [178, 178], [[72, -5], [-38, -62]], "身體轉向旁邊，側面對鏡頭"),
  S("kick", "踢足球", 3, "stand", -5, [[60, 60], [-45, -45]], [[58, 58], [0, 0]], "身體轉向旁邊，側面對鏡頭"),
  S("swallow", "小燕子", 3, "stand", 85, [88, 88], [[3, 3], [-95, -95]], "身體轉向旁邊，側面對鏡頭"),
  // ---- 側面蹲著（1 個）----
  S("chair", "隱形椅子", 2, "squat", 28, [88, 88], [75, -12], "身體轉向旁邊，側面對鏡頭"),
  // ---- 地板：趴、躺、坐、跪（12 個，都從側面拍）----
  S("fly", "趴著飛", 1, "floor", 88, [88, 88], [-92, -92], "趴在地上，從側面拍"),
  S("log", "躺平平", 1, "floor", 90, [-88, -88], [-90, -90], "趴著或躺著，從側面拍"),
  S("dog", "小狗", 1, "floor", 74, [0, 0], [0, -90], "手和膝蓋在地上，從側面拍"),
  S("situp", "坐著萬歲", 1, "floor", 0, [178, 178], [88, 88], "坐在地上腳伸直，從側面拍"),
  S("kneelup", "跪著萬歲", 1, "floor", 0, [178, 178], [0, -90], "跪在地上，從側面拍"),
  S("splash", "趴著踢水", 2, "floor", 90, [88, 88], [-90, 150], "趴著、小腿翹起來，從側面拍"),
  S("pushup", "伏地挺身", 3, "floor", 72, [0, 0], [-62, -66], "手撐直、身體一直線，從側面拍"),
  S("seal", "海豹", 2, "floor", 48, [8, 8], [-90, -90], "趴著把上半身撐起來（手肘可以彎），從側面拍"),
  S("cave", "山洞", 2, "floor", 135, [52, 52], [-35, -35], "屁股翹高高，從側面拍"),
  S("legsup", "躺著抬腳", 2, "floor", 90, [-88, -88], [178, 178], "躺在地上，從側面拍"),
  S("sittoe", "坐著摸腳尖", 2, "floor", 35, [70, 75], [88, 88], "坐在地上，從側面拍"),
  S("knight", "單腳跪", 2, "floor", 0, [70, 95], [[88, 0], [0, -90]], "一隻腳跪著，從側面拍"),
];
export const poseById = (id) => POSES.find((p) => p.id === id) || POSES[0];

const LIMBS = ["ua", "fa", "th", "sh"];
const WEIGHT = { ua: 1.5, fa: 1.2, th: 1.2, sh: 0.8, lean: 0.6 };
export const LIMB_LABEL = { ua: "上手臂", fa: "前手臂", th: "大腿", sh: "小腿", lean: "身體", crouch: "蹲低" };
const D2R = Math.PI / 180;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function mirrorPose(p) {
  const o = { ...p, lean: -(p.lean || 0) };
  for (const k of LIMBS) o[k] = [p[k][1], p[k][0]];
  return o;
}
// 側面拍時分不出哪一隻手（腳）是左邊的：把兩隻對調也試一次
function swapPart(p, keys) { const o = { ...p }; for (const k of keys) o[k] = [-p[k][1], -p[k][0]]; return o; }
function candidates(p) {
  const list = [p, mirrorPose(p)];
  if (!p.side) return list;
  const out = [];
  for (const c of list) { const a = swapPart(c, ["ua", "fa"]); out.push(c, a, swapPart(c, ["th", "sh"]), swapPart(a, ["th", "sh"])); }
  return out;
}

// 人偶的身體比例（單位＝大約一個身高）
const B = { torso: 0.27, shW: 0.105, hipW: 0.062, ua: 0.15, fa: 0.14, th: 0.215, sh: 0.21, neck: 0.055, headR: 0.062 };

// 由姿勢算出各關節位置（y 往下為正，骨盆中心在原點）
export function poseJoints(p) {
  const lean = (p.lean || 0) * D2R, shW = p.side ? 0.014 : B.shW, hipW = p.side ? 0.012 : B.hipW;
  const up = { x: Math.sin(lean), y: -Math.cos(lean) }, rt = { x: Math.cos(lean), y: Math.sin(lean) };
  const pel = { x: 0, y: 0 };
  const chest = { x: up.x * B.torso, y: up.y * B.torso };
  const head = { x: chest.x + up.x * (B.neck + B.headR), y: chest.y + up.y * (B.neck + B.headR) };
  const J = { pel, chest, head, side: [] };
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? -1 : 1;
    const dir = (a) => ({ x: s * Math.sin(a * D2R), y: Math.cos(a * D2R) });
    const add = (o, d, l) => ({ x: o.x + d.x * l, y: o.y + d.y * l });
    const shoulder = { x: chest.x + rt.x * s * shW, y: chest.y + rt.y * s * shW };
    const hip = { x: s * hipW, y: 0 };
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
// 蹲多低：屁股到腳踝的高度 ÷ 身體長度。站著大約 1.6，大腿蹲到水平大約 1.0，蹲到底 0.3～0.6
const R_STAND = 1.45, R_LOW = 0.85;
export function measure(lm, w = 1, h = 1) {
  if (!lm || lm.length < 29) return null;
  const P = (i) => ({ x: lm[i].x * w, y: lm[i].y * h, v: lm[i].visibility ?? 1, inside: lm[i].x > -0.03 && lm[i].x < 1.03 && lm[i].y > -0.03 && lm[i].y < 1.03 });
  let sides = SIDE_IDX.map((ix) => { const o = {}; for (const k in ix) o[k] = P(ix[k]); return o; });
  if (sides[0].shoulder.x > sides[1].shoulder.x) sides = [sides[1], sides[0]]; // [畫面左, 畫面右]
  const one = (a) => a.v >= VIS && a.inside, ok = (a, b) => one(a) && one(b);
  if (!one(sides[0].shoulder) && !one(sides[1].shoulder)) return null;
  const ang = (a, b, s) => Math.atan2(s * (b.x - a.x), b.y - a.y) / D2R;
  const m = { ua: [], fa: [], th: [], sh: [], vis: { ua: [], fa: [], th: [], sh: [] }, sides };
  sides.forEach((S, i) => {
    const s = i === 0 ? -1 : 1;
    m.ua[i] = ang(S.shoulder, S.elbow, s); m.vis.ua[i] = ok(S.shoulder, S.elbow);
    m.fa[i] = ang(S.elbow, S.wrist, s);    m.vis.fa[i] = ok(S.elbow, S.wrist);
    m.th[i] = ang(S.hip, S.knee, s);       m.vis.th[i] = ok(S.hip, S.knee);
    m.sh[i] = ang(S.knee, S.ankle, s);     m.vis.sh[i] = ok(S.knee, S.ankle);
  });
  // 身體的軸：兩邊肩膀、屁股都看得到就取中間；側面拍只看得到一邊時用那一邊
  const mid = (k) => (ok(sides[0][k], sides[1][k]) ? { x: (sides[0][k].x + sides[1][k].x) / 2, y: (sides[0][k].y + sides[1][k].y) / 2 } : null);
  let sm = mid("shoulder"), hm = mid("hip");
  if (!sm || !hm) { const S = sides.find((q) => ok(q.shoulder, q.hip)); sm = S ? S.shoulder : null; hm = S ? S.hip : null; }
  m.leanVis = !!sm;
  m.lean = sm ? Math.atan2(sm.x - hm.x, hm.y - sm.y) / D2R : 0;
  const ank = sides.map((q) => q.ankle).filter(one), tl = sm ? Math.hypot(sm.x - hm.x, sm.y - hm.y) : 0;
  m.crouchVis = tl > 0 && ank.length > 0;
  m.ratio = m.crouchVis ? (Math.max(...ank.map((a) => a.y)) - hm.y) / tl : 0;
  m.crouch = m.crouchVis ? clamp01((R_STAND - m.ratio) / (R_STAND - R_LOW)) : 0;
  m.visCount = LIMBS.reduce((n, k) => n + m.vis[k].filter(Boolean).length, 0);
  return m;
}

export function angDiff(a, b) { let d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
const curve = (d, full, zero) => (d <= full ? 1 : d >= zero ? 0 : 0.5 * (1 + Math.cos(Math.PI * (d - full) / (zero - full))));
// 差 full 度內算滿分，差到 zero 度以上算 0，中間平滑遞減
export function limbScore(d) { return curve(d, RULE.full, RULE.zero); }

// 這個姿勢「跟站著不動差多少」：差越多的肢體越是重點，權重越高（這條曲線固定，不跟著評分鬆緊變）
const PARENT = { fa: "ua", sh: "th" };
const far = (p, k, i) => 1 - curve(angDiff(p[k][i], NEUTRAL[k][i]), 12, 75);
function distinct(p, k, i) { // 前手臂跟著上手臂、小腿跟著大腿一起算重點（手舉起來了，手肘彎不彎就很重要）
  return PARENT[k] ? Math.max(far(p, k, i), far(p, PARENT[k], i)) : far(p, k, i);
}
function rawScore(m, p) {
  let sum = 0, tot = 0, keyAll = 0, keySeen = 0; const parts = [], key = [], all = [];
  const sc = p.side ? (d) => curve(d, 12, 75) : limbScore;   // 側面拍的手腳會互相擋住、量得比較不準，維持原本的寬鬆度
  const cs = p.crouch ? clamp01((m.crouch - 0.3) / 0.6) : 1;   // 蹲的姿勢：蹲多低的分數（屁股要比膝蓋低才滿分）
  for (const k of LIMBS) for (let i = 0; i < 2; i++) {
    const seen = m.vis[k][i], leg = k === "th" || k === "sh";
    if (p.crouch && leg) { parts.push({ limb: k, side: i, s: cs, seen, key: false, skip: true, a: m[k][i], t: p[k][i] }); continue; } // 腳只拿來上色
    const dz = distinct(p, k, i), isKey = dz > 0.2;
    const s = seen ? sc(angDiff(m[k][i], p[k][i])) : 0;
    const part = { limb: k, side: i, s, seen, key: isKey, a: m[k][i], t: p[k][i] }; // side＝照片上的左(0)右(1)
    parts.push(part);
    if (!seen && p.side && m.vis[k][1 - i]) { part.skip = true; continue; }   // 側面拍：被身體擋住的那一隻不算
    if (isKey) { keyAll++; if (seen) keySeen++; }
    if (!seen && !isKey && leg) continue; // 姿勢不看腳、腳又沒拍到（客廳退不夠遠）→ 不扣分
    const wt = WEIGHT[k] * (1 + 1.2 * dz);
    sum += s * wt; tot += wt;
    if (isKey) key.push(s); else if (seen) all.push(s);
  }
  // 身體的方向：側面的姿勢（趴平、彎腰）和蹲的姿勢（不能用趴的混過去）一律算重點
  const wide = !!(p.side || p.crouch), leanKey = wide || Math.abs(p.lean || 0) > 8;
  // 正面站著的姿勢只歪一點點，所以放大來比；側面和蹲的本來就差很多，不用放大那麼多
  const ls = m.leanVis ? sc(angDiff(m.lean, p.lean || 0) * (wide ? 1.5 : leanKey ? 3.5 : 2.2)) : 0;
  const lw = WEIGHT.lean * (leanKey ? 3 : 0.6);
  if (m.leanVis || leanKey) { sum += ls * lw; tot += lw; }
  parts.push({ limb: "lean", side: -1, s: ls, seen: m.leanVis, key: leanKey, a: m.lean, t: p.lean || 0 });
  if (leanKey) key.push(ls);
  if (p.crouch) parts.push({ limb: "crouch", side: -1, s: cs, seen: m.crouchVis, key: true, a: m.crouch, t: 1 });
  // 正面站著、兩腳直直往下的姿勢：人卻蹲下去了 → 打折（腳打開或抬腳的姿勢屁股本來就比較低，不算）
  let up = 1;
  if (!wide && m.crouchVis && Math.max(...p.th.map(Math.abs), ...p.sh.map(Math.abs)) < 20) {
    up = 1 - clamp01((m.crouch - 0.35) / 0.5);
    parts.push({ limb: "crouch", side: -1, s: up, seen: true, key: false, a: m.crouch, t: 0 });
  }
  key.sort((x, y) => x - y);
  const worst = key.length ? (key[0] + (key[1] ?? key[0])) / 2 : 1; // 重點肢體裡最差的兩段
  all.sort((x, y) => x - y);
  const extra = all.length ? (all[0] + (all[1] ?? all[0])) / 2 : 1;  // 不是重點的部位卻做了別的事（要 T 字卻抬腳）
  return { raw: tot ? sum / tot : 0, parts, worst, extra, keyAll, keySeen, cs, up };
}
// 把「完全照姿勢擺」的量測值做出來（給站著不動的基準分、也給測試用）
export function idealMeasure(p) {
  const all = [true, true];
  return { ua: p.ua.slice(), fa: p.fa.slice(), th: p.th.slice(), sh: p.sh.slice(), lean: p.lean || 0, leanVis: true,
    crouch: p.crouch ? 1 : 0, crouchVis: true, vis: { ua: all, fa: all, th: all, sh: all }, visCount: 8 };
}

// 回傳 0～100 分。站著不動＝0 分（扣掉「什麼都沒做也會對到」的部分），左右相反也算對。
export function scorePose(m, pose) {
  if (!m) return { ok: false, reason: "noperson", score: 0 };
  const cands = candidates(pose), still = idealMeasure(NEUTRAL);
  // 基準分：站著不動也會對到的部分要扣掉。只看「有沒有蹲」的姿勢（青蛙蹲）沒有別的重點，就不扣
  const ref = rawScore(still, pose), hasKey = ref.keyAll > 0 || Math.abs(pose.lean || 0) > 8;
  const base = hasKey ? Math.min(0.9, Math.max(...cands.map((c) => rawScore(still, c).raw))) : 0;
  let best = null, bestV = -1, bestI = 0;
  cands.forEach((c, i) => {
    const r = rawScore(m, c);
    // 重點肢體有一兩段完全沒做到（例如大樹沒抬腳）整體再打折；蹲的姿勢沒蹲下去最多只剩一成
    const v = Math.max(0, (r.raw - base) / (1 - base)) * (0.6 + 0.4 * r.worst) * (0.85 + 0.15 * r.extra) * (pose.crouch ? 0.1 + 0.9 * r.cs : 1) * (0.4 + 0.6 * r.up);
    if (v > bestV + 1e-9 || (best && Math.abs(v - bestV) <= 1e-9 && r.keySeen > best.keySeen)) { best = r; bestV = v; bestI = i; }
  });
  // 這個姿勢的重點部位（舉起來的手、打開的腳）大半沒拍到 → 請重拍，不硬給分
  if (m.visCount < 3 || best.keySeen < Math.ceil(best.keyAll * 0.6) || (pose.crouch && !m.crouchVis) || (pose.side && !m.leanVis))
    return { ok: false, reason: "partial", score: 0 };
  const score = Math.round(100 * Math.pow(bestV, RULE.exp));
  const res = { ok: true, score, stars: starsOf(score), mirrored: pose.side ? bestI >= 4 : bestI === 1, parts: best.parts, raw: best.raw, base, side: !!pose.side, cat: pose.cat };
  res.hint = hintFor(res);
  return res;
}
// 給小孩聽得懂的一句提示：找重點部位裡最差的一段，說「往哪邊改」
// 角度規則同上：0 往下、90 往外、180 往上。side 是照片上的左右，小孩不用分，所以只說「手／腳」
export function hintFor(res) {
  const cr = res.parts.find((p) => p.limb === "crouch");
  if (cr && cr.s < 0.8) return cr.t ? "再蹲低一點" : "腳要站直喔";
  const ln = res.parts.find((p) => p.limb === "lean");   // 側面的姿勢：身體方向差很多（該趴的站著）先講這個
  if (res.side && ln && ln.seen && ln.s < 0.5) return res.cat === "floor" ? "到地上擺擺看，身體要跟洞洞同一個方向" : "身體的方向再跟洞洞一樣一點";
  const use = res.parts.filter((p) => !p.skip && p.limb !== "crouch");
  const badParts = use.filter((p) => p.seen && p.s < 0.8).sort((x, y) => (x.s - (x.key ? 0.3 : 0)) - (y.s - (y.key ? 0.3 : 0)));
  let c = badParts[0];
  if (c && PARENT[c.limb]) c = badParts.find((p) => p.limb === PARENT[c.limb] && p.side === c.side) || c; // 上手臂也歪就先講上手臂
  if (!c) return use.some((p) => !p.seen && p.limb !== "lean") && !res.side ? "下次全身都拍進去，分數會更準" : "";
  if (c.limb === "lean") return res.side ? "身體的方向再跟洞洞一樣一點" : Math.abs(c.t) > 8 ? "身體再往旁邊彎一點" : "身體站直一點";
  const R = Math.PI / 180, up = -Math.cos(c.t * R) + Math.cos(c.a * R), out = Math.sin(c.t * R) - Math.sin(c.a * R);
  const arm = c.limb === "ua" || c.limb === "fa", who = c.limb === "ua" ? "手" : c.limb === "fa" ? "手掌" : c.limb === "th" ? "腳" : "腳掌";
  if (Math.abs(up) >= Math.abs(out) || Math.abs(up) > 0.3) return up > 0 ? `${who}再${arm ? "舉" : "抬"}高一點` : `${who}再放低一點`;
  if (res.side) return `${who}的方向再跟洞洞一樣一點`;   // 側面拍分不出「往外、往裡」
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
  const J = poseJoints(pp), lm = [], used = [];
  for (let i = 0; i < 33; i++) lm.push({ x: cx, y: cy, z: 0, visibility: 0 });
  const put = (i, q) => { lm[i] = { x: cx + (flip ? -1 : 1) * q.x * scale * h / w, y: cy + q.y * scale, z: 0, visibility: 0.99 }; used.push(i); };
  J.side.forEach((S, i) => { const ix = SIDE_IDX[i]; for (const k in ix) put(ix[k], S[k]); });
  put(0, J.head);
  // 躺平的人比較寬：超出畫面就整個縮小、移回中間
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const i of used) { x0 = Math.min(x0, lm[i].x); x1 = Math.max(x1, lm[i].x); y0 = Math.min(y0, lm[i].y); y1 = Math.max(y1, lm[i].y); }
  if (x0 < 0.03 || x1 > 0.97 || y0 < 0.03 || y1 > 0.97) {
    const k = Math.min(1, 0.9 / (x1 - x0), 0.9 / (y1 - y0)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    for (const i of used) { lm[i].x = 0.5 + (lm[i].x - mx) * k; lm[i].y = 0.5 + (lm[i].y - my) * k; }
  }
  return lm;
}
