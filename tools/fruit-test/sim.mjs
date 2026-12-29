// 水果合合樂：規則與物理的模擬測試（node tools/fruit-test/sim.mjs [局數]）
import { World, R, BH, TOP, DROP_TIERS, mergeScore, rng32 } from "../../js/fruit-core.js";

const N = +(process.argv[2] || 40);
let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.log("FAIL", msg); } };

ok(mergeScore(1) === 1 && mergeScore(10) === 55 && mergeScore(11) === 66, "計分表");

// 1) 兩顆同樣的水果疊在一起會合成
{
  const w = new World(1); w.cur = 0; w.drop(0.5); for (let i = 0; i < 90; i++) w.tick();
  w.cur = 0; w.drop(0.5); for (let i = 0; i < 120; i++) w.tick();
  ok(w.bodies.length === 1 && w.bodies[0].t === 1 && w.score === 1, "兩顆藍莓→一顆葡萄，得 1 分（實際 " + w.bodies.length + " 顆、" + w.score + " 分）");
}
// 2) 不同水果不會合
{
  const w = new World(1); w.cur = 0; w.drop(0.5); for (let i = 0; i < 90; i++) w.tick();
  w.cur = 1; w.drop(0.5); for (let i = 0; i < 120; i++) w.tick();
  ok(w.bodies.length === 2 && w.score === 0, "藍莓＋葡萄不合成");
}
// 3) 兩顆西瓜合掉會消失
{
  const w = new World(1); w.add(TOP, 0.3, BH - R[TOP]); w.add(TOP, 0.72, BH - R[TOP]);
  for (let i = 0; i < 200; i++) w.tick();
  ok(w.bodies.length === 0 && w.score === 66, "兩顆西瓜消失得 66 分（實際 " + w.bodies.length + " 顆、" + w.score + " 分）");
}
// 4) 放下後要等一下才能再放
{
  const w = new World(1); w.drop(0.5); ok(!w.canDrop() && w.drop(0.5) === null, "冷卻中不能放");
  for (let i = 0; i < 40; i++) w.tick(); ok(w.canDrop(), "冷卻後可以放");
}
// 5) 堆滿會結束；靜止的一堆不會亂抖
{
  const w = new World(3); let t = 0;
  while (!w.over && t < 60 * 600) { if (w.canDrop()) { w.cur = (t / 7 | 0) % 2 ? 4 : 3; w.drop(0.5); } w.tick(); t++; }
  ok(w.over, "一直往中間丟會結束");
}
{
  const w = new World(5); const rnd = rng32(9);
  for (let i = 0; i < 25; i++) { w.cur = i % 5; w.drop(rnd()); for (let k = 0; k < 40; k++) w.tick(); }
  for (let k = 0; k < 600; k++) w.tick();
  const before = w.bodies.map((b) => [b.x, b.y]); for (let k = 0; k < 120; k++) w.tick();
  let mv = 0, sp = 0; w.bodies.forEach((b, i) => { mv = Math.max(mv, Math.hypot(b.x - before[i][0], b.y - before[i][1])); sp = Math.max(sp, Math.hypot(b.vx, b.vy)); });
  ok(mv < 0.01, "靜止的水果堆 2 秒內位移 < 0.01（實際 " + mv.toFixed(4) + "）"); console.log("靜止堆：最大位移", mv.toFixed(5), "最大速度", sp.toFixed(4));
  let pen = 0; for (let i = 0; i < w.bodies.length; i++) for (let j = i + 1; j < w.bodies.length; j++) { const a = w.bodies[i], b = w.bodies[j]; pen = Math.max(pen, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)); }
  ok(pen < 0.02, "水果互相重疊 < 0.02（實際 " + pen.toFixed(4) + "）"); console.log("最大重疊", pen.toFixed(4));
}
// 6) 存檔還原
{
  const w = new World(7); const rnd = rng32(2); for (let i = 0; i < 20; i++) { w.drop(rnd()); for (let k = 0; k < 45; k++) w.tick(); }
  const s = JSON.parse(JSON.stringify(w.save())), w2 = World.load(s, 7);
  ok(w2 && w2.score === w.score && w2.bodies.length === w.bodies.length && w2.cur === w.cur && w2.next === w.next, "存檔還原一致");
  ok(World.load({ v: 1, s: 1, c: 0, n: 0, b: [[99, 0.5, 0.5, 0]] }, 1) === null && World.load(null, 1) === null && World.load({ v: 1, s: -5, c: 0, n: 0, b: [] }, 1) === null, "壞存檔會被拒絕");
}
// 7) 同一顆種子＝同樣的水果順序（對戰公平）
{
  const a = new World(42), b = new World(42), sa = [], sb = [];
  for (let i = 0; i < 30; i++) { sa.push(a.cur); a.drop(0.2); for (let k = 0; k < 35; k++) a.tick(); sb.push(b.cur); b.drop(0.8); for (let k = 0; k < 35; k++) b.tick(); }
  ok(sa.join() === sb.join(), "兩邊水果順序相同");
}

// 8) 隨機玩 N 局：不能出現壞數字、水果不能跑出盒子、每局都要會結束
const scores = [], drops = [], tiers = Array(TOP + 1).fill(0); let ms = 0, ticks = 0, worst = 0, minY = 0;
for (let g = 0; g < N; g++) {
  const w = new World(1000 + g), rnd = rng32(77 + g); let t = 0;
  while (!w.over && t < 60 * 60 * 30) {
    if (w.canDrop() && rnd() < 0.2) w.drop(rnd());
    const t0 = performance.now(); w.tick(); const d = performance.now() - t0; ms += d; ticks++; if (d > worst) worst = d; t++;
    for (const b of w.bodies) if (b.y < minY) minY = b.y;
    if (t % 30 === 0) for (const b of w.bodies) {
      if (!(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.a))) { ok(false, "壞數字 局 " + g); t = 1e9; break; }
      if (b.x < b.r - 1e-6 || b.x > 1 - b.r + 1e-6 || b.y > BH - b.r + 1e-6) { ok(false, "水果跑出盒子 局 " + g); t = 1e9; break; }
    }
  }
  ok(w.over, "第 " + g + " 局有結束"); scores.push(w.score); drops.push(w.drops); tiers[w.maxTier]++;
  ok(w.bodies.every((b) => b.t <= TOP), "水果等級不超過西瓜");
}
scores.sort((a, b) => a - b); drops.sort((a, b) => a - b);
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
console.log(`亂丟 ${N} 局：分數 p10/p50/p90 = ${q(scores, 0.1)}/${q(scores, 0.5)}/${q(scores, 0.9)}，顆數 = ${q(drops, 0.1)}/${q(drops, 0.5)}/${q(drops, 0.9)}`);
console.log("每局最大水果分布：", tiers.map((n, i) => n ? `${i}級×${n}` : "").filter(Boolean).join(" "));
ok(minY > -0.7, "水果不會被彈飛出盒子上方（最高 y=" + minY.toFixed(2) + "）"); console.log("水果最高到 y =", minY.toFixed(2), "（放下的高度是 -0.14）");
console.log(`每個 tick 平均 ${(ms / ticks).toFixed(3)} ms，最慢 ${worst.toFixed(2)} ms`);
console.log(fail ? `\n有 ${fail} 項失敗` : "\n全部通過");
process.exit(fail ? 1 : 0);
