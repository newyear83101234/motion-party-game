// 姿勢模仿秀：用公開照片實測骨架偵測（Wikimedia Commons；照片只在測試瀏覽器裡載入，不存檔）
// 先開本機伺服器（8765），用法：node tools/pose-test/probe-real.js <輸出資料夾> "cat:分類名" "搜尋字" ...
// 例：node tools/pose-test/probe-real.js out "cat:Bhujangasana" "cat:Adho Mukha Svanasana" "plank exercise"
// 每一類輸出一張總覽圖（照片＋骨架線＋量到的數字）：L＝身體方向、R＝屁股到腳踝高度÷身體長度、後面是手腳的絕對角度（? ＝沒看清楚）
// 2027-01-02 用它確認過：側面拍的四足跪、棒式、眼鏡蛇、下犬、戰士三式、弓箭步、前彎、深蹲都抓得到；正面對著鏡頭趴會亂掉
const path = require("path"), fs = require("fs"), cp = require("child_process");
const G = cp.execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
function findShell() {
  const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
  const d = fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop();
  return path.join(base, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}
const OUT = process.argv[2], QS = process.argv.slice(3);
fs.mkdirSync(OUT, { recursive: true });
const N = +(process.env.N || 12);
async function search(q) {
  const base = "https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=800&";
  const u = q.startsWith("cat:")
    ? base + "generator=categorymembers&gcmtype=file&gcmlimit=" + (N + 10) + "&gcmtitle=" + encodeURIComponent("Category:" + q.slice(4))
    : base + "generator=search&gsrnamespace=6&gsrlimit=" + (N + 8) + "&gsrsearch=" + encodeURIComponent(q + " filetype:bitmap");
  for (let t = 0; t < 4; t++) {
    const r = await fetch(u, { headers: { "User-Agent": "pose-probe/0.1 (local test script)" } });
    const j = await r.json();
    if (j.error) { await new Promise((r) => setTimeout(r, 6000)); continue; }
    const pages = Object.values((j.query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
    return pages.map((p) => p.imageinfo && p.imageinfo[0]).filter((i) => i && /jpeg|png/.test(i.mime) && i.width >= 500).slice(0, N).map((i) => i.thumburl || i.url);
  }
  return [];
}
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: findShell(), args: ["--mute-audio"] });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on("pageerror", () => {});
  await p.goto("http://127.0.0.1:8765/pose-photo.html"); await p.waitForTimeout(500);
  await p.evaluate(async () => { window.__lmk = await __pp.landmarker(); });
  const all = {};
  for (let qi = 0; qi < QS.length; qi++) {
    const q = QS[qi]; let urls = [];
    try { urls = await search(q); } catch (e) { console.log("搜尋失敗", q, e.message); continue; }
    const rows = await p.evaluate(async ({ urls, q }) => {
      document.body.innerHTML = ""; document.body.style.cssText = "margin:0;background:#222;color:#fff;font:12px/1.25 monospace;overflow:auto;height:auto;user-select:text";
      document.documentElement.style.cssText = "height:auto;overflow:auto";
      const h = document.createElement("div"); h.textContent = q; h.style.cssText = "font-size:18px;padding:4px"; document.body.append(h);
      const wrap = document.createElement("div"); wrap.style.cssText = "display:grid;grid-template-columns:repeat(6,1fr);gap:4px;padding:4px"; document.body.append(wrap);
      const out = [];
      const IDX = [[11, 13, 15, 23, 25, 27], [12, 14, 16, 24, 26, 28]];
      for (const url of urls) {
        const cell = document.createElement("div"); wrap.append(cell);
        try {
          const img = new Image(); img.crossOrigin = "anonymous"; img.src = url; await img.decode();
          const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
          cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
          const c = cv.getContext("2d"); c.drawImage(img, 0, 0, cv.width, cv.height);
          const res = window.__lmk.detect(cv), lm = __pp.pick(res.landmarks || []);
          cv.style.cssText = "width:100%;display:block"; cell.append(cv);
          const t = document.createElement("div"); cell.append(t);
          if (!lm) { t.textContent = "找不到人"; out.push({ url, none: true }); continue; }
          const W = cv.width, H = cv.height, P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility });
          let S = IDX.map((ix) => ix.map(P)); if (S[0][0].x > S[1][0].x) S = [S[1], S[0]];
          const ang = (a, b) => Math.round(Math.atan2(b.x - a.x, b.y - a.y) * 180 / Math.PI);
          const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          const sm = mid(S[0][0], S[1][0]), hm = mid(S[0][3], S[1][3]);
          const lean = Math.round(Math.atan2(sm.x - hm.x, hm.y - sm.y) * 180 / Math.PI), tl = Math.hypot(sm.x - hm.x, sm.y - hm.y);
          const ankY = Math.max(S[0][5].y, S[1][5].y), ratio = (ankY - hm.y) / tl;
          const seg = [[0, 1, "ua"], [1, 2, "fa"], [3, 4, "th"], [4, 5, "sh"]];
          const f = { lean, ratio: +ratio.toFixed(2), shW: +(Math.abs(S[0][0].x - S[1][0].x) / tl).toFixed(2) };
          c.lineWidth = Math.max(3, W * 0.008); c.lineCap = "round";
          c.strokeStyle = "#fff"; c.beginPath(); c.moveTo(sm.x, sm.y); c.lineTo(hm.x, hm.y); c.stroke();
          S.forEach((sd, i) => seg.forEach(([a, b, n]) => {
            const vis = sd[a].v >= 0.5 && sd[b].v >= 0.5; f[n + i] = ang(sd[a], sd[b]) + (vis ? "" : "?");
            c.strokeStyle = vis ? (i ? "#ff5a7a" : "#3fe08a") : "rgba(255,255,0,.5)"; c.beginPath(); c.moveTo(sd[a].x, sd[a].y); c.lineTo(sd[b].x, sd[b].y); c.stroke();
          }));
          t.textContent = `L${f.lean} R${f.ratio} w${f.shW} | ua ${f.ua0}/${f.ua1} fa ${f.fa0}/${f.fa1} | th ${f.th0}/${f.th1} sh ${f.sh0}/${f.sh1}`;
          out.push({ url, ...f });
        } catch (e) { cell.textContent = "載入失敗 " + e.message; out.push({ url, err: e.message }); }
      }
      return out;
    }, { urls, q });
    all[q] = rows;
    await p.waitForTimeout(200);
    await p.screenshot({ path: path.join(OUT, `q${String(qi).padStart(2, "0")}.jpg`), fullPage: true, type: "jpeg", quality: 70 });
    console.log(q, "→", rows.length, "張，找不到人", rows.filter((r) => r.none).length, "載入失敗", rows.filter((r) => r.err).length);
  }
  fs.writeFileSync(path.join(OUT, "probe.json"), JSON.stringify(all, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
