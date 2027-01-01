// 產生首頁用的遊戲卡圖（IMAGE/sprites/card_pose.jpg），紙板直接用遊戲自己的畫法
// 先開本機伺服器（8765），用法：node tools/pose-test/make_card.js
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
const shell = path.join(base, fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop(), "chrome-headless-shell-win64", "chrome-headless-shell.exe");
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: shell, args: ["--mute-audio"] });
  const p = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  await p.goto("http://127.0.0.1:8765/pose-photo.html"); await p.waitForTimeout(600);
  const data = await p.evaluate(() => {
    const W = 1280, H = 853, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    const g = x.createRadialGradient(W / 2, H * 0.45, 60, W / 2, H / 2, W * 0.75); g.addColorStop(0, "#f4fffb"); g.addColorStop(0.55, "#bfe9de"); g.addColorStop(1, "#7fcdbb"); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(255,255,255,.45)"; for (let yy = 0, r = 0; yy < H + 80; yy += 80, r++) for (let xx = (r & 1) * 40; xx < W + 80; xx += 80) { x.beginPath(); x.arc(xx, yy, 8, 0, 6.2832); x.fill(); }
    // 三塊紙板：每塊先畫在自己的小畫布上，再轉一點角度貼上去
    const board = (id, cx, cy, h, rot) => {
      const w = Math.round(h * 0.86), t = document.createElement("canvas"); t.width = w; t.height = h;
      __pp.draw(t.getContext("2d"), __pp.core.poseById(id), 0, 0, w, h, { shadow: false, inside: "#2f5a52" });
      x.save(); x.translate(cx, cy); x.rotate(rot); x.shadowColor = "rgba(20,60,52,.35)"; x.shadowBlur = 26; x.shadowOffsetY = 14; x.drawImage(t, -w / 2, -h / 2); x.restore();
    };
    board("handsup", 245, 560, 520, -0.1); board("tree", 1035, 560, 520, 0.1); board("star", 640, 545, 600, 0);
    x.font = '900 150px "Arial Rounded MT Bold","Microsoft JhengHei",sans-serif'; x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
    x.lineWidth = 34; x.strokeStyle = "#fff"; x.strokeText("姿勢模仿秀", W / 2, 140);
    x.lineWidth = 12; x.strokeStyle = "#b8431c"; x.strokeText("姿勢模仿秀", W / 2, 140);
    x.fillStyle = "#ff6b4a"; x.fillText("姿勢模仿秀", W / 2, 140);
    return c.toDataURL("image/jpeg", 0.88);
  });
  const out = path.join(__dirname, "../../IMAGE/sprites/card_pose.jpg");
  fs.writeFileSync(out, Buffer.from(data.split(",")[1], "base64")); console.log("已寫出", out, fs.statSync(out).size, "bytes");
  await browser.close();
})();
