// 數獨小森林 實玩測試（headless、靜音、假語音）——9×9 數字版（存檔 sudokuKids.v2）
// 執行：node tools/sudoku-test/ui.js        （需要本機靜態伺服器 http://127.0.0.1:8765 在跑）
// 環境變數：SU_URL 改網址；SU_ONLY=375|812|1180 只跑某個視窗寬度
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
const KEY = "sudokuKids.v2";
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
const TUT_SOL = "534678912672195348198342567859761423426853791713924856961537284287419635345286179".split("").map(Number);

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
  await p.waitForFunction(() => !!window.__sudoku, null, { timeout: 20000 });
  await sleep(200);
  return { ctx, p, errs };
}
const on = (p, id) => p.evaluate((id) => document.getElementById(id).classList.contains("on"), id);
const vis = (p, sel) => p.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return !e.hidden && cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; }, sel);
const stored = (p) => p.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return "BAD"; } }, KEY);
const grid = (p) => p.evaluate(() => window.__sudoku.G.grid.slice());
const bads = (p) => p.evaluate(() => window.__sudoku.G.bad.slice());
const info = (p) => p.evaluate(() => { const G = window.__sudoku.G; return { world: G.world, level: G.level, mistakes: G.mistakes, hints: G.hints, sel: G.sel, tut: G.tut, busy: G.busy, hintAt: G.hintAt, noteMode: G.noteMode }; });
const bubble = (p) => p.evaluate(() => document.getElementById("bubble").textContent);
const solOf = (p, i) => p.evaluate((i) => window.__sudoku.G.sol[i], i);
const hasCls = (p, i, c) => p.evaluate(({ i, c }) => document.querySelector('#board .cell[data-i="' + i + '"]').classList.contains(c), { i, c });
const cellTxt = (p, i) => p.evaluate((i) => document.querySelector('#board .cell[data-i="' + i + '"]').textContent.trim(), i);
const empties = (p) => p.evaluate(() => { const G = window.__sudoku.G; const o = []; G.grid.forEach((v, i) => { if (!v) o.push(i); }); return o; });
const T = { timeout: 3000 };
const F = { timeout: 3000, force: true };
const cellSel = (i) => '#board .cell[data-i="' + i + '"]';
const pbSel = (v) => '#pal .pb[data-v="' + v + '"]';

// 用 API 把盤面填完（leave＝留幾格不填）；回傳留下的格子
const fillApi = (p, leave) => p.evaluate((leave) => {
  const S = window.__sudoku, G = S.G; const em = []; G.grid.forEach((v, i) => { if (!v) em.push(i); });
  em.slice(0, em.length - leave).forEach((i) => { G.sel = i; S.pick(G.sol[i]); });
  return em.slice(em.length - leave);
}, leave || 0);
async function uiPlace(p, i, v) { await p.click(cellSel(i), T); await p.click(pbSel(v), T); }
const wrongFor = (s, k) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((v) => v !== s)[k || 0];
async function noHScroll(p, what) {
  const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
  chk("無橫向捲軸：" + what, r.sw <= r.cw && r.bw <= r.cw, r);
}

// 版面檢查（在遊戲畫面上）。mode: "play"＝一般／教學互動步驟（要有 9 顆數字鈕）；"talk"＝教學講解步驟（數字鈕與工具列本來就藏起來）
async function layout(p, what, mode) {
  const talk = mode === "talk";
  await sleep(700);   // 等畫面切換／彈跳動畫停下來再量
  const r = await p.evaluate((talk) => {
    const W = innerWidth, H = innerHeight, R = (e) => e.getBoundingClientRect();
    const inV = (b) => b.left >= -0.5 && b.top >= -0.5 && b.right <= W + 0.5 && b.bottom <= H + 0.5;
    const ov = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    const shown = (e) => { if (!e || e.hidden) return false; const cs = getComputedStyle(e), r = R(e); return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; };
    const cells = document.querySelector("#board .cells"); const b = R(cells);
    const o = { board: { w: Math.round(b.width), h: Math.round(b.height), l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }, W, H, problems: [] };
    if (Math.abs(b.width - b.height) > 2) o.problems.push("盤面不是正方形 " + b.width + "x" + b.height);
    if (!inV(b)) o.problems.push("盤面超出畫面");
    const items = [];   // [名稱, 元素, 是否在右側欄]
    const pbs = [...document.querySelectorAll("#pal .pb")];
    if (!talk) {
      if (pbs.length !== 9) o.problems.push("數字鈕不是 9 顆：" + pbs.length);
      pbs.forEach((e) => items.push(["數字鈕" + e.dataset.v, e, 1]));
      for (const id of ["hintBtn", "noteBtn", "eraseBtn"]) {
        const e = document.getElementById(id);
        if (!e) { o.problems.push(id + " 不存在"); continue; }
        if (!shown(e)) { if (!document.getElementById("game").classList.contains("tut")) o.problems.push(id + " 看不到"); continue; }
        items.push([id, e, 1]);
      }
    }
    for (const id of ["gBack", "gSkip", "coachBtn", "gSpk", "gSnd"]) { const e = document.getElementById(id); if (shown(e)) items.push([id, e, id === "coachBtn" ? 1 : 0]); }
    let minW = 1e9, minH = 1e9;
    const side = document.querySelector(".side"), sr = R(side), sideCS = getComputedStyle(side);
    items.forEach(([nm, e, inSide]) => {
      const r = R(e);
      if (nm.startsWith("數字鈕")) { minW = Math.min(minW, r.width); minH = Math.min(minH, r.height); }
      if (!inV(r)) o.problems.push(nm + " 超出畫面 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)));
      if (inSide && ov(r, b)) o.problems.push(nm + " 跟盤面重疊");
      if (inSide && sideCS.overflowY !== "visible" && (r.right > sr.right + 1 || r.left < sr.left - 1)) o.problems.push(nm + " 被右側欄左右裁掉 " + JSON.stringify([r.left, r.right].map(Math.round)) + " 欄 " + JSON.stringify([sr.left, sr.right].map(Math.round)));
      // 中心與四個內縮角都要點得到自己（沒被別的東西蓋住、也沒被 overflow 裁掉）
      const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]];
      const cover = [];
      const miss = pts.filter(([x, y]) => { if (x < 0 || y < 0 || x > W || y > H) return false; const t = document.elementFromPoint(x, y); const bad = !(t && (t === e || e.contains(t) || t.contains(e)) && (t === e || e.contains(t) || (x !== pts[0][0] || y !== pts[0][1]))); if (bad && t) cover.push((t.id ? "#" + t.id : "") + "." + (t.className || t.tagName)); return bad; });
      if (miss.length) o.problems.push(nm + " 有 " + miss.length + "/5 個點被別的東西蓋住或裁掉（" + [...new Set(cover)].join("|") + "）");
    });
    for (let a = 0; a < items.length; a++) for (let c = a + 1; c < items.length; c++) {
      if (ov(R(items[a][1]), R(items[c][1]))) o.problems.push(items[a][0] + " 與 " + items[c][0] + " 互相重疊");
    }
    o.pbMin = pbs.length ? [Math.round(minW), Math.round(minH)] : null;
    if (!talk && (minW < 40 || minH < 40)) o.problems.push("數字鈕太小 " + Math.round(minW) + "x" + Math.round(minH));
    const tools = document.getElementById("tools");
    o.toolsNote = "";
    if (!talk && shown(tools) && tools.scrollWidth > tools.clientWidth + 1) { const tb = [...tools.children].map((c) => R(c)); o.toolsNote = "工具列內容比容器寬 " + tools.scrollWidth + ">" + tools.clientWidth + "（三顆鈕左右伸出 " + Math.round(Math.min(...tb.map((x) => x.left))) + "～" + Math.round(Math.max(...tb.map((x) => x.right))) + "，畫面寬 " + W + "；仍在畫面內才算過）"; }
    for (const sel of [".coach", ".bubble", "#pal", "#tools"]) { const e = document.querySelector(sel); if (!e || !shown(e)) continue; const r = R(e); if (ov(r, b)) o.problems.push(sel + " 跟盤面重疊"); if (!inV(r)) o.problems.push(sel + " 超出畫面 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round))); }
    const bub = document.querySelector(".bubble"); if (bub && bub.scrollHeight > bub.clientHeight + 2) o.problems.push("波波對話框文字被切 scrollHeight " + bub.scrollHeight + " > " + bub.clientHeight);
    o.sideScroll = side.scrollHeight > side.clientHeight + 2 ? side.scrollHeight + ">" + side.clientHeight : "";
    return o;
  }, talk);
  chk("版面 " + what + "（盤面方形在畫面內／9數字鈕＋3工具鈕在畫面內互不重疊沒被蓋住／數字鈕≥40px）", r.problems.length === 0, r.problems.join("；") + " ｜盤面" + JSON.stringify(r.board) + " pb最小" + r.pbMin);
  if (r.toolsNote) console.log("  NOTE [" + TAG + "] " + what + " " + r.toolsNote);
  if (r.sideScroll) console.log("  NOTE [" + TAG + "] " + what + " 右側欄需要捲動才看得全：" + r.sideScroll);
  return r;
}

// 每一段測試各自 try/catch，一段丟例外不會拖垮後面
async function section(name, fn) {
  try { await fn(); } catch (e) { chk("【" + name + "】測試腳本丟例外", false, String(e.stack || e).slice(0, 500)); }
}

// ───── 各項測試 ─────
async function run(browser, vp) {
  TAG = vp.tag;
  const shot = async (p, name) => p.screenshot({ path: path.join(SHOTS, vp.w + "x" + vp.h + "-" + name + ".png") });

  // 1 + 2 + 3：首頁、第一次詢問、選關
  await section("首頁／選關", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    chk("1 開頁在首頁", await on(p, "home"));
    await noHScroll(p, "首頁");
    const hm = await p.evaluate(() => ({ theme: !!document.getElementById("themeBtn") || !!document.getElementById("themes"), txt: /換圖案|圖案/.test(document.getElementById("home").innerText) }));
    chk("1 首頁沒有「換圖案」鈕／#themes 視窗", !hm.theme && !hm.txt, hm);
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
    const cnt = await p.evaluate(() => ({ all: document.querySelectorAll(".lv").length, lock: [...document.querySelectorAll(".lv")].filter((b) => b.classList.contains("lock")).length,
      a: document.querySelectorAll('.lv[data-w="a"]').length, b: document.querySelectorAll('.lv[data-w="b"]').length, c: document.querySelectorAll('.lv[data-w="c"]').length,
      old: document.querySelectorAll(".lv[data-size]").length, txt: /4×4|6×6/.test(document.getElementById("map").innerText), worlds: document.querySelectorAll(".world").length }));
    chk("3 三個世界各 12 顆關卡鈕（共 36）、沒有舊的 data-size 鈕、也沒有 4×4／6×6 字樣", cnt.a === 12 && cnt.b === 12 && cnt.c === 12 && cnt.all === 36 && cnt.old === 0 && !cnt.txt && cnt.worlds === 3, cnt);
    chk("3 全新存檔：36 關中 33 關鎖住（每世界只開第 1 關）", cnt.lock === 33, cnt.lock);
    const mapOverflow = await p.evaluate(() => { const w = document.getElementById("worlds"), r = w.getBoundingClientRect(); return { sw: w.scrollWidth, cw: w.clientWidth, right: Math.round(r.right), W: innerWidth }; });
    chk("3 選關畫面三個世界沒有被橫向切掉", mapOverflow.sw <= mapOverflow.cw + 1 && mapOverflow.right <= mapOverflow.W + 1, mapOverflow);
    const want = { a: 12, b: 27, c: 39 };
    for (const w of ["a", "b", "c"]) {
      await p.click('.lv[data-w="' + w + '"][data-lv="3"]', F);
      await sleep(150);
      chk("3 世界 " + w + " 鎖住的第 4 關點了不進遊戲", (await on(p, "map")) && !(await on(p, "game")));
      await p.click('.lv[data-w="' + w + '"][data-lv="0"]', F);
      await sleep(250);
      const i0 = await info(p);
      const blanks = await p.evaluate(() => window.__sudoku.G.given.filter((x) => !x).length);
      const cells = (await p.$$("#board .cell")).length;
      const domEmpty = (await p.$$("#board .cell:not(.given)")).length;
      chk("3 世界 " + w + " 第 1 關可進入、81 格、空格 = " + want[w] + "（G 與畫面都對）", (await on(p, "game")) && i0.world === w && cells === 81 && blanks === want[w] && domEmpty === want[w], { i0, cells, blanks, domEmpty });
      await p.click("#gBack", T); await sleep(100);
    }
    chk("3 進出三個世界第 1 關後，還沒放第一步 → 不出現「繼續上次」", !(await vis(p, "#resumeBtn")));
    chk("1 首頁→選關→遊戲 一路沒有 console／page error", errs.length === 0, errs);
    await ctx.close();
  });

  // 3b：36 關的盤面品質（空格數、解答合法、唯一解）——不依賴視窗大小，但每個視窗都跑一次很快
  await section("36 關盤面", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    const res = await p.evaluate(() => {
      const S = window.__sudoku, out = [];
      function validSol(s) {
        for (let k = 0; k < 9; k++) {
          const row = new Set(), col = new Set(), box = new Set();
          for (let j = 0; j < 9; j++) {
            row.add(s[k * 9 + j]); col.add(s[j * 9 + k]);
            box.add(s[(Math.floor(k / 3) * 3 + Math.floor(j / 3)) * 9 + (k % 3) * 3 + (j % 3)]);
          }
          if (row.size !== 9 || col.size !== 9 || box.size !== 9) return false;
        }
        return s.every((v) => v >= 1 && v <= 9);
      }
      function countSol(g, limit) {
        const rm = new Array(9).fill(0), cm = new Array(9).fill(0), bm = new Array(9).fill(0);
        const bi = (i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
        g.forEach((v, i) => { if (v) { const b = 1 << v; rm[Math.floor(i / 9)] |= b; cm[i % 9] |= b; bm[bi(i)] |= b; } });
        let n = 0;
        (function go() {
          if (n >= limit) return;
          let best = -1, bc = 99, bmask = 0;
          for (let i = 0; i < 81; i++) if (!g[i]) {
            const used = rm[Math.floor(i / 9)] | cm[i % 9] | bm[bi(i)];
            let c = 0, m = 0; for (let v = 1; v <= 9; v++) if (!(used & (1 << v))) { c++; m |= 1 << v; }
            if (c < bc) { bc = c; best = i; bmask = m; if (c <= 1) break; }
          }
          if (best < 0) { n++; return; }
          if (bc === 0) return;
          const i = best;
          for (let v = 1; v <= 9; v++) if (bmask & (1 << v)) {
            const b = 1 << v; g[i] = v; rm[Math.floor(i / 9)] |= b; cm[i % 9] |= b; bm[bi(i)] |= b;
            go();
            g[i] = 0; rm[Math.floor(i / 9)] &= ~b; cm[i % 9] &= ~b; bm[bi(i)] &= ~b;
            if (n >= limit) return;
          }
        })();
        return n;
      }
      for (const w of S.WORLDS) w.blanks.forEach((want, i) => {
        S.startLevel(w.id, i);
        const G = S.G, zeros = G.grid.filter((x) => !x).length;
        const givenOk = G.grid.every((v, k) => (v === 0 || v === G.sol[k]) && (G.given[k] === (v ? 1 : 0)));
        out.push({ k: w.id + "-" + i, want, zeros, sol: validSol(G.sol), givenOk, uniq: countSol(G.grid.slice(), 2) });
      });
      return out;
    });
    const badCnt = res.filter((r) => r.zeros !== r.want);
    chk("3 全部 36 關空格數都等於設定（含 c 最後一關 50 格）", badCnt.length === 0, badCnt.map((r) => r.k + ":要" + r.want + "實" + r.zeros));
    console.log("  INFO [" + TAG + "] a-0=" + res[0].zeros + " b-0=" + res[12].zeros + " c-0=" + res[24].zeros + " c-11=" + res[35].zeros);
    chk("3 全部 36 關：解答是合法數獨、題目數字都等於解答", res.every((r) => r.sol && r.givenOk), res.filter((r) => !r.sol || !r.givenOk).map((r) => r.k));
    chk("3 全部 36 關：唯一解", res.every((r) => r.uniq === 1), res.filter((r) => r.uniq !== 1).map((r) => r.k + ":" + r.uniq));
    chk("3 36 關無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 2：教學完整流程
  await section("教學", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.click("#playBtn", T); await p.click("#askYes", T); await sleep(200);
    let i = await info(p);
    chk("2 看教學：進入遊戲、tut=0、有 tut class、跳過鈕可見", (await on(p, "game")) && i.tut === 0 && (await p.evaluate(() => document.getElementById("game").classList.contains("tut"))) && (await vis(p, "#gSkip")), i);
    const tutG = await p.evaluate(() => ({ cells: document.querySelectorAll("#board .cell").length, empt: window.__sudoku.G.grid.map((v, k) => (v ? -1 : k)).filter((k) => k >= 0), nums: document.querySelectorAll("#pal .pb").length }));
    chk("2 教學盤面是 9×9：81 格、空格 8／40／72、9 顆數字鈕", tutG.cells === 81 && tutG.empt.join() === "8,40,72" && tutG.nums === 9, tutG);
    await layout(p, "教學第 0 步（講解）", "talk");
    await shot(p, "3-tutorial");
    // 講解步驟點盤面沒反應
    await p.click(cellSel(0), F); await p.click(cellSel(8), F);
    chk("2 講解步驟點盤面不會選格", (await info(p)).sel === -1, await info(p));
    chk("2 講解步驟有「下一步」鈕、盤面被擋點擊（tut-talk）", (await vis(p, "#coachBtn")) && (await p.evaluate(() => document.getElementById("game").classList.contains("tut-talk"))));
    const g0 = await grid(p);
    await p.evaluate(() => window.__sudoku.pick(1));
    chk("2 講解步驟 pick(1) 不改盤面", JSON.stringify(await grid(p)) === JSON.stringify(g0) && (await bads(p)).every((x) => !x));
    for (let k = 1; k <= 3; k++) { await p.click("#coachBtn", F); await sleep(60); await layout(p, "教學第 " + k + " 步（講解，下一步鈕在畫面內）", "talk"); }
    await p.click("#coachBtn", F); await sleep(60);
    i = await info(p);
    chk("2 按 4 次下一步到教學第 4 步（互動步驟）", i.tut === 4, i);
    chk("2 互動步驟「下一步」鈕隱藏", !(await vis(p, "#coachBtn")));
    chk("2 互動步驟：目標格 8 有 .target、其他 tool 列藏起來", (await hasCls(p, 8, "target")) && !(await vis(p, "#tools")));
    await layout(p, "教學互動步驟 4", "play");
    // 點錯格
    await p.click(cellSel(0), T);
    i = await info(p);
    chk("2 互動步驟點錯格：不選到、有提示", i.sel === -1 && /亮亮/.test(await bubble(p)), { sel: i.sel, b: await bubble(p) });
    // 沒選格就按數字
    await p.click(pbSel(2), T);
    chk("2 互動步驟沒選格就按數字：盤面不變", (await grid(p))[8] === 0 && (await bads(p))[8] === 0);
    await p.click(cellSel(8), T);
    chk("2 互動步驟點對格：選到 8", (await info(p)).sel === 8);
    // 放錯 → 紅字留著，不計 mistakes
    await p.click(pbSel(1), T);
    i = await info(p);
    chk("2 教學放錯（1）：格子留紅字（bad=1、grid 仍 0、有 wrong class）、mistakes 仍 0、仍在第 4 步", (await grid(p))[8] === 0 && (await bads(p))[8] === 1 && (await hasCls(p, 8, "wrong")) && i.mistakes === 0 && i.tut === 4, { i, bad: (await bads(p))[8] });
    await sleep(700); await shot(p, "3b-tutorial-interactive-wrong");
    await layout(p, "教學互動步驟（放錯有紅字、波波訊息）", "play");
    await p.click(pbSel(1), T);
    chk("2 教學同一格再按同樣錯數字：mistakes 仍 0", (await info(p)).mistakes === 0);
    await p.click(pbSel(3), T);
    chk("2 教學改按別的錯數字（3）：紅字換成 3、mistakes 仍 0", (await bads(p))[8] === 3 && (await info(p)).mistakes === 0);
    chk("2 教學中不寫進「繼續上次」", (await stored(p)).cur == null, (await stored(p)).cur && "有 cur");
    await p.click(pbSel(2), T);
    chk("2 教學放對（2）：格子填入、紅字清掉、wrong class 消失", (await grid(p))[8] === 2 && (await bads(p))[8] === 0 && !(await hasCls(p, 8, "wrong")), { g: (await grid(p))[8], b: (await bads(p))[8] });
    await sleep(1000);
    i = await info(p);
    chk("2 放對後前進到下一步（tut=5）", i.tut === 5, i);
    const g1 = JSON.stringify(await grid(p));
    chk("2 教學中 tools 列藏起來（提示／小筆記／橡皮擦都點不到）", await p.evaluate(() => getComputedStyle(document.getElementById("tools")).visibility === "hidden"));
    await p.evaluate(() => window.__sudoku.hint());
    chk("2 教學中呼叫 hint()：盤面不變、hints 仍 0", JSON.stringify(await grid(p)) === g1 && (await info(p)).hints === 0);
    await p.click(cellSel(72), T); await p.click(pbSel(3), T); await sleep(1000);
    chk("2 第 5 步（72→3）→ 第 6 步", (await info(p)).tut === 6, await info(p));
    await p.click(cellSel(40), T); await p.click(pbSel(5), T); await sleep(1000);
    i = await info(p);
    chk("2 第 6 步（40→5）完成 → 第 7 步（最後一步）", i.tut === 7, i);
    const t = await p.evaluate(() => document.getElementById("coachBtn").textContent);
    chk("2 最後一步鈕文字是「開始玩！」", t === "開始玩！" && (await vis(p, "#coachBtn")), t);
    await layout(p, "教學最後一步", "talk");
    await p.click("#coachBtn", F); await sleep(200);
    i = await info(p);
    chk("2 按開始玩！到選關、tut=-1", (await on(p, "map")) && i.tut === -1, i);
    chk("2 教學全程沒有寫進 cur、mistakes 沒有被算", (await stored(p)).cur == null);
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(150);
    const clean = await p.evaluate(() => ({ tut: document.getElementById("game").classList.contains("tut"), talk: document.getElementById("game").classList.contains("tut-talk"), coach: !document.getElementById("coachBtn").hidden, skip: !document.getElementById("gSkip").hidden, tutN: window.__sudoku.G.tut }));
    chk("2 教學後進關卡：沒 tut class、coachBtn/gSkip 隱藏、G.tut=-1", !clean.tut && !clean.talk && !clean.coach && !clean.skip && clean.tutN === -1, clean);
    await p.click("#hintBtn", T);
    chk("2 教學後關卡提示鈕可用（出現 .target）", (await p.$$("#board .cell.target")).length === 1);
    chk("2 教學流程無 error", errs.length === 0, errs);
    await ctx.close();
  });
  // 2：跳過／返回
  for (const how of ["gSkip", "gBack"]) {
    await section("教學離開 " + how, async () => {
      const { ctx, p, errs } = await mk(browser, vp);
      await p.click("#playBtn", T); await p.click("#askYes", T); await sleep(150);
      await p.click("#coachBtn", F); await sleep(60);
      await p.click("#" + how, T); await sleep(200);
      let i = await info(p);
      chk("2 教學中按 #" + how + " 離開到選關、tut=-1", (await on(p, "map")) && i.tut === -1, i);
      await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(150);
      const clean = await p.evaluate(() => ({ tut: document.getElementById("game").classList.contains("tut"), talk: document.getElementById("game").classList.contains("tut-talk"), coach: !document.getElementById("coachBtn").hidden, skip: !document.getElementById("gSkip").hidden, tutN: window.__sudoku.G.tut }));
      chk("2 " + how + " 後進關卡不殘留教學狀態", !clean.tut && !clean.talk && !clean.coach && !clean.skip && clean.tutN === -1, clean);
      await layout(p, how + " 後的一般關卡", "play");
      await p.click("#hintBtn", T);
      chk("2 " + how + " 後關卡提示鈕可用", (await p.$$("#board .cell.target")).length === 1);
      { const e0 = (await empties(p))[0]; await uiPlace(p, e0, await solOf(p, e0)); }
      const cur = (await stored(p)).cur;
      chk("2 " + how + " 後進關卡走一步後有存進度（world=a，題目 69 個數字，不是教學盤面）", cur && cur.world === "a" && cur.given.filter(Boolean).length === 69, cur && cur.given && [cur.world, cur.given.filter(Boolean).length]);
      chk("2 " + how + " 無 error", errs.length === 0, errs);
      await ctx.close();
    });
  }
  // 2：放對教學格後 800ms 內馬上跳過
  await section("教學放對後立刻跳過", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.click("#howBtn", T); await sleep(100);
    for (let k = 0; k < 4; k++) { await p.click("#coachBtn", F); await sleep(40); }
    await p.click(cellSel(8), T); await p.click(pbSel(2), T);
    await p.click("#gSkip", T);
    await sleep(1100);
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(100);
    const i = await info(p);
    chk("2 放對教學格後立刻跳過、之後開關卡 busy=false、tut=-1、可操作", !i.busy && i.tut === -1 && (await on(p, "game")), i);
    const e = (await empties(p))[0], sol = await solOf(p, e);
    await uiPlace(p, e, sol);
    chk("2 同上：之後能正常放數字", (await grid(p))[e] === sol);
    chk("2 同上：無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 4：三個世界的遊戲版面
  await section("遊戲版面", async () => {
    for (const w of ["a", "b", "c"]) {
      const { ctx, p, errs } = await mk(browser, vp);
      await p.evaluate((w) => window.__sudoku.startLevel(w, 0), w);
      await sleep(250);
      await layout(p, "世界 " + w + " 第 1 關遊戲中", "play");
      await noHScroll(p, "世界 " + w + " 遊戲中");
      chk("4 世界 " + w + " 有小筆記鈕（每一關都有）且可見", await vis(p, "#noteBtn"));
      const cellW = await p.evaluate(() => { const c = document.querySelector("#board .cell"); const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
      console.log("  INFO [" + TAG + "] 世界 " + w + " 格子大小 " + cellW.join("x"));
      if (w === "a") {
        // 填一半、選一格
        await p.evaluate(() => { const S = window.__sudoku, G = S.G; const em = []; G.grid.forEach((v, i) => { if (!v) em.push(i); }); em.slice(0, Math.floor(em.length / 2)).forEach((i) => { G.sel = i; S.pick(G.sol[i]); }); });
        const e = (await empties(p))[0];
        await p.click(cellSel(e), T); await sleep(200);
        await layout(p, "世界 a 填一半後", "play");
      }
      chk("4 世界 " + w + " 無 error", errs.length === 0, errs);
      await ctx.close();
    }
  });

  // 5：放錯規則、橡皮擦、鍵盤
  await section("放錯規則與橡皮擦", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.evaluate(() => window.__sudoku.startLevel("a", 1)); await sleep(200);
    const em = await empties(p);
    const [e, e2, e3, e4, e5] = em;
    const s = await solOf(p, e), w1 = wrongFor(s, 0), w2 = wrongFor(s, 1);
    const g0 = JSON.stringify(await grid(p));
    // 沒選格按數字
    await p.click(pbSel(w1), T);
    chk("5 沒選格就按數字：盤面不變、有提示、mistakes 0", JSON.stringify(await grid(p)) === g0 && /先點/.test(await bubble(p)) && (await info(p)).mistakes === 0, await bubble(p));
    // 對題目給的格按數字
    const filled = (await grid(p)).findIndex((v) => v !== 0);
    await p.click(cellSel(filled), T); await p.click(pbSel(w1), T);
    chk("5 對題目給的格按數字：盤面不變、有提示、不算錯", JSON.stringify(await grid(p)) === g0 && /先點/.test(await bubble(p)) && (await info(p)).mistakes === 0 && (await bads(p))[filled] === 0, await bubble(p));
    // 放錯
    await p.click(cellSel(e), T); await p.click(pbSel(w1), T);
    let i = await info(p);
    chk("5 放錯：mistakes=1、G.grid 仍 0、G.bad=錯的數字、格子有 wrong class", i.mistakes === 1 && (await grid(p))[e] === 0 && (await bads(p))[e] === w1 && (await hasCls(p, e, "wrong")), { i, bad: (await bads(p))[e] });
    chk("5 放錯：錯的數字「留在格子裡」顯示（格子文字 = " + w1 + "）", (await cellTxt(p, e)) === String(w1), await cellTxt(p, e));
    const red = await p.evaluate((e) => { const n = document.querySelector('#board .cell[data-i="' + e + '"] .num'); return n ? { color: getComputedStyle(n).color, bg: getComputedStyle(n.closest(".cell")).backgroundColor } : null; }, e);
    chk("5 放錯：字是紅色、格子底色偏紅", red && /^rgb\(2\d\d, \d{1,2}, \d{1,2}\)|^rgb\(21[0-9], 4\d, 4\d\)/.test(red.color) || (red && red.color === "rgb(214, 42, 42)"), red);
    chk("5 放錯：有說明文字", (await bubble(p)).length > 5, await bubble(p));
    chk("5 放錯：存檔進度 cur.mistakes=1、cur.bad[格]=錯數字", (await stored(p)).cur && (await stored(p)).cur.mistakes === 1 && (await stored(p)).cur.bad[e] === w1, (await stored(p)).cur && [(await stored(p)).cur.mistakes, (await stored(p)).cur.bad[e]]);
    // 同一格再按同一個錯數字
    await p.click(pbSel(w1), T);
    chk("5 同一格再按同一個錯數字：mistakes 不重複加（仍 1）", (await info(p)).mistakes === 1 && (await bads(p))[e] === w1, await info(p));
    // 改成別的錯數字
    await p.click(pbSel(w2), T);
    chk("5 直接按別的錯數字：紅字換成新的、mistakes=2", (await bads(p))[e] === w2 && (await info(p)).mistakes === 2 && (await hasCls(p, e, "wrong")) && (await cellTxt(p, e)) === String(w2), { i: await info(p), bad: (await bads(p))[e] });
    // 按對的
    await p.click(pbSel(s), T);
    chk("5 直接按對的：G.grid 有值、G.bad 歸 0、wrong class 消失、mistakes 不變（2）", (await grid(p))[e] === s && (await bads(p))[e] === 0 && !(await hasCls(p, e, "wrong")) && (await info(p)).mistakes === 2, { g: (await grid(p))[e], b: (await bads(p))[e], i: await info(p) });
    // 已答對的格再按數字
    await p.click(pbSel(w1), T);
    chk("5 已答對的格再按數字：盤面不變、不算錯", (await grid(p))[e] === s && (await bads(p))[e] === 0 && (await info(p)).mistakes === 2);
    // 橡皮擦：擦紅字
    const s2 = await solOf(p, e2), x2 = wrongFor(s2, 2);
    await p.click(cellSel(e2), T); await p.click(pbSel(x2), T);
    chk("5 [準備] 另一格放錯：mistakes=3", (await info(p)).mistakes === 3 && (await bads(p))[e2] === x2);
    await p.click("#eraseBtn", T);
    chk("5 橡皮擦擦紅字：G.bad=0、G.grid 仍 0、wrong class 消失、格子清空、mistakes 不變（3）", (await bads(p))[e2] === 0 && (await grid(p))[e2] === 0 && !(await hasCls(p, e2, "wrong")) && (await cellTxt(p, e2)) === "" && (await info(p)).mistakes === 3, { b: (await bads(p))[e2], txt: await cellTxt(p, e2), i: await info(p) });
    chk("5 橡皮擦後存檔 cur.bad 也清掉", ((await stored(p)).cur || {}).bad && (await stored(p)).cur.bad[e2] === 0);
    chk("5 橡皮擦後有說明文字", /擦掉/.test(await bubble(p)), await bubble(p));
    // 擦掉後再按同樣錯數字：算新的錯
    await p.click(pbSel(x2), T);
    chk("5 擦掉後再放同樣錯數字：mistakes 再 +1（4）", (await info(p)).mistakes === 4, await info(p));
    await p.click("#eraseBtn", T);
    // 橡皮擦對題目數字
    const gv = JSON.stringify(await grid(p)), bv = JSON.stringify(await bads(p));
    await p.click(cellSel(filled), T); await p.click("#eraseBtn", T);
    chk("5 橡皮擦對題目給的數字：盤面不變、有提示文字", JSON.stringify(await grid(p)) === gv && JSON.stringify(await bads(p)) === bv && /題目給的/.test(await bubble(p)), await bubble(p));
    // 對已答對的格
    await p.click(cellSel(e), T); await p.click("#eraseBtn", T);
    chk("5 橡皮擦對已答對的格：盤面不變、有提示文字", (await grid(p))[e] === s && /答對/.test(await bubble(p)), { g: (await grid(p))[e], b: await bubble(p) });
    // 對空格
    await p.click(cellSel(e3), T); await p.click("#eraseBtn", T);
    chk("5 橡皮擦對空格：盤面不變、有提示文字", (await grid(p))[e3] === 0 && (await bads(p))[e3] === 0 && /空的/.test(await bubble(p)), await bubble(p));
    // 鍵盤 Backspace / Delete
    for (const [key, cell] of [["Backspace", e3], ["Delete", e4]]) {
      const sc = await solOf(p, cell), xc = wrongFor(sc, 0);
      await p.click(cellSel(cell), T); await p.click(pbSel(xc), T);
      const had = (await bads(p))[cell] === xc;
      await p.keyboard.press(key);
      chk("5 鍵盤 " + key + " 擦掉紅字（先確認有紅字）", had && (await bads(p))[cell] === 0 && !(await hasCls(p, cell, "wrong")) && (await grid(p))[cell] === 0, { had, b: (await bads(p))[cell] });
    }
    // 鍵盤數字
    const sc5 = await solOf(p, e5);
    await p.click(cellSel(e5), T); await p.keyboard.press(String(sc5));
    chk("5 鍵盤數字鍵直接填對", (await grid(p))[e5] === sc5);
    // 放錯的格子之後不會連累 peers 的「已排滿」判斷（grid 沒被放錯值汙染）
    chk("5 放錯全程 G.grid 只含對的數字", (await p.evaluate(() => window.__sudoku.G.grid.every((v, k) => v === 0 || v === window.__sudoku.G.sol[k]))));
    // 沒選格的橡皮擦（新開一關）
    await p.evaluate(() => window.__sudoku.startLevel("a", 2)); await sleep(150);
    await p.click("#eraseBtn", T);
    chk("5 沒選格按橡皮擦：有提示、盤面不變", /先點/.test(await bubble(p)), await bubble(p));
    chk("5 放錯規則／橡皮擦無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 5b：小筆記
  await section("小筆記", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.evaluate(() => window.__sudoku.startLevel("a", 1)); await sleep(200);
    const [e, e2, e3] = await empties(p);
    const s = await solOf(p, e), w1 = wrongFor(s, 0);
    chk("6 小筆記鈕一開始 aria-pressed=false", (await p.evaluate(() => document.getElementById("noteBtn").getAttribute("aria-pressed"))) === "false");
    await p.click("#noteBtn", T);
    chk("6 小筆記開啟 aria-pressed=true、G.noteMode", (await p.evaluate(() => document.getElementById("noteBtn").getAttribute("aria-pressed"))) === "true" && (await info(p)).noteMode);
    await p.click(cellSel(e), T);
    const gB = JSON.stringify(await grid(p));
    await p.click(pbSel(w1), T); await p.click(pbSel(s), T);
    const nt = await p.evaluate((e) => ({ m: window.__sudoku.G.notes[e], spans: document.querySelectorAll('#board .cell[data-i="' + e + '"] .notes span .num').length }), e);
    chk("6 筆記模式選數字（含選到錯的）：grid 不變、mistakes 不變（0）、notes 有記兩個、畫面上有兩個小數字", JSON.stringify(await grid(p)) === gB && (await info(p)).mistakes === 0 && nt.m === ((1 << w1) | (1 << s)) && nt.spans === 2, { nt, i: await info(p) });
    await p.click(pbSel(w1), T);
    chk("6 筆記模式同一數字再按＝取消", (await p.evaluate((e) => window.__sudoku.G.notes[e], e)) === (1 << s));
    chk("6 筆記有存進度（cur.notes）", ((await stored(p)).cur || {}).notes && (await stored(p)).cur.notes[e] === (1 << s));
    // 筆記模式下在有紅字的格子：清掉紅字
    await p.click("#noteBtn", T);   // 先關
    await p.click(cellSel(e2), T);
    const s2 = await solOf(p, e2), x2 = wrongFor(s2, 0);
    await p.click(pbSel(x2), T);
    const m1 = (await info(p)).mistakes;
    chk("6 [準備] 關筆記放錯：紅字、mistakes=1", (await bads(p))[e2] === x2 && m1 === 1);
    await p.click("#noteBtn", T);
    await p.click(pbSel(wrongFor(s2, 1)), T);
    const after = await info(p);
    chk("6 筆記模式在紅字格按數字：紅字清掉（bad=0、wrong class 消失）、記成筆記、mistakes 不變、grid 不變", (await bads(p))[e2] === 0 && !(await hasCls(p, e2, "wrong")) && (await grid(p))[e2] === 0 && after.mistakes === m1 && (await p.evaluate((e) => window.__sudoku.G.notes[e], e2)) === (1 << wrongFor(s2, 1)), { after, b: (await bads(p))[e2] });
    // 筆記模式在已填格按數字
    const filled = (await grid(p)).findIndex((v) => v !== 0);
    await p.click(cellSel(filled), T); const gC = JSON.stringify(await grid(p)); await p.click(pbSel(3), T);
    chk("6 筆記模式在題目格按數字：盤面與筆記不變、有提示", JSON.stringify(await grid(p)) === gC && /先點/.test(await bubble(p)) && (await p.evaluate((i) => window.__sudoku.G.notes[i], filled)) === 0);
    // 橡皮擦擦筆記
    await p.click("#noteBtn", T);   // 關
    await p.click(cellSel(e2), T); await p.click("#eraseBtn", T);
    chk("6 橡皮擦可以擦掉整格筆記", (await p.evaluate((e) => window.__sudoku.G.notes[e], e2)) === 0);
    // 關筆記後放對：筆記清掉、同排同行同框其他格的同數字筆記被清
    await p.click("#noteBtn", T); await p.click(cellSel(e3), T);
    const s3 = await solOf(p, e3);
    const peer = await p.evaluate((a) => { const S = window.__sudoku, G = S.G; const r = Math.floor(a.e3 / 9), c = a.e3 % 9; for (let k = 0; k < 81; k++) { if (k !== a.e3 && !G.grid[k] && (Math.floor(k / 9) === r || k % 9 === c)) { G.notes[k] |= 1 << a.s3; return k; } } return -1; }, { e3, s3 });
    await p.click("#noteBtn", T);   // 關筆記
    await p.click(pbSel(s3), T);
    chk("6 關筆記後放對：格子填入、筆記清掉、同排／同行格子的同數字筆記一起清掉", (await grid(p))[e3] === s3 && (await p.evaluate((a) => [window.__sudoku.G.notes[a.e3], a.peer < 0 ? 0 : window.__sudoku.G.notes[a.peer] & (1 << a.s3)], { e3, peer, s3 })).every((x) => x === 0));
    chk("6 小筆記無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 6：提示
  await section("提示", async () => {
    const { ctx, p, errs } = await mk(browser, vp);
    await p.evaluate(() => window.__sudoku.startLevel("b", 0)); await sleep(200);
    const gA = JSON.stringify(await grid(p));
    const lab = await p.evaluate(() => document.getElementById("hintBtn").textContent.trim());
    chk("7 提示鈕文字是「提示」", lab === "提示", lab);
    await p.click("#hintBtn", T);
    let i = await info(p);
    chk("7 提示按一次：盤面不改、有 1 個 .target、hints=0、hintAt>=0、mistakes 0", JSON.stringify(await grid(p)) === gA && (await p.$$("#board .cell.target")).length === 1 && i.hints === 0 && i.hintAt >= 0 && i.mistakes === 0, i);
    await layout(p, "提示說明文字出現時", "play");
    const tgt = i.hintAt, tsol = await solOf(p, tgt);
    // 在提示格放錯，留紅字
    await p.click(cellSel(tgt), T);
    await p.click(pbSel(wrongFor(tsol, 0)), T);
    chk("7 [準備] 提示格放錯→紅字留著、仍是 .target", (await bads(p))[tgt] === wrongFor(tsol, 0) && (await hasCls(p, tgt, "wrong")), { b: (await bads(p))[tgt], tg: await hasCls(p, tgt, "target"), hintAt: (await info(p)).hintAt });
    await p.click("#hintBtn", T);
    i = await info(p);
    chk("7 提示按第二次：該格被填對、hints=1、紅字清掉（bad=0、wrong class 消失）、.target 清掉", (await grid(p))[tgt] === tsol && i.hints === 1 && (await bads(p))[tgt] === 0 && !(await hasCls(p, tgt, "wrong")) && (await p.$$("#board .cell.target")).length === 0, { cell: (await grid(p))[tgt], tsol, i, b: (await bads(p))[tgt] });
    chk("7 提示不增加 mistakes（仍 1：先前放錯那次）", i.mistakes === 1, i);
    // 按提示再按別格 → 取消標記不填
    await p.click("#hintBtn", T);
    const h2 = (await info(p)).hintAt;
    const other = (await empties(p)).find((x) => x !== h2);
    await p.click(cellSel(other), T);
    const gMid = JSON.stringify(await grid(p));
    await p.click("#hintBtn", T);
    chk("7 提示標了之後點別格、再按提示：重新標位置而不是亂填（hints 仍 1）", (await info(p)).hints === 1 && JSON.stringify(await grid(p)) === gMid, await info(p));
    chk("7 提示無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 8：星星門檻（用 API 設 mistakes/hints 再填完，驗證邊界）
  await section("星星門檻", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    const cases = [[0, 0, 3], [3, 0, 3], [1, 1, 3], [4, 0, 2], [2, 1, 2], [9, 0, 2], [1, 4, 2], [10, 0, 1], [0, 5, 1]];
    const got = [];
    for (let k = 0; k < cases.length; k++) {
      const [m, h, want] = cases[k];
      await p.evaluate(({ k, m, h }) => { const S = window.__sudoku; S.startLevel("a", k); S.G.mistakes = m; S.G.hints = h; }, { k, m, h });
      await fillApi(p, 0); await sleep(1200);
      const st = (await stored(p)).stars["a-" + k];
      got.push([m + "錯" + h + "提示", st, want]);
      await p.evaluate(() => { document.getElementById("winMap").click(); });
      await sleep(80);
    }
    chk("8 星星門檻：p=錯+提示×2；≤3 三星、≤9 兩星、其餘一星（9 組邊界值）", got.every((g) => g[1] === g[2]), got.filter((g) => g[1] !== g[2]));
    chk("8 星星門檻無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 7：繼續上次
  await section("繼續上次", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.click("#playBtn", F); await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
    // 新關卡還沒放第一步就返回 → 沒有繼續
    await p.click("#gBack", T); await sleep(120);
    chk("9 新開關卡還沒放第一步就返回：不出現「繼續上次」、cur 沒寫", !(await vis(p, "#resumeBtn")) && (await stored(p)).cur == null, await stored(p));
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
    await p.click(cellSel((await empties(p))[0]), T); await p.click("#eraseBtn", T);   // 擦空格不算第一步
    await p.click("#gBack", T); await sleep(120);
    chk("9 只點格子、按橡皮擦（沒有實際變動）就返回：沒有「繼續上次」", !(await vis(p, "#resumeBtn")));
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
    const es = await empties(p);
    const [eR, eN, eG, ...rest] = es;
    const sR = await solOf(p, eR), xR = wrongFor(sR, 0);
    await uiPlace(p, eR, xR);                                   // 錯數字（紅字）
    await p.click("#noteBtn", T); await uiPlace(p, eN, wrongFor(await solOf(p, eN), 1)); await uiPlace(p, eN, await solOf(p, eN)); await p.click("#noteBtn", T);  // 小筆記（兩個）
    await uiPlace(p, eG, await solOf(p, eG));                   // 對的
    const snap = { grid: JSON.stringify(await grid(p)), bad: JSON.stringify(await bads(p)), notes: JSON.stringify(await p.evaluate(() => window.__sudoku.G.notes.slice())), mist: (await info(p)).mistakes, hints: (await info(p)).hints };
    await p.click("#gBack", T); await sleep(150);
    chk("9 放了第一步後返回：到選關、出現「繼續上次」並寫明世界與關卡", (await on(p, "map")) && (await vis(p, "#resumeBtn")) && /小花園.*1/.test(await p.evaluate(() => document.getElementById("resumeBtn").textContent)), await p.evaluate(() => document.getElementById("resumeBtn").textContent));
    const same = async (what) => {
      const now = { grid: JSON.stringify(await grid(p)), bad: JSON.stringify(await bads(p)), notes: JSON.stringify(await p.evaluate(() => window.__sudoku.G.notes.slice())), mist: (await info(p)).mistakes, hints: (await info(p)).hints };
      chk("9 " + what + "：grid／bad／notes／mistakes／hints 全部相同", now.grid === snap.grid && now.bad === snap.bad && now.notes === snap.notes && now.mist === snap.mist && now.hints === snap.hints, { g: now.grid === snap.grid, b: now.bad === snap.bad, n: now.notes === snap.notes, m: [now.mist, snap.mist] });
      chk("9 " + what + "：紅字還在（wrong class、格子文字 = " + xR + "）", (await hasCls(p, eR, "wrong")) && (await cellTxt(p, eR)) === String(xR), { cls: await hasCls(p, eR, "wrong"), t: await cellTxt(p, eR) });
      chk("9 " + what + "：筆記還在畫面上（2 個小數字）", (await p.$$eval('#board .cell[data-i="' + eN + '"] .notes span .num', (a) => a.length)) === 2);
    };
    await p.click("#resumeBtn", T); await sleep(200);
    await same("點繼續後");
    chk("9 繼續後歡迎訊息", /歡迎回來/.test(await bubble(p)), await bubble(p));
    await layout(p, "繼續上次後（有紅字＋筆記）", "play");
    await p.click(cellSel(rest[0]), T);
    await shot(p, "4-game-red-note");
    // 繼續後可以改掉紅字
    await p.click(cellSel(eR), T); await p.click(pbSel(sR), T);
    chk("9 繼續後可以把紅字改成對的", (await grid(p))[eR] === sR && (await bads(p))[eR] === 0);
    // 還原紅字再 reload
    await p.evaluate(({ eR, xR }) => { const S = window.__sudoku; S.G.sel = eR; }, { eR, xR });
    await p.click("#gBack", T); await sleep(100);
    // reload 驗證：重新做一次 snap（把剛改對的算進去）
    snap.grid = JSON.stringify(await grid(p)); snap.bad = JSON.stringify(await bads(p)); snap.notes = JSON.stringify(await p.evaluate(() => window.__sudoku.G.notes.slice())); snap.mist = (await info(p)).mistakes;
    // 再放一個紅字然後 reload
    await p.click("#resumeBtn", T); await sleep(150);
    const eR2 = rest[1], xR2 = wrongFor(await solOf(p, eR2), 2);
    await uiPlace(p, eR2, xR2);
    snap.grid = JSON.stringify(await grid(p)); snap.bad = JSON.stringify(await bads(p)); snap.notes = JSON.stringify(await p.evaluate(() => window.__sudoku.G.notes.slice())); snap.mist = (await info(p)).mistakes;
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(200);
    await p.click("#playBtn", T);
    chk("9 重新載入後選關還有「繼續上次」", await vis(p, "#resumeBtn"));
    await p.click("#resumeBtn", T); await sleep(200);
    const now = { grid: JSON.stringify(await grid(p)), bad: JSON.stringify(await bads(p)), notes: JSON.stringify(await p.evaluate(() => window.__sudoku.G.notes.slice())), mist: (await info(p)).mistakes };
    chk("9 重新載入後點繼續：grid／bad／notes／mistakes 相同、紅字還在", now.grid === snap.grid && now.bad === snap.bad && now.notes === snap.notes && now.mist === snap.mist && (await hasCls(p, eR2, "wrong")), { g: now.grid === snap.grid, b: now.bad === snap.bad, n: now.notes === snap.notes, m: [now.mist, snap.mist], cls: await hasCls(p, eR2, "wrong") });
    chk("9 繼續上次無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 8：過關
  await section("過關", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.click("#playBtn", F); await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
    const es = await empties(p);
    for (const e of es) await uiPlace(p, e, await solOf(p, e));
    await sleep(1400);
    chk("10 照 G.sol 填完後過關視窗出現", await vis(p, "#win"));
    await shot(p, "5-win");
    const sv = await stored(p);
    chk("10 存檔 stars['a-0']=3（0 錯 0 提示）", sv.stars && sv.stars["a-0"] === 3, sv.stars);
    chk("10 存檔 cur 清掉", sv.cur === null || sv.cur === undefined, sv.cur && "有殘留");
    chk("10 三星：「再玩一次」鈕隱藏", !(await vis(p, "#winAgain")));
    chk("10 第 1 關：「下一關」鈕可見", await vis(p, "#winNext"));
    const wl = await p.evaluate(() => { const r = document.querySelector("#win .card").getBoundingClientRect(); const bt = ["winNext", "winAgain", "winMap"].map((id) => { const e = document.getElementById(id); if (e.hidden || getComputedStyle(e).display === "none") return null; const b = e.getBoundingClientRect(); return { id, l: b.left, t: b.top, r: b.right, b: b.bottom }; }).filter(Boolean); return { l: r.left, t: r.top, r: r.right, b: r.bottom, W: innerWidth, H: innerHeight, bt }; });
    chk("10 過關視窗卡片與按鈕都在畫面內", wl.l >= 0 && wl.t >= 0 && wl.r <= wl.W && wl.b <= wl.H && wl.bt.every((b) => b.l >= 0 && b.t >= 0 && b.r <= wl.W && b.b <= wl.H), wl);
    await p.click("#winNext", T); await sleep(250);
    let i = await info(p);
    chk("10 下一關：進 a 第 2 關、busy=false、win 視窗關掉", (await on(p, "game")) && i.world === "a" && i.level === 1 && !i.busy && !(await vis(p, "#win")), i);
    const e1 = (await empties(p))[0]; await uiPlace(p, e1, await solOf(p, e1));
    chk("10 下一關可操作（放得上去）", (await grid(p))[e1] === await solOf(p, e1));
    // 盤面上還留著紅字，最後填對也能過關
    const left = await fillApi(p, 1);
    const lastE = left[0], lastS = await solOf(p, lastE);
    await p.click(cellSel(lastE), T); await p.click(pbSel(wrongFor(lastS, 0)), T);
    chk("10 剩最後一格放錯（紅字）：不過關、win 視窗沒出現", (await bads(p))[lastE] !== 0 && !(await vis(p, "#win")) && !(await info(p)).busy, await info(p));
    await sleep(1200);
    chk("10 等 1.2 秒後仍不過關（紅字格不算填滿）", !(await vis(p, "#win")));
    await p.click(pbSel(lastS), T); await sleep(1400);
    chk("10 紅字格最後填對 → 過關視窗出現", await vis(p, "#win"));
    const sv2 = await stored(p);
    chk("10 該關 1 次錯 0 提示 → 存檔 stars['a-1']=3", sv2.stars["a-1"] === 3, sv2.stars);
    await p.click("#winMap", T); await sleep(150);
    chk("10 回選關：a 第 3 關已解鎖、totalStars=6", await p.evaluate(() => { const b = document.querySelector('.lv[data-w="a"][data-lv="2"]'); return !b.classList.contains("lock") && document.getElementById("totalStars").textContent === "6"; }), await p.evaluate(() => document.getElementById("totalStars").textContent));
    chk("10 b 世界第 1 關仍開著、第 2 關鎖著（世界互不影響）", await p.evaluate(() => !document.querySelector('.lv[data-w="b"][data-lv="0"]').classList.contains("lock") && document.querySelector('.lv[data-w="b"][data-lv="1"]').classList.contains("lock")));
    // 用 2 次提示（p=4）→ 2 星、再玩一次、星星不往下掉
    await p.evaluate(() => window.__sudoku.startLevel("a", 4)); await sleep(200);
    await p.click("#hintBtn", T); await p.click("#hintBtn", T);
    await p.evaluate(() => { window.__sudoku.G.hints = 2; });
    await fillApi(p, 0); await sleep(1400);
    chk("10 兩次提示（真按 1 次提示鈕＋共 2 次）過關 → 2 星、「再玩一次」可見", (await stored(p)).stars["a-4"] === 2 && (await vis(p, "#winAgain")), (await stored(p)).stars);
    await p.click("#winAgain", T); await sleep(250);
    i = await info(p);
    const fresh = await p.evaluate(() => ({ bad: window.__sudoku.G.bad.some((x) => x), notes: window.__sudoku.G.notes.some((x) => x) }));
    chk("10 再玩一次：同一關新盤面、busy=false、hints/mistakes 歸 0、bad/notes 清空", (await on(p, "game")) && i.level === 4 && !i.busy && i.hints === 0 && i.mistakes === 0 && !fresh.bad && !fresh.notes, { i, fresh });
    await p.evaluate(() => { window.__sudoku.G.mistakes = 12; });
    await fillApi(p, 0); await sleep(1400);
    chk("10 玩得比較差（1 星）：存檔星星不會往下掉（維持 2）、過關視窗只有 1 顆亮", (await stored(p)).stars["a-4"] === 2 && (await p.$$eval("#winStars i.on", (a) => a.length)) === 1, (await stored(p)).stars);
    // 第 12 關
    for (const w of ["a", "b", "c"]) {
      await p.click("#winMap", T).catch(() => {});
      await p.evaluate((w) => window.__sudoku.startLevel(w, 11), w); await sleep(200);
      await fillApi(p, 0); await sleep(1400);
      chk("10 世界 " + w + " 第 12 關過關：過關視窗出現、「下一關」隱藏", (await vis(p, "#win")) && !(await vis(p, "#winNext")), { win: await vis(p, "#win"), next: await vis(p, "#winNext") });
      if (w === "c") await shot(p, "6-win-c12");
    }
    chk("10 過關流程無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 9：過關動畫期間亂點
  await section("過關動畫亂點", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.evaluate(() => window.__sudoku.startLevel("a", 2)); await sleep(200);
    const left = await fillApi(p, 1);
    const e = left[0], s = await solOf(p, e);
    await p.click(cellSel(e), T);
    await p.click(pbSel(s), T);      // 最後一格 → 過關動畫開始
    const t0 = Date.now();
    await p.click("#hintBtn", F);
    await p.click(pbSel(1), F);
    await p.click(cellSel(0), F);
    await p.click("#eraseBtn", F);
    await p.keyboard.press("Backspace"); await p.keyboard.press("5");
    const mid = await info(p);
    const dt = Date.now() - t0;
    const gm = await grid(p);
    chk("11 動畫期間（約 " + dt + "ms，須 < 900）連點提示/數字/盤面/橡皮擦/鍵盤：busy 仍為 true、hints/mistakes 不增、盤面已填滿且沒紅字", dt < 900 && mid.busy && mid.hints === 0 && mid.mistakes === 0 && !gm.includes(0) && (await bads(p)).every((x) => !x), { dt, mid });
    await p.click("#gBack", F);
    await sleep(1500);
    const st = await p.evaluate(() => ({ win: !document.getElementById("win").hidden, game: document.getElementById("game").classList.contains("on"), map: document.getElementById("map").classList.contains("on") }));
    chk("11 動畫期間按返回：不出現「過關視窗疊在選關畫面上」", !(st.win && !st.game) && st.map, st);
    chk("11 動畫期間按返回：進度有保存（stars['a-2']>0）、cur 清掉", ((await stored(p)).stars || {})["a-2"] > 0 && (await stored(p)).cur == null, await stored(p));
    chk("11 動畫期間亂點：無 error", errs.length === 0, errs);
    await ctx.close();
    // 另一輪：動畫期間不按返回，只連點；結束後視窗只有一個、鍵盤與橡皮擦也不會亂放
    const r2 = await mk(browser, vp, { initObj: { seenTut: true } });
    await r2.p.evaluate(() => window.__sudoku.startLevel("a", 2)); await sleep(200);
    const l2 = await fillApi(r2.p, 1);
    const s2 = await solOf(r2.p, l2[0]);
    await r2.p.click(cellSel(l2[0]), T);
    await r2.p.click(pbSel(s2), T);
    for (let k = 0; k < 8; k++) { await r2.p.keyboard.press(String(1 + (k % 9))); await r2.p.click("#hintBtn", F); await r2.p.click("#eraseBtn", F); await r2.p.keyboard.press("Delete"); await sleep(40); }
    await sleep(1300);
    const wins = await r2.p.evaluate(() => [...document.querySelectorAll(".modal")].filter((m) => !m.hidden).map((m) => m.id));
    chk("11 動畫後同時只開著一個視窗（#win）", wins.length === 1 && wins[0] === "win", wins);
    const sv = await stored(r2.p);
    chk("11 動畫期間連點鍵盤/提示/橡皮擦後，星星仍是 3（沒被亂算）", sv.stars["a-2"] === 3, sv.stars);
    // 過關視窗開著按鍵盤也不會動盤面
    const gW = JSON.stringify(await grid(r2.p));
    await r2.p.keyboard.press("Backspace"); await r2.p.keyboard.press("3");
    chk("11 過關視窗開著時按鍵盤不動盤面", JSON.stringify(await grid(r2.p)) === gW);
    chk("11 連點無 error", r2.errs.length === 0, r2.errs);
    await r2.ctx.close();
    // 第三輪：動畫期間重複按「回選關」再開別關，不會被舊的過關計時器打斷
    const r3 = await mk(browser, vp, { initObj: { seenTut: true } });
    await r3.p.evaluate(() => window.__sudoku.startLevel("a", 2)); await sleep(200);
    const l3 = await fillApi(r3.p, 1);
    await r3.p.click(cellSel(l3[0]), T); await r3.p.click(pbSel(await solOf(r3.p, l3[0])), T);
    await r3.p.click("#gBack", F); await sleep(100);
    await r3.p.evaluate(() => window.__sudoku.startLevel("b", 0)); await sleep(1500);
    chk("11 動畫期間返回後馬上開 b 第 1 關：過關視窗不會跳出來蓋在新關卡上", !(await vis(r3.p, "#win")) && (await on(r3.p, "game")) && !(await info(r3.p)).busy, { win: await vis(r3.p, "#win"), i: await info(r3.p) });
    chk("11 動畫期間返回再開新關 無 error", r3.errs.length === 0, r3.errs);
    await r3.ctx.close();
  });

  // 10：壞存檔
  await section("壞存檔", async () => {
    const mkCur = (over) => { const grid = TUT_SOL.map((v, i) => ([8, 40, 72, 3, 11, 30].includes(i) ? 0 : v)); return Object.assign({ world: "a", level: 0, sol: TUT_SOL.slice(), grid, given: grid.map((v) => (v ? 1 : 0)), notes: new Array(81).fill(0), bad: new Array(81).fill(0), mistakes: 0, hints: 0 }, over || {}); };
    const wrap = (cur, extra) => JSON.stringify(Object.assign({ seenTut: true, cur }, extra || {}));
    const a81 = (v) => new Array(81).fill(v);
    // [名稱, 原文, 期望「繼續上次」: true 要出現／false 不能出現／null 不限]
    const variants = [
      ["非 JSON 文字", "not json {{{", false],
      ["JSON 但是 null", "null", false],
      ["JSON 是陣列", "[1,2,3]", false],
      ["JSON 是數字", "42", false],
      ["stars 是字串", JSON.stringify({ stars: "abc", seenTut: true }), false],
      ["stars 裡面是怪值", JSON.stringify({ stars: { "a-0": "x", "a-1": null, "b-0": {}, "c-0": [1], "a-2": -5 }, seenTut: true }), false],
      ["舊版 v1 的 4-0 鍵（無關的鍵）", JSON.stringify({ stars: { "4-0": 3, "6-1": 2 }, seenTut: true }), false],
      ["cur 的 world 不存在", wrap(mkCur({ world: "z" })), false],
      ["cur 的 world 是舊的數字 4", wrap(mkCur({ world: 4 })), false],
      ["cur 陣列長度不對（sol/grid/given/notes 都只有 2 個）", wrap({ world: "a", level: 0, sol: [1, 2], grid: [1], given: [], notes: [], bad: [] }), false],
      ["cur 是字串", wrap("oops"), false],
      ["cur.level 超出範圍", wrap(mkCur({ level: 99 })), false],
      ["cur.level 是負數", wrap(mkCur({ level: -1 })), false],
      ["cur.level 是小數", wrap(mkCur({ level: 1.5 })), false],
      ["cur.sol 含 0／10", wrap(mkCur({ sol: TUT_SOL.map((v, i) => (i === 0 ? 10 : v)) })), false],
      ["grid 與 sol 不一致（某格放了不同的數字）", wrap(mkCur({ grid: mkCur().grid.map((v, i) => (i === 0 ? (TUT_SOL[0] % 9) + 1 : v)) })), false],
      ["grid 已經全滿（沒有空格）", wrap(mkCur({ grid: TUT_SOL.slice() })), false],
      ["cur 缺 bad 欄位（合法的舊存檔）", (() => { const c = mkCur(); delete c.bad; return wrap(c); })(), true],
      ["cur.bad 是字串", wrap(mkCur({ bad: "xx" })), true],
      ["cur.bad 長度不對（5 個）", wrap(mkCur({ bad: [1, 2, 3, 4, 5] })), true],
      ["cur.bad 裡面有 99、-1、字串", wrap(mkCur({ bad: a81(0).map((v, i) => (i === 3 ? 99 : i === 4 ? -1 : i === 5 ? "x" : 0)) })), true],
      ["cur.bad 是 null", wrap(mkCur({ bad: null })), true],
      ["cur.notes 含負數", wrap(mkCur({ notes: a81(0).map((v, i) => (i === 3 ? -5 : 0)) })), false],
      ["sound/speech 是怪型別", JSON.stringify({ sound: "yes", speech: [], seenTut: true }), false],
      ["合法 cur 但 sol 全是 1（不是合法數獨）", wrap(mkCur({ sol: a81(1), grid: a81(1).map((v, i) => (i < 6 ? 0 : 1)), given: a81(1).map((v, i) => (i < 6 ? 0 : 1)) })), null],
    ];
    for (const [nm, raw, wantResume] of variants) {
      const { ctx, p, errs } = await mk(browser, vp, { initRaw: raw });
      const rb = await p.evaluate(() => window.__rb);
      chk("12 [" + nm + "] 壞資料確實在（讀回與寫入一致）", rb === raw, rb && rb.slice(0, 80));
      const homeOk = await on(p, "home");
      chk("12 [" + nm + "] 頁面正常開到首頁、無 error", homeOk && errs.length === 0, { homeOk, errs });
      await p.click("#playBtn", T);
      if (await vis(p, "#ask")) await p.click("#askNo", T);
      chk("12 [" + nm + "] 能到選關畫面、36 顆關卡鈕", (await on(p, "map")) && (await p.$$eval(".lv", (a) => a.length)) === 36, await on(p, "map"));
      const rv = await vis(p, "#resumeBtn");
      if (wantResume !== null) chk("12 [" + nm + "] 「繼續上次」" + (wantResume ? "要出現" : "不能出現"), rv === wantResume, rv);
      if (wantResume === true) {
        await p.click("#resumeBtn", T); await sleep(200);
        const okc = await p.evaluate(() => ({ on: document.getElementById("game").classList.contains("on"), cells: document.querySelectorAll("#board .cell").length, wrong: document.querySelectorAll("#board .cell.wrong").length, bad: window.__sudoku.G.bad.length, badOk: window.__sudoku.G.bad.every((x) => Number.isInteger(x) && x >= 0 && x <= 9), emp: window.__sudoku.G.grid.filter((x) => !x).length }));
        chk("12 [" + nm + "] 點繼續能進遊戲：81 格、bad 補成 81 個 0–9 的整數、沒有誤顯示紅字、6 個空格", okc.on && okc.cells === 81 && okc.bad === 81 && okc.badOk && okc.wrong === 0 && okc.emp === 6, okc);
        const e = (await empties(p))[0], s = await solOf(p, e);
        await uiPlace(p, e, s);
        chk("12 [" + nm + "] 繼續後可以放對一格", (await grid(p))[e] === s);
        await p.click("#gBack", T); await sleep(100);
      }
      await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
      const cellN = (await p.$$("#board .cell")).length;
      chk("12 [" + nm + "] 能進 a 第 1 關（81 格）", (await on(p, "game")) && cellN === 81, { game: await on(p, "game"), cellN });
      if (cellN === 81) {
        const e = (await empties(p))[0]; const s = await solOf(p, e);
        await uiPlace(p, e, s);
        chk("12 [" + nm + "] 進關後可以放數字", (await grid(p))[e] === s);
        await p.click("#hintBtn", T);
      }
      chk("12 [" + nm + "] 全程無 error", errs.length === 0, errs);
      await ctx.close();
    }
  });
}

(async () => {
  for (const f of fs.readdirSync(SHOTS)) { if (/\.png$/.test(f) && (!process.env.SU_ONLY || f.startsWith(process.env.SU_ONLY + "x"))) fs.unlinkSync(path.join(SHOTS, f)); }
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
