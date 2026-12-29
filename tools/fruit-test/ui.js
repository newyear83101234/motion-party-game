// 水果合合樂畫面測試：獨立 headless Chromium（不碰共用瀏覽器、靜音）
// 先開本機伺服器（8765），用法：node tools/fruit-test/ui.js [輸出資料夾]；FM_URL 可指到線上
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
function findShell() {
  const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
  const d = fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop();
  return path.join(base, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}
const URL = process.env.FM_URL || "http://127.0.0.1:8765/fruit.html";
const OUT = process.argv[2] || path.join(process.env.TEMP, "fm-shots");
fs.mkdirSync(OUT, { recursive: true });
const results = []; let bad = 0;
const check = (name, ok, info = "") => { if (!ok) bad++; results.push((ok ? "✅ " : "❌ ") + name + (info ? "  " + info : "")); };
const VIEWS = { phone: [390, 844], small: [360, 640], tablet: [820, 1180], land: [1280, 720], phoneLand: [844, 390] };

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: findShell(), args: ["--mute-audio"] });
  const errs = [];
  const open = async (vn, q = "?seed=7") => {
    const [w, h] = VIEWS[vn];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(vn + " PAGEERR " + e.message));
    p.on("console", (m) => { if (m.type() === "error") errs.push(vn + " CONSOLE " + m.text().slice(0, 160)); });
    await p.goto(URL + q); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(500);
    return { ctx, p, w, h };
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + ".png") });
  // 把盒子座標換成螢幕座標
  const toScreen = (v, lx, ly) => { const LCY = (-0.47 + 1.3) / 2, dx = (lx - 0.5) * v.s, dy = (ly - LCY) * v.s, c = Math.cos(v.rot), s = Math.sin(v.rot); return [v.cx + dx * c - dy * s, v.cy + dx * s + dy * c]; };

  // ===== 手機直式：單人完整流程 =====
  {
    const { ctx, p } = await open("phone");
    await p.waitForTimeout(1500); await shot(p, "phone-01-menu");
    check("主選單顯示", await p.evaluate(() => __fm.state === "menu" && document.getElementById("sMenu").classList.contains("on")));
    check("沒存檔時不顯示「接著玩」", await p.evaluate(() => getComputedStyle(document.getElementById("bCont")).display === "none"));
    await p.click("#bSolo"); await p.waitForTimeout(300);
    let i = (await p.evaluate(() => __fm.info()))[0];
    check("開始單人", await p.evaluate(() => __fm.state === "play" && __fm.mode === "solo") && i.n === 0);
    // 真的用觸控點：點左邊 → 水果掉在左邊
    const [sx, sy] = toScreen(i.view, 0.2, 0.6);
    await p.touchscreen.tap(sx, sy); await p.waitForTimeout(900);
    i = (await p.evaluate(() => __fm.info()))[0];
    const b0 = await p.evaluate(() => { const b = __fm.world(0).bodies[0]; return b && { x: b.x, y: b.y }; });
    check("點一下放下水果，落在點的位置", i.n === 1 && b0 && Math.abs(b0.x - 0.2) < 0.06 && b0.y > 1.0, JSON.stringify(b0));
    // 拖曳瞄準再放開（滑鼠）
    const [mx, my] = toScreen(i.view, 0.5, 0.5), [mx2] = toScreen(i.view, 0.85, 0.5);
    await p.mouse.move(mx, my); await p.mouse.down(); await p.mouse.move(mx2, my, { steps: 5 }); await p.waitForTimeout(80);
    const aim = (await p.evaluate(() => __fm.info()))[0].aim; await shot(p, "phone-02-aim");
    await p.mouse.up(); await p.waitForTimeout(800);
    check("拖曳會移動瞄準位置", Math.abs(aim - 0.85) < 0.05, "aim=" + aim.toFixed(3));
    check("放開後放下第二顆", (await p.evaluate(() => __fm.info()))[0].n === 2);
    // 連點太快：冷卻中不會多放
    await p.evaluate(() => { const w = __fm.world(0); w.cool = 0; });
    const n0 = (await p.evaluate(() => __fm.info()))[0].n;
    await p.touchscreen.tap(sx, sy); await p.touchscreen.tap(sx, sy); await p.touchscreen.tap(sx, sy); await p.waitForTimeout(150);
    check("連點三下只放一顆", (await p.evaluate(() => __fm.info()))[0].n - n0 === 1);
    // 合成：放兩顆一樣的在同一個位置
    await p.waitForTimeout(400);
    await p.evaluate(() => { const w = __fm.world(0); w.bodies = []; w.score = 0; w.cool = 0; w.cur = 2; w.drop(0.5); __fm.fast(70); w.cool = 0; w.cur = 2; w.drop(0.5); __fm.fast(30); });
    await p.waitForTimeout(250); await shot(p, "phone-03-merge");
    await p.waitForTimeout(600);
    i = (await p.evaluate(() => __fm.info()))[0];
    check("兩顆草莓合成一顆橘子、得 6 分", i.n === 1 && i.tiers[0] === 3 && i.score === 6, JSON.stringify({ n: i.n, t: i.tiers, s: i.score }));
    // 隨機玩一陣子，看畫面
    await p.evaluate(() => { const w = __fm.world(0); let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 40; k++) { w.cool = 0; w.drop(r()); __fm.fast(30); if (w.over) break; } });
    await p.waitForTimeout(400); await shot(p, "phone-04-play");
    // 暫停 → 繼續 → 暫停 → 回主選單 → 接著玩
    await p.click("#bPause"); await p.waitForTimeout(250); await shot(p, "phone-05-pause");
    check("暫停", await p.evaluate(() => __fm.state === "pause"));
    const t1 = await p.evaluate(() => __fm.world(0).t); await p.waitForTimeout(300);
    check("暫停時遊戲不會動", (await p.evaluate(() => __fm.world(0).t)) === t1);
    await p.click("#bResume"); await p.waitForTimeout(200); check("繼續", await p.evaluate(() => __fm.state === "play"));
    const sc = (await p.evaluate(() => __fm.info()))[0];
    await p.click("#bPause"); await p.click("#bQuit"); await p.waitForTimeout(300); await shot(p, "phone-06-menu-cont");
    check("回主選單後有「接著玩」", await p.evaluate(() => __fm.state === "menu" && getComputedStyle(document.getElementById("bCont")).display !== "none"), await p.evaluate(() => document.getElementById("contInfo").textContent));
    await p.reload(); await p.waitForTimeout(500);
    await p.click("#bCont"); await p.waitForTimeout(300);
    i = (await p.evaluate(() => __fm.info()))[0];
    check("重新整理後接著玩：分數與水果數一樣", i.score === sc.score && i.n === sc.n, `${i.score}/${sc.score} ${i.n}/${sc.n}`);
    // 壞存檔不會當掉
    await p.evaluate(() => __fm.toMenu()); await p.evaluate(() => localStorage.setItem("fm_save", "{\"v\":1,\"s\":\"x\",\"b\":5}")); await p.reload(); await p.waitForTimeout(500);
    check("壞存檔：主選單正常、不顯示接著玩", await p.evaluate(() => __fm.state === "menu" && localStorage.getItem("fm_save").includes("\"x\"") && getComputedStyle(document.getElementById("bCont")).display === "none"));
    // 結束畫面
    await p.click("#bSolo"); await p.waitForTimeout(200);
    await p.evaluate(() => { const w = __fm.world(0); for (let k = 0; k < 300 && !w.over; k++) { w.cool = 0; w.cur = 4; w.drop(0.5); __fm.fast(25); } });
    await p.waitForTimeout(500); await shot(p, "phone-07-ending");
    check("堆滿後進入結束演出", await p.evaluate(() => __fm.state === "ending" || __fm.state === "over"));
    await p.waitForTimeout(1600); await shot(p, "phone-08-over");
    const ov = await p.evaluate(() => ({ st: __fm.state, score: document.getElementById("overScore").textContent, best: __fm.best, rec: getComputedStyle(document.getElementById("newRec")).display, sc: __fm.world(0).score, save: localStorage.getItem("fm_save") }));
    check("結束畫面：分數、新紀錄、最高分有存", ov.st === "over" && ov.sc > 0 && ov.best === ov.sc && ov.rec === "block" && ov.save === null, JSON.stringify(ov));
    await p.click("#bAgain"); await p.waitForTimeout(300);
    i = (await p.evaluate(() => __fm.info()))[0];
    check("再玩一次：重新開始", await p.evaluate(() => __fm.state === "play") && i.n === 0 && i.score === 0);
    // 破紀錄後按暫停→重新開始：紀錄不會不見
    await p.evaluate(() => { __fm.world(0).score = 99999; __fm.world(0).drops = 3; }); await p.click("#bPause"); await p.click("#bRestart"); await p.waitForTimeout(200);
    check("破紀錄後重新開始：最高分有記住", await p.evaluate(() => __fm.best === 99999 && JSON.parse(localStorage.getItem("fm_best")) === 99999));
    // 有上次進度時按「重新開始一局」要按兩次
    await p.evaluate(() => { const w = __fm.world(0); w.cool = 0; w.drop(0.5); __fm.fast(60); }); await p.click("#bPause"); await p.click("#bQuit"); await p.waitForTimeout(200);
    await p.click("#bSolo"); await p.waitForTimeout(150);
    check("有進度時按重新開始一局：先問一次", await p.evaluate(() => __fm.state === "menu" && document.getElementById("bSolo").textContent.includes("再按一次") && !!localStorage.getItem("fm_save")));
    await p.click("#bSolo"); await p.waitForTimeout(200);
    check("再按一次才真的重開", await p.evaluate(() => __fm.state === "play" && __fm.info()[0].n === 0 && !localStorage.getItem("fm_save")));
    // 切到背景會自動暫停
    await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: true, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
    check("切到背景自動暫停", await p.evaluate(() => __fm.state === "pause"));
    await p.evaluate(() => { Object.defineProperty(document, "hidden", { value: false, configurable: true }); });
    await ctx.close();
  }

  // ===== 各種螢幕：版面不超出畫面 =====
  for (const vn of Object.keys(VIEWS)) {
    const { ctx, p, w, h } = await open(vn);
    if (vn !== "phone") { await p.waitForTimeout(800); await shot(p, vn + "-01-menu"); }
    const card = await p.evaluate(() => { const r = document.querySelector("#sMenu .card").getBoundingClientRect(), b = document.getElementById("bHome").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, sh: document.querySelector("#sMenu .card").scrollHeight, ch: document.querySelector("#sMenu .card").clientHeight, bb: b.bottom }; });
    check(vn + " 主選單卡片在畫面內", card.top >= 0 && card.bottom <= h + 1, JSON.stringify(card));
    await p.click("#bSolo"); await p.waitForTimeout(200);
    await p.evaluate(() => { const w = __fm.world(0); let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 28; k++) { w.cool = 0; w.drop(r()); __fm.fast(28); } w.cool = 0; });
    await p.waitForTimeout(500); await shot(p, vn + "-02-solo");
    const v = (await p.evaluate(() => __fm.info()))[0].view;
    const [x0, y0] = toScreen(v, -0.05, -0.47), [x1, y1] = toScreen(v, 1.05, 1.3);
    check(vn + " 單人盒子在畫面內", x0 >= -1 && y0 >= -1 && x1 <= w + 1 && y1 <= h + 1, `s=${v.s.toFixed(0)} (${x0.toFixed(0)},${y0.toFixed(0)})-(${x1.toFixed(0)},${y1.toFixed(0)})`);
    // 對戰
    await p.click("#bPause"); await p.click("#bQuit"); await p.click("#bVs"); await p.waitForTimeout(250); await shot(p, vn + "-03-vshelp");
    await p.click("#bVsGo"); await p.waitForTimeout(250);
    let I = await p.evaluate(() => __fm.info());
    check(vn + " 對戰開始：兩個盒子、同樣的第一顆水果", I.length === 2 && I[0].cur === I[1].cur && I[0].next === I[1].next);
    let inside = true; for (const q of I) { const [a, b] = toScreen(q.view, -0.05, -0.47), [c, d] = toScreen(q.view, 1.05, 1.3); if (Math.min(a, c) < -1 || Math.min(b, d) < -1 || Math.max(a, c) > w + 1 || Math.max(b, d) > h + 1) inside = false; }
    check(vn + " 對戰兩個盒子都在畫面內", inside, I.map((q) => q.view.s.toFixed(0)).join("/"));
    // 兩根手指同時各點自己那邊（真的多點觸控）
    const A = toScreen(I[0].view, 0.25, 0.6), B = toScreen(I[1].view, 0.75, 0.6);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: A[0], y: A[1], id: 1 }, { x: B[0], y: B[1], id: 2 }] });
    await p.waitForTimeout(60);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await p.waitForTimeout(900);
    const bb = await p.evaluate(() => [0, 1].map((k) => { const b = __fm.world(k).bodies[0]; return b ? +b.x.toFixed(2) : null; }));
    check(vn + " 兩人同時點：各自放在自己點的位置", bb[0] !== null && bb[1] !== null && Math.abs(bb[0] - 0.25) < 0.06 && Math.abs(bb[1] - 0.75) < 0.06, JSON.stringify(bb));
    await p.evaluate(() => { let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 22; k++) { for (const i of [0, 1]) { const w = __fm.world(i); w.cool = 0; w.drop(r()); } __fm.fast(28); } });
    await p.waitForTimeout(400); await shot(p, vn + "-04-vs");
    if (vn === "phone" || vn === "land") {
      // 攻擊：紅隊合出檸檬 → 藍隊收到一顆小藍莓
      const bestBefore = await p.evaluate(() => __fm.best);
      await p.evaluate(() => { for (const i of [0, 1]) { const w = __fm.world(i); w.bodies = []; w.score = 0; w.garbage = 0; } const w = __fm.world(0); w.cool = 0; w.cur = 3; w.drop(0.5); __fm.fast(70); w.cool = 0; w.cur = 3; w.drop(0.5); __fm.fast(60); });
      I = await p.evaluate(() => __fm.info());
      check(vn + " 紅隊合出檸檬 → 藍隊多一顆小藍莓", I[0].tiers.join() === "4" && I[1].tiers.join() === "0", JSON.stringify([I[0].tiers, I[1].tiers]));
      // 藍隊滿出來 → 紅隊贏
      await p.evaluate(() => { const w = __fm.world(1); for (let k = 0; k < 300 && !w.over; k++) { w.cool = 0; w.cur = 4; w.drop(0.5); __fm.fast(25); } });
      await p.waitForTimeout(500); await shot(p, vn + "-05-vs-ending"); await p.waitForTimeout(1600); await shot(p, vn + "-06-vs-over");
      const r = await p.evaluate(() => ({ st: __fm.state, win: __fm.winner, title: document.getElementById("overTitle").textContent, best: __fm.best }));
      check(vn + " 藍隊滿出來 → 紅隊獲勝；對戰不影響單人最高分", r.st === "over" && r.win === 0 && r.title.includes("紅隊") && r.best === bestBefore, JSON.stringify(r) + " 對戰前 " + bestBefore);
      await p.click("#bAgain"); await p.waitForTimeout(250);
      I = await p.evaluate(() => __fm.info());
      check(vn + " 再比一次", I.length === 2 && I[0].n === 0 && I[1].n === 0 && await p.evaluate(() => __fm.state === "play"));
    }
    if (vn === "land") {
      // 鍵盤：紅隊 A/D/S、藍隊 方向鍵
      const a0 = (await p.evaluate(() => __fm.info())).map((q) => q.aim);
      await p.keyboard.down("KeyA"); await p.keyboard.down("ArrowRight"); await p.waitForTimeout(300); await p.keyboard.up("KeyA"); await p.keyboard.up("ArrowRight");
      const a1 = (await p.evaluate(() => __fm.info())).map((q) => q.aim);
      await p.keyboard.press("KeyS"); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(200);
      I = await p.evaluate(() => __fm.info());
      check("land 鍵盤：紅隊往左、藍隊往右、各放一顆", a1[0] < a0[0] - 0.05 && a1[1] > a0[1] + 0.05 && I[0].n === 1 && I[1].n === 1, JSON.stringify([a0, a1, I[0].n, I[1].n]));
      await p.keyboard.press("Escape"); check("land Esc 暫停", await p.evaluate(() => __fm.state === "pause"));
    }
    // 轉螢幕不會壞
    await p.setViewportSize({ width: h, height: w }); await p.waitForTimeout(300);
    I = await p.evaluate(() => __fm.info()); inside = true;
    for (const q of I) { const [a, b] = toScreen(q.view, -0.05, -0.47), [c, d] = toScreen(q.view, 1.05, 1.3); if (Math.min(a, c) < -1 || Math.min(b, d) < -1 || Math.max(a, c) > h + 1 || Math.max(b, d) > w + 1) inside = false; }
    check(vn + " 轉螢幕後盒子仍在畫面內", inside);
    await ctx.close();
  }

  check("沒有程式錯誤", errs.length === 0, errs.slice(0, 5).join(" | "));
  console.log(results.join("\n")); console.log(bad ? `\n有 ${bad} 項失敗` : `\n${results.length} 項全部通過`); console.log("截圖：" + OUT);
  await browser.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(results.join("\n")); console.error("測試中斷：", e); process.exit(2); });
