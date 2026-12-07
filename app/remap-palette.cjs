// App 版改過的線稿（例：vehicle-2 火車拿掉笑臉），區塊編號會變，原本的魔法筆配色表對不上就失效。
// 這支把「舊線稿的配色」搬到「新線稿」：新圖每一塊取它在舊圖裡最多像素落在哪一塊，就用那塊的顏色。
// 用法：先 node app/build-www.mjs（www 裡要有新線稿），再
//   node app/remap-palette.cjs vehicle-2
// 輸出 app/overlay/IMAGE/draw/lineart/palette/<id>.json，然後再 build 一次。
const path = require("path"), fs = require("fs"), { spawn, execSync } = require("child_process");
const G = execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const ID = process.argv[2];
if (!ID) { console.error("用法：node app/remap-palette.cjs <線稿 id>"); process.exit(1); }
const ROOT = path.resolve(__dirname, ".."), WWW = path.join(__dirname, "www"), PORT = 8767;
const ORIG = path.join(ROOT, "IMAGE/draw/lineart", ID + ".png");
const OLDPAL = path.join(ROOT, "IMAGE/draw/lineart/palette", ID + ".json");
const OUT = path.join(__dirname, "overlay/IMAGE/draw/lineart/palette", ID + ".json");
const TMP = path.join(WWW, "_orig-" + ID + ".png");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const oldPal = JSON.parse(fs.readFileSync(OLDPAL, "utf8"));
  fs.copyFileSync(ORIG, TMP);
  const server = spawn("python", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: WWW, stdio: "ignore" });
  let b;
  try {
    await sleep(1500);
    b = await chromium.launch({ headless: true, args: ["--mute-audio"] });
    const p = await (await b.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
    await p.addInitScript(() => { try { localStorage.setItem("draw-hinted", "1"); } catch {} });
    await p.goto(`http://127.0.0.1:${PORT}/index.html`);
    await p.waitForFunction(() => window.__draw && document.querySelector("#arts .card"), null, { timeout: 20000 });
    const r = await p.evaluate(async ([id, tmp]) => {
      const a = (await (await fetch("IMAGE/draw/lineart/index.json")).json()).arts.find(x => x.id === id);
      if (!(await __draw.startArt({ ...a, id: "_old", url: tmp }))) return { err: "舊圖開不起來" };
      const L0 = Int32Array.from(__draw.board.labels), n0 = __draw.board.boxes.length, W0 = __draw.board.W;
      if (!(await __draw.startArt(a))) return { err: "新圖開不起來" };
      const B = __draw.board, L1 = B.labels, n1 = B.boxes.length;
      if (B.W !== W0) return { err: "尺寸不同" };
      const votes = Array.from({ length: n1 }, () => new Map());
      for (let i = 0; i < L1.length; i++) {
        const k = L1[i], o = L0[i];
        if (k < 0 || o < 0) continue;
        const m = votes[k]; m.set(o, (m.get(o) || 0) + 1);
      }
      const map = votes.map(m => { let best = -1, bc = 0; for (const [o, c] of m) if (c > bc) { bc = c; best = o; } return best; });
      return { n0, n1, map };
    }, [ID, "_orig-" + ID + ".png"]);
    if (r.err) throw new Error(r.err);
    if (r.n0 !== oldPal.n) throw new Error(`舊圖區塊 ${r.n0} 跟舊配色表 ${oldPal.n} 對不上`);
    const c = r.map.map(o => (o >= 0 ? oldPal.c[o] : null));
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify({ v: 1, n: r.n1, c }));
    console.log(`✅ ${ID}：舊 ${r.n0} 塊 → 新 ${r.n1} 塊，沒對到顏色 ${c.filter(x => !x).length} 塊 → ${path.relative(ROOT, OUT)}`);
  } finally {
    if (b) await b.close();
    server.kill();
    fs.rmSync(TMP, { force: true });
  }
})().catch(e => { console.error("❌", e.message); process.exitCode = 1; });
