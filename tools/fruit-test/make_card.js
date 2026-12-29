// 產生首頁用的遊戲卡圖（IMAGE/sprites/card_fruit.jpg），水果直接用遊戲自己的畫法
// 先開本機伺服器（8765），用法：node tools/fruit-test/make_card.js
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
const shell = path.join(base, fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop(), "chrome-headless-shell-win64", "chrome-headless-shell.exe");
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: shell, args: ["--mute-audio"] });
  const p = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  await p.goto("http://127.0.0.1:8765/fruit.html"); await p.waitForTimeout(600);
  const data = await p.evaluate(() => {
    const W = 1280, H = 853, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#fff1c9"); g.addColorStop(1, "#ffb877"); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(255,255,255,.4)"; for (let yy = 0, r = 0; yy < H + 80; yy += 80, r++) for (let xx = (r & 1) * 40; xx < W + 80; xx += 80) { x.beginPath(); x.arc(xx, yy, 9, 0, 6.2832); x.fill(); }
    const put = __fm.put;
    // 一堆水果：大的在後面、小的在前面
    const L = [[10, 640, 560, 250, -0.12], [9, 250, 610, 200, 0.2], [8, 1020, 640, 170, 0.15], [6, 430, 700, 135, -0.3], [7, 850, 720, 140, 0.25], [5, 110, 730, 115, 0.3], [4, 1180, 760, 100, -0.2],
      [3, 620, 770, 88, 0.1], [2, 300, 790, 76, -0.2], [1, 960, 800, 60, 0.3], [0, 760, 810, 46, -0.1], [2, 1090, 800, 70, 0.2], [0, 480, 815, 44, 0.2], [1, 180, 810, 56, -0.3]];
    for (const [t, cx, cy, r, a] of L) put(x, t, cx, cy, r, a);
    x.font = '900 150px "Arial Rounded MT Bold","Microsoft JhengHei",sans-serif'; x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
    x.lineWidth = 34; x.strokeStyle = "#fff"; x.strokeText("水果合合樂", W / 2, 150);
    x.lineWidth = 12; x.strokeStyle = "#b8431c"; x.strokeText("水果合合樂", W / 2, 150);
    x.fillStyle = "#ff6a3d"; x.fillText("水果合合樂", W / 2, 150);
    return c.toDataURL("image/jpeg", 0.88);
  });
  const out = path.join(__dirname, "../../IMAGE/sprites/card_fruit.jpg");
  fs.writeFileSync(out, Buffer.from(data.split(",")[1], "base64")); console.log("已寫出", out, fs.statSync(out).size, "bytes");
  await browser.close();
})();
