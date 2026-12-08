// 方塊爆破 v9 測試：連擊提示條、救連擊發光、追分目標、超過別人、每 5 連加成、結束畫面的「差幾分」
// 排行榜用假資料（攔截網路），結果固定、也不會碰到真的榜。用法：BB_URL=... node tools/bb-test/combo.js [截圖資料夾]
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
const exe = path.join(base, fs.readdirSync(base).filter(n => n.startsWith("chromium_headless_shell-")).sort().pop(), "chrome-headless-shell-win64", "chrome-headless-shell.exe");
const URL = process.env.BB_URL || "http://127.0.0.1:8765/blocks.html";
const OUT = process.argv[2] || path.join(process.env.TEMP, "bb-combo");
fs.mkdirSync(OUT, { recursive: true });
let bad = 0;
const check = (n, ok, info = "") => { if (!ok) bad++; console.log((ok ? "✅ " : "❌ ") + n + "  " + info); };
const BOARD = [["大魔王", 90000], ["宸妤", 18017], ["名字有八個字喔", 5781], ["小明", 1000]].map(([name, score]) => ({ name, score, moves: 100, updated_at: "2026-12-01T00:00:00Z", is_me: false }));
const VPS = [["phone", 390, 844], ["small", 360, 640], ["se", 320, 568], ["land", 844, 390], ["ipad", 1024, 768], ["ipadv", 820, 1180]];

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: exe, args: ["--mute-audio"] });
  try {
    for (const [vn, width, height] of VPS) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true });
      await ctx.addInitScript(() => { try { if (!localStorage.getItem("bb_players")) { const id = "00000000-0000-4000-8000-0000000000aa"; localStorage.setItem("bb_players", JSON.stringify([{ id, n: "測試", b: 3000 }])); localStorage.setItem("bb_cur", JSON.stringify(id)); localStorage.setItem("bb_tut", "1"); } } catch (e) {} });
      await ctx.route("**/rest/v1/rpc/**", r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(r.request().url().includes("bb_board") ? BOARD : [{ rank: 4, best: 3000, players: 5 }]) }));
      const p = await ctx.newPage(), errs = [];
      p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
      const shot = n => p.screenshot({ path: path.join(OUT, `${vn}-${n}.png`) });
      await p.goto(URL); await p.waitForTimeout(500); await p.click("#bClassic"); await p.waitForTimeout(900);
      // 盤面：第 7 列差一格；托盤：單格（能消）、2×2（不能消）、直 5
      const setup = (combo, since, score) => p.evaluate(([combo, since, score]) => {
        const S = __bb.game.S;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) S.grid[r][c] = r === 7 && c !== 2 ? { k: (c * 2) % 7, gem: null } : r === 6 && c < 5 && c !== 2 ? { k: 3, gem: null } : null;
        S.tray = [{ id: "o1", k: 2, gems: null }, { id: "o2", k: 4, gems: null }, { id: "i3h", k: 6, gems: null }];
        S.combo = combo; S.sinceClear = since; if (score != null) S.score = score; S.moves++;
      }, [combo, since, score]);
      const st = () => p.evaluate(() => ({ combo: __bb.game.S.combo, since: __bb.game.S.sinceClear, danger: __bb.danger, lines: __bb.trayInfo().lines, goal: __bb.goalText(), banners: __bb.banners, score: __bb.game.S.score }));
      await setup(4, 0, 500); await p.waitForTimeout(700); await shot("1-combo3");
      let s = await st(); check(vn + " 追分目標＝最近的小明", /差 501 分超過 小明/.test(s.goal) && !s.danger, s.goal);
      await p.evaluate(() => __bb.doPlace(1, 0, 0)); await p.evaluate(() => { __bb.game.S.tray[1] = { id: "o2", k: 4, gems: null }; __bb.doPlace(1, 0, 4); });
      await p.waitForTimeout(400); s = await st(); await shot("2-danger");
      check(vn + " 剩最後一塊：警告＋單格能救", s.danger && s.combo === 4 && s.lines[0] === 1 && s.lines[2] === 0, JSON.stringify(s));
      await p.evaluate(() => __bb.doPlace(2, 3, 0)); await p.waitForTimeout(250); s = await st(); await shot("3-lost");
      check(vn + " 沒救到就斷", s.combo === 0 && !s.danger);
      // 顯示的第 5 連擊（內部第 6 次）：加成橫幅＋超過名字長的人
      await setup(5, 2, 5700); await p.waitForTimeout(100);
      await p.evaluate(() => __bb.doPlace(0, 7, 2)); await p.waitForTimeout(80); s = await st();
      check(vn + " 第 5 連加成＋超過別人排隊出", s.combo === 6 && s.banners.some(b => /加成 ×1.5/.test(b)) && s.banners.some(b => /超過 名字有八個字喔/.test(b)), s.banners.join("｜"));
      await p.waitForTimeout(650); await shot("4-mile"); await p.waitForTimeout(1150); await shot("5-beat"); await p.waitForTimeout(1500);
      // 結束：差一點破紀錄（最高 3000、這局 2500）
      await p.evaluate(() => { const S = __bb.game.S;
        for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) S.grid[r][c] = (r + c) % 2 === 0 ? { k: (r + c) % 7, gem: null } : null;
        S.combo = 0; S.sinceClear = 0; S.score = 2499; S.tray = [{ id: "o1", k: 3, gems: null }, { id: "o3", k: 1, gems: null }, null]; __bb.doPlace(0, 0, 1); });
      await p.waitForTimeout(2300);
      const o = await p.evaluate(() => { const b = document.getElementById("bAgain").getBoundingClientRect(); return { cur: __bb.current, near: document.getElementById("overNear").textContent, stat: document.getElementById("overStat").textContent, againBottom: Math.round(b.bottom), h: innerHeight, againVisible: b.bottom <= innerHeight, ovf: document.documentElement.scrollWidth > document.documentElement.clientWidth }; });
      await shot("6-over");
      check(vn + " 結束畫面：只差 501 分破紀錄", o.cur === "sOver" && /只差 501 分就破紀錄/.test(o.near) && /Combo 5/.test(o.stat) && !o.ovf && o.againVisible, JSON.stringify(o));
      // 換成榜上有名的「小明」來玩：回來的榜把小明標成自己 → 不能叫他超過自己
      if (vn === "phone") {
        BOARD[3].is_me = true;
        await p.click("#overWho .chip.add"); await p.fill("#overWho .chipin", "小明"); await p.press("#overWho .chipin", "Enter");
        const now1 = await p.evaluate(() => document.getElementById("overNear").textContent); await p.waitForTimeout(500);
        const later = await p.evaluate(() => document.getElementById("overNear").textContent);
        check("換人後不會把自己當對手", !/小明/.test(now1 + later) && /名字有八個字喔/.test(later), `剛換「${now1}」→ 重抓後「${later}」`);
        BOARD[3].is_me = false;
      }
      // 快沒位置：盤面很滿 → 紅框提醒
      await p.evaluate(() => __bb.startClassic(true)); await p.waitForTimeout(500);
      await p.evaluate(() => { const S = __bb.game.S; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) S.grid[r][c] = (r * 3 + c) % 4 ? { k: (r + c) % 7, gem: null } : null; S.tray = [{ id: "o1", k: 2, gems: null }, { id: "o2", k: 4, gems: null }, { id: "i3h", k: 6, gems: null }]; S.moves++; });
      await p.waitForTimeout(400); await shot("9-tight");
      check(vn + " 快沒位置有紅框", await p.evaluate(() => __bb.tight));
      // 冒險：提示條不能壓到目標
      await p.evaluate(() => __bb.startLevel(5, true)); await p.evaluate(() => { __bb.game.S.combo = 3; __bb.game.S.sinceClear = 1; }); await p.waitForTimeout(1700); await shot("7-adv-score");
      await p.evaluate(() => __bb.startLevel(21, true)); await p.evaluate(() => { __bb.game.S.combo = 12; }); await p.waitForTimeout(1700); await shot("8-adv-gem");
      // 滑鼠真的拖到三個角都放得到（換過排版必測）
      await p.evaluate(() => __bb.startClassic(true)); await p.waitForTimeout(700);
      const L = await p.evaluate(() => ({ ...__bb.L }));
      for (const [cn, r, c] of [["左下", 7, 0], ["右下", 7, 7], ["右上", 0, 7]]) {
        await p.evaluate(() => { const S = __bb.game.S; S.grid.forEach(x => x.fill(null)); S.grid[4][4] = { k: 1, gem: null }; S.tray = [{ id: "o1", k: 2, gems: null }, { id: "o2", k: 4, gems: null }, null]; S.moves++; });
        const tx = L.gx + (c + 0.5) * L.cell + (L.side ? L.cell * 1.4 : 0), ty = L.gy + (r + 0.5) * L.cell + (L.side ? 0 : L.cell * 1.4);
        await p.mouse.move(L.sx[0], L.sy[0]); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(60);
        check(`${vn} 拖到${cn}`, await p.evaluate(([r, c]) => !!__bb.game.S.grid[r][c], [r, c]));
      }
      check(vn + " 沒有錯誤", !errs.length, errs.slice(0, 2).join("|"));
      await ctx.close();
    }
    // 新手第一局：全新的裝置 → 寫死的簡單開局＋手指示範；照著拖就消除，接著講連擊
    for (const [vn, width, height] of [["phone", 390, 844], ["land", 844, 390]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true });
      await ctx.addInitScript(() => { try { if (!localStorage.getItem("bb_players")) { const id = "00000000-0000-4000-8000-0000000000ab"; localStorage.setItem("bb_players", JSON.stringify([{ id, n: "", b: 0 }])); localStorage.setItem("bb_cur", JSON.stringify(id)); } } catch (e) {} });
      await ctx.route("**/rest/v1/rpc/**", r => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
      const p = await ctx.newPage(), errs = [];
      p.on("pageerror", e => errs.push(e.message));
      await p.goto(URL); await p.waitForTimeout(500); await p.click("#bClassic"); await p.waitForTimeout(1500);
      await p.screenshot({ path: path.join(OUT, `${vn}-tut1.png`) });
      const a = await p.evaluate(() => ({ tut: __bb.tut && __bb.tut.step, tray: __bb.game.S.tray.map(x => x.id).join(), can: __bb.game.canPlace(0, 7, 2) }));
      check(vn + " 新手第一局有教學", a.tut === 1 && a.tray === "i3h,o2,l3a" && a.can, JSON.stringify(a));
      const L = await p.evaluate(() => ({ ...__bb.L }));
      const tx = L.gx + 3.5 * L.cell + (L.side ? L.cell * 2.4 : 0), ty = L.gy + 7.5 * L.cell + (L.side ? 0 : L.cell * 1.4);
      await p.mouse.move(L.sx[0], L.sy[0]); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(900);
      await p.screenshot({ path: path.join(OUT, `${vn}-tut2.png`) });
      const b = await p.evaluate(() => ({ tut: __bb.tut && __bb.tut.step, combo: __bb.game.S.combo, row7: __bb.game.S.grid[7].filter(Boolean).length, done: localStorage.getItem("bb_tut") }));
      check(vn + " 照著拖就消除、接著講連擊", b.tut === 2 && b.row7 === 0 && b.done === "1", JSON.stringify(b));
      await p.evaluate(() => __bb.startClassic(true)); await p.waitForTimeout(300);
      check(vn + " 第二局沒有教學", await p.evaluate(() => !__bb.tut) && !errs.length, errs.join("|"));
      await ctx.close();
    }
  } finally { await browser.close(); }
  console.log(bad ? `❌ ${bad} 項沒過` : "全部通過", OUT); process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
