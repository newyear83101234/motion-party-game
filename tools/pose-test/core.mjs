// 姿勢模仿秀：評分核心測試（不用瀏覽器）。用法：node tools/pose-test/core.mjs
import * as C from "../../js/posephoto-core.js";
const W = 720, H = 1280; let bad = 0; const out = [];
const check = (name, ok, info = "") => { if (!ok) bad++; out.push((ok ? "✅ " : "❌ ") + name + (info ? "  " + info : "")); };
const sc = (actual, target, o = {}) => C.scorePose(C.measure(C.fakeLandmarks(actual, { w: W, h: H, ...o }), W, H), target);

const ids = new Set(C.POSES.map((p) => p.id)), names = new Set(C.POSES.map((p) => p.name));
const cnt = (f) => C.POSES.filter(f).length;
check("姿勢代號、名稱都不重複", ids.size === C.POSES.length && names.size === C.POSES.length, C.POSES.length + " 個");
check("一共 64 個（舊 14＋新 50），站、蹲、地板都有", C.POSES.length === 64 && cnt((p) => p.cat === "stand") >= 20 && cnt((p) => p.cat === "squat") >= 9 && cnt((p) => p.cat === "floor") >= 10,
  `站 ${cnt((p) => p.cat === "stand")}／蹲 ${cnt((p) => p.cat === "squat")}／地板 ${cnt((p) => p.cat === "floor")}`);
check("每個難度、每一類都抽得到題目", [1, 2, 3].every((lv) => cnt((p) => p.lv === lv) >= 5) && cnt((p) => p.lv === 1 && p.cat === "squat") >= 2 && cnt((p) => p.lv === 2 && p.cat === "floor") >= 2 && cnt((p) => p.lv === 1 && p.cat === "stand" && !p.side && !p.crouch) >= 4);

// 已知分不出來、接受的組合：正面「蹲」的姿勢只看屁股離腳多近，坐在地上或跪著也會被當成蹲
const SIT = new Set(["situp", "sittoe", "kneelup", "knight"]);
for (const p of C.POSES) {
  const kind = p.crouch ? "蹲" : p.side ? "側" : "正";
  const self = sc(p, p).score, j10 = sc(p, p, { jitter: 10 }).score, j30 = sc(p, p, { jitter: 30 }).score, flip = sc(p, p, { flip: true }).score;
  const still = sc(C.NEUTRAL, p).score, small = sc(p, p, { scale: 0.25, cx: 0.3, cy: 0.5 }).score, wide = C.scorePose(C.measure(C.fakeLandmarks(p, { w: 1280, h: 720, scale: 0.8, cy: 0.58 }), 1280, 720), p).score;
  check(`[${kind}] ${p.name}：擺對 100、偏 10 度仍 ≥${p.side ? 85 : 90}、偏 30 度掉到 ${p.side ? 80 : 60} 以下`, self === 100 && j10 >= (p.side ? 85 : 90) && j30 < (p.id === "frog" || p.side ? 80 : 60) && j30 < j10, `${self}/${j10}/${j30}`);
  check(`[${kind}] ${p.name}：左右相反也算對、人小或橫式照片不影響`, flip === 100 && small === 100 && wide === 100, `${flip}/${small}/${wide}`);
  check(`[${kind}] ${p.name}：站著不動${p.crouch ? "最多 10 分" : " 0 分"}`, p.crouch ? still <= 10 : still === 0, "" + still);
  const others = C.POSES.filter((q) => q.id !== p.id && !(p.crouch && SIT.has(q.id))).map((q) => [q.name, sc(q, p).score]).sort((a, b) => b[1] - a[1]);
  check(`[${kind}] ${p.name}：擺成別的姿勢最高不到 3 顆星`, others[0][1] < 85, `最像的是 ${others[0][0]} ${others[0][1]}`);
}
check("沒拍到人 → 不給分", C.scorePose(null, C.POSES[0]).ok === false);
{ // 沒拍到腳
  const T = C.poseById("tpose"), lm = C.fakeLandmarks(T, { w: W, h: H }); for (const i of [25, 26, 27, 28]) lm[i].visibility = 0.1;
  const r = C.scorePose(C.measure(lm, W, H), T);
  check("T 字站（不看腳）腳沒拍到 → 照樣給分不扣", r.ok && r.score >= 95, JSON.stringify({ ok: r.ok, score: r.score }));
  const S = C.poseById("star"), lm2 = C.fakeLandmarks(S, { w: W, h: H }); for (const i of [25, 26, 27, 28]) lm2[i].visibility = 0.1;
  const r2 = C.scorePose(C.measure(lm2, W, H), S);
  check("大字（要看腳）腳沒拍到 → 要求重拍", r2.ok === false && r2.reason === "partial", JSON.stringify({ ok: r2.ok, reason: r2.reason }));
  const lm3 = C.fakeLandmarks(T, { w: W, h: H }); for (const i of [13, 14, 15, 16]) lm3[i].visibility = 0.1;
  check("T 字站手沒拍到 → 要求重拍", C.scorePose(C.measure(lm3, W, H), T).ok === false);
}
{ // 左右相反時，每一段的分數要對到照片上同一側（里維抓到的錯）
  const P = C.poseById("onehand"), lm = C.fakeLandmarks(P, { w: W, h: H, flip: true });
  const r = C.scorePose(C.measure(lm, W, H), P);
  check("左右相反：判定為相反、每段都滿分", r.mirrored === true && r.parts.every((p) => p.s > 0.99));
  const A = { ...P, ua: [P.ua[0], 90], fa: [P.fa[0], 90] };           // 照片右邊那隻手故意擺錯
  const r2 = C.scorePose(C.measure(C.fakeLandmarks(A, { w: W, h: H }), W, H), P);
  const g = (l, s) => r2.parts.find((p) => p.limb === l && p.side === s).s;
  check("擺錯的那一側標低分、擺對的那一側標高分", g("ua", 1) < 0.2 && g("ua", 0) > 0.9, g("ua", 0).toFixed(2) + "/" + g("ua", 1).toFixed(2));
}
{ // 提示要說方向
  const T = C.poseById("handsup"), low = { ...T, ua: [110, 110], fa: [110, 110] };
  const h1 = C.scorePose(C.measure(C.fakeLandmarks(low, { w: W, h: H }), W, H), T).hint;
  check("手舉不夠高 → 提示舉高", /舉高/.test(h1), h1);
  const S = C.poseById("star"), closed = { ...S, th: [5, 5], sh: [3, 3] };
  const h2 = C.scorePose(C.measure(C.fakeLandmarks(closed, { w: W, h: H }), W, H), S).hint;
  check("腳沒打開 → 提示打開", /腳.*打開/.test(h2), h2);
  const Rb = C.poseById("rainbow"), straight = { ...Rb, lean: 0 };
  const h3 = C.scorePose(C.measure(C.fakeLandmarks(straight, { w: W, h: H }), W, H), Rb);
  check("彩虹沒側彎 → 掉分", h3.score < 85, h3.score + " " + h3.hint);
  check("擺對 → 沒有提示", C.scorePose(C.measure(C.fakeLandmarks(T, { w: W, h: H }), W, H), T).hint === "");
}
check("星星門檻", C.starsOf(100) === 3 && C.starsOf(85) === 3 && C.starsOf(84) === 2 && C.starsOf(65) === 2 && C.starsOf(64) === 1 && C.starsOf(39) === 0);

// ===== 蹲的姿勢：看屁股離腳多近 =====
{
  const T = C.poseById("tpose"), QT = C.poseById("sq_t");
  const mS = C.measure(C.fakeLandmarks(T, { w: W, h: H }), W, H), mQ = C.measure(C.fakeLandmarks(QT, { w: W, h: H }), W, H);
  check("站著的人量出來是「沒蹲」、蹲著的人是「蹲到底」", mS.crouch === 0 && mQ.crouch === 1, `站 ${mS.ratio.toFixed(2)}→${mS.crouch}　蹲 ${mQ.ratio.toFixed(2)}→${mQ.crouch}`);
  const r1 = sc(T, QT);
  check("蹲著 T 字：手對了但沒蹲 → 最多 10 分，提示再蹲低", r1.ok && r1.score <= 10 && /蹲低/.test(r1.hint), r1.score + " " + r1.hint);
  const half = sc({ ...QT, th: [55, 55], sh: [-8, -8] }, QT), deep = sc({ ...QT, th: [60, 60], sh: [160, 160] }, QT);
  check("蹲一半（大腿還沒到水平）→ 有分但拿不到 3 顆星", half.score > 15 && half.score < 85, "" + half.score);
  check("膝蓋朝別的方向但屁股有蹲低 → 照樣滿分（腳的角度不比）", deep.score === 100, "" + deep.score);
  const lm = C.fakeLandmarks(QT, { w: W, h: H }); for (const i of [27, 28]) lm[i].visibility = 0.1;
  const r2 = C.scorePose(C.measure(lm, W, H), QT);
  check("蹲的姿勢腳踝沒拍到 → 要求重拍", r2.ok === false && r2.reason === "partial");
  const r3 = sc(QT, T);
  check("T 字站：人蹲下去了 → 0 顆星，提示站直", r3.score < 40 && /站直/.test(r3.hint), r3.score + " " + r3.hint);
  const S = C.poseById("star"), r5 = sc({ ...S, th: [48, 48], sh: [46, 46] }, S);
  check("大字：腳開得比範本大（屁股變低）→ 不會被當成蹲", r5.score >= 65, "" + r5.score);
  const r4 = sc(C.poseById("dog"), C.poseById("frog"));
  check("青蛙蹲：用趴的（小狗）不能混過去", r4.score < 65, "" + r4.score);
}
// ===== 側面的姿勢：哪隻手腳在前都算對、被擋住的那一側不扣分 =====
{
  const fly = C.poseById("fly"), lunge = C.poseById("lunge"), kick = C.poseById("kick");
  const sw = (p, keys) => { const o = { ...p }; for (const k of keys) o[k] = [-p[k][1], -p[k][0]]; return o; };
  check("弓箭步：換另一隻腳在前也滿分", sc(sw(lunge, ["th", "sh"]), lunge).score === 100);
  check("踢足球：換另一隻手在前也滿分", sc(sw(kick, ["ua", "fa"]), kick).score === 100);
  check("弓箭步：手腳都換邊、又面向另一邊也滿分", sc(sw(sw(lunge, ["th", "sh"]), ["ua", "fa"]), lunge, { flip: true }).score === 100);
  const lm = C.fakeLandmarks(fly, { w: W, h: H }); for (const i of [13, 15, 25, 27]) lm[i].visibility = 0.1;   // 靠裡面那一側的手腳被身體擋住
  const r = C.scorePose(C.measure(lm, W, H), fly);
  check("趴著飛：被身體擋住的那一側手腳沒看到 → 照樣給分", r.ok && r.score >= 95, JSON.stringify({ ok: r.ok, score: r.score }));
  const lm2 = C.fakeLandmarks(fly, { w: W, h: H }); for (const i of [11, 13, 15, 23, 25, 27]) lm2[i].visibility = 0.1;   // 連肩膀、屁股都只看得到一邊
  const r2 = C.scorePose(C.measure(lm2, W, H), fly);
  check("趴著飛：整個只看得到一側 → 照樣給分", r2.ok && r2.score >= 95, JSON.stringify({ ok: r2.ok, score: r2.score }));
  const lm3 = C.fakeLandmarks(fly, { w: W, h: H }); for (const i of [13, 14, 15, 16]) lm3[i].visibility = 0.1;
  check("趴著飛：兩隻手都沒拍到 → 要求重拍", C.scorePose(C.measure(lm3, W, H), fly).ok === false);
  const up = sc(C.poseById("handsup"), fly);
  check("趴著飛：人站著舉手（沒趴下）→ 0 顆星", up.score < 40, "" + up.score);
  const h = sc({ ...fly, ua: [-40, 40], fa: [-40, 40] }, fly).hint;
  check("趴著飛：手沒往前伸 → 有提示", h.length > 0, h);
}
// ===== 用真人照片量到的數字來比（Wikimedia Commons 的瑜伽／運動照片，2027-01-02 用 MediaPipe 量的；照片沒有存下來）=====
// 數字是照片上的絕對角度：0＝往下、90＝往畫面右、-90＝往畫面左、180＝往上；L＝身體的方向
{
  const real = (L, ua, fa, th, sh, ratio = 1.5) => ({ ua: [-ua[0], ua[1]], fa: [-fa[0], fa[1]], th: [-th[0], th[1]], sh: [-sh[0], sh[1]], lean: L, leanVis: true,
    ratio, crouch: Math.max(0, Math.min(1, (1.45 - ratio) / 0.6)), crouchVis: true, vis: { ua: [true, true], fa: [true, true], th: [true, true], sh: [true, true] }, visCount: 8 });
  const cases = [
    ["小狗", "dog", real(-71, [-7, -3], [-16, -16], [-3, 0], [87, 82]), "貓牛式（四足跪）"],
    ["小狗", "dog", real(79, [14, 12], [12, 6], [-9, -2], [-113, -89]), "鳥狗式的起始姿勢"],
    ["山洞", "cave", real(145, [53, 51], [77, 76], [-42, -44], [-45, -44]), "下犬式"],
    ["山洞", "cave", real(123, [9, 28], [30, 26], [-29, -31], [-37, -62]), "下犬式（斜拍）"],
    ["伏地挺身", "pushup", real(79, [-13, -14], [2, 8], [-63, -65], [-77, -76]), "棒式"],
    ["海豹", "seal", real(49, [-16, -6], [1, 1], [-77, -87], [-103, -101]), "眼鏡蛇式"],
    ["海豹", "seal", real(-32, [-30, -20], [-49, -52], [86, 94], [94, 100]), "眼鏡蛇式（面向左、手肘彎）"],
    ["小燕子", "swallow", real(-77, [-72, -70], [-86, -85], [0, 93], [7, 100]), "戰士三式"],
    ["小燕子", "swallow", real(77, [84, 84], [94, 92], [7, -94], [11, -114]), "戰士三式（面向右）"],
    ["弓箭步", "lunge", real(8, [-177, 176], [157, 167], [-54, 30], [-7, 53]), "戰士一式"],
    ["摸腳尖", "toetouch", real(-149, [37, 33], [1, 4], [-5, -5], [5, 4]), "站姿前彎"],
    ["木頭人", "log", real(-85, [77, 78], [78, 66], [89, 92], [120, 108]), "趴著、手貼身體（腳有點抬高）"],
    ["跪著萬歲", "kneelup", real(-102, [177, 173], [-171, -170], [9, 10], [-93, -91]), "駱駝式（跪著往後仰、手舉高）"],
    ["坐著摸腳尖", "sittoe", real(75, [75, 75], [95, 64], [85, 88], [89, 75], 0.35), "坐姿前彎"],
    ["青蛙蹲", "frog", real(1, [-28, 24], [88, -94], [-114, 114], [22, -22], 0.54), "深蹲（手在胸前合十）"],
    ["蹲著 T 字", "sq_t", real(2, [-96, 106], [-90, 92], [-96, 92], [3, 2], 0.75), "寬腳深蹲、手平舉"],
  ];
  for (const [name, id, m, what] of cases) {
    const target = C.poseById(id), r = C.scorePose(m, target);
    const rank = C.POSES.map((p) => [p.name, C.scorePose(m, p).score]).sort((a, b) => b[1] - a[1]);
    const pos = rank.findIndex((x) => x[0] === name) + 1, stand = C.scorePose(m, C.poseById("tpose")).score;
    // 駱駝式是往後仰 100 度，不是我們的跪姿；只要求「跪著萬歲」排得進前 3、不要求分數
    const loose = id === "kneelup" || id === "frog" || id === "log";
    check(`真人數字「${what}」× ${name}：${loose ? "排進最像的前 3" : "有分（≥50）而且排進最像的前 3"}，拿去比 T 字站是低分`, (loose || r.score >= 50) && pos <= 3 && stand < 40, `${r.score} 分，第 ${pos} 像（最像：${rank.slice(0, 3).map((x) => x.join(" ")).join("、")}）；T 字站 ${stand}`);
  }
}
console.log(out.join("\n")); console.log(bad ? `\n有 ${bad} 項失敗` : `\n${out.length} 項全部通過`); process.exit(bad ? 1 : 0);
