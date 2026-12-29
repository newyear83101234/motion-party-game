// 方塊爆破「流程」測試（v11）：重新開始要確認、冒險存檔不被蓋、教學會再出現、新玩家輸入框取消
// 先開本機伺服器（8765），用法：node tools/bb-test/flow.js
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
const shell = path.join(base, fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop(), "chrome-headless-shell-win64", "chrome-headless-shell.exe");
const URL = process.env.BB_URL || "http://127.0.0.1:8765/blocks.html";
const results = []; let bad = 0;
const check = (name, ok, info = "") => { if (!ok) bad++; results.push((ok ? "✅ " : "❌ ") + name + (info ? "  " + info : "")); };

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: shell, args: ["--mute-audio"] });
  const errs = [];
  const open = async (tutDone) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
    // 測試專用 device：不會在真的排行榜留資料
    await ctx.addInitScript((t) => { try { if (!localStorage.getItem("bb_dev")) localStorage.setItem("bb_dev", JSON.stringify("00000000-0000-4000-8000-0000000000ab")); if (t && !sessionStorage.getItem("once")) { localStorage.setItem("bb_tut", "1"); sessionStorage.setItem("once", "1"); } } catch (e) {} }, tutDone);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push("PAGEERR " + e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|supabase/i.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 160)); });
    await p.goto(URL); await p.waitForTimeout(500);
    return { ctx, p };
  };
  // 放一塊：直接呼叫規則層找一個放得下的位置，再用滑鼠真的拖過去
  const place = async (p) => {
    const L = await p.evaluate(() => ({ ...__bb.L }));
    const spot = await p.evaluate(() => { const g = __bb.game, S = g.S; for (let i = 0; i < 3; i++) { if (!S.tray[i]) continue; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (g.canPlace(i, r, c)) { const cells = S.tray[i].cells || S.tray[i].shape || []; return { i, r, c }; } } return null; });
    return { L, spot };
  };

  // 1) 重新開始：玩過幾步要按兩次
  {
    const { ctx, p } = await open(true);
    await p.click("#bClassic"); await p.waitForTimeout(400);
    await p.evaluate(() => { __bb.game.S.moves = 5; __bb.game.S.score = 1234; });
    const gear = await p.evaluate(() => ({ ...__bb.L.gear }));
    await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(200);
    await p.click("#bRestart"); await p.waitForTimeout(150);
    const a = await p.evaluate(() => ({ score: __bb.game.S.score, txt: document.getElementById("bRestart").textContent, on: document.getElementById("sPause").classList.contains("on") }));
    check("重新開始第一下：只問、不重開", a.score === 1234 && a.on && a.txt.includes("再按一次"), JSON.stringify(a));
    await p.click("#bRestart"); await p.waitForTimeout(300);
    const b = await p.evaluate(() => ({ score: __bb.game.S.score, moves: __bb.game.S.moves, on: document.getElementById("sPause").classList.contains("on"), txt: document.getElementById("bRestart").textContent }));
    check("重新開始第二下：真的重開、按鈕字還原", b.score === 0 && b.moves === 0 && !b.on && b.txt === "重新開始", JSON.stringify(b));
    // 一步都沒走：一下就重開
    await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(200); await p.click("#bRestart"); await p.waitForTimeout(250);
    check("一步都沒走時：按一下就重開", await p.evaluate(() => !document.getElementById("sPause").classList.contains("on")));
    // 問到一半按繼續 → 下次再暫停要重新問
    await p.evaluate(() => { __bb.game.S.moves = 3; }); await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(150); await p.click("#bRestart"); await p.click("#bContinue"); await p.waitForTimeout(150);
    await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(150);
    check("問到一半按繼續：按鈕字還原", await p.evaluate(() => document.getElementById("bRestart").textContent === "重新開始"));
    await ctx.close();
  }
  // 2) 冒險：第 3 關玩到一半，誤點第 2 關不會蓋掉存檔
  {
    const { ctx, p } = await open(true);
    await p.evaluate(() => { localStorage.setItem("bb_adv", JSON.stringify({ done: [1, 2], top: 3 })); });
    const advKey = await p.evaluate(() => Object.keys(localStorage).filter((k) => /adv/.test(k)).join(","));
    await p.reload(); await p.waitForTimeout(400);
    await p.click("#bAdventure"); await p.waitForTimeout(250);
    const lvBtns = await p.$$("#sLevels .lv:not(.lock)");
    if (lvBtns.length < 2) { check("冒險測試前置：至少開兩關", false, "開放關卡數 " + lvBtns.length + " keys=" + advKey); }
    else {
      await lvBtns[lvBtns.length - 1].click(); await p.waitForTimeout(400);
      const lvA = await p.evaluate(() => { __bb.game.S.moves = 4; __bb.game.S.score = 77; return __bb.game.S.level; });
      const gear = await p.evaluate(() => ({ ...__bb.L.gear }));
      await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(150); await p.click("#bHome"); await p.waitForTimeout(200);
      await p.click("#bAdventure"); await p.waitForTimeout(200);
      await (await p.$$("#sLevels .lv:not(.lock)"))[0].click(); await p.waitForTimeout(400);
      const lvB = await p.evaluate(() => __bb.game.S.level);
      await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(150); await p.click("#bHome"); await p.waitForTimeout(200);
      const sv = await p.evaluate(() => JSON.parse(localStorage.getItem("bb_save_adv") || "null"));
      check("點進另一關沒動就離開：原本那關的存檔還在", lvA !== lvB && sv && sv.level === lvA && sv.score === 77, JSON.stringify({ lvA, lvB, sv: sv && { level: sv.level, score: sv.score } }));
    }
    await ctx.close();
  }
  // 3) 新手教學：第 1 步沒動就離開，再進來還會有
  {
    const { ctx, p } = await open(false);
    await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(400);
    await p.click("#bClassic"); await p.waitForTimeout(400);
    check("第一次玩有教學", await p.evaluate(() => !!__bb.tut));
    const gear = await p.evaluate(() => ({ ...__bb.L.gear }));
    await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(150); await p.click("#bHome"); await p.waitForTimeout(200);
    await p.click("#bClassic"); await p.waitForTimeout(400);
    check("沒動就回主選單，再進來仍有教學", await p.evaluate(() => !!__bb.tut && __bb.tut.step === 1));
    await p.reload(); await p.waitForTimeout(400); await p.click("#bClassic"); await p.waitForTimeout(400);
    check("重新整理後再進來仍有教學", await p.evaluate(() => !!__bb.tut && __bb.tut.step === 1));
    await p.mouse.click(gear.x, gear.y); await p.waitForTimeout(150); await p.click("#bRestart"); await p.waitForTimeout(300);
    check("教學中按重新開始仍有教學", await p.evaluate(() => !!__bb.tut && __bb.tut.step === 1));
    await ctx.close();
  }
  // 4) 新玩家輸入框：打到一半改點別人 → 不建立半截名字；空白離開不出錯
  {
    const { ctx, p } = await open(true);
    await p.click("#bRank"); await p.waitForTimeout(400);
    const hasAdd = await p.$("#sRank .chip.add");
    if (!hasAdd) check("排行榜頁有「＋新玩家」", false);
    else {
      const n0 = await p.evaluate(() => document.querySelectorAll("#sRank .chip:not(.add)").length);
      await p.click("#sRank .chip.add"); await p.keyboard.type("半截"); await p.click("#sRank .chip:not(.add)"); await p.waitForTimeout(200);
      const n1 = await p.evaluate(() => ({ n: document.querySelectorAll("#sRank .chip:not(.add)").length, add: !!document.querySelector("#sRank .chip.add"), inp: !!document.querySelector("#sRank .chipin") }));
      check("打到一半改點別人的名牌：不會多一位玩家", n1.n === n0 && n1.add && !n1.inp, JSON.stringify({ n0, ...n1 }));
      await p.click("#sRank .chip.add"); await p.click("#rankList", { force: true }).catch(() => p.mouse.click(195, 700)); await p.waitForTimeout(200);
      const n2 = await p.evaluate(() => ({ n: document.querySelectorAll("#sRank .chip:not(.add)").length, add: !!document.querySelector("#sRank .chip.add") }));
      check("沒打字就點別處：不新增、按鈕回來", n2.n === n0 && n2.add, JSON.stringify(n2));
      await p.click("#sRank .chip.add"); await p.keyboard.type("小明"); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
      const n3 = await p.evaluate(() => [...document.querySelectorAll("#sRank .chip:not(.add)")].map((c) => c.textContent));
      check("打完按 Enter：名字記上去（還沒取名的空位會直接用）", n3.includes("小明") && !n3.includes("半截"), n3.join(","));
    }
    await ctx.close();
  }
  check("沒有程式錯誤", errs.length === 0, errs.slice(0, 4).join(" | "));
  console.log(results.join("\n")); console.log(bad ? `\n有 ${bad} 項失敗` : `\n${results.length} 項全部通過`);
  await browser.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(results.join("\n")); console.error("測試中斷：", e); process.exit(2); });
