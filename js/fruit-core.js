// 水果合合樂：純規則與物理（不碰畫面，node 可以直接測）
// 座標：盒子內側 x 0～1、y 0（警戒線）～BH（盒底）；y 往下為正。水果從 DROP_Y（盒子上方）放下。

export const NAMES = ["藍莓", "葡萄", "草莓", "橘子", "檸檬", "火龍果", "蘋果", "水蜜桃", "鳳梨", "哈密瓜", "西瓜"];
export const R = [0.040, 0.055, 0.074, 0.086, 0.106, 0.128, 0.148, 0.172, 0.198, 0.230, 0.264];
export const TOP = R.length - 1;      // 最大的水果（西瓜）
export const BH = 1.25;               // 盒子高度（寬度固定 1）
export const DROP_Y = -0.14;          // 手上水果的高度
export const DROP_TIERS = 5;          // 手上只會出現最小的 5 種
export const COOL = 0.5;              // 放下後多久才能放下一顆（秒）
export const OVER_T = 2.0;            // 水果超出警戒線多久算結束（秒）

const G = 5.5, SUB = 3, ITER = 3, H = 1 / 60 / SUB, VMAX = 6, FRIC = 0.35;

export function rng32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 合成出第 k 級（1～10）得 k(k+1)/2 分；兩顆西瓜合掉再多一級的分數
export const mergeScore = (k) => k * (k + 1) / 2;

export class World {
  constructor(seed = 1) {
    this.rnd = rng32(seed);           // 決定接下來出什麼水果（對戰時兩邊同一顆種子＝同樣順序）
    this.jit = rng32(seed ^ 0x9e3779b9); // 位置微擾、掉落的小藍莓位置
    this.bodies = []; this.nid = 1;
    this.score = 0; this.over = false; this.overT = 0; this.danger = false;
    this.cur = this.pick(); this.next = this.pick();
    this.cool = 0; this.t = 0; this.drops = 0; this.maxTier = 0;
    this.garbage = 0; this.garbT = 0;
    this.events = [];                 // 給畫面用：{type:"drop"|"merge"|"garbage"|"over", ...}
  }
  pick() { return Math.floor(this.rnd() * DROP_TIERS); }
  canDrop() { return !this.over && this.cool <= 0; }
  clampX(x, tier = this.cur) { const r = R[tier]; return Math.min(1 - r, Math.max(r, x)); }
  add(tier, x, y, grow = 1) {
    const b = { id: this.nid++, t: tier, x, y, px: x, py: y, vx: 0, vy: 0, a: 0, w: 0, r: R[tier] * (0.6 + 0.4 * grow), m: R[tier] * R[tier], grow, age: 0 };
    this.bodies.push(b); return b;
  }
  drop(x) {
    if (!this.canDrop()) return null;
    const tier = this.cur, b = this.add(tier, this.clampX(x) + (this.jit() - 0.5) * 1e-4, DROP_Y);
    b.a = (this.jit() - 0.5) * 0.6;
    this.cur = this.next; this.next = this.pick(); this.cool = COOL; this.drops++;
    this.events.push({ type: "drop", tier, x: b.x });
    return b;
  }
  addGarbage(n) { this.garbage += n; }

  // 前進 1/60 秒
  tick() {
    if (this.over) return;
    const dt = 1 / 60, bs = this.bodies;
    this.t += dt; if (this.cool > 0) this.cool -= dt;
    if (this.garbage > 0) {           // 對手丟過來的小藍莓，一顆一顆掉
      this.garbT -= dt;
      if (this.garbT <= 0) { this.garbage--; this.garbT = 0.22; const x = R[0] + this.jit() * (1 - 2 * R[0]); this.add(0, x, DROP_Y - 0.1); this.events.push({ type: "garbage", x }); }
    }
    for (let s = 0; s < SUB; s++) this.sub();
    this.merge();
    // 超出警戒線判定：落定超過 1 秒的水果，頂端還高過警戒線
    let out = false, near = false;
    for (const b of bs) {
      b.age += dt;
      if (b.age > 1) { if (b.y - b.r < 0) out = true; if (b.y - b.r < 0.13) near = true; }
    }
    this.overT = out ? this.overT + dt : Math.max(0, this.overT - dt * 2);
    this.danger = near || this.overT > 0;
    if (this.overT >= OVER_T) { this.over = true; this.events.push({ type: "over" }); }
  }

  sub() {
    const bs = this.bodies, n = bs.length, cs = [];
    for (const b of bs) {
      if (b.grow < 1) { b.grow = Math.min(1, b.grow + H / 0.14); b.r = R[b.t] * (0.6 + 0.4 * b.grow); }
      b.vy += G * H; b.px = b.x; b.py = b.y; b.x += b.vx * H; b.y += b.vy * H; b.a += b.w * H;
    }
    for (let it = 0; it < ITER; it++) {
      for (let i = 0; i < n; i++) {
        const a = bs[i];
        for (let j = i + 1; j < n; j++) {
          const b = bs[j]; let dx = b.x - a.x, dy = b.y - a.y; const min = a.r + b.r;
          if (dx > min || dx < -min || dy > min || dy < -min) continue;
          let d2 = dx * dx + dy * dy; if (d2 >= min * min) continue;
          if (d2 < 1e-12) { dx = 1e-4; dy = -1e-4; d2 = 2e-8; }
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = min - d, wa = 1 / a.m, wb = 1 / b.m, k = pen / (wa + wb);
          a.x -= nx * k * wa; a.y -= ny * k * wa; b.x += nx * k * wb; b.y += ny * k * wb;
          if (it === 0) cs.push(a, b, nx, ny);
        }
      }
      for (const b of bs) {           // 左右牆一路往上延伸（水果掉不出去），底部是地板
        if (b.x < b.r) { b.x = b.r; if (it === 0) cs.push(b, null, -1, 0); }
        else if (b.x > 1 - b.r) { b.x = 1 - b.r; if (it === 0) cs.push(b, null, 1, 0); }
        if (b.y > BH - b.r) { b.y = BH - b.r; if (it === 0) cs.push(b, null, 0, 1); }
      }
    }
    for (const b of bs) {
      b.vx = (b.x - b.px) / H; b.vy = Math.max(-1.2, (b.y - b.py) / H);   // 往上的速度設上限：被擠開時不會整顆彈飛出盒子
      const v2 = b.vx * b.vx + b.vy * b.vy; if (v2 > VMAX * VMAX) { const k = VMAX / Math.sqrt(v2); b.vx *= k; b.vy *= k; }
      b.w *= 0.992;
    }
    // 摩擦：讓水果會滾，而不是像冰塊一樣滑
    for (let i = 0; i < cs.length; i += 4) {
      const a = cs[i], b = cs[i + 1], nx = cs[i + 2], ny = cs[i + 3], tx = -ny, ty = nx;
      if (b) {
        const vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty - b.w * b.r - a.w * a.r, wa = 1 / a.m, wb = 1 / b.m;
        const J = -vt / (3 * (wa + wb)) * FRIC;
        a.vx -= J * wa * tx; a.vy -= J * wa * ty; b.vx += J * wb * tx; b.vy += J * wb * ty;
        a.w -= 2 * J * wa / a.r; b.w -= 2 * J * wb / b.r;
      } else {
        const vt = -(a.vx * tx + a.vy * ty) - a.w * a.r, wa = 1 / a.m, J = -vt / (3 * wa) * FRIC;
        a.vx -= J * wa * tx; a.vy -= J * wa * ty; a.w -= 2 * J * wa / a.r;
      }
    }
  }

  // 同一種水果碰在一起 → 合成大一級（一個 tick 內每顆只合一次）
  merge() {
    const bs = this.bodies; let hit = false;
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i]; if (a.dead) continue;
      for (let j = i + 1; j < bs.length; j++) {
        const b = bs[j]; if (b.dead || b.t !== a.t) continue;
        const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r + 0.004;
        if (dx * dx + dy * dy > min * min) continue;
        a.dead = b.dead = hit = true;
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, k = a.t + 1;
        this.score += mergeScore(k);
        if (a.t < TOP) {
          const c = this.add(k, Math.min(1 - R[k] * 0.6, Math.max(R[k] * 0.6, x)), Math.min(BH - R[k] * 0.6, y), 0);
          c.vx = (a.vx + b.vx) / 2; c.vy = (a.vy + b.vy) / 2; c.a = a.a; c.w = (a.w + b.w) / 2; c.age = Math.max(a.age, b.age);
          if (k > this.maxTier) this.maxTier = k;
        }
        this.events.push({ type: "merge", tier: k, x, y, gone: a.t === TOP });
        break;
      }
    }
    if (hit) this.bodies = bs.filter((b) => !b.dead);
  }

  // 存檔／還原（單人中途離開可以接著玩）
  save() {
    return { v: 1, s: this.score, c: this.cur, n: this.next, d: this.drops, mt: this.maxTier,
      b: this.bodies.map((b) => [b.t, +b.x.toFixed(4), +b.y.toFixed(4), +b.a.toFixed(2)]) };
  }
  static load(o, seed) {
    const w = new World(seed);
    if (!o || o.v !== 1 || !Array.isArray(o.b)) return null;
    const ok = (t) => Number.isInteger(t) && t >= 0 && t <= TOP;
    if (!ok(o.c) || !ok(o.n) || o.c >= DROP_TIERS || o.n >= DROP_TIERS || !(o.s >= 0)) return null;
    for (const q of o.b) {
      if (!Array.isArray(q) || !ok(q[0]) || !(q[1] >= 0 && q[1] <= 1) || !(q[2] >= -5 && q[2] <= BH)) return null;
      const b = w.add(q[0], q[1], q[2]); b.a = +q[3] || 0; b.age = 2;
    }
    w.score = Math.floor(o.s); w.cur = o.c; w.next = o.n; w.drops = o.d | 0; w.maxTier = o.mt | 0;
    return w;
  }
}

// 對戰：合成出第 k 級時，要丟幾顆小藍莓到對手那邊
export const attackOf = (k) => (k >= 8 ? 3 : k >= 6 ? 2 : k >= 4 ? 1 : 0);
