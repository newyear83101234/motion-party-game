// 方塊爆破流暢度量測：高連擊＋大消除連發時，每一幀畫多久、有多少幀太慢
// 用法：先開本機伺服器（8765），node tools/bb-test/perf.js；BB_URL 可指定別的網址（例如線上舊版，拿來比較）
// 無頭瀏覽器是用 CPU 畫圖，數字只能「同一台電腦前後比較」，不等於手機實際幀率
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
const exe = path.join(base, fs.readdirSync(base).filter(n => n.startsWith("chromium_headless_shell-")).sort().pop(), "chrome-headless-shell-win64", "chrome-headless-shell.exe");
const URL = process.env.BB_URL || "http://127.0.0.1:8765/blocks.html";
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: exe, args: ["--mute-audio"] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2.5, hasTouch: true });
    await ctx.addInitScript(() => { try { localStorage.setItem("bb_dev", JSON.stringify("00000000-0000-4000-8000-0000000000aa")); localStorage.setItem("bb_tut", "1"); } catch (e) {} });
    const p = await ctx.newPage();
    await p.goto(URL); await p.waitForTimeout(800);
    await p.click("#bClassic"); await p.waitForTimeout(1200);
    for (const [name, combo] of [["閒置（沒連擊）", 0], ["連擊 8、每 1.2 秒消 4 條", 8]]) {
      const r = await p.evaluate(async combo => {
        const S = __bb.game.S;
        const setup = () => {
          for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) S.grid[r][c] = r < 4 && c < 7 ? { k: (r + c) % 7, gem: null } : r === 7 && c === 0 ? { k: 1, gem: null } : null;
          S.tray = [{ id: "i4v", k: 2, gems: null }, { id: "o1", k: 3, gems: null }, { id: "l3a", k: 4, gems: null }];
          S.combo = combo; S.sinceClear = 0;
        };
        const d = []; let last = performance.now(), nextAt = last, stop = last + 7000;
        while (last < stop) {
          if (combo && last >= nextAt) { setup(); __bb.doPlace(0, 0, 7); nextAt = last + 1200; }
          const t = await new Promise(requestAnimationFrame);
          d.push(performance.now() - last); last = performance.now();
        }
        d.sort((a, b) => a - b);
        const q = x => +d[Math.floor((d.length - 1) * x)].toFixed(1);
        return { 幀數: d.length, 中位ms: q(0.5), p95: q(0.95), p99: q(0.99), 超過25ms的幀: d.filter(x => x > 25).length };
      }, combo);
      console.log(name, JSON.stringify(r));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
