// 姿勢模仿秀：評分鬆緊對照表（同一組假照片，用舊規則和新規則各算一次）。用法：node tools/pose-test/strict.mjs
// 「歪 N 度」＝每一段手腳都跟範本差 N 度；「隨機歪」＝每段各自歪不同角度（比較像真人），取 300 次平均
import * as C from "../../js/posephoto-core.js";
const W = 720, H = 1280, OLD = { full: 12, zero: 75, exp: 0.9 }, NEW = { ...C.RULE };
const rules = process.argv[2] ? [OLD, NEW, JSON.parse(process.argv[2])] : [OLD, NEW];
const FIRST = C.POSES.slice(0, 14);   // 第一版的 14 個姿勢（新舊都有，才能比）
const sc = (actual, target, o = {}) => C.scorePose(C.measure(C.fakeLandmarks(actual, { w: W, h: H, ...o }), W, H), target).score;
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
let seed = 12345; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());
function withRule(r, fn) { const keep = { ...C.RULE }; Object.assign(C.RULE, r); try { return fn(); } finally { Object.assign(C.RULE, keep); } }
const noisy = (p, sd) => { const o = { ...p }; for (const k of ["ua", "fa", "th", "sh"]) o[k] = p[k].map((a) => a + gauss() * sd); return o; };

console.log("規則：" + rules.map((r) => JSON.stringify(r)).join("  vs  "));
console.log("\n每段都歪 N 度（14 個舊姿勢平均）");
for (const j of [0, 5, 10, 15, 20, 25, 30, 40]) console.log(`  歪 ${String(j).padStart(2)} 度：` + rules.map((r) => withRule(r, () => Math.round(avg(FIRST.map((p) => sc(p, p, { jitter: j }))))).toString().padStart(4)).join(" →"));
console.log("\n每段隨機歪（標準差 N 度，14 個舊姿勢 × 各 40 次平均）");
for (const sd of [5, 10, 15, 20, 25]) {
  seed = 777; const samples = []; for (const p of FIRST) for (let t = 0; t < 40; t++) samples.push([noisy(p, sd), p]);
  console.log(`  約歪 ${String(sd).padStart(2)} 度：` + rules.map((r) => withRule(r, () => Math.round(avg(samples.map(([a, p]) => sc(a, p))))).toString().padStart(4)).join(" →"));
}
console.log("\n只有一隻手擺錯（差 45 度），其他都對");
console.log("  " + rules.map((r) => withRule(r, () => Math.round(avg(FIRST.map((p) => sc({ ...p, ua: [p.ua[0] + 45, p.ua[1]], fa: [p.fa[0] + 45, p.fa[1]] }, p))))).toString().padStart(4)).join(" →"));
