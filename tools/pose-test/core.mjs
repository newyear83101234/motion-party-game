// 姿勢模仿秀：評分核心測試（不用瀏覽器）。用法：node tools/pose-test/core.mjs
import * as C from "../../js/posephoto-core.js";
const W = 720, H = 1280; let bad = 0; const out = [];
const check = (name, ok, info = "") => { if (!ok) bad++; out.push((ok ? "✅ " : "❌ ") + name + (info ? "  " + info : "")); };
const sc = (actual, target, o = {}) => C.scorePose(C.measure(C.fakeLandmarks(actual, { w: W, h: H, ...o }), W, H), target);

const ids = new Set(C.POSES.map((p) => p.id));
check("姿勢名稱不重複", ids.size === C.POSES.length, C.POSES.length + " 個");
for (const p of C.POSES) {
  const self = sc(p, p).score, j15 = sc(p, p, { jitter: 15 }).score, j30 = sc(p, p, { jitter: 30 }).score, flip = sc(p, p, { flip: true }).score;
  const still = sc(C.NEUTRAL, p).score, small = sc(p, p, { scale: 0.25, cx: 0.3, cy: 0.5 }).score, wide = C.scorePose(C.measure(C.fakeLandmarks(p, { w: 1280, h: 720, scale: 0.8, cy: 0.58 }), 1280, 720), p).score;
  check(`${p.name}：擺對 100、偏 15 度仍 ≥90、偏 30 度明顯掉分`, self === 100 && j15 >= 90 && j30 < 80 && j30 < j15, `${self}/${j15}/${j30}`);
  check(`${p.name}：左右相反也算對、人小或橫式照片不影響`, flip === 100 && small === 100 && wide === 100, `${flip}/${small}/${wide}`);
  check(`${p.name}：站著不動 0 分`, still === 0, "" + still);
  const others = C.POSES.filter((q) => q.id !== p.id).map((q) => [q.name, sc(q, p).score]).sort((a, b) => b[1] - a[1]);
  check(`${p.name}：擺成別的姿勢最高不到 3 顆星`, others[0][1] < 85, `最像的是 ${others[0][0]} ${others[0][1]}`);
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
console.log(out.join("\n")); console.log(bad ? `\n有 ${bad} 項失敗` : `\n${out.length} 項全部通過`); process.exit(bad ? 1 : 0);
