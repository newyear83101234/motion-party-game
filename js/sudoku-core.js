// 數獨小森林：出題與解題核心（不碰畫面，node 也能直接跑測試）
// 盤面用一維陣列，0＝空格，1～n＝第幾種圖案。
// 出的題目保證「只靠最基本的兩種看法就能一路解完」，所以提示永遠講得出理由，也保證只有一個答案。

export const CFG = {
  4: { n: 4, bw: 2, bh: 2 },
  6: { n: 6, bw: 3, bh: 2 },
  9: { n: 9, bw: 3, bh: 3 },
};

// 有種子的亂數（測試可重現）
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

export function boxOf(cfg, r, c) {
  return Math.floor(r / cfg.bh) * (cfg.n / cfg.bw) + Math.floor(c / cfg.bw);
}

// 某一橫排／直行／框框裡的所有格子編號
export function unitCells(cfg, type, idx) {
  const { n, bw, bh } = cfg;
  const out = [];
  if (type === "row") { for (let c = 0; c < n; c++) out.push(idx * n + c); }
  else if (type === "col") { for (let r = 0; r < n; r++) out.push(r * n + idx); }
  else {
    const per = n / bw;
    const r0 = Math.floor(idx / per) * bh;
    const c0 = (idx % per) * bw;
    for (let r = r0; r < r0 + bh; r++) for (let c = c0; c < c0 + bw; c++) out.push(r * n + c);
  }
  return out;
}

// 跟這格同排、同行、同框的其他格子
export function peersOf(cfg, i) {
  const n = cfg.n;
  const r = Math.floor(i / n), c = i % n;
  const set = new Set([
    ...unitCells(cfg, "row", r),
    ...unitCells(cfg, "col", c),
    ...unitCells(cfg, "box", boxOf(cfg, r, c)),
  ]);
  set.delete(i);
  return [...set];
}

// 把 v 放在第 i 格會撞到誰？回傳 { i: 撞到的格子, type: "row"|"col"|"box" }，沒撞到回 null
export function conflictOf(grid, cfg, i, v) {
  const n = cfg.n;
  const r = Math.floor(i / n), c = i % n;
  const tries = [["row", r], ["col", c], ["box", boxOf(cfg, r, c)]];
  for (const [type, idx] of tries) {
    for (const j of unitCells(cfg, type, idx)) {
      if (j !== i && grid[j] === v) return { i: j, type };
    }
  }
  return null;
}

function canPlace(grid, cfg, i, v) {
  return conflictOf(grid, cfg, i, v) === null;
}

function genSolution(cfg, rnd) {
  const n = cfg.n;
  const grid = new Array(n * n).fill(0);
  const base = [];
  for (let v = 1; v <= n; v++) base.push(v);
  function fill(i) {
    if (i === n * n) return true;
    for (const v of shuffle(base.slice(), rnd)) {
      if (canPlace(grid, cfg, i, v)) {
        grid[i] = v;
        if (fill(i + 1)) return true;
        grid[i] = 0;
      }
    }
    return false;
  }
  fill(0);
  return grid;
}

const TYPES = ["row", "col", "box"];

// 找下一步「講得出理由」的走法（由最簡單的看法開始找）
//   why "last" ：某一排／行／框只剩一格空的
//   why "only" ：這一格排除掉同排同行同框出現過的，只剩一種能放
//   why "place"：某一排／行／框裡，某個圖案只有一格放得下
// 回傳 { i, v, why, unit: { type, idx } | null }，找不到回 null
export function nextMove(grid, cfg) {
  const n = cfg.n;
  for (const type of TYPES) {
    for (let idx = 0; idx < n; idx++) {
      const cells = unitCells(cfg, type, idx);
      const empty = cells.filter((j) => grid[j] === 0);
      if (empty.length === 1) {
        const have = new Set(cells.map((j) => grid[j]));
        for (let v = 1; v <= n; v++) {
          if (!have.has(v)) return { i: empty[0], v, why: "last", unit: { type, idx } };
        }
      }
    }
  }
  for (let i = 0; i < n * n; i++) {
    if (grid[i] !== 0) continue;
    let only = 0, cnt = 0;
    for (let v = 1; v <= n; v++) {
      if (canPlace(grid, cfg, i, v)) { cnt++; only = v; }
    }
    if (cnt === 1) return { i, v: only, why: "only", unit: null };
  }
  // 框框優先：小朋友看框框最直覺
  for (const type of ["box", "row", "col"]) {
    for (let idx = 0; idx < n; idx++) {
      const cells = unitCells(cfg, type, idx);
      const have = new Set(cells.map((j) => grid[j]));
      for (let v = 1; v <= n; v++) {
        if (have.has(v)) continue;
        const spots = cells.filter((j) => grid[j] === 0 && canPlace(grid, cfg, j, v));
        if (spots.length === 1) return { i: spots[0], v, why: "place", unit: { type, idx } };
      }
    }
  }
  return null;
}

// 只靠 nextMove 能不能一路解完
export function solvable(grid, cfg) {
  const g = grid.slice();
  for (;;) {
    const m = nextMove(g, cfg);
    if (!m) break;
    g[m.i] = m.v;
  }
  return g.indexOf(0) === -1;
}

// 出一題：挖掉 blanks 格（挖不到那麼多就給挖得最多的那一題）
// 回傳 { sol, grid, blanks }
export function makePuzzle(size, blanks, rnd) {
  const cfg = CFG[size];
  const n = cfg.n;
  let best = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const sol = genSolution(cfg, rnd);
    const grid = sol.slice();
    const order = [];
    for (let i = 0; i < n * n; i++) order.push(i);
    shuffle(order, rnd);
    let removed = 0;
    for (const i of order) {
      if (removed >= blanks) break;
      const keep = grid[i];
      grid[i] = 0;
      if (solvable(grid, cfg)) removed++;
      else grid[i] = keep;
    }
    if (!best || removed > best.blanks) best = { sol, grid: grid.slice(), blanks: removed };
    if (removed >= blanks) break;
  }
  return best;
}
