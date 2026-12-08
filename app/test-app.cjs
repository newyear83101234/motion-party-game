// 畫畫樂園 App 版測試：開 app/www（node app/build-www.mjs 產生的），模擬「iPad App 裡、完全沒網路」：
//   - 任何不是本機的請求都擋下來並記錄（App 不能連外）、任何 404 都記錄（檔案漏複製）
//   - 假的 window.Capacitor（檔案＋分享外掛），檢查存相簿真的走原生分享、而且要先過家長關卡
// 用法：node app/test-app.cjs   （會自己開本機伺服器 127.0.0.1:8766，跑完關掉）
const path = require("path"), fs = require("fs"), { spawn, execSync } = require("child_process");
const G = execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
function findShell() {
  const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
  const d = fs.readdirSync(base).filter(n => n.startsWith("chromium_headless_shell-")).sort().pop();
  return path.join(base, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}
const WWW = path.join(__dirname, "www"), PORT = 8766, URL0 = `http://127.0.0.1:${PORT}/index.html`;
const OUT = process.argv[2] || path.join(process.env.TEMP, "draw-app-shots");
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, info = "") => results.push((ok ? "✅ " : "❌ ") + name + (info ? "  " + info : ""));
let server = null, browser = null;
const finish = code => { console.log(results.join("\n")); const bad = results.filter(r => r.startsWith("❌")).length;
  console.log(`\n${results.length - bad}/${results.length} 通過`); try { browser && browser.close(); } catch { } try { server && server.kill(); } catch { } process.exit(code ?? (bad ? 1 : 0)); };
process.on("uncaughtException", e => { results.push("💥 中途當掉：" + String(e && e.message || e).split("\n")[0]); finish(1); });
process.on("unhandledRejection", e => { results.push("💥 中途當掉：" + String(e && e.message || e).split("\n")[0]); finish(1); });

// 國字數字 → 數字（關卡題目用：三～九、十二～二十九）
const D = "零一二三四五六七八九";
function zhNum(s) { if (!s.includes("十")) return D.indexOf(s); const [a, b] = s.split("十"); return (a ? D.indexOf(a) : 1) * 10 + (b ? D.indexOf(b) : 0); }

(async () => {
  if (!fs.existsSync(path.join(WWW, "index.html"))) { results.push("❌ 沒有 app/www：先執行 node app/build-www.mjs"); finish(1); }
  server = spawn("python", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: WWW, stdio: "ignore" });
  for (let i = 0; i < 50; i++) { try { await fetch(URL0); break; } catch { await new Promise(r => setTimeout(r, 200)); } }

  browser = await chromium.launch({ headless: true, executablePath: findShell(), args: ["--mute-audio"] });
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const outside = [], missing = [], errs = [];
  await ctx.route("**/*", r => { const u = r.request().url(); if (u.startsWith(`http://127.0.0.1:${PORT}/`) || u.startsWith("data:") || u.startsWith("blob:")) return r.continue(); outside.push(u); return r.abort(); });
  // 假的 Capacitor 原生橋接（真的 App 裡由 iOS 在頁面最前面注入）
  await ctx.addInitScript(() => {
    window.__calls = [];
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
      Filesystem: { writeFile: async o => { __calls.push(["write", o.path, o.directory, o.data.length, o.data.slice(0, 8)]); return { uri: "file:///cache/" + o.path }; },
        deleteFile: async o => { __calls.push(["delete", o.path]); } },
      Share: { share: async o => { __calls.push(["share", o.files]); if (window.__shareCancel) throw new Error("Share canceled"); return {}; } } } };
  });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push("PAGEERR " + e.message));
  p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE " + m.text().slice(0, 160)); });
  p.on("response", r => { if (r.status() >= 400) missing.push(r.status() + " " + r.url().replace(`http://127.0.0.1:${PORT}/`, "")); });

  await p.goto(URL0);
  await p.waitForFunction(() => document.querySelectorAll("#themes .theme").length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(800);
  const themes = await p.evaluate(() => [...document.querySelectorAll("#themes .theme")].map(b => b.textContent.trim()));
  check("首頁 6 個主題、沒有獵魔女團", themes.length === 6 && !themes.join().includes("獵魔"), themes.join("、"));
  const arts = await p.evaluate(() => __draw && (window.__draw.renderHome, document.querySelectorAll("#arts .card").length));
  check("首頁有線稿卡片", arts > 0, "n=" + arts);
  check("線稿清單 36 張、沒有 kpop", await p.evaluate(async () => { const j = await (await fetch("IMAGE/draw/lineart/index.json")).json(); return j.arts.filter(a => !a.test).length === 36 && !JSON.stringify(j).includes("kpop"); }));
  check("「加入主畫面」提示鈕在 App 裡藏起來", await p.evaluate(() => getComputedStyle(document.querySelector("#gTip")).display === "none"));
  check("App 字型有關卡用字", await p.evaluate(async () => { await document.fonts.load('30px "Huninn"', "請大人來回答乘以"); return document.fonts.check('30px "Huninn"', "請大人來回答乘以"); }));

  // ── 家長關卡：設定齒輪 ──
  const gateOn = () => p.evaluate(() => !!document.querySelector(".app-gate:not(.bye)"));
  const setOn = () => p.evaluate(() => document.querySelector(".setwrap").classList.contains("on"));
  async function answer(ok) {
    const q = await p.locator(".app-gate .ag-q").textContent();
    const m = q.match(/^(.+) 乘以 (.+) 等於多少？$/);
    const v = m ? zhNum(m[1]) * zhNum(m[2]) : NaN;
    for (const ch of String(ok ? v : v + 1)) await p.tap(`.app-gate .ag-key:text-is("${ch}")`);
    await p.tap(".app-gate .ag-key.ok");
    await p.waitForTimeout(400);
    return { q, v };
  }
  await p.tap("#tSet"); await p.waitForTimeout(300);
  check("按齒輪 → 先跳家長關卡、設定沒打開", await gateOn() && !(await setOn()));
  await p.screenshot({ path: path.join(OUT, "gate.png") });
  const { q, v } = await answer(false);
  check("答錯 → 關卡還在、換一題", await gateOn() && (await p.locator(".app-gate .ag-q").textContent()) !== q, `${q} = ${v}`);
  await p.tap(".app-gate .ag-close"); await p.waitForTimeout(400);
  check("按 ✖ → 關卡關掉、設定沒打開", !(await gateOn()) && !(await setOn()));
  await p.tap("#tSet"); await p.waitForTimeout(300);
  await answer(false); await answer(false); await p.waitForTimeout(400);   // 前面已經錯 1 次：按 ✖ 重開不會歸零，再錯 2 次就鎖
  check("答錯次數跨關卡累計（✖ 關掉重開躲不掉）：共錯 3 次 → 關卡自己關掉", !(await gateOn()) && !(await setOn()));
  await p.tap("#tSet"); await p.waitForTimeout(300);
  const lockTxt = await p.evaluate(() => document.querySelector(".app-gate .ag-q")?.textContent || "");
  check("連錯 3 次後 1 分鐘內再按 → 只顯示「請稍後再試」、沒有新題目", lockTxt.includes("秒後再試") && await p.locator(".app-gate .ag-key").count() === 0, lockTxt);
  check("鎖定時間有存起來（把 App 滑掉重開也還在鎖）", await p.evaluate(() => +localStorage.getItem("drawAppGateLock") > Date.now()));
  await p.waitForTimeout(2900);
  check("冷卻提示自己關掉、設定沒打開", !(await gateOn()) && !(await setOn()));
  await p.evaluate(() => { const real = Date.now.bind(Date), t0 = real(); Date.now = () => t0 + 61000 + (real() - t0); });   // 測試用：把時鐘撥到 1 分鐘後
  await p.tap("#tSet"); await p.waitForTimeout(300);
  await answer(true);
  check("答對 → 設定打開", !(await gateOn()) && await setOn());
  check("設定裡有 ℹ️ 關於／隱私權政策", await p.locator("#tAbout").count() === 1);
  await p.tap("#tSet"); await p.waitForTimeout(300);
  check("再按齒輪 → 直接收起來（不用再答題）", !(await gateOn()) && !(await setOn()));
  await p.tap("#tSet"); await p.waitForTimeout(300); await answer(true);
  await p.tap("#tAbout"); await p.waitForTimeout(400);
  const aboutTxt = await p.evaluate(() => document.querySelector(".app-about")?.textContent || "");
  check("關於頁：有隱私權政策、寫明不收集資料", aboutTxt.includes("隱私權政策") && aboutTxt.includes("不收集任何資料"));
  await p.screenshot({ path: path.join(OUT, "about.png") });
  await p.tap(".app-about .ag-close"); await p.waitForTimeout(400);

  // ── 存到相簿：draw-gallery.js 的 saveToPhotos 改走 DrawApp ──
  check("saveToPhotos 已改成 App 版", await p.evaluate(() => __draw.G.saveToPhotos.toString().includes("DrawApp")));
  const blobJs = () => { const c = document.createElement("canvas"); c.width = c.height = 40; c.getContext("2d").fillRect(0, 0, 20, 20); return new Promise(r => c.toBlob(r, "image/png")); };
  await p.evaluate(async mk => { window.__r = null; const b = await (new Function("return (" + mk + ")()"))(); __draw.G.saveToPhotos(b, "畫畫樂園-測試.png").then(r => { window.__r = r; }); }, blobJs.toString());
  await p.waitForTimeout(400);
  check("按存相簿 → 先跳家長關卡、還沒呼叫原生", await gateOn() && (await p.evaluate(() => __calls.length)) === 0);
  await p.tap(".app-gate .ag-close"); await p.waitForTimeout(400);
  check("關卡按 ✖ → 回傳 cancel、沒有呼叫原生", (await p.evaluate(() => __r)) === "cancel" && (await p.evaluate(() => __calls.length)) === 0);
  await p.evaluate(async mk => { window.__r = null; const b = await (new Function("return (" + mk + ")()"))(); __draw.G.saveToPhotos(b, "畫畫樂園-測試.png").then(r => { window.__r = r; }); }, blobJs.toString());
  await p.waitForTimeout(400); await answer(true); await p.waitForTimeout(400);
  const calls = await p.evaluate(() => __calls);
  check("答對 → 寫暫存檔（PNG base64）→ 開分享選單 → 刪暫存檔 → 回傳 saved",
    (await p.evaluate(() => __r)) === "saved" && calls[0]?.[0] === "write" && calls[0][2] === "CACHE" && calls[0][4] === "iVBORw0K"
    && calls[1]?.[0] === "share" && calls[1][1][0] === "file:///cache/畫畫樂園-測試.png" && calls[2]?.[0] === "delete", JSON.stringify(calls).slice(0, 200));
  await p.evaluate(async mk => { window.__calls = []; window.__shareCancel = true; window.__r = null; const b = await (new Function("return (" + mk + ")()"))(); __draw.G.saveToPhotos(b).then(r => { window.__r = r; }); }, blobJs.toString());
  await p.waitForTimeout(400); await answer(true); await p.waitForTimeout(400);
  check("分享選單按取消 → 回傳 cancel（不跳錯誤）、暫存檔照樣刪", (await p.evaluate(() => __r)) === "cancel" && (await p.evaluate(() => __calls.map(c => c[0]).join())) === "write,share,delete");

  // ── 開一張線稿畫幾筆、完成，確認主要流程在 App 版能跑 ──
  await p.tap("#arts .card >> nth=0"); await p.waitForTimeout(400);
  if (await p.locator("#pickNew").isVisible().catch(() => false)) await p.tap("#pickNew");
  await p.waitForFunction(() => document.querySelector("#paint.on") && window.__draw.board.labels, null, { timeout: 20000 });
  const box = await p.locator("#stage canvas").first().boundingBox();
  for (let i = 0; i < 3; i++) { await p.touchscreen.tap(box.x + box.width * (0.4 + i * 0.05), box.y + box.height * 0.5); }
  await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, "paint.png") });
  check("App 版可以開線稿畫畫", await p.evaluate(() => document.querySelector("#paint").classList.contains("on")));

  check("完全沒有連外請求（離線可用）", outside.length === 0, outside.slice(0, 5).join(" "));
  check("沒有 404（檔案都有複製進 App）", missing.length === 0, missing.slice(0, 8).join(" | "));
  check("沒有頁面錯誤", errs.length === 0, errs.slice(0, 5).join(" | "));
  finish();
})();
