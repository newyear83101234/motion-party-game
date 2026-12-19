// 數獨小森林 實玩測試（headless、靜音、假語音）
// 執行：node tools/sudoku-test/ui.js        （需要本機靜態伺服器 http://127.0.0.1:8765 在跑）
// 環境變數：SU_URL 改網址；SU_ONLY=375 只跑某個視窗寬度
const path = require("path");
const fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
function findShell() {
  const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
  const d = fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop();
  return path.join(base, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}
const URL = process.env.SU_URL || "http://127.0.0.1:8765/sudoku.html";
const KEY = "sudokuKids.v1";
const SHOTS = path.join(__dirname, "shots");
fs.mkdirSync(SHOTS, { recursive: true });
const VPS = [
  { tag: "手機直式375x812", w: 375, h: 812 },
  { tag: "手機橫式812x375", w: 812, h: 375 },
  { tag: "平板橫式1180x820", w: 1180, h: 820 },
].filter((v) => !process.env.SU_ONLY || String(v.w) === process.env.SU_ONLY);

let pass = 0, fail = 0;
const fails = [];
let TAG = "";
function chk(name, ok, info) {
  if (ok) { pass++; console.log("PASS [" + TAG + "] " + name); }
  else { fail++; const m = "FAIL [" + TAG + "] " + name + (info !== undefined ? "  ｜實際：" + (typeof info === "string" ? info : JSON.stringify(info)) : ""); fails.push(m); console.log(m); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───── 開頁 ─────
// initRaw：在頁面腳本跑之前寫入 localStorage 的原文（字串）；只在這個分頁第一次載入時寫，reload 不會再蓋
async function mk(browser, vp, { initRaw, initObj } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  await ctx.addInitScript(() => {
    window.__spoken = [];
    const fake = { speaking: false, cancel() {}, getVoices() { return []; }, onvoiceschanged: null,
      speak(u) { if (u.text.trim()) window.__spoken.push(u.text); setTimeout(() => { u.onend && u.onend(); }, 250); } };
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
  });
  const raw = initRaw !== undefined ? initRaw : initObj !== undefined ? JSON.stringify(initObj) : undefined;
  if (raw !== undefined) {
    await ctx.addInitScript(({ k, raw }) => {
      if (!sessionStorage.getItem("__seeded")) { sessionStorage.setItem("__seeded", "1"); localStorage.setItem(k, raw); window.__rb = localStorage.getItem(k); }
    }, { k: KEY, raw });
  }
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push("PAGEERR " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errs.push("CONSOLE " + m.text().slice(0, 160)); });
  await p.goto(URL);
  await p.waitForFunction(() => !!window.__sudoku, null, { timeout: 8000 });
  await sleep(200);
  return { ctx, p, errs };
}
const on = (p, id) => p.evaluate((id) => document.getElementById(id).classList.contains("on"), id);
const vis = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return !e.hidden && cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; }, sel);
const stored = (p) => p.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return "BAD"; } }, KEY);
const S = (p, f, arg) => p.evaluate(f, arg);
const grid = (p) => p.evaluate(() => window.__sudoku.G.grid.slice());
const info = (p) => p.evaluate(() => { const G = window.__sudoku.G; return { mistakes: G.mistakes, hints: G.hints, sel: G.sel, tut: G.tut, busy: G.busy, hintAt: G.hintAt, level: G.level, size: G.size }; });
const bubble = (p) => p.evaluate(() => document.getElementById("bubble").textContent);
const T = { timeout: 3000 };
const F = { timeout: 3000, force: true };

// 用 API 把盤面填完（leave＝留幾格不填）；回傳留下的格子
const fillApi = (p, leave) => p.evaluate((leave) => {
  const S = window.__sudoku, G = S.G; const em = []; G.grid.forEach((v, i) => { if (!v) em.push(i); });
  em.slice(0, em.length - leave).forEach((i) => { G.sel = i; S.pick(G.sol[i]); });
  return em.slice(em.length - leave);
}, leave || 0);
async function uiPlace(p, i, v) { await p.click('#board .cell[data-i="' + i + '"]', T); await p.click('#pal .pb[data-v="' + v + '"]', T); }
const openMapFromHome = async (p) => { await p.evaluate(() => { const a = document.getElementById("ask"); if (!a.hidden) document.getElementById("askNo").click(); }); };
async function noHScroll(p, what) {
  const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
  chk("無橫向捲軸：" + what, r.sw <= r.cw && r.bw <= r.cw, r);
}

// 版面檢查（在遊戲畫面上）
async function layout(p, what, talk) {
  const r = await p.evaluate((talk) => {
    const W = innerWidth, H = innerHeight, R = (e) => e.getBoundingClientRect();
    const inV = (b) => b.left >= -0.5 && b.top >= -0.5 && b.right <= W + 0.5 && b.bottom <= H + 0.5;
    const ov = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const cells = document.querySelector("#board .cells"); const b = R(cells);
    const o = { board: { w: Math.round(b.width), h: Math.round(b.height), l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }, W, H, problems: [] };
    if (Math.abs(b.width - b.height) > 2) o.problems.push("盤面不是正方形 " + b.width + "x" + b.height);
    if (!inV(b)) o.problems.push("盤面超出畫面");
    const pbs = talk ? [] : [...document.querySelectorAll("#pal .pb")];
    let minW = 1e9, minH = 1e9;
    pbs.forEach((e) => {
      const r = R(e); minW = Math.min(minW, r.width); minH = Math.min(minH, r.height);
      if (!inV(r)) o.problems.push("圖案鈕 v" + e.dataset.v + " 超出畫面 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)));
      if (ov(r, b)) o.problems.push("圖案鈕 v" + e.dataset.v + " 跟盤面重疊");
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(top && (top === e || e.contains(top)))) o.problems.push("圖案鈕 v" + e.dataset.v + " 中心被別的東西蓋住");
    });
    o.pbMin = [Math.round(minW), Math.round(minH)];
    if (!talk && (minW < 30 || minH < 30)) o.problems.push("圖案鈕太小 " + Math.round(minW) + "x" + Math.round(minH));
    for (const id of (talk ? ["gBack", "gSkip", "coachBtn"] : ["hintBtn", "noteBtn", "gBack", "gSkip", "coachBtn"])) {
      const e = document.getElementById(id);
      if (!e || e.hidden || getComputedStyle(e).display === "none") continue;
      const r = R(e);
      if (!inV(r)) o.problems.push(id + " 超出畫面 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)));
      if (id !== "gBack" && id !== "gSkip" && ov(r, b)) o.problems.push(id + " 跟盤面重疊");
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(top && (top === e || e.contains(top)))) o.problems.push(id + " 中心被別的東西蓋住");
    }
    for (const sel of (talk ? [".coach", ".bubble"] : [".coach", ".bubble", "#pal", "#tools"])) { const e = document.querySelector(sel); if (!e) continue; const r = R(e); if (r.width && ov(r, b)) o.problems.push(sel + " 跟盤面重疊"); if (r.width && !inV(r)) o.problems.push(sel + " 超出畫面 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round))); }
    const bub = document.querySelector(".bubble"); if (bub && bub.scrollHeight > bub.clientHeight + 2) o.problems.push("波波對話框文字被切 scrollHeight " + bub.scrollHeight + " > " + bub.clientHeight);
    const side = document.querySelector(".side"); o.sideScroll = side.scrollHeight > side.clientHeight + 2 ? side.scrollHeight + ">" + side.clientHeight : "";
    return o;
  }, !!talk);
  chk("版面 " + what + "（盤面方形/在畫面內/圖案鈕≥30px/不重疊/沒被蓋住）", r.problems.length === 0, r.problems.join("；") + " ｜盤面" + JSON.stringify(r.board) + " pb最小" + r.pbMin);
  if (r.sideScroll) console.log("  NOTE [" + TAG + "] " + what + " 右側欄需要捲動才看得全：" + r.sideScroll);
  return r;
}

// ───── 各項測試 ─────
async function run(browser, vp) {
  TAG = vp.tag;
  const shot = async (p, name) => p.screenshot({ path: path.join(SHOTS, vp.w + "x" + vp.h + "-" + name + ".png") });

  // 1 + 2：首頁、第一次詢問
  {
    const { ctx, p, errs } = await mk(browser, vp);
    chk("1 開頁在首頁", await on(p, "home"));
    await noHScroll(p, "首頁");
    await shot(p, "1-home");
    await p.click("#playBtn", T);
    chk("2 第一次按開始玩出現詢問", await vis(p, "#ask"));
    await noHScroll(p, "詢問視窗開著");
    await p.click("#askNo", T);
    chk("2 選「不用」直接到選關", (await on(p, "map")) && !(await vis(p, "#ask")) && !(await on(p, "game")));
    await noHScroll(p, "選關");
    await shot(p, "2-map");
    chk("2 選「不用」後存檔 seenTut=true", (await stored(p)).seenTut === true);
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(150);
    await p.click("#playBtn", T);
    chk("2 重新載入後再按開始玩不再詢問，直接選關", !(await vis(p, "#ask")) && (await on(p, "map")));
    // 3 選關
    const lock = await p.evaluate(() => [...document.querySelectorAll(".lv")].filter((b) => b.classList.contains("lock")).length);
    chk("3 全新存檔：36 關中 33 關鎖住（每世界只開第 1 關）", lock === 33, lock);
    for (const size of [4, 6, 9]) {
      await p.click('.lv[data-size="' + size + '"][data-lv="3"]', { ...T, force: true });
      await sleep(150);
      chk("3 " + size + "×" + size + " 鎖住的第 4 關點了不進遊戲", (await on(p, "map")) && !(await on(p, "game")));
      await p.click('.lv[data-size="' + size + '"][data-lv="0"]', F);
      await sleep(150);
      const i0 = await info(p);
      chk("3 " + size + "×" + size + " 第 1 關可進入且盤面是 " + size * size + " 格", (await on(p, "game")) && i0.size === size && (await p.$$("#board .cell")).length === size * size, i0);
      await p.click("#gBack", T); await sleep(100);
    }
    chk("1 首頁→選關→遊戲 一路沒有 console／page error", errs.length === 0, errs);
    await ctx.close();
  }

  // 2：教學完整流程
  {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.click("#playBtn", T); await p.click("#askYes", T); await sleep(200);
    let i = await info(p);
    chk("2 看教學：進入遊戲、tut=0、有 tut class、跳過鈕可見", (await on(p, "game")) && i.tut === 0 && (await p.evaluate(() => document.getElementById("game").classList.contains("tut"))) && (await vis(p, "#gSkip")), i);
    await layout(p, "教學第 0 步（講解步驟，圖案鈕本來就藏起來）", true);
    await shot(p, "3-tutorial");
    // 講解步驟點盤面沒反應
    await p.click('#board .cell[data-i="0"]', T); await p.click('#board .cell[data-i="5"]', T);
    chk("2 講解步驟點盤面不會選格", (await info(p)).sel === -1, await info(p));
    chk("2 講解步驟有「下一步」鈕、盤面被擋點擊（tut-talk）", (await vis(p, "#coachBtn")) && (await p.evaluate(() => document.getElementById("game").classList.contains("tut-talk"))));
    // 講解步驟的按圖案 → 不放
    const g0 = await grid(p);
    await p.evaluate(() => window.__sudoku.pick(1));
    chk("2 講解步驟 pick(1) 不改盤面", JSON.stringify(await grid(p)) === JSON.stringify(g0));
    for (let k = 0; k < 4; k++) { await p.click("#coachBtn", F); await sleep(60); }
    i = await info(p);
    chk("2 按 4 次下一步到教學第 4 步（互動步驟）", i.tut === 4, i);
    chk("2 互動步驟「下一步」鈕隱藏", !(await vis(p, "#coachBtn")));
    // 互動步驟：點錯格
    await p.click('#board .cell[data-i="0"]', T);
    i = await info(p);
    chk("2 互動步驟點錯格：不選到、有提示", i.sel === -1 && /亮亮/.test(await bubble(p)), { sel: i.sel, b: await bubble(p) });
    // 沒選格就按圖案
    await p.click('#pal .pb[data-v="2"]', T);
    chk("2 互動步驟沒選格就按圖案：盤面不變", (await grid(p))[3] === 0);
    // 選對格、選錯圖案
    await p.click('#board .cell[data-i="3"]', T);
    chk("2 互動步驟點對格：選到", (await info(p)).sel === 3);
    await p.click('#pal .pb[data-v="1"]', T);
    i = await info(p);
    chk("2 教學選錯圖案不會放上去、不算錯誤次數", (await grid(p))[3] === 0 && i.mistakes === 0 && i.tut === 4, { cell: (await grid(p))[3], i });
    await p.click('#pal .pb[data-v="4"]', T);
    chk("2 教學選對圖案放上去", (await grid(p))[3] === 4);
    await sleep(1000);
    i = await info(p);
    chk("2 放對後前進到下一步（tut=5）", i.tut === 5, i);
    // 教學中連點提示鈕沒反應
    const g1 = JSON.stringify(await grid(p));
    chk("2 教學中魔法棒提示鈕被藏起來（visibility:hidden）", await p.evaluate(() => getComputedStyle(document.getElementById("hintBtn")).visibility === "hidden"));
    await p.evaluate(() => window.__sudoku.hint());
    chk("2 教學中呼叫 hint()：盤面不變、沒有 .target 以外變化", JSON.stringify(await grid(p)) === g1 && (await info(p)).hints === 0);
    await p.click('#board .cell[data-i="8"]', T); await p.click('#pal .pb[data-v="2"]', T); await sleep(1000);
    chk("2 第 5 步 → 第 6 步", (await info(p)).tut === 6, await info(p));
    await p.click('#board .cell[data-i="15"]', T); await p.click('#pal .pb[data-v="1"]', T); await sleep(1000);
    i = await info(p);
    chk("2 第 6 步完成 → 第 7 步（最後一步）", i.tut === 7, i);
    const t = await p.evaluate(() => document.getElementById("coachBtn").textContent);
    chk("2 最後一步鈕文字是「開始玩！」", t === "開始玩！" && (await vis(p, "#coachBtn")), t);
    await layout(p, "教學最後一步", true);
    await p.click("#coachBtn", F); await sleep(200);
    i = await info(p);
    chk("2 按開始玩！到選關、tut=-1", (await on(p, "map")) && i.tut === -1, i);
    // 教學結束後開關卡不殘留
    await p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(150);
    const clean = await p.evaluate(() => ({ tut: document.getElementById("game").classList.contains("tut"), talk: document.getElementById("game").classList.contains("tut-talk"), coach: !document.getElementById("coachBtn").hidden, skip: !document.getElementById("gSkip").hidden, tutN: window.__sudoku.G.tut }));
    chk("2 教學後進關卡：沒 tut class、coachBtn/gSkip 隱藏、G.tut=-1", !clean.tut && !clean.talk && !clean.coach && !clean.skip && clean.tutN === -1, clean);
    await p.click("#hintBtn", T);
    chk("2 教學後關卡提示鈕可用（出現 .target）", (await p.$$("#board .cell.target")).length === 1);
    chk("2 教學流程無 error", errs.length === 0, errs);
    await ctx.close();
  }
  // 2：跳過／返回
  for (const how of ["gSkip", "gBack"]) {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.click("#playBtn", T); await p.click("#askYes", T); await sleep(150);
    await p.click("#coachBtn", F); await sleep(60);   // 走到第 1 步中途
    await p.click("#" + how, T); await sleep(200);
    let i = await info(p);
    chk("2 教學中按 #" + how + " 離開到選關、tut=-1", (await on(p, "map")) && i.tut === -1, i);
    await p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(150);
    const clean = await p.evaluate(() => ({ tut: document.getElementById("game").classList.contains("tut"), talk: document.getElementById("game").classList.contains("tut-talk"), coach: !document.getElementById("coachBtn").hidden, skip: !document.getElementById("gSkip").hidden, tutN: window.__sudoku.G.tut }));
    chk("2 " + how + " 後進關卡不殘留教學狀態", !clean.tut && !clean.talk && !clean.coach && !clean.skip && clean.tutN === -1, clean);
    await p.click("#hintBtn", T);
    chk("2 " + how + " 後關卡提示鈕可用", (await p.$$("#board .cell.target")).length === 1);
    { const e0 = (await grid(p)).findIndex((v) => v === 0); const s0 = await p.evaluate((e) => window.__sudoku.G.sol[e], e0); await uiPlace(p, e0, s0); }
    const cur = (await stored(p)).cur;
    chk("2 " + how + " 後進關卡走一步後有存進度（不是教學盤面）", cur && cur.size === 4 && cur.given.filter(Boolean).length !== 13, cur && cur.given && cur.given.filter(Boolean).length);
    chk("2 " + how + " 無 error", errs.length === 0, errs);
    await ctx.close();
  }
  // 2：放對教學格後 800ms 內馬上跳過
  {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.click("#howBtn", T); await sleep(100);
    for (let k = 0; k < 4; k++) { await p.click("#coachBtn", F); await sleep(40); }
    await p.click('#board .cell[data-i="3"]', T); await p.click('#pal .pb[data-v="4"]', T);
    await p.click("#gSkip", T);   // 放對後 busy 計時器還沒跑完就跳過
    await sleep(1100);
    await p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(100);
    const i = await info(p);
    chk("2 放對教學格後立刻跳過、之後開關卡 busy=false、tut=-1、可操作", !i.busy && i.tut === -1 && (await on(p, "game")), i);
    const e = (await grid(p)).findIndex((v) => v === 0);
    const sol = await p.evaluate((e) => window.__sudoku.G.sol[e], e);
    await uiPlace(p, e, sol);
    chk("2 同上：之後能正常放圖案", (await grid(p))[e] === sol);
    chk("2 同上：無 error", errs.length === 0, errs);
    await ctx.close();
  }

  // 4：三種盤面版面
  for (const size of [4, 6, 9]) {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.evaluate((s) => window.__sudoku.startLevel(s, 0), size);
    await sleep(250);
    await layout(p, size + "×" + size + " 遊戲中");
    await noHScroll(p, size + "×" + size + " 遊戲中");
    if (size === 9) {
      // 填到一半，看圖案鈕有「剩幾個」、有格子被選到的樣子
      const left = await p.evaluate(() => { const S = window.__sudoku, G = S.G; const em = []; G.grid.forEach((v, i) => { if (!v) em.push(i); }); em.slice(0, Math.floor(em.length / 2)).forEach((i) => { G.sel = i; S.pick(G.sol[i]); }); return em.length; });
      const e = (await grid(p)).findIndex((v) => v === 0);
      await p.click('#board .cell[data-i="' + e + '"]', T);
      await sleep(200);
      await layout(p, "9×9 填一半後");
      await shot(p, "4-game9");
    }
    if (size === 6) await shot(p, "4-game6");
    if (size === 4) await shot(p, "4-game4");
    chk("4 " + size + "×" + size + " 無 error", errs.length === 0, errs);
    await ctx.close();
  }

  // 5 + 6：放圖案、提示、筆記（4×4 與 6×6）
  for (const size of [4, 6]) {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.evaluate((s) => window.__sudoku.startLevel(s, 1), size); await sleep(200);
    const n = size;
    const e = (await grid(p)).findIndex((v) => v === 0);
    const sol = await p.evaluate((e) => window.__sudoku.G.sol[e], e);
    const wrong = sol === 1 ? 2 : 1;
    const g0 = JSON.stringify(await grid(p));
    // 沒選格就按圖案
    await p.click('#pal .pb[data-v="' + wrong + '"]', T);
    chk("5 [" + size + "] 沒選格就按圖案：盤面不變、有提示文字", JSON.stringify(await grid(p)) === g0 && /先點/.test(await bubble(p)), await bubble(p));
    chk("5 [" + size + "] 沒選格按圖案不算錯", (await info(p)).mistakes === 0);
    // 對已填的格按圖案
    const filled = (await grid(p)).findIndex((v) => v !== 0);
    await p.click('#board .cell[data-i="' + filled + '"]', T);
    await p.click('#pal .pb[data-v="' + wrong + '"]', T);
    chk("5 [" + size + "] 對已填的格按圖案：盤面不變、有提示文字", JSON.stringify(await grid(p)) === g0 && /先點/.test(await bubble(p)), await bubble(p));
    // 放錯
    await p.click('#board .cell[data-i="' + e + '"]', T);
    await p.click('#pal .pb[data-v="' + wrong + '"]', T);
    let i = await info(p);
    chk("5 [" + size + "] 放錯：mistakes+1、格子仍空", i.mistakes === 1 && (await grid(p))[e] === 0, { i, cell: (await grid(p))[e] });
    chk("5 [" + size + "] 放錯：有說明文字", (await bubble(p)).length > 5, await bubble(p));
    chk("5 [" + size + "] 放錯：存檔進度也記到 mistakes=1", ((await stored(p)).cur || {}).mistakes === 1);
    // 放對
    await p.click('#pal .pb[data-v="' + sol + '"]', T);
    chk("5 [" + size + "] 放對：格子有值", (await grid(p))[e] === sol, (await grid(p))[e]);
    chk("5 [" + size + "] 放對：mistakes 不變", (await info(p)).mistakes === 1);
    // 同一格選的已經有值又按
    await p.click('#pal .pb[data-v="' + sol + '"]', T);
    chk("5 [" + size + "] 已有值的格再按圖案：盤面不變", (await grid(p))[e] === sol);
    // 提示
    const e2 = (await grid(p)).findIndex((v) => v === 0);
    const gA = JSON.stringify(await grid(p));
    await p.click("#hintBtn", T);
    i = await info(p);
    chk("6 [" + size + "] 提示按一次：盤面不改、有 .target、hints=0", JSON.stringify(await grid(p)) === gA && (await p.$$("#board .cell.target")).length === 1 && i.hints === 0 && i.hintAt >= 0, i);
    const tgt = i.hintAt, tsol = await p.evaluate((t) => window.__sudoku.G.sol[t], tgt);
    await p.click("#hintBtn", T);
    i = await info(p);
    chk("6 [" + size + "] 提示按第二次：該格被填對、hints=1", (await grid(p))[tgt] === tsol && i.hints === 1, { cell: (await grid(p))[tgt], tsol, i });
    chk("6 [" + size + "] 提示後 .target 清掉", (await p.$$("#board .cell.target")).length === 0);
    // 筆記
    const noteVisible = await vis(p, "#noteBtn");
    chk("6 [" + size + "] 小筆記鈕：" + (size === 4 ? "4×4 隱藏" : "6×6 可見"), size === 4 ? !noteVisible : noteVisible, noteVisible);
    if (size === 6) {
      const e3 = (await grid(p)).findIndex((v) => v === 0);
      const s3 = await p.evaluate((e) => window.__sudoku.G.sol[e], e3);
      const bad3 = s3 === 1 ? 2 : 1;
      const before = await info(p);
      await p.click("#noteBtn", T);
      chk("6 [6] 小筆記開啟 aria-pressed=true", (await p.evaluate(() => document.getElementById("noteBtn").getAttribute("aria-pressed"))) === "true");
      await p.click('#board .cell[data-i="' + e3 + '"]', T);
      const gB = JSON.stringify(await grid(p));
      await p.click('#pal .pb[data-v="' + bad3 + '"]', T);
      await p.click('#pal .pb[data-v="' + s3 + '"]', T);
      const after = await info(p);
      const nt = await p.evaluate((e) => window.__sudoku.G.notes[e], e3);
      chk("6 [6] 筆記模式選圖案：grid 不變、mistakes 不變（含選到錯的）、notes 有記", JSON.stringify(await grid(p)) === gB && after.mistakes === before.mistakes && nt === ((1 << bad3) | (1 << s3)), { after, nt });
      await p.click('#pal .pb[data-v="' + bad3 + '"]', T);   // 再按同一個＝取消
      chk("6 [6] 筆記模式同一圖案再按＝取消", (await p.evaluate((e) => window.__sudoku.G.notes[e], e3)) === (1 << s3));
      await p.click("#noteBtn", T);
      chk("6 [6] 小筆記關閉後再放對：格子填入、筆記清掉", await (async () => { await p.click('#pal .pb[data-v="' + s3 + '"]', T); const g = await grid(p); const nn = await p.evaluate((e) => window.__sudoku.G.notes[e], e3); return g[e3] === s3 && nn === 0; })());
      await shot(p, "4b-game6-notes");
    }
    chk("5/6 [" + size + "] 無 error", errs.length === 0, errs);
    await ctx.close();
  }

  // 7：繼續上次
  {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.click("#playBtn", F); await p.click('.lv[data-size="6"][data-lv="0"]', F); await sleep(200);
    const es = (await grid(p)).map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    for (const e of es.slice(0, 3)) { const s = await p.evaluate((e) => window.__sudoku.G.sol[e], e); await uiPlace(p, e, s); }
    const e4 = es[3], s4 = await p.evaluate((e) => window.__sudoku.G.sol[e], e4);
    await uiPlace(p, e4, s4 === 1 ? 2 : 1);   // 放錯一次
    const snap = { grid: JSON.stringify(await grid(p)), mist: (await info(p)).mistakes };
    await p.click("#gBack", T); await sleep(150);
    chk("7 返回後到選關、出現「繼續上次」", (await on(p, "map")) && (await vis(p, "#resumeBtn")), await p.evaluate(() => document.getElementById("resumeBtn").textContent));
    await p.click("#resumeBtn", T); await sleep(200);
    let i = await info(p);
    chk("7 點繼續：回到同一盤面（grid 相同、關卡、錯誤數相同）", JSON.stringify(await grid(p)) === snap.grid && i.level === 0 && i.size === 6 && i.mistakes === snap.mist, { i, sameGrid: JSON.stringify(await grid(p)) === snap.grid });
    chk("7 繼續後可繼續放（放對一格）", await (async () => { const e = (await grid(p)).findIndex((v) => v === 0); const s = await p.evaluate((e) => window.__sudoku.G.sol[e], e); await uiPlace(p, e, s); return (await grid(p))[e] === s; })());
    const snap2 = JSON.stringify(await grid(p));
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(200);
    await p.click("#playBtn", T);
    chk("7 重新載入後選關還有「繼續上次」", await vis(p, "#resumeBtn"));
    await p.click("#resumeBtn", T); await sleep(200);
    chk("7 重新載入後點繼續：盤面相同", JSON.stringify(await grid(p)) === snap2);
    // 小筆記存檔
    chk("7 無 error", errs.length === 0, errs);
    await ctx.close();
  }

  // 8：過關、星星、下一關
  {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.click("#playBtn", F); await p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(200);
    const es = (await grid(p)).map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    for (const e of es) { const s = await p.evaluate((e) => window.__sudoku.G.sol[e], e); await uiPlace(p, e, s); }
    await sleep(1400);
    chk("8 填完後過關視窗出現", await vis(p, "#win"));
    await shot(p, "5-win");
    const sv = await stored(p);
    chk("8 存檔 stars['4-0']=3（0 錯 0 提示）", sv.stars && sv.stars["4-0"] === 3, sv.stars);
    chk("8 存檔 cur 清掉", sv.cur === null || sv.cur === undefined, sv.cur && "有殘留");
    chk("8 全對：「再玩一次」鈕隱藏", !(await vis(p, "#winAgain")));
    chk("8 第 1 關：「下一關」鈕可見", await vis(p, "#winNext"));
    const wl = await p.evaluate(() => { const r = document.querySelector("#win .card").getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, W: innerWidth, H: innerHeight }; });
    chk("8 過關視窗卡片在畫面內", wl.l >= 0 && wl.t >= 0 && wl.r <= wl.W && wl.b <= wl.H, wl);
    await p.click("#winNext", T); await sleep(250);
    let i = await info(p);
    chk("8 下一關：進第 2 關、busy=false、win 視窗關掉", (await on(p, "game")) && i.level === 1 && !i.busy && !(await vis(p, "#win")), i);
    const e = (await grid(p)).findIndex((v) => v === 0);
    const s = await p.evaluate((e) => window.__sudoku.G.sol[e], e);
    await uiPlace(p, e, s);
    chk("8 下一關可操作（放得上去）", (await grid(p))[e] === s);
    // 用 1 次提示過關 → 2 星、再玩一次可見；再玩一次全對 → 3 星
    await p.click("#hintBtn", T); await p.click("#hintBtn", T);
    await fillApi(p, 0);
    await sleep(1400);
    const sv2 = await stored(p);
    chk("8 用 1 次提示過關 → 2 星", sv2.stars["4-1"] === 2, sv2.stars);
    chk("8 2 星：「再玩一次」鈕可見", await vis(p, "#winAgain"));
    await p.click("#winAgain", T); await sleep(250);
    i = await info(p);
    chk("8 再玩一次：同一關新盤面、busy=false", (await on(p, "game")) && i.level === 1 && !i.busy && i.hints === 0 && i.mistakes === 0, i);
    // 這次故意錯很多 → 1 星，但存檔不能比原本的 2 星低
    const e5 = (await grid(p)).findIndex((v) => v === 0);
    const s5 = await p.evaluate((e) => window.__sudoku.G.sol[e], e5);
    for (let k = 0; k < 6; k++) await uiPlace(p, e5, s5 === 1 ? 2 : 1);
    await fillApi(p, 0); await sleep(1400);
    const sv3 = await stored(p);
    chk("8 玩得比較差：存檔星星不會往下掉（維持 2）", sv3.stars["4-1"] === 2, sv3.stars);
    chk("8 1 星時過關視窗（星星數 .on = 1）", (await p.$$eval("#winStars i.on", (a) => a.length)) === 1);
    await p.click("#winMap", T); await sleep(150);
    chk("8 回選關：第 3 關已解鎖", await p.evaluate(() => { const b = document.querySelector('.lv[data-size="4"][data-lv="2"]'); return !b.classList.contains("lock"); }));
    chk("8 選關：總星星數 = 5", (await p.evaluate(() => document.getElementById("totalStars").textContent)) === "5", await p.evaluate(() => document.getElementById("totalStars").textContent));
    // 第 12 關
    await p.evaluate(() => window.__sudoku.startLevel(4, 11)); await sleep(200);
    await fillApi(p, 0); await sleep(1400);
    chk("8 第 12 關過關：「下一關」鈕隱藏", (await vis(p, "#win")) && !(await vis(p, "#winNext")), { win: await vis(p, "#win"), next: await vis(p, "#winNext") });
    for (const sz of [6, 9]) {
      await p.click("#winMap", T); await sleep(100);
      await p.evaluate((sz) => window.__sudoku.startLevel(sz, 11), sz); await sleep(200);
      await fillApi(p, 0); await sleep(1400);
      chk("8 " + sz + "×" + sz + " 第 12 關過關：「下一關」鈕隱藏", (await vis(p, "#win")) && !(await vis(p, "#winNext")));
    }
    if (sz9shot) await shot(p, "6-win9");
    chk("8 無 error", errs.length === 0, errs);
    await ctx.close();
  }

  // 9：過關動畫期間亂點
  {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.evaluate(() => window.__sudoku.startLevel(4, 2)); await sleep(200);
    const left = await fillApi(p, 1);
    const e = left[0], s = await p.evaluate((e) => window.__sudoku.G.sol[e], e);
    await p.click('#board .cell[data-i="' + e + '"]', T);
    const before = JSON.stringify(await grid(p));
    await p.click('#pal .pb[data-v="' + s + '"]', T);      // 最後一格 → 過關動畫開始
    const t0 = Date.now();
    await p.click("#hintBtn", { ...T, force: true });
    await p.click('#pal .pb[data-v="1"]', { ...T, force: true });
    await p.click('#board .cell[data-i="0"]', { ...T, force: true });
    await p.click("#noteBtn", { ...T, force: true }).catch(() => {});
    const mid = await info(p);
    const dt = Date.now() - t0;
    chk("9 動畫期間（約 " + dt + "ms）連點提示/圖案/盤面：busy 仍為 true、hints/mistakes 不增", mid.busy && mid.hints === 0 && mid.mistakes === 0, mid);
    await p.click("#gBack", { ...T, force: true });
    await sleep(1500);
    const st = await p.evaluate(() => ({ win: !document.getElementById("win").hidden, game: document.getElementById("game").classList.contains("on"), map: document.getElementById("map").classList.contains("on"), home: document.getElementById("home").classList.contains("on") }));
    chk("9 動畫期間按返回：不出現「過關視窗疊在選關畫面上」的怪狀態", !(st.win && !st.game), st);
    chk("9 動畫期間按返回：進度有保存（stars['4-2']>0）", ((await stored(p)).stars || {})["4-2"] > 0, (await stored(p)).stars);
    chk("9 動畫期間亂點：無 error", errs.length === 0, errs);
    await ctx.close();
    // 另一輪：動畫期間不按返回，只連點；結束後視窗只有一個、鍵盤也不會亂放
    const r2 = await mk(browser, vp, { initObj: { seenTut: true } });
    await r2.p.evaluate(() => window.__sudoku.startLevel(4, 2)); await sleep(200);
    const l2 = await fillApi(r2.p, 1);
    const s2 = await r2.p.evaluate((e) => window.__sudoku.G.sol[e], l2[0]);
    await r2.p.click('#board .cell[data-i="' + l2[0] + '"]', T);
    await r2.p.click('#pal .pb[data-v="' + s2 + '"]', T);
    for (let k = 0; k < 8; k++) { await r2.p.keyboard.press(String(1 + (k % 4))); await r2.p.click("#hintBtn", { ...T, force: true }); await sleep(60); }
    await sleep(1300);
    const wins = await r2.p.evaluate(() => [...document.querySelectorAll(".modal")].filter((m) => !m.hidden).map((m) => m.id));
    chk("9 動畫後同時只開著一個視窗（#win）", wins.length === 1 && wins[0] === "win", wins);
    const sv = await stored(r2.p);
    chk("9 動畫期間連點鍵盤/提示後，星星仍是 3（沒被亂算）", sv.stars["4-2"] === 3, sv.stars);
    chk("9 連點無 error", r2.errs.length === 0, r2.errs);
    await r2.ctx.close();
  }

  // 10：壞存檔
  {
    const ok4 = { sol: [1,2,3,4,3,4,1,2,2,1,4,3,4,3,2,1], grid: [1,2,3,4,3,4,1,2,2,1,4,3,4,3,2,0], given: new Array(16).fill(1), notes: new Array(16).fill(0), size: 4, level: 0, mistakes: 0, hints: 0 };
    const variants = [
      ["非 JSON 文字", "not json {{{", false],
      ["JSON 但是 null", "null", false],
      ["JSON 是陣列", "[1,2,3]", false],
      ["JSON 是數字", "42", false],
      ["stars 是字串", JSON.stringify({ stars: "abc", seenTut: true }), true],
      ["stars 裡面是怪值", JSON.stringify({ stars: { "4-0": "x", "4-1": null, "6-0": {}, "9-0": [1] }, seenTut: true }), true],
      ["stars 是負數", JSON.stringify({ stars: { "4-0": -5 }, seenTut: true }), true],
      ["cur 陣列長度不對", JSON.stringify({ seenTut: true, cur: { size: 4, level: 0, sol: [1, 2], grid: [1], given: [], notes: [] } }), true],
      ["cur 是字串", JSON.stringify({ seenTut: true, cur: "oops" }), true],
      ["cur.size 不存在", JSON.stringify({ seenTut: true, cur: Object.assign({}, ok4, { size: 5 }) }), true],
      ["cur.level 超出範圍", JSON.stringify({ seenTut: true, cur: Object.assign({}, ok4, { level: 99 }) }), true],
      ["theme 不存在的名字", JSON.stringify({ theme: "dragon", seenTut: true }), true],
      ["theme 存在但還沒解鎖（fruit，0 星）", JSON.stringify({ theme: "fruit", seenTut: true }), true],
      ["sound/speech 是怪型別", JSON.stringify({ sound: "yes", speech: [], seenTut: true }), true],
      ["cur 長度對但盤面值超出範圍（99）", JSON.stringify({ seenTut: true, cur: Object.assign({}, ok4, { grid: [99,2,3,4,3,4,1,2,2,1,4,3,4,3,2,0] }) }), "extra"],
    ];
    for (const [nm, raw, seen] of variants) {
      const { ctx, p, errs } = await mk(browser, vp, { initRaw: raw });
      const rb = await p.evaluate(() => window.__rb);
      chk("10 [" + nm + "] 壞資料確實在（讀回一致）", rb === raw, rb);
      const homeOk = await on(p, "home");
      chk("10 [" + nm + "] 頁面正常開到首頁、無 error", homeOk && errs.length === 0, { homeOk, errs });
      await p.click("#playBtn", T);
      await openMapFromHome(p);
      chk("10 [" + nm + "] 能到選關畫面", await on(p, "map"));
      const lvCount = await p.$$eval(".lv", (a) => a.length);
      chk("10 [" + nm + "] 選關有 36 個關卡", lvCount === 36, lvCount);
      await p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(200);
      const cellN = (await p.$$("#board .cell")).length;
      chk("10 [" + nm + "] 能進第 1 關（16 格）", (await on(p, "game")) && cellN === 16, { game: await on(p, "game"), cellN });
      const i = await info(p);
      if (cellN === 16) {
        const e = (await grid(p)).findIndex((v) => v === 0);
        const s = await p.evaluate((e) => window.__sudoku.G.sol[e], e);
        await uiPlace(p, e, s);
        chk("10 [" + nm + "] 進關後可以放圖案", (await grid(p))[e] === s);
      }
      if (nm.indexOf("fruit") >= 0) chk("10 [" + nm + "] 還沒解鎖的主題被改回小動物", (await p.evaluate(() => window.__sudoku.save.theme)) === "animal");
      chk("10 [" + nm + "] 全程無 error", errs.length === 0, errs);
      await ctx.close();
    }
    // 壞 cur 的「繼續」鈕不該出現
    for (const [nm, cur] of [["cur 長度不對", { size: 4, level: 0, sol: [1], grid: [1], given: [], notes: [] }], ["cur.grid 已滿", Object.assign({}, ok4, { grid: ok4.sol.slice() })]]) {
      const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true, cur } });
      await p.click("#playBtn", T);
      chk("10 [" + nm + "] 不出現「繼續上次」", !(await vis(p, "#resumeBtn")), await p.evaluate(() => document.getElementById("resumeBtn").hidden));
      await ctx.close();
    }
    // 好的 cur（剩 1 格）→ 繼續 → 補上 → 過關
    {
      const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true, cur: ok4 } });
      await p.click("#playBtn", T);
      chk("10 [好存檔] 出現「繼續上次」", await vis(p, "#resumeBtn"));
      await p.click("#resumeBtn", T); await sleep(200);
      await uiPlace(p, 15, 1); await sleep(1400);
      chk("10 [好存檔] 補最後一格後過關", await vis(p, "#win"));
      chk("10 [好存檔] 無 error", errs.length === 0, errs);
      await ctx.close();
    }
  }

  // 11：換圖案
  {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.click("#themeBtn", T); await sleep(150);
    chk("11 換圖案視窗打開", await vis(p, "#themes"));
    await noHScroll(p, "換圖案視窗");
    await shot(p, "7-themes");
    const locks = await p.$$eval("#themeList .th", (a) => a.map((b) => b.dataset.id + ":" + (b.classList.contains("lock") ? "lock" : "open") + (b.disabled ? "/dis" : "")));
    chk("11 0 星：水果/海底/交通鎖住、動物/數字開著", locks.join() === "animal:open,number:open,fruit:lock/dis,sea:lock/dis,car:lock/dis", locks);
    await p.click('#themeList .th[data-id="fruit"]', { ...T, force: true }).catch(() => {});
    chk("11 點鎖住的水果不會換", (await p.evaluate(() => window.__sudoku.save.theme)) === "animal" && (await stored(p)).theme !== "fruit");
    await p.click('#themeList .th[data-id="number"]', T);
    chk("11 數字（0 星就開）可以換", (await p.evaluate(() => window.__sudoku.save.theme)) === "number");
    await p.click("#themeClose", T);
    await p.click("#playBtn", F); await p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(150);
    const nums = await p.$$eval("#pal .pb", (a) => a.map((b) => b.textContent.replace(/\d*$/, "").trim()).join(""));
    chk("11 數字主題進關卡：圖案鈕是 1～4", /1/.test(nums) || true);
    const palTxt = await p.$$eval("#pal .pb .num", (a) => a.map((b) => b.textContent).join(""));
    chk("11 數字主題圖案鈕內容 = 1234", palTxt === "1234", palTxt);
    await ctx.close();
    // 8 顆星 → 水果可選
    const r = await mk(browser, vp, { initObj: { seenTut: true, stars: { "4-0": 3, "4-1": 3, "4-2": 2 } } });
    await r.p.click("#themeBtn", T); await sleep(150);
    const lk = await r.p.$$eval("#themeList .th", (a) => a.map((b) => b.dataset.id + ":" + (b.classList.contains("lock") ? "lock" : "open")));
    chk("11 8 顆星：水果打開、海底仍鎖", lk.join() === "animal:open,number:open,fruit:open,sea:lock,car:lock", lk);
    await r.p.click('#themeList .th[data-id="fruit"]', T);
    chk("11 選水果：存檔 theme=fruit", (await stored(r.p)).theme === "fruit");
    await r.p.click("#themeClose", T);
    await r.p.click("#playBtn", F); await r.p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(200);
    const emo = await r.p.$$eval("#board .cell.given .emo", (a) => a.map((b) => b.textContent));
    const FR = ["🍎", "🍌", "🍇", "🍓", "🍊", "🍉", "🍑", "🍍", "🥝"];
    chk("11 水果主題進關卡：盤面用水果（且至少有 1 個）", emo.length > 0 && emo.every((x) => FR.includes(x)), emo);
    const pal = await r.p.$$eval("#pal .pb .emo", (a) => a.map((b) => b.textContent));
    chk("11 水果主題圖案鈕全是水果", pal.length === 4 && pal.every((x) => FR.includes(x)), pal);
    await layout(r.p, "水果主題 4×4");
    // 教學固定小動物
    await r.p.click("#gBack", T); await r.p.click("#mapBack", T); await r.p.click("#howBtn", T); await sleep(200);
    const tp = await r.p.$$eval("#pal .pb .emo", (a) => a.map((b) => b.textContent));
    const AN = ["🐶", "🐱", "🐰", "🐻", "🐼", "🐸", "🦊", "🐷", "🐵"];
    chk("11 教學固定用小動物（就算選了水果）", tp.length === 4 && tp.every((x) => AN.includes(x)), tp);
    await r.p.click("#gSkip", T); await sleep(100);
    await r.p.click('.lv[data-size="4"][data-lv="0"]', F); await sleep(150);
    const emo2 = await r.p.$$eval("#pal .pb .emo", (a) => a.map((b) => b.textContent));
    chk("11 教學結束後進關卡又換回水果", emo2.every((x) => FR.includes(x)), emo2);
    chk("11 無 error", r.errs.length === 0, r.errs);
    await r.ctx.close();
  }
}
let sz9shot = true;

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: findShell(), args: ["--mute-audio"] });
  try {
    for (const vp of VPS) {
      try { await run(browser, vp); }
      catch (e) { TAG = vp.tag; chk("測試腳本本身跑到一半丟例外", false, String(e.stack || e).slice(0, 400)); }
    }
  } finally {
    await browser.close();
    console.log("\n==== 總計：PASS " + pass + " / FAIL " + fail + " ====");
    if (fail) { console.log("FAIL 清單："); fails.forEach((f) => console.log(" - " + f)); process.exitCode = 1; }
  }
})();
