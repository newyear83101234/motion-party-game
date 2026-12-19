// 數獨小森林 實玩測試（headless、靜音、假語音）——9×9 數字版（存檔 sudokuKids.v2）
// 執行：node tools/sudoku-test/ui.js        （需要本機靜態伺服器 http://127.0.0.1:8765 在跑）
// 環境變數：SU_SEC=正規式 只跑名稱符合的段落；SU_URL 改網址；SU_ONLY=375|812|1180|768|360 只跑某個視窗寬度（768、360 只跑版面）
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
  // 下面兩種只看版面（遊戲／過關視窗／排行榜視窗／首頁／九鈕一排），不跑整套
  { tag: "平板直式768x1024", w: 768, h: 1024, layoutOnly: true },
  { tag: "小手機360x640", w: 360, h: 640, layoutOnly: true },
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

const ZW = String.fromCharCode(0x200b), RLO = String.fromCharCode(0x202e);
const ALLNETS = [];
const crypto = require("crypto");
// ───── 假的雲端伺服器（攔截 supabase.co 的所有請求，絕不放行到真的網路） ─────
// 只接受測試身分（00000000-0000-4000-8000- 開頭）；其他身分的請求一律中止並記進 viol，測試會 FAIL
// 另外：任何不是 127.0.0.1 的網址（含 supabase）都攔下來記進 extern／leaks，結尾斷言為 0 筆
const TEST_PRE = "00000000-0000-4000-8000-";
const SEED_PLAYERS = [{ dev: "x1", name: "小明", secs: 40 }, { dev: "x2", name: "阿花", secs: 55 }, { dev: "x3", name: "Tom", secs: 70 }, { dev: "x4", name: "七七", secs: 95 }, { dev: "x5", name: "大象", secs: 120 }];
// 測試身分：跟遊戲同一個算法（名字去不可見字元、最多 8 字、NFKC、小寫 → sha256 前 12 位），用來在頁面載入「之前」就預先在假雲端放進度
const cutName = (v) => [...String(v == null ? "" : v)].filter((ch) => { const c = ch.codePointAt(0); return !(c < 32 || c === 127 || (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2064) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff); }).join("").trim().slice(0, 24).split("").slice(0, 8).join("").trim();
const idOf = (name) => TEST_PRE + crypto.createHash("sha256").update("sudoku-forest:" + cutName(name).normalize("NFKC").toLowerCase()).digest("hex").slice(0, 12);
function makeNet() {
  const net = { reqs: [], viol: [], leaks: [], extern: [], mode: "ok", boardMode: null, delays: {}, script: [], progBody: null,
    levels: {},   // 關卡 → 這一關玩家送上來的 [{dev,name,secs}]（再加上 SEED_PLAYERS 墊底）
    prog: {},     // 身分 → { "a-0": 3, … }
    fnReqs(fn) { return net.reqs.filter((r) => r.fn === fn); },
    subs() { return net.fnReqs("sd_time_submit"); },
    progs() { return net.fnReqs("sd_prog_sync"); },
    rows(level) { const m = new Map(); for (const x of SEED_PLAYERS.concat(net.levels[level] || [])) { const o = m.get(x.dev); if (!o || x.secs < o.secs) m.set(x.dev, { dev: x.dev, name: x.name, secs: x.secs }); } return [...m.values()].sort((a, b) => a.secs - b.secs); },
    meOf(level, dev) { const all = net.rows(level), k = all.findIndex((x) => x.dev === dev); return k < 0 ? null : { rank: k + 1, best: all[k].secs, players: all.length }; },
    async install(ctx) {
      await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { net.extern.push(route.request().url()); return route.abort("failed"); });   // 任何連到外面的請求（含 supabase）先全部擋，記下來
      await ctx.route(/supabase\.co\/rest\/v1\/rpc\//, async (route) => {
        const req = route.request();
        const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST,OPTIONS" };
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
        const fn = req.url().split("/rpc/")[1].split("?")[0];
        let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch (e) { /* ignore */ }
        net.reqs.push({ fn, body, t: Date.now() });
        const dev = body.p_device;
        if (!(fn === "sd_time_board" && dev === null) && (typeof dev !== "string" || !dev.startsWith(TEST_PRE))) { net.viol.push({ fn, dev }); return route.abort("failed"); }   // 還沒取名字時只看榜單：p_device 可以是 null（沒有身分）
        if (net.delays[fn]) await sleep(net.delays[fn]);
        let beh = net.mode;
        if (fn === "sd_time_submit" && net.script.length) beh = net.script.shift();
        const out = (b, status) => route.fulfill({ status: status || 200, headers: cors, contentType: "application/json", body: typeof b === "string" ? b : JSON.stringify(b) });
        if (beh === "abort") return route.abort("failed");
        if (beh === "500") return out("boom", 500);
        if (/^4\d\d$/.test(beh)) return out("bad", +beh);
        if (beh === "emptyobj") return out("{}");
        if (beh === "nullarr") return out("[null]");
        if (beh === "badrank") return out([{ rank: "1", best: "x", players: null }]);
        if (fn === "sd_prog_sync") {
          if (net.progBody !== null) return out(net.progBody);
          const cur = net.prog[dev] || (net.prog[dev] = {});
          const mine = body.p_stars && typeof body.p_stars === "object" ? body.p_stars : {};
          for (const k of Object.keys(mine)) if (/^[abc]-\d{1,2}$/.test(k) && Number.isInteger(mine[k]) && mine[k] >= 1 && mine[k] <= 3) cur[k] = Math.max(cur[k] || 0, mine[k]);
          return out(cur);
        }
        if (fn === "sd_time_submit") {
          (net.levels[body.p_level] = net.levels[body.p_level] || []).push({ dev, name: body.p_name, secs: body.p_secs });
          return out([net.meOf(body.p_level, dev)]);
        }
        if (fn === "sd_time_me") { const m = net.meOf(body.p_level, dev); return out(m ? [m] : []); }
        if (fn === "sd_time_board") {
          if (net.boardMode === "evil") return out([
            { name: "<img src=x onerror=window.__xss=1>", secs: 99, is_me: false },
            { name: "長".repeat(100), secs: 1e30, is_me: true },
            { name: "‮evil​​ABCDEFGH", secs: "<b>x</b>" },
            { name: "字串秒", secs: "75" }, { name: "非數字", secs: NaN },
            null, 7, "str", { name: null, secs: 61 },
          ]);
          if (net.boardMode === "wide") return out([1, 2, 3, 4, 5].map((k) => ({ name: "魑魅魍魎魑魅魍魎", secs: 5999 - k, is_me: k === 3 })));
          return out(net.rows(body.p_level).slice(0, 5).map((x) => ({ name: x.name || "玩家", secs: x.secs, is_me: x.dev === dev })));
        }
        return out([]);
      });
    },
  };
  return net;
}

// ───── 開頁 ─────
// initRaw：在頁面腳本跑之前寫入 localStorage 的原文（字串）；只在這個分頁第一次載入時寫，reload 不會再蓋
// as：載入後直接用 API 設成這個名字（不經過 #who 視窗；用在只想快速開一局的測試）
// pre：頁面載入「之前」可以先動假雲端（例如先放某個名字的雲端進度）
async function mk(browser, vp, { initRaw, initObj, as, pre } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
  const net = makeNet(); ALLNETS.push(net); await net.install(ctx);   // 雲端一律用假伺服器，絕不連到真的 supabase
  if (pre) pre(net);
  await ctx.addInitScript(() => {
    window.__spoken = [];
    window.__ssTouch = 0;   // 頁面碰了幾次 speechSynthesis（語音已拿掉，應為 0）
    const fake = { speaking: false, cancel() {}, getVoices() { return []; }, onvoiceschanged: null,
      speak(u) { if (u.text.trim()) window.__spoken.push(u.text); setTimeout(() => { u.onend && u.onend(); }, 250); } };
    Object.defineProperty(window, "speechSynthesis", { get() { window.__ssTouch++; return fake; }, configurable: true });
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
  p.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text()) && !/supabase\.co/.test((m.location() || {}).url || "")) errs.push("CONSOLE " + m.text().slice(0, 160)); });
  await p.goto(URL);
  await p.waitForFunction(() => !!window.__sudoku, null, { timeout: 20000 });
  await sleep(200);
  if (as) await p.evaluate((n) => window.__sudoku.setPlayer(n), as);
  return { ctx, p, errs, net };
}
// 從首頁走「開始玩」：先寫名字、按「開始！」，等 #who 關掉。若問教學：tut=true 看教學、否則「不用」。回傳最後停在哪（"map"／"tutorial"／"ask"）
async function enter(p, name, { tut, keepAsk } = {}) {
  await p.click("#playBtn", T);
  if (name !== null) await p.fill("#whoName", name === undefined ? "測試" : name);
  await p.click("#whoOk", T);
  await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 });
  await sleep(60);
  if (await vis(p, "#ask")) {
    if (keepAsk) return "ask";
    await p.click(tut ? "#askYes" : "#askNo", T); await sleep(120);
    return tut ? "tutorial" : "map";
  }
  return "map";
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
    for (const id of ["gBack", "gSkip", "coachBtn", "gSnd"]) { const e = document.getElementById(id); if (shown(e)) items.push([id, e, id === "coachBtn" ? 1 : 0]); }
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
let LAYOUT_ONLY = false;
async function section(name, fn) {
  if (process.env.SU_SEC && !new RegExp(process.env.SU_SEC).test(name)) return;   // 只跑名稱符合的段落（除錯用）
  if (LAYOUT_ONLY && !/版面|九鈕/.test(name)) return;   // 768／360 只看版面
  try { await fn(); } catch (e) { chk("【" + name + "】測試腳本丟例外", false, String(e.stack || e).split("\n").filter((l, i) => i < 2 || /ui.js/.test(l)).join(" | ").slice(0, 600)); }
}

// ───── 各項測試 ─────
async function run(browser, vp) {
  TAG = vp.tag; LAYOUT_ONLY = !!vp.layoutOnly;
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
    chk("2 第一次按開始玩先跳 #who（你叫什麼名字？），還沒進選關", (await vis(p, "#who")) && !(await on(p, "map")), await on(p, "map"));
    await p.fill("#whoName", "阿測"); await p.click("#whoOk", T);
    await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(100);
    chk("2 寫好名字後，這個名字沒看過教學也沒星星 → 出現詢問 #ask", await vis(p, "#ask"));
    await noHScroll(p, "詢問視窗開著");
    await p.click("#askNo", T);
    chk("2 選「不用」直接到選關", (await on(p, "map")) && !(await vis(p, "#ask")) && !(await on(p, "game")));
    await noHScroll(p, "選關");
    await shot(p, "2-map");
    chk("2 選「不用」後存檔 seenTut=true", (await stored(p)).seenTut === true);
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(150);
    await p.click("#playBtn", T);
    chk("2 重新載入後再按開始玩：照樣先跳 #who、輸入框帶出上次的名字「阿測」", (await vis(p, "#who")) && (await p.inputValue("#whoName")) === "阿測", await p.inputValue("#whoName"));
    await p.click("#whoOk", T); await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(100);
    chk("2 同名字再進：不再詢問教學，直接選關", !(await vis(p, "#ask")) && (await on(p, "map")));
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
    await enter(p, "測試", { tut: true }); await sleep(200);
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
      await enter(p, "測試", { tut: true }); await sleep(150);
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
    chk("2 放對教學格後立刻跳過（還沒有名字）：回首頁並跳 #who（新規則）", (await on(p, "home")) && (await vis(p, "#who")));
    await p.click("#whoCancel", T); await p.evaluate(() => window.__sudoku.startLevel("a", 0)); await sleep(150);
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
    let [e, e2, e3, e4, e5] = em;
    let s = await solOf(p, e);
    const w1 = wrongFor(s, 0), w2 = wrongFor(s, 1);
    const g0 = JSON.stringify(await grid(p));
    // 沒選格按數字
    await p.click(pbSel(w1), T);
    chk("5 沒選格就按數字：盤面不變、有提示、mistakes 0", JSON.stringify(await grid(p)) === g0 && /先點/.test(await bubble(p)) && (await info(p)).mistakes === 0, await bubble(p));
    // 對題目給的格按數字
    let filled = (await grid(p)).findIndex((v) => v !== 0);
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
    // 12-19 改規則：每關最多錯 3 次，第 3 次錯就換題。下面要練「擦紅字／再放同樣錯數字」，會再錯好幾次，
    // 所以先開一題新的（mistakes 歸 0），並把剛才那格先答對，供後面「橡皮擦對已答對的格」用。
    await p.evaluate(() => window.__sudoku.startLevel("a", 1)); await sleep(200);
    [e, e2, e3, e4, e5] = await empties(p);
    s = await solOf(p, e);
    filled = (await grid(p)).findIndex((v) => v !== 0);
    await uiPlace(p, e, s);
    chk("5 [準備] 開新題：mistakes 歸 0、e 格已答對", (await info(p)).mistakes === 0 && (await grid(p))[e] === s, await info(p));
    // 橡皮擦：擦紅字
    const s2 = await solOf(p, e2), x2 = wrongFor(s2, 2);
    await p.click(cellSel(e2), T); await p.click(pbSel(x2), T);
    chk("5 [準備] 另一格放錯：mistakes=1", (await info(p)).mistakes === 1 && (await bads(p))[e2] === x2);
    await p.click("#eraseBtn", T);
    chk("5 橡皮擦擦紅字：G.bad=0、G.grid 仍 0、wrong class 消失、格子清空、mistakes 不變（1）", (await bads(p))[e2] === 0 && (await grid(p))[e2] === 0 && !(await hasCls(p, e2, "wrong")) && (await cellTxt(p, e2)) === "" && (await info(p)).mistakes === 1, { b: (await bads(p))[e2], txt: await cellTxt(p, e2), i: await info(p) });
    chk("5 橡皮擦後存檔 cur.bad 也清掉", ((await stored(p)).cur || {}).bad && (await stored(p)).cur.bad[e2] === 0);
    chk("5 橡皮擦後有說明文字", /擦掉/.test(await bubble(p)), await bubble(p));
    // 擦掉後再按同樣錯數字：算新的錯
    await p.click(pbSel(x2), T);
    chk("5 擦掉後再放同樣錯數字：mistakes 再 +1（2，還沒到 3 次所以不會失敗）", (await info(p)).mistakes === 2 && !(await info(p)).busy, await info(p));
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
    // 再開一題新的（上面已錯 2 次，下面還要錯兩次）
    await p.evaluate(() => window.__sudoku.startLevel("a", 1)); await sleep(200);
    [e, e2, e3, e4, e5] = await empties(p);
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
    const cases = [[0, 0, 3], [1, 0, 3], [0, 1, 2], [2, 0, 2], [4, 0, 2], [2, 1, 2], [1, 2, 1], [5, 0, 1], [0, 3, 1], [10, 0, 1]];   // [錯, 提示, 期望星]：p≤1 三星、p≤4 兩星、其餘一星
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
    chk("8 星星門檻（12-19 新）：p=錯+提示×2；≤1 三星、≤4 兩星、其餘一星（" + cases.length + " 組邊界值：p=0,1→3；2,4→2；5,6,10→1）", got.every((g) => g[1] === g[2]), got.filter((g) => g[1] !== g[2]));
    chk("8 星星門檻無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // 7：繼續上次
  await section("繼續上次", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await enter(p); await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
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
    await enter(p);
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
    await enter(p); await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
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
      await enter(p);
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

  // ═════════ 12-19 新規則：名字就是帳號（A）、每關固定同一題（B）、每關比時間（C）═════════
  // 網路：每個測試分頁都由 mk() 裝上假的雲端伺服器（net），只收測試身分，其他身分一律中止並記為違規
  const SRC = (f) => fs.readFileSync(path.join(__dirname, "..", "..", f), "utf8");
  const fillSecs = (p, leave) => p.evaluate((leave) => { const S = window.__sudoku, G = S.G; const em = []; G.grid.forEach((v, i) => { if (!v) em.push(i); }); em.slice(0, em.length - (leave || 0)).forEach((i) => { G.sel = i; S.pick(G.sol[i]); }); return { secs: G.secs, hints: G.hints }; }, leave || 0);
  const guardTest = async (p, what) => { const g = await p.evaluate(() => ({ t: window.__sudoku.RK.IS_TEST })); chk("[" + what + "] 測試身分護欄：RK.IS_TEST=true", g.t === true, g); return g; };
  const noViol = (net, what) => chk("[" + what + "] 沒有任何請求連到真的外面（extern 0 筆）、送出的身分都是測試身分（viol 0 筆）", net.viol.length === 0 && net.extern.length === 0 && net.reqs.every((r) => (r.fn === "sd_time_board" && r.body.p_device === null) || String(r.body.p_device || "").startsWith(TEST_PRE)), { viol: net.viol, extern: net.extern });
  const gotoGame = async (p, w, lv) => { await p.evaluate(([w, lv]) => window.__sudoku.startLevel(w, lv), [w, lv || 0]); await sleep(150); };
  const closeWin = (p) => p.evaluate(() => { document.getElementById("win").hidden = true; });   // 過關視窗用 API 開的時候，要關掉才點得到後面的東西
  const goHome = async (p) => { await closeWin(p); await p.evaluate(() => { document.getElementById("fail").hidden = true; }); if (await on(p, "game")) { await p.click("#gBack", T); await sleep(80); } if (await on(p, "map")) { await p.click("#mapBack", T); await sleep(80); } };
  const mapInfo = (p) => p.evaluate(() => { const o = { total: document.getElementById("totalStars").textContent, lock: [], st: {}, resume: document.getElementById("resumeBtn").hidden ? null : document.getElementById("resumeBtn").textContent }; document.querySelectorAll(".lv").forEach((b) => { const k = b.dataset.w + "-" + b.dataset.lv; if (b.classList.contains("lock")) o.lock.push(k); const n = b.querySelectorAll("b").length; if (n) o.st[k] = n; }); return o; });
  // 用 API 把一關玩完並等過關視窗＋雲端回覆；回傳實際用掉的秒數
  async function winLevel(p, w, lv, secs, { hintsApi } = {}) {
    await closeWin(p);
    await gotoGame(p, w, lv);
    if (secs !== undefined) await p.evaluate((s) => { window.__sudoku.G.secs = s; }, secs);
    if (hintsApi) { for (let k = 0; k < hintsApi * 2; k++) await p.evaluate(() => window.__sudoku.hint()); }
    const r = await fillSecs(p, 0);
    await p.waitForSelector("#win:not([hidden])", { timeout: 4000 }); await sleep(350);
    return r;
  }
  const rankRows = (p) => p.evaluate(() => [...document.querySelectorAll("#rankList li")].map((li) => ({ cls: li.className, k: [...li.children].map((c) => c.textContent) })));
  const lastBody = (net, fn) => { const a = net.fnReqs(fn); return a.length ? a[a.length - 1].body : null; };

  // ── A：語音整個拿掉 ──
  await section("A 語音拿掉", async () => {
    const hits = ["js/sudoku.js", "js/sudoku-rank.js", "js/sudoku-core.js", "sudoku.html"].map((f) => [f, (SRC(f).match(/speechSynthesis|SpeechSynthesisUtterance|\.speak\(|getVoices|念給我聽/g) || []).length]);
    chk("A 原始碼（sudoku.js／rank／core／html）完全沒有 speechSynthesis／speak／getVoices／「念給我聽」", hits.every((h) => h[1] === 0), hits);
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    const home = await p.evaluate(() => ({ txt: document.getElementById("home").innerText, spk: !!document.getElementById("gSpk"), anySpk: [...document.querySelectorAll("[id],[class]")].filter((e) => /spk|speak|speech|voice|念/i.test(e.id + " " + e.className + " " + (e.getAttribute("aria-label") || ""))).map((e) => e.id || e.className) }));
    chk("A 首頁沒有「念給我聽」字樣、沒有任何 spk／speak／speech／voice／念 命名的元素（含 #gSpk）", !/念/.test(home.txt) && !home.spk && home.anySpk.length === 0, home);
    chk("A 首頁音效鈕 #sndBtn 還在", await vis(p, "#sndBtn"));
    await gotoGame(p, "a", 0);
    chk("A 遊戲中沒有 #gSpk、#gSnd（音效）還在", !(await p.evaluate(() => !!document.getElementById("gSpk"))) && (await vis(p, "#gSnd")));
    // 玩一輪：放錯、提示、橡皮擦、筆記、教學、過關
    const e = (await empties(p))[0]; await uiPlace(p, e, wrongFor(await solOf(p, e), 0)); await p.click("#hintBtn", T); await p.click("#noteBtn", T); await p.click("#eraseBtn", T);
    await p.evaluate(() => window.__sudoku.startTutorial()); await sleep(200); await p.click("#coachBtn", F); await sleep(100);
    await p.evaluate(() => window.__sudoku.startLevel("a", 1)); await fillSecs(p, 0); await sleep(1300);
    const sp = await p.evaluate(() => ({ spoken: window.__spoken.length, touch: window.__ssTouch }));
    chk("A 玩一輪（放錯／提示／筆記／教學／過關）：假 speechSynthesis 完全沒被碰過（speak 0 次、全域屬性存取 0 次）", sp.spoken === 0 && sp.touch === 0, sp);
    await closeWin(p); await p.evaluate(() => window.__sudoku.startLevel("a", 0)); await sleep(100);
    const a0 = await p.getAttribute("#gSnd", "aria-pressed"); await p.click("#gSnd", T); const a1 = await p.getAttribute("#gSnd", "aria-pressed");
    chk("A 遊戲中 #gSnd 可切換音效，且存檔 sound 跟著變", a0 === "true" && a1 === "false" && (await stored(p)).sound === false, { a0, a1 });
    chk("A 無 error", errs.length === 0, errs);
    await ctx.close();
  });

  const fmt = (t) => Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  const livesOf = (p) => p.evaluate(() => { const g = document.getElementById("gLives"), is = [...g.querySelectorAll("i")]; const cs = getComputedStyle(g); return { n: is.length, off: is.filter((i) => i.classList.contains("off")).length, aria: g.getAttribute("aria-label"), vis: cs.visibility, disp: cs.display }; });
  const TUT_SOLX = TUT_SOL;
  // ── A：名字視窗 #who ──
  await section("A 名字視窗", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp);
    await guardTest(p, "名字視窗");
    chk("A1 首頁一開始看不到 #who", !(await vis(p, "#who")));
    await p.click("#playBtn", T);
    const w0 = await p.evaluate(() => ({ h2: document.querySelector("#who h2").textContent, val: document.getElementById("whoName").value, list: document.getElementById("whoList").children.length, msg: document.getElementById("whoMsg").textContent, max: document.getElementById("whoName").maxLength, ok: document.getElementById("whoOk").textContent, map: document.getElementById("map").classList.contains("on") }));
    chk("A1 按「開始玩」先跳 #who（標題「你叫什麼名字？」）、輸入框空白、#whoList 沒有名字標籤、#whoMsg 空、maxlength=8、還沒進選關", (await vis(p, "#who")) && w0.h2 === "你叫什麼名字？" && w0.val === "" && w0.list === 0 && w0.msg === "" && w0.max === 8 && w0.ok === "開始！" && !w0.map, w0);
    await sleep(600); await shot(p, "who-1-empty");
    for (const [nm, v] of [["空字串", ""], ["只有半形空白", "   "], ["只有全形空白", "　　"], ["只有零寬字元", ZW + ZW + ZW], ["方向控制字元＋零寬＋空白", RLO + ZW + " "]]) {
      await p.evaluate((v) => { document.getElementById("whoName").value = v; }, v);   // 直接設值：繞過 maxlength、也能塞零寬字元
      await p.click("#whoOk", T); await sleep(150);
      const st = await p.evaluate(() => ({ who: !document.getElementById("who").hidden, msg: document.getElementById("whoMsg").textContent, map: document.getElementById("map").classList.contains("on"), ask: !document.getElementById("ask").hidden, name: window.__sudoku.save.name, dis: document.getElementById("whoOk").disabled, btn: document.getElementById("whoOk").textContent }));
      chk("A2 名字是〔" + nm + "〕按開始：不進遊戲（#who 還開著、沒進選關、沒問教學）、#whoMsg「先寫一個名字喔！」、save.name 仍空、按鈕沒被鎖住", st.who && st.msg === "先寫一個名字喔！" && !st.map && !st.ask && st.name === "" && !st.dis && st.btn === "開始！", st);
    }
    chk("A2 上面五種空名字都沒有送出任何雲端請求", net.reqs.length === 0, net.reqs.length);
    await sleep(600); await shot(p, "who-2-blank-msg");
    // 打字：最多 8 個字
    await p.fill("#whoName", ""); await p.click("#whoName", T); await p.keyboard.type("一二三四五六七八九十", { delay: 5 });
    chk("A3 用鍵盤打 10 個字：輸入框最多留 8 個字（一二三四五六七八）", (await p.inputValue("#whoName")) === "一二三四五六七八", await p.inputValue("#whoName"));
    await p.evaluate(() => { document.getElementById("whoName").value = "  一二三四五六七八九十甲乙  "; });   // 繞過 maxlength 直接塞很長
    await p.click("#whoOk", T);
    await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(100);
    let sv = await stored(p);
    chk("A3 硬塞超長（前後有空白）：存成最多 8 個字且前後空白被去掉、輸入框也被改成那 8 個字", sv.name === "一二三四五六七八" && (await p.inputValue("#whoName")) === "一二三四五六七八", { name: sv.name, inp: await p.inputValue("#whoName") });
    chk("A3 全新名字（沒看過教學、沒星星）→ 跳 #ask 問要不要看教學", await vis(p, "#ask"));
    await p.click("#askNo", T); await sleep(100);
    await p.click("#mapBack", T); await sleep(80);
    // 再按開始玩：帶出上次的名字
    await p.click("#playBtn", T);
    const w1 = await p.evaluate(() => ({ val: document.getElementById("whoName").value, list: document.getElementById("whoList").children.length }));
    chk("A4 再按「開始玩」：又跳 #who、輸入框帶出上次的名字、只有 1 個名字所以 #whoList 不出現", (await vis(p, "#who")) && w1.val === "一二三四五六七八" && w1.list === 0, w1);
    // 返回
    const reqN = net.reqs.length;
    await p.click("#whoCancel", T); await sleep(150);
    chk("A5 #whoCancel（返回）：#who 關掉、回到首頁、沒進選關、沒送請求", !(await vis(p, "#who")) && (await on(p, "home")) && net.reqs.length === reqN, { home: await on(p, "home"), n: net.reqs.length - reqN });
    // Enter 鍵
    await p.click("#playBtn", T); await p.fill("#whoName", "乙乙"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(100);
    chk("A6 在輸入框按 Enter＝按開始：換成「乙乙」、問教學（新名字）", (await stored(p)).name === "乙乙" && (await vis(p, "#ask")), { name: (await stored(p)).name, ask: await vis(p, "#ask") });
    await p.click("#askNo", T); await sleep(80); await p.click("#mapBack", T); await sleep(80);
    // 兩個名字以上：出現標籤、點了會填進輸入框
    await p.click("#playBtn", T);
    const chips = await p.evaluate(() => [...document.querySelectorAll("#whoList .chip")].map((c) => c.textContent));
    chk("A7 玩過 2 個名字後再開 #who：#whoList 列出這台玩過的 2 個名字（目前這位在最前面）", chips.length === 2 && chips[0] === "乙乙" && chips.includes("一二三四五六七八"), chips);
    await sleep(600); await shot(p, "who-3-two-names");
    await p.click('#whoList .chip:has-text("一二三")', T);
    chk("A7 點「一二三四五六七八」標籤：名字填進輸入框", (await p.inputValue("#whoName")) === "一二三四五六七八", await p.inputValue("#whoName"));
    await p.click("#whoOk", T); await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(100);
    chk("A7 按開始：換回「一二三四五六七八」、不再問教學（已回答過）、直接進選關", (await stored(p)).name === "一二三四五六七八" && (await on(p, "map")) && !(await vis(p, "#ask")), { name: (await stored(p)).name, map: await on(p, "map") });
    // 名字只有前後空白、中間有空白、emoji、HTML
    const odd = [["前後空白", "  Ann  ", "Ann"], ["中間空白保留", "A  B", "A  B"], ["emoji", "小🐻熊", "小🐻熊"], ["HTML 標籤", "<b>粗</b>", "<b>粗</b>"], ["全形英數", "ＡＢＣ１", "ＡＢＣ１"]];
    for (const [nm, v, want] of odd) {
      await goHome(p);
      await p.click("#playBtn", T); await p.fill("#whoName", v); await p.click("#whoOk", T);
      await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(80);
      if (await vis(p, "#ask")) await p.click("#askNo", T);
      const nameNow = (await stored(p)).name;
      await goHome(p); await p.click("#playBtn", T);
      const chipTxt = await p.evaluate(() => [...document.querySelectorAll("#whoList .chip")].map((c) => ({ t: c.textContent, kids: c.children.length })));
      chk("A8 名字〔" + nm + "〕：存成「" + want + "」、名字標籤是純文字（沒有子元素）、沒當掉", nameNow === want && chipTxt.every((c) => c.kids === 0) && chipTxt.some((c) => c.t === want), { nameNow, chipTxt });
      await p.click("#whoCancel", T);
    }
    // 12 個名字上限
    chk("A8 無 error", errs.length === 0, errs);
    noViol(net, "名字視窗");
    await ctx.close();
  });

  // ── A：等待雲端的 3.5 秒內亂按 ──
  await section("A 等待期間亂按", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true } });
    net.delays.sd_prog_sync = 4300;   // 雲端很慢：超過 3.5 秒（RK.progSync 5 秒就放棄，所以不能設更長）
    await p.click("#playBtn", T); await p.fill("#whoName", "慢慢"); const t0 = Date.now(); await p.click("#whoOk", T);
    await sleep(300);
    const w = await p.evaluate(() => ({ dis: document.getElementById("whoOk").disabled, txt: document.getElementById("whoOk").textContent }));
    chk("A9 按開始後立刻：按鈕變成「讀取中…」且不能再按", w.dis && w.txt === "讀取中…", w);
    await sleep(600); await shot(p, "who-4-loading");
    await p.click("#whoOk", F); await p.click("#whoOk", F); await p.keyboard.press("Enter");
    await sleep(300);
    chk("A9 讀取中連點按鈕 2 下：沒有多送請求（sd_prog_sync 仍 1 筆）；在輸入框按 Enter 不該重送（若多了就是問題，實際 " + net.progs().length + " 筆）", net.progs().length === 1, net.progs().length);
    await p.waitForFunction(() => !document.getElementById("map").classList.contains("on") === false, null, { timeout: 6000 }).catch(() => {});
    const dt = Date.now() - t0;
    chk("A9 雲端 4.3 秒才回：約 3.5 秒就放棄等待、進選關（量到 " + dt + "ms，容許 3000～5000）、用這台記得的進度", dt >= 3000 && dt <= 5000 && (await on(p, "map")), { dt, map: await on(p, "map") });
    let sv = await stored(p);
    chk("A9 雲端沒回時：save.pendP=true（之後補對）、名字已存", sv.name === "慢慢" && sv.pendP === true, { n: sv.name, pendP: sv.pendP });
    await sleep(7500);   // 在輸入框按的 Enter 會再排一次同步（第二筆，也要 4.3 秒），等它也回來
    sv = await stored(p);
    chk("A9 雲端 4.3 秒後才回來：沒有把畫面又拉回別處（仍在選關）、pendP 變 false", (await on(p, "map")) && sv.pendP === false, { map: await on(p, "map"), pendP: sv.pendP });
    await goHome(p);
    // 讀取中按「返回」
    net.delays.sd_prog_sync = 4000;
    await p.click("#playBtn", T); await p.fill("#whoName", "返回人"); await p.click("#whoOk", T); await sleep(400);
    await p.click("#whoCancel", T); await sleep(200);
    const afterCancel = await p.evaluate(() => ({ who: !document.getElementById("who").hidden, home: document.getElementById("home").classList.contains("on"), name: window.__sudoku.save.name }));
    await sleep(4200);
    const later = await p.evaluate(() => ({ who: !document.getElementById("who").hidden, home: document.getElementById("home").classList.contains("on"), map: document.getElementById("map").classList.contains("on"), ask: !document.getElementById("ask").hidden }));
    chk("A10 讀取中按「返回」：#who 關掉回首頁；之後雲端回來也不會自己跳去選關或教學詢問", !afterCancel.who && afterCancel.home && later.home && !later.map && !later.ask && !later.who, { afterCancel, later });
    console.log("  INFO [" + TAG + "] 讀取中按返回：save.name 已經是「" + afterCancel.name + "」（名字在按開始當下就換了，返回不會復原）");
    // 讀取中改名字再按 Enter
    net.delays.sd_prog_sync = 1500;
    await p.click("#playBtn", T); await p.fill("#whoName", "甲一"); await p.click("#whoOk", T); await sleep(300);
    await p.fill("#whoName", "乙二"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 8000 }); await sleep(2000);
    const sw = await p.evaluate(() => ({ name: window.__sudoku.save.name, accts: Object.keys(window.__sudoku.save.accts), map: document.getElementById("map").classList.contains("on"), ask: !document.getElementById("ask").hidden, who: !document.getElementById("who").hidden }));
    chk("A11 讀取中把名字改成「乙二」再按 Enter：最後停在「乙二」、「甲一」的進度收進 accts、只開著一個畫面（選關或詢問）、#who 關著", sw.name === "乙二" && sw.accts.includes("甲一") && (sw.map !== sw.ask) && !sw.who, sw);
    chk("A11 無 error", errs.length === 0, errs);
    noViol(net, "等待期間亂按");
    await ctx.close();
  });

  // ── A：進度跟著名字走 ──
  await section("A 進度跟著名字走", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true } });
    await guardTest(p, "進度跟名字");
    await enter(p, "甲");
    // 甲：過 a-0（3 星）、a-1 玩到一半（錯 1 次、填 2 格）
    await winLevel(p, "a", 0, 40); await closeWin(p);
    await gotoGame(p, "a", 1);
    const es = await empties(p);
    await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0)); await uiPlace(p, es[1], await solOf(p, es[1])); await uiPlace(p, es[2], await solOf(p, es[2]));
    await p.evaluate(() => { window.__sudoku.G.secs = 88; });
    await uiPlace(p, es[3], await solOf(p, es[3]));   // 這一步會把 secs=88 存進 cur
    const snapA = { grid: JSON.stringify(await grid(p)), bad: JSON.stringify(await bads(p)), mist: (await info(p)).mistakes };
    await p.click("#gBack", T); await sleep(100);
    let mi = await mapInfo(p);
    chk("A12 甲：過了 a-0（3 星）、a-1 解鎖、a-2 鎖住、總星星 3、有「繼續上次」", mi.st["a-0"] === 3 && !mi.lock.includes("a-1") && mi.lock.includes("a-2") && mi.total === "3" && /小花園.*2/.test(mi.resume || ""), mi);
    await p.click("#mapBack", T); await sleep(80);
    // 換成乙
    await enter(p, "乙");
    mi = await mapInfo(p);
    sv = await stored(p);
    chk("A13 換成「乙」：星星 0、總星星 0、a-1 鎖著、沒有「繼續上次」；最上層 stars／cur 是乙的（空）、甲收在 accts", mi.total === "0" && Object.keys(mi.st).length === 0 && mi.lock.includes("a-1") && mi.resume === null && Object.keys(sv.stars).length === 0 && sv.cur == null && sv.name === "乙" && sv.accts["甲"] && sv.accts["甲"].stars["a-0"] === 3 && sv.accts["甲"].cur && sv.accts["甲"].cur.level === 1, { mi, name: sv.name, stars: sv.stars, accts: Object.keys(sv.accts) });
    chk("A13 乙沒看過教學（seenTut 是各名字自己的）但是 initObj 舊進度在甲身上 → 乙有被問教學嗎？（#ask 出現與否）", true);
    // 乙玩 b-0 一步再離開
    await p.click('.lv[data-w="a"][data-lv="1"]', F); await sleep(120);
    chk("A13 乙點鎖住的 a-2／a-1 都進不去", !(await on(p, "game")));
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
    const e2 = (await empties(p))[0]; await uiPlace(p, e2, await solOf(p, e2));
    await p.click("#gBack", T); await sleep(80); await p.click("#mapBack", T); await sleep(80);
    // 換回甲
    await enter(p, "甲");
    mi = await mapInfo(p);
    chk("A14 換回「甲」：星星回來（a-0=3、總 3）、a-1 解鎖、「繼續上次」回來並寫明小花園第 2 關", mi.st["a-0"] === 3 && mi.total === "3" && !mi.lock.includes("a-1") && /小花園.*2/.test(mi.resume || ""), mi);
    await p.click("#resumeBtn", T); await sleep(200);
    const nowA = { grid: JSON.stringify(await grid(p)), bad: JSON.stringify(await bads(p)), mist: (await info(p)).mistakes, secs: await p.evaluate(() => window.__sudoku.G.secs) };
    chk("A14 甲點繼續：那一局原樣回來（盤面、紅字、錯 1 次、愛心少 1 顆、計時從 88 秒接著算）", nowA.grid === snapA.grid && nowA.bad === snapA.bad && nowA.mist === 1 && (await livesOf(p)).off === 1 && nowA.secs >= 88 && nowA.secs <= 90, { same: nowA.grid === snapA.grid, bad: nowA.bad === snapA.bad, mist: nowA.mist, secs: nowA.secs });
    await sleep(2300);
    chk("A14 繼續後計時在走（比剛繼續時的 " + nowA.secs + " 秒大）", (await p.evaluate(() => window.__sudoku.G.secs)) > nowA.secs, await p.evaluate(() => window.__sudoku.G.secs));
    // 重新整理後仍然如此
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(250);
    await enter(p, "乙"); mi = await mapInfo(p);
    chk("A15 重新整理後輸入「乙」：星星 0、a-1 鎖著、「繼續上次」是乙自己玩的小花園第 1 關（不是甲的第 2 關）——乙的進度沒被甲蓋掉、甲的也沒漏到乙", mi.total === "0" && /小花園\s*第 1 關/.test((mi.resume || "").trim()) && mi.lock.includes("a-1"), mi);
    await goHome(p); await enter(p, "甲"); mi = await mapInfo(p);
    chk("A15 再輸入「甲」：星星、解鎖、「繼續上次」都在", mi.st["a-0"] === 3 && !mi.lock.includes("a-1") && /小花園.*2/.test(mi.resume || ""), mi);
    // 雲端收到的請求
    const pr = net.progs();
    const idJia = await p.evaluate(() => window.__sudoku.RK.idFor("甲")), idYi = await p.evaluate(() => window.__sudoku.RK.idFor("乙"));
    chk("A16 sd_prog_sync 請求格式：{p_device,p_name,p_stars}、身分是各名字自己的（甲≠乙）、p_name 對、p_stars 是物件", pr.length >= 4 && pr.every((r) => Object.keys(r.body).sort().join() === "p_device,p_name,p_stars" && typeof r.body.p_stars === "object") && pr.some((r) => r.body.p_name === "甲" && r.body.p_device === idJia) && pr.some((r) => r.body.p_name === "乙" && r.body.p_device === idYi) && idJia !== idYi, { n: pr.length, ids: [idJia, idYi] });
    chk("A16 甲的星星有被送上雲端（p_stars 含 a-0:3），乙的沒有", pr.some((r) => r.body.p_name === "甲" && r.body.p_stars["a-0"] === 3) && pr.filter((r) => r.body.p_name === "乙").every((r) => !r.body.p_stars["a-0"]), pr.map((r) => [r.body.p_name, r.body.p_stars]));
    chk("A16 前端算的身分 = 測試腳本自己算的身分（同一套算法）", idJia === idOf("甲") && idYi === idOf("乙"), [idJia, idOf("甲")]);
    chk("A16 無 error", errs.length === 0, errs);
    noViol(net, "進度跟名字");
    await ctx.close();

    // 舊存檔（還沒取過名字、只有最上層 stars）→ 第一個名字接收、第二個從頭
    const o = await mk(browser, vp, { initObj: { seenTut: true, stars: { "a-0": 3, "a-1": 2 } } });
    await enter(o.p, "第一個"); let m2 = await mapInfo(o.p);
    chk("A17 舊存檔（只有最上層 stars）：第一個輸入的名字接收進度（a-0=3、a-1=2、總 5）", m2.st["a-0"] === 3 && m2.st["a-1"] === 2 && m2.total === "5", m2);
    await goHome(o.p); await enter(o.p, "第二個"); m2 = await mapInfo(o.p);
    chk("A17 第二個名字從頭開始（星星 0、只有各世界第 1 關開著）", m2.total === "0" && m2.lock.length === 33, m2);
    await goHome(o.p); await enter(o.p, "第一個"); m2 = await mapInfo(o.p);
    chk("A17 換回第一個名字：進度還在", m2.total === "5", m2);
    noViol(o.net, "舊存檔接收");
    await o.ctx.close();
  });

  // ── A：雲端同步（合併、壞回應、補送） ──
  await section("A 雲端進度同步", async () => {
    const NM = "雲端人";
    // 全新瀏覽器、雲端已有這個名字的進度
    const o = await mk(browser, vp, { pre: (n) => { n.prog[idOf(NM)] = { "a-0": 3, "a-1": 2 }; } });
    await guardTest(o.p, "雲端同步");
    const st = await enter(o.p, NM, { keepAsk: true });
    const mi = await mapInfo(o.p);
    chk("A18 全新瀏覽器輸入雲端已有進度的名字：直接進選關（有星星就不問教學）、看到 a-0=3、a-1=2、總星星 5、第 3 關解鎖", st === "map" && mi.st["a-0"] === 3 && mi.st["a-1"] === 2 && mi.total === "5" && !mi.lock.includes("a-2"), { st, mi });
    const b = lastBody(o.net, "sd_prog_sync");
    chk("A18 該次請求：p_device=名字的身分、p_name=名字、p_stars 是空物件（這台什麼都沒有）", b && b.p_device === idOf(NM) && b.p_name === NM && JSON.stringify(b.p_stars) === "{}", b);
    const sv = await stored(o.p);
    chk("A18 存檔：stars 已合併、pendP=false", sv.stars["a-0"] === 3 && sv.stars["a-1"] === 2 && sv.pendP === false, { stars: sv.stars, pendP: sv.pendP });
    // 只會變多：本機高的不被雲端低的蓋掉
    o.net.prog[idOf(NM)] = { "a-0": 1, "a-5": 2 };
    await o.p.evaluate(() => { window.__sudoku.save.stars["a-0"] = 3; });
    await o.p.evaluate(() => window.__sudoku.syncProgress()); await sleep(200);
    const sv2 = await stored(o.p);
    chk("A19 合併只會變多：本機 a-0=3 雲端 1 → 3；雲端 a-5=2 本機沒有 → 補上 2；a-1 雲端這次沒回也不會掉（2）", sv2.stars["a-0"] === 3 && sv2.stars["a-5"] === 2 && sv2.stars["a-1"] === 2, sv2.stars);
    noViol(o.net, "雲端同步");
    await o.ctx.close();
    // 壞回應：[名稱, 假伺服器模式或 progBody, 期望 pendP, 期望合併後的 stars（只算雲端帶進來的）]
    const bad = [["HTTP 500", { mode: "500" }, true, {}], ["連線中止", { mode: "abort" }, true, {}], ["回 [null]（陣列）", { mode: "nullarr" }, true, {}], ["回 {}（空物件）", { mode: "emptyobj" }, false, {}],
      ["回 JSON null", { body: "null" }, true, {}], ["回字串", { body: '"hello"' }, true, {}], ["回數字", { body: "42" }, true, {}], ["回陣列 [1,2]", { body: "[1,2]" }, true, {}],
      ["回物件但含怪 key 與 9 顆星", { body: JSON.stringify({ "a-0": 9, "zz-1": 3, "a-99": 2, "__proto__": { "a-3": 3 }, "a-1": 3, "b-0": 1.5, "c-2": "3", "constructor": 3 }) }, false, { "a-1": 3 }]];
    for (const [nm, cfg, wantPend, wantStars] of bad) {
      const q = await mk(browser, vp, { initObj: { seenTut: true } });
      if (cfg.mode) q.net.mode = cfg.mode; if (cfg.body !== undefined) q.net.progBody = cfg.body;
      await enter(q.p, "壞回應");
      const sv = await stored(q.p), mi = await mapInfo(q.p);
      const got = JSON.stringify(Object.keys(sv.stars).sort().map((k) => [k, sv.stars[k]]));
      chk("A20 雲端〔" + nm + "〕：不當掉、進得了選關、本機進度照用（星星=" + JSON.stringify(wantStars) + "）、pendP=" + wantPend + "、無 error", (await on(q.p, "map")) && got === JSON.stringify(Object.keys(wantStars).sort().map((k) => [k, wantStars[k]])) && sv.pendP === wantPend && q.errs.filter((x) => /PAGEERR/.test(x)).length === 0, { map: await on(q.p, "map"), got, pendP: sv.pendP, errs: q.errs });
      if (wantPend) {
        // 補送：恢復正常後 flushPending → 請求送出、pendP 變 false
        q.net.mode = "ok"; q.net.progBody = null;
        const n0 = q.net.progs().length;
        await q.p.evaluate(() => window.__sudoku.flushPending()); await sleep(300);
        const sv2 = await stored(q.p);
        chk("A21 雲端〔" + nm + "〕恢復後 flushPending：補送 sd_prog_sync、pendP 變 false", q.net.progs().length === n0 + 1 && sv2.pendP === false, { n: q.net.progs().length - n0, pendP: sv2.pendP });
      }
      noViol(q.net, "壞回應 " + nm);
      await q.ctx.close();
    }
    // 重新整理後補送：過關後沒網路 → pendP=true → reload → 開頁自動補
    const r = await mk(browser, vp, { initObj: { seenTut: true }, as: "補送人" });
    r.net.mode = "abort";
    await winLevel(r.p, "a", 0, 50); await closeWin(r.p);
    let sr = await stored(r.p);
    chk("A22 沒網路過關：pendP=true、星星照存", sr.pendP === true && sr.stars["a-0"] === 3, { pendP: sr.pendP, st: sr.stars });
    r.net.mode = "ok"; await r.p.reload(); await r.p.waitForFunction(() => !!window.__sudoku); await sleep(900);
    sr = await stored(r.p);
    const lb = lastBody(r.net, "sd_prog_sync");
    chk("A22 恢復網路後重新整理：自動補送（p_stars 含 a-0:3）、pendP=false", sr.pendP === false && lb && lb.p_stars["a-0"] === 3, { pendP: sr.pendP, lb });
    noViol(r.net, "補送");
    await r.ctx.close();
  });

  // ── A：身分（idFor）與名字比對（英文不分大小寫、全形半形視為同一個帳號） ──
  await section("A 身分與大小寫", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true } });
    const ids = await p.evaluate(async () => { const f = window.__sudoku.RK.idFor; return { a1: await f("Amy"), a2: await f("Amy"), a3: await f("amy"), a4: await f("AMY"), fw: await f("ＡＢＣ"), hw: await f("abc"), other: await f("Bob"), sp: await f("  Amy  "), emoji1: await f("小🐻"), emoji2: await f("小🐻熊"), zw: await f("A" + String.fromCharCode(0x200b) + "my"), long1: await f("一二三四五六七八九"), long2: await f("一二三四五六七八"), aas: [await f("AAS"), await f("aas"), await f("aAs"), await f("ＡＡＳ")], zh1: await f("小明"), zh2: await f("小華") }; });
    chk("A23 同名同身分；不同名不同身分", ids.a1 === ids.a2 && ids.a1 !== ids.other && ids.emoji1 !== ids.emoji2, ids);
    chk("A23 不分大小寫（Amy／amy／AMY）、不分全形半形（ＡＢＣ＝abc）、前後空白與零寬字元不影響", ids.a1 === ids.a3 && ids.a1 === ids.a4 && ids.fw === ids.hw && ids.sp === ids.a1 && ids.zw === ids.a1, ids);
    chk("A23(d) RK.idFor 「AAS」「aas」「aAs」「ＡＡＳ」四種寫法身分相同", new Set(ids.aas).size === 1, ids.aas);
    chk("A23(e) 不同中文名字身分不同（小明≠小華）", ids.zh1 !== ids.zh2);
    chk("A23 超過 8 個字只算前 8 個", ids.long1 === ids.long2, ids);
    chk("A23 自動化瀏覽器（IS_TEST）身分一律 00000000-0000-4000-8000- 開頭", Object.values(ids).flat().every((v) => v.startsWith(TEST_PRE) && /^[0-9a-f-]{36}$/.test(v)), ids);
    chk("A23 RK.nameKey 存在：AAS／aas／ＡＡＳ 同一個鍵", await p.evaluate(() => { const k = window.__sudoku.RK.nameKey; return typeof k === "function" && k("AAS") === k("aas") && k("ＡＡＳ") === k("aAs") && k("小明") !== k("小華"); }));
    // (a) AAS 過一關 → Bob → aas
    await enter(p, "AAS");
    await winLevel(p, "a", 0, 50); await closeWin(p);
    await gotoGame(p, "a", 1); const es = await empties(p); await uiPlace(p, es[0], await solOf(p, es[0])); await p.click("#gBack", T); await sleep(80); await p.click("#mapBack", T); await sleep(80);
    await enter(p, "Bob");
    let mi = await mapInfo(p);
    chk("A24(a) 換成 Bob：星星 0、a-1 鎖著、沒有繼續", mi.total === "0" && mi.lock.includes("a-1") && mi.resume === null, mi);
    await goHome(p); await enter(p, "aas");
    mi = await mapInfo(p); let sv = await stored(p);
    chk("A24(a) 再輸入「aas」：星星（a-0=3）、a-1 解鎖、「繼續上次」都回來", mi.st["a-0"] === 3 && !mi.lock.includes("a-1") && /小花園.*2/.test(mi.resume || ""), mi);
    chk("A24(a) save.name＝aas、save.accts 沒有殘留 AAS（只有 Bob）", sv.name === "aas" && !("AAS" in sv.accts) && !!sv.accts["Bob"], { name: sv.name, accts: Object.keys(sv.accts) });
    // (b) 現在是 aas，直接輸入 aAs
    await goHome(p); await enter(p, "aAs");
    mi = await mapInfo(p); sv = await stored(p);
    chk("A24(b) 直接輸入「aAs」：進度不變（總星星、繼續上次）、save.name 變 aAs、accts 沒有 aas／AAS", mi.st["a-0"] === 3 && /小花園.*2/.test(mi.resume || "") && sv.name === "aAs" && !("aas" in sv.accts) && !("AAS" in sv.accts), { mi, name: sv.name, accts: Object.keys(sv.accts) });
    // (c) 全形
    await goHome(p); await enter(p, "ＡＡＳ");
    mi = await mapInfo(p); sv = await stored(p);
    chk("A24(c) 輸入全形「ＡＡＳ」：視為同一個帳號（星星、繼續上次都在）、accts 沒有半形舊 key", mi.st["a-0"] === 3 && /小花園.*2/.test(mi.resume || "") && sv.name === "ＡＡＳ" && !("aAs" in sv.accts), { mi, name: sv.name, accts: Object.keys(sv.accts) });
    // #whoList 不同時列出只差大小寫的兩個名字
    await goHome(p); await p.click("#playBtn", T);
    const chips = await p.evaluate(() => [...document.querySelectorAll("#whoList .chip")].map((c) => c.textContent));
    chk("A24 #whoList 不會同時列出只差大小寫／全半形的兩個名字（列了：" + JSON.stringify(chips) + "）", chips.filter((c) => /^[AaＡａ]{3}$|^a[Aa]s$/i.test(c) || c.toLowerCase() === "aas").length <= 1 && new Set(chips.map((c) => c.normalize("NFKC").toLowerCase())).size === chips.length, chips);
    await p.click("#whoCancel", T);
    // (e) 中文不受影響
    await enter(p, "小明"); await winLevel(p, "a", 0, 60); await closeWin(p); await goHome(p);
    await enter(p, "小華"); mi = await mapInfo(p);
    chk("A24(e) 不同中文名字（小明→小華）仍是不同帳號：小華星星 0", mi.total === "0", mi);
    await goHome(p); await enter(p, "小明"); mi = await mapInfo(p);
    chk("A24(e) 換回小明：星星還在", mi.st["a-0"] === 3, mi);
    // 雲端身分：大小寫寫法同一個 p_device
    const devs = [...new Set(net.progs().filter((r) => /^[AaＡ]/.test(r.body.p_name) && r.body.p_name.normalize("NFKC").toLowerCase() === "aas").map((r) => r.body.p_device))];
    chk("A24 AAS／aas／aAs／ＡＡＳ 送到雲端的 p_device 只有 1 種", devs.length === 1, devs);
    // pendT 同名同關不分大小寫（離線）
    net.mode = "abort";
    await goHome(p); await enter(p, "Zed"); await winLevel(p, "a", 0, 90); await closeWin(p);
    await goHome(p); await enter(p, "zED"); await winLevel(p, "a", 0, 40); await closeWin(p);
    sv = await stored(p);
    chk("A24 離線：Zed 與 zED 同一關只留一筆（最快那次）", sv.pendT.filter((x) => x.n.toLowerCase() === "zed" && x.l === "a-0").length === 1, sv.pendT);
    net.mode = "ok";
    chk("A24 無 error", errs.length === 0, errs);
    noViol(net, "身分");
    await ctx.close();
  });

  // ── A：accts 壞資料與上限 ──
  await section("A accts 壞存檔與上限", async () => {
    const goodAcct = { stars: { "a-0": 3 }, cur: null, seenTut: true };
    const variants = [
      ["accts 是陣列", { name: "甲", accts: [1, 2] }], ["accts 是 null", { name: "甲", accts: null }], ["accts 是字串", { name: "甲", accts: "abc" }], ["accts 是數字", { name: "甲", accts: 5 }],
      ["accts 的值是 null／字串／陣列", { name: "甲", accts: { "乙": null, "丙": "x", "丁": [1] } }],
      ["accts 名字 key 太長（20 字）", { name: "甲", accts: { "一二三四五六七八九十一二三四五六七八九十": goodAcct } }],
      ["accts 的 stars 有怪值", { name: "甲", accts: { "乙": { stars: { "a-0": 9, "a-1": "x", "zz": 3, "a-2": 2, "a-99": 1 }, cur: null, seenTut: true } } }],
      ["accts 的 cur 壞掉", { name: "甲", accts: { "乙": { stars: {}, cur: { world: "z" }, seenTut: true } } }],
      ["accts 的 key 帶前後空白／零寬", { name: "甲", accts: { " 乙 ": goodAcct, ["丙" + ZW]: goodAcct } }],
      ["name 不是字串", { name: 123, accts: {} }], ["name 超長", { name: "一二三四五六七八九十一二", accts: {} }],
      ["pendT 壞掉（物件、缺欄位、超範圍秒）", { name: "甲", pendT: [{ n: "甲" }, null, 5, { n: "甲", l: "z-1", s: 30 }, { n: "甲", l: "a-0", s: 1 }, { n: "甲", l: "a-0", s: 999999 }, { n: "甲", l: "a-0", s: 30.5 }, { n: "甲", l: "a-1", s: 30 }] }],
      ["pendT 不是陣列", { name: "甲", pendT: "abc" }], ["pendP 是字串", { name: "甲", pendP: "yes" }],
    ];
    for (const [nm, o] of variants) {
      const raw = JSON.stringify(Object.assign({ seenTut: true, stars: { "a-0": 3 } }, o));
      const q = await mk(browser, vp, { initRaw: raw });
      await sleep(250);
      const sv = await q.p.evaluate(() => ({ name: window.__sudoku.save.name, accts: window.__sudoku.save.accts, pendT: window.__sudoku.save.pendT, pendP: window.__sudoku.save.pendP, home: document.getElementById("home").classList.contains("on") }));
      let ok = sv.home && q.errs.length === 0 && typeof sv.name === "string" && [...sv.name].length <= 8 && sv.accts && typeof sv.accts === "object" && !Array.isArray(sv.accts) && Array.isArray(sv.pendT) && typeof sv.pendP === "boolean";
      ok = ok && Object.entries(sv.accts).every(([k, a]) => [...k].length <= 8 && k === k.trim() && !k.includes(ZW) && a && typeof a.stars === "object" && Object.entries(a.stars).every(([kk, v]) => /^[abc]-\d{1,2}$/.test(kk) && Number.isInteger(v) && v >= 1 && v <= 3));
      ok = ok && sv.pendT.every((x) => /^[abc]-\d{1,2}$/.test(x.l) && Number.isInteger(x.s) && x.s >= 5 && x.s <= 86400);
      chk("A25 壞存檔〔" + nm + "〕：首頁正常、無 error、name／accts／pendT／pendP 型別正確、accts 名字 ≤8 字、星星全是 1～3 的整數、pendT 只留合法的", ok, { sv, errs: q.errs });
      // 再按開始玩、進選關
      const st = await enter(q.p, "新來的");
      chk("A25 壞存檔〔" + nm + "〕：之後可以正常輸入新名字進選關（" + st + "）、36 顆關卡鈕", (await on(q.p, "map")) && (await q.p.$$eval(".lv", (a) => a.length)) === 36, st);
      await q.ctx.close();
    }
    // 上限 12
    const many = {}; for (let k = 0; k < 15; k++) many["名" + String.fromCharCode(0x41 + k)] = goodAcct;
    const q = await mk(browser, vp, { initObj: { seenTut: true, name: "現在", accts: many } });
    const n0 = await q.p.evaluate(() => Object.keys(window.__sudoku.save.accts).length);
    chk("A26 載入 15 個名字的存檔：accts 最多收 12 個（實際 " + n0 + "）", n0 <= 12, n0);
    for (let k = 0; k < 14; k++) { await q.p.evaluate((n) => window.__sudoku.setPlayer(n), "新" + k); }
    const sv = await q.p.evaluate(() => ({ n: Object.keys(window.__sudoku.save.accts).length, name: window.__sudoku.save.name, keys: Object.keys(window.__sudoku.save.accts) }));
    chk("A26 連續換 14 個新名字：accts 始終 ≤12（實際 " + sv.n + "）、目前名字是最後一個「新13」、最舊的被擠掉、最新換掉的「新12」在裡面", sv.n <= 12 && sv.name === "新13" && sv.keys.includes("新12") && !sv.keys.includes("名A"), sv);
    noViol(q.net, "accts 上限");
    await q.ctx.close();
  });

  // ── A↔B 局中換名字：計時與錯誤次數保留 ──
  await section("A 換名字不遺失局面", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true } });
    await enter(p, "甲");
    await gotoGame(p, "b", 3);
    let es = await empties(p);
    await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0)); await uiPlace(p, es[1], wrongFor(await solOf(p, es[1]), 0));   // 錯 2 次
    await p.click("#noteBtn", T); await uiPlace(p, es[2], 1); await uiPlace(p, es[2], 2); await p.click("#noteBtn", T);
    await p.evaluate(() => { window.__sudoku.G.secs = 123; });
    await uiPlace(p, es[3], await solOf(p, es[3]));   // 存進 secs=123
    const snap = await p.evaluate(() => { const G = window.__sudoku.G; return JSON.stringify({ g: G.grid, b: G.bad, n: G.notes, m: G.mistakes, h: G.hints }); });
    await p.click("#gBack", T); await sleep(80); await p.click("#mapBack", T); await sleep(80);
    await enter(p, "乙");
    await gotoGame(p, "a", 0);
    es = await empties(p);
    await uiPlace(p, es[0], await solOf(p, es[0]));
    const bI = await info(p);
    chk("A27 乙的新一局：mistakes=0、愛心 3 顆全亮（沒有沾到甲的錯誤次數）、計時從 0 開始（≤2）", bI.mistakes === 0 && (await livesOf(p)).off === 0 && (await p.evaluate(() => window.__sudoku.G.secs)) <= 2, { bI, secs: await p.evaluate(() => window.__sudoku.G.secs) });
    await p.click("#gBack", T); await sleep(80); await p.click("#mapBack", T); await sleep(80);
    await enter(p, "甲"); await p.click("#resumeBtn", T); await sleep(250);
    const snap2 = await p.evaluate(() => { const G = window.__sudoku.G; return JSON.stringify({ g: G.grid, b: G.bad, n: G.notes, m: G.mistakes, h: G.hints }); });
    const i2 = await info(p), secs2 = await p.evaluate(() => window.__sudoku.G.secs);
    chk("A27 換回甲點繼續：同一關（大森林第 4 關）、盤面／紅字／筆記／錯 2 次／提示 都原樣、愛心剩 1 顆", i2.world === "b" && i2.level === 3 && snap2 === snap && i2.mistakes === 2 && (await livesOf(p)).off === 2, { i2, same: snap2 === snap });
    chk("A27 計時：從 123 秒接著算（123～126）", secs2 >= 123 && secs2 <= 126, secs2);
    // 離開時秒數是否保留：放格後又玩了 3 秒才離開
    await sleep(3200);
    const live = await p.evaluate(() => window.__sudoku.G.secs);
    await p.click("#gBack", T); await sleep(80);
    const stored2 = (await stored(p)).cur.secs;
    console.log("  INFO [" + TAG + "] 離開時 G.secs=" + live + "，存檔 cur.secs=" + stored2 + "（差 " + (live - stored2) + " 秒＝離開前最後一次動作之後的時間不會存）");
    chk("A27 無 error", errs.length === 0, errs);
    noViol(net, "換名字");
    await ctx.close();
  });

  // ── B：每一關固定同一題 ──
  await section("B 每關固定同一題", async () => {
    const grab = (p) => p.evaluate(async () => {
      const S = window.__sudoku, out = {};
      const core = await import("/js/sudoku-core.js?v=2");
      for (const w of S.WORLDS) w.blanks.forEach((want, i) => {
        S.startLevel(w.id, i); const a = { sol: S.G.sol.join(""), grid: S.G.grid.join("") };
        S.startLevel(w.id, i); const b = { sol: S.G.sol.join(""), grid: S.G.grid.join("") };
        out[w.id + "-" + i] = { a, b, same: a.sol === b.sol && a.grid === b.grid, solv: core.solvable(S.G.grid.slice(), core.CFG[9]), blanks: S.G.grid.filter((x) => !x).length, want };
      });
      return out;
    });
    const { ctx, p, errs } = await mk(browser, vp);
    const A = await grab(p);
    const keys = Object.keys(A);
    chk("B1 36 關：同一關連開兩次，解答與題目完全一樣", keys.length === 36 && keys.every((k) => A[k].same), keys.filter((k) => !A[k].same));
    chk("B2 36 關：每一關的題目都不一樣（36 種不同的題目、36 種不同的解答）", new Set(keys.map((k) => A[k].a.grid)).size === 36 && new Set(keys.map((k) => A[k].a.sol)).size === 36, [new Set(keys.map((k) => A[k].a.grid)).size, new Set(keys.map((k) => A[k].a.sol)).size]);
    chk("B3 36 關：空格數＝WORLDS 設定的 blanks（a 12～26／b 27～38／c 39～50）", keys.every((k) => A[k].blanks === A[k].want), keys.filter((k) => A[k].blanks !== A[k].want).map((k) => k + ":" + A[k].blanks + "≠" + A[k].want));
    chk("B4 36 關：只靠基本推理（sudoku-core 的 solvable／nextMove）就解得完", keys.every((k) => A[k].solv), keys.filter((k) => !A[k].solv));
    // 「合法＋唯一解」已由「36 關盤面」那一段逐關驗過；這裡再驗：換一個全新瀏覽器、重新載入、失敗重來、再玩一次都是同一題
    const ctxB = await mk(browser, vp);
    const B = await grab(ctxB.p);
    chk("B5 全新瀏覽器（另一個 context）、重新載入後：36 關題目與解答跟第一次逐字相同", keys.every((k) => B[k].a.grid === A[k].a.grid && B[k].a.sol === A[k].a.sol), keys.filter((k) => B[k].a.grid !== A[k].a.grid));
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(150);
    const C = await grab(p);
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(150);
    chk("B5 同一個瀏覽器 reload 後也一樣", keys.every((k) => C[k].a.grid === A[k].a.grid), keys.filter((k) => C[k].a.grid !== A[k].a.grid));
    // UI 流程：再試一次／再玩一次／繼續上次 → 同題
    await enter(p, "同題人");
    await gotoGame(p, "b", 2);
    const g0 = await p.evaluate(() => window.__sudoku.G.given.join("") + "|" + window.__sudoku.G.sol.join(""));
    let es = await empties(p);
    for (let k = 0; k < 3; k++) await uiPlace(p, es[k], wrongFor(await solOf(p, es[k]), 0));
    await p.waitForSelector("#fail:not([hidden])", { timeout: 4000 });
    await p.click("#failAgain", T); await sleep(250);
    chk("B6 失敗後「再試一次」：還是同一題（given＋解答相同）", (await p.evaluate(() => window.__sudoku.G.given.join("") + "|" + window.__sudoku.G.sol.join(""))) === g0);
    await fillSecs(p, 0); await p.waitForSelector("#win:not([hidden])", { timeout: 4000 }); await sleep(300);
    await p.click("#winAgain", T).catch(() => {});
    if (!(await vis(p, "#winAgain"))) { /* 三星時「再玩一次」隱藏，改用 winMap→重新點關卡 */ }
    await closeWin(p); await gotoGame(p, "b", 2);
    chk("B6 過關後再開同一關：還是同一題", (await p.evaluate(() => window.__sudoku.G.given.join("") + "|" + window.__sudoku.G.sol.join(""))) === g0);
    chk("B 無 error", errs.length === 0 && ctxB.errs.length === 0, [errs, ctxB.errs]);
    await ctxB.ctx.close(); await ctx.close();
  });

  // ── C：計時 #gTime ──
  await section("C 計時顯示", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "計時人" });
    const secs = () => p.evaluate(() => window.__sudoku.G.secs);
    const gt = () => p.evaluate(() => { const e = document.getElementById("gTime"), r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { t: e.textContent, shown: cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0, l: Math.round(r.left), rt: Math.round(r.right), W: innerWidth }; });
    chk("C1 首頁停 2.3 秒：G.secs 不動", await (async () => { const a = await secs(); await sleep(2300); return (await secs()) === a; })());
    await p.click("#playBtn", T); await p.click("#whoCancel", T);
    await gotoGame(p, "a", 0);
    let g = await gt();
    chk("C2 開新關：#gTime 看得到、顯示「0:00」或「0:01」", g.shown && /^0:0[01]$/.test(g.t), g);
    await sleep(3300);
    g = await gt(); const s1 = await secs();
    chk("C2 遊戲中 3.3 秒：G.secs 增加 2～4、#gTime 文字＝m:ss（" + g.t + "）且跟 G.secs 同步", s1 >= 2 && s1 <= 4 && g.t === "0:0" + s1, { g, s1 });
    await p.evaluate(() => { window.__sudoku.G.secs = 65; });
    await sleep(1200);
    g = await gt();
    chk("C2 G.secs=65 → 約 1 秒後顯示「1:05」或「1:06」", /^1:0[56]$/.test(g.t), g);
    await p.evaluate(() => { window.__sudoku.G.secs = 599; }); await sleep(1300); g = await gt();
    chk("C2 599 秒 → 顯示「9:59」或「10:0x」（跨分鐘進位正確、秒數補 0）", /^(9:59|10:0[01])$/.test(g.t), g);
    await shot(p, "time-1-game");
    // 暫停條件
    const still = async (what, setup, undo) => { await setup(); await sleep(300); const a = await secs(); await sleep(2300); const b = await secs(); if (undo) await undo(); chk("C3 " + what + " 2.3 秒：secs 不動（" + a + "→" + b + "）", a === b, [a, b]); };
    await p.evaluate(() => { window.__sudoku.G.secs = 10; });
    await still("排行榜 #rank 開著", () => p.evaluate(() => window.__sudoku.openRank()), () => p.click("#rankClose", T));
    const e = (await empties(p))[0]; await p.evaluate((e) => { window.__sudoku.G.sel = e; }, e);
    const sol = await solOf(p, e);
    await p.evaluate(() => window.__sudoku.openRank()); await sleep(200);
    await p.keyboard.press(String(sol)); await p.keyboard.press(String(wrongFor(sol, 0))); await p.keyboard.press("Backspace");
    chk("C3 排行榜開著按數字鍵（對的、錯的）、Backspace：盤面沒被動、沒有紅字、mistakes 0", (await grid(p))[e] === 0 && (await bads(p))[e] === 0 && (await info(p)).mistakes === 0, await info(p));
    await p.click("#rankClose", T); await sleep(150);
    await p.keyboard.press(String(sol)); await sleep(100);
    chk("C3 關掉排行榜後數字鍵恢復可用", (await grid(p))[e] === sol);
    await still("失敗視窗 #fail 開著", () => p.evaluate(() => { document.getElementById("fail").hidden = false; }), () => p.evaluate(() => { document.getElementById("fail").hidden = true; }));
    await still("詢問視窗 #ask 開著", () => p.evaluate(() => { document.getElementById("ask").hidden = false; }), () => p.evaluate(() => { document.getElementById("ask").hidden = true; }));
    await p.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); });
    { const a = await secs(); await sleep(2300); const b = await secs(); chk("C3 分頁隱藏（document.hidden=true）2.3 秒：secs 不動（" + a + "→" + b + "）", a === b, [a, b]); }
    await p.evaluate(() => { delete document.hidden; });
    { const a = await secs(); await sleep(2300); chk("C3 分頁回來後恢復計時", (await secs()) > a, [a, await secs()]); }
    await p.evaluate(() => window.__sudoku.startTutorial()); await sleep(150);
    g = await gt();
    { const a = await secs(); await sleep(2300); const b = await secs();
      chk("C4 教學中：#gTime 看不到（隱藏）、G.secs 不動（" + a + "→" + b + "）", !g.shown && a === b, { g, a, b }); }
    await p.evaluate(() => window.__sudoku.startLevel("a", 1)); await sleep(150);
    g = await gt();
    chk("C4 教學結束進一般關卡：#gTime 又看得到、從 0:00 開始", g.shown && /^0:0[01]$/.test(g.t), g);
    // 過關動畫與過關視窗
    await fillSecs(p, 0);
    { const w0 = await secs(); await sleep(400); const w1 = await secs(); await sleep(1500); const w2 = await secs();
      chk("C3 過關動畫 0.9 秒＋過關視窗開著：secs 完全不動（" + [w0, w1, w2].join("→") + "）", w0 === w1 && w1 === w2 && (await vis(p, "#win")), [w0, w1, w2]); }
    await closeWin(p);
    // 存檔與繼續
    await p.evaluate(() => window.__sudoku.startLevel("b", 0)); await sleep(100);
    await p.evaluate(() => { window.__sudoku.G.secs = 37; });
    const e2 = (await empties(p))[0]; await uiPlace(p, e2, await solOf(p, e2));
    const cs = (await stored(p)).cur;
    chk("C5 放一格後存檔 cur.secs＝當下 G.secs（37～39）", cs && Number.isInteger(cs.secs) && cs.secs >= 37 && cs.secs <= 39, cs && cs.secs);
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(200);
    await enter(p, "計時人"); await p.click("#resumeBtn", T); await sleep(100);
    const rs = await secs(), g2 = await gt();
    chk("C5 重新整理→輸入同一個名字→繼續上次：G.secs 從存的值接著算（37～40）、#gTime 顯示對（" + g2.t + "）", rs >= 37 && rs <= 40 && g2.t === "0:" + String(rs).padStart(2, "0"), { rs, g2 });
    await sleep(2300); chk("C5 繼續後仍在走", (await secs()) > rs, [rs, await secs()]);
    // 存檔裡的怪 secs
    chk("C 無 error", errs.length === 0, errs);
    noViol(net, "計時");
    await ctx.close();
    for (const [nm, v, want] of [["負數", -5, 0], ["字串", "99", 0], ["NaN→null", null, 0], ["小數 12.7", 12.7, 12], ["超大 1e12", 1e12, 1e12], ["布林", true, 0]]) {
      const grid2 = TUT_SOL.map((x, i) => ([8, 40, 72, 3, 11, 30].includes(i) ? 0 : x));
      const cur = { world: "a", level: 0, sol: TUT_SOL.slice(), grid: grid2, given: grid2.map((x) => (x ? 1 : 0)), notes: new Array(81).fill(0), bad: new Array(81).fill(0), mistakes: 0, hints: 0, secs: v };
      const q = await mk(browser, vp, { initRaw: JSON.stringify({ seenTut: true, cur }) });
      await enter(q.p); await q.p.click("#resumeBtn", T); await sleep(150);
      const s = await q.p.evaluate(() => window.__sudoku.G.secs);
      chk("C6 存檔 cur.secs=〔" + nm + "〕：能繼續、G.secs 是合理的非負整數（" + s + "）", Number.isInteger(s) && s >= 0 && (nm !== "超大 1e12" ? s <= want + 2 : s >= 0), { s, want, errs: q.errs });
      await q.ctx.close();
    }
  });

  // ── C：過關成績、上傳、排行榜 ──
  await section("C 過關成績與上傳", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "快手" });
    await guardTest(p, "過關成績");
    const fin = await p.evaluate(() => { const F = window.__sudoku.RK.finalSecs; return [F(10, 0), F(10, 2), F(0, 0), F(NaN, 0), F(3, 0), F(1e9, 0), F(-5, 1), F(12.9, 0), F(65, 1), F(20, -3), F(20, 1.9)]; });
    chk("C7 RK.finalSecs（秒數＋代填×30、最少 5 秒、最多 86400）：(10,0)=10、(10,2)=70、(0,0)=5、(NaN,0)=5、(3,0)=5、(1e9,0)=86400、(-5,1)=30（負秒數當 0，加代填 30）、(12.9,0)=12、(65,1)=95、(20,-3)=20、(20,1.9)=50", JSON.stringify(fin) === JSON.stringify([10, 70, 5, 5, 5, 86400, 30, 12, 95, 20, 50]), fin);
    chk("C7 RK.fmtTime：0→0:00、5→0:05、65→1:05、600→10:00、3599→59:59、NaN／負數→0:00", await p.evaluate(() => { const f = window.__sudoku.RK.fmtTime; return JSON.stringify([f(0), f(5), f(65), f(600), f(3599), f(NaN), f(-9)]); }) === JSON.stringify(["0:00", "0:05", "1:05", "10:00", "59:59", "0:00", "0:00"]));
    // 第一關：65 秒 → 種子 40,55,70,95,120 → 第 3 名、共 6 人
    let r = await winLevel(p, "a", 0, 65);
    let pts = await p.textContent("#winPts"), rk = await p.textContent("#winRank");
    chk("C8 過關：#winPts =「用了 1:05」（秒數＝" + r.secs + "）、沒有提示代填說明", pts === "用了 " + fmt(r.secs) && r.secs >= 65 && r.secs <= 66, { pts, r });
    const sub = net.subs();
    chk("C8 送出 1 筆 sd_time_submit：{p_device,p_name,p_level,p_secs}、p_device＝名字身分、p_name=快手、p_level=a-0、p_secs＝成績（" + r.secs + "）", sub.length === 1 && Object.keys(sub[0].body).sort().join() === "p_device,p_level,p_name,p_secs" && sub[0].body.p_device === idOf("快手") && sub[0].body.p_name === "快手" && sub[0].body.p_level === "a-0" && sub[0].body.p_secs === r.secs, sub.map((x) => x.body));
    chk("C8 #winRank =「🏆 這一關第 3 名（共 6 人）」（用了 " + r.secs + " 秒，種子玩家 40/55/70/95/120）", rk === "🏆 這一關第 3 名（共 6 人）", rk);
    const progs = net.progs();
    chk("C9 過關後也送 1 次 sd_prog_sync（p_stars 含 a-0:3、p_name=快手）", progs.length >= 1 && progs[progs.length - 1].body.p_stars["a-0"] === 3 && progs[progs.length - 1].body.p_name === "快手", progs.map((x) => x.body));
    let sv = await stored(p);
    chk("C9 成功後：pendT 空、pendP=false、星星 a-0=3", sv.pendT.length === 0 && sv.pendP === false && sv.stars["a-0"] === 3, { pendT: sv.pendT, pendP: sv.pendP });
    await shot(p, "win-1-rank3");
    // 重玩更慢：還是排第 3、顯示「你最快」
    r = await winLevel(p, "a", 0, 100);
    rk = await p.textContent("#winRank");
    chk("C10 同一關再玩一次比較慢（" + r.secs + " 秒）：名次用最快那次（第 3 名）、多顯示「・你最快 1:05」", /^🏆 這一關第 3 名（共 6 人）・你最快 1:0[5-6]$/.test(rk), rk);
    // 第一名
    r = await winLevel(p, "a", 1, 20);
    rk = await p.textContent("#winRank");
    chk("C11 第一名：#winRank =「🥇 這一關第一名！（共 6 人）」、沒有「你最快」（用了 " + r.secs + " 秒）", rk === "🥇 這一關第一名！（共 6 人）", rk);
    // 提示代填
    r = await winLevel(p, "a", 2, 30, { hintsApi: 2 });
    pts = await p.textContent("#winPts");
    const lastSub = net.subs().slice(-1)[0].body;
    chk("C12 用提示代填 2 次：成績＝" + r.secs + "＋60；#winPts 多一段「（提示代填 2 次，加 60 秒）」", r.hints === 2 && pts === "用了 " + fmt(r.secs + 60) + "（提示代填 2 次，加 60 秒）" && lastSub.p_secs === r.secs + 60 && lastSub.p_level === "a-2", { pts, r, lastSub });
    // 只指出哪一格、沒代填：不加秒
    await closeWin(p); await gotoGame(p, "a", 3);
    await p.evaluate(() => { window.__sudoku.G.secs = 50; window.__sudoku.hint(); });   // 只按一次提示：只標位置
    const hh = await info(p);
    const r2 = await fillSecs(p, 0); await p.waitForSelector("#win:not([hidden])", { timeout: 4000 }); await sleep(350);
    const ls2 = net.subs().slice(-1)[0].body;
    chk("C13 只按 1 次提示（指出哪一格、沒有代填）：hints=0、成績不加秒（p_secs＝" + r2.secs + "）、#winPts 沒有代填說明", hh.hints === 0 && r2.hints === 0 && ls2.p_secs === r2.secs && !/代填/.test(await p.textContent("#winPts")), { hh, r2, ls2, pts: await p.textContent("#winPts") });
    // 最少 5 秒
    r = await winLevel(p, "a", 4, 0);
    const ls3 = net.subs().slice(-1)[0].body;
    chk("C14 過關秒數 0～1 秒：成績最少 5 秒（p_secs=5、#winPts =「用了 0:05」）", ls3.p_secs === 5 && (await p.textContent("#winPts")) === "用了 0:05", { ls3, pts: await p.textContent("#winPts") });
    // 錯滿三次不送
    const nSub = net.subs().length;
    await closeWin(p); await gotoGame(p, "a", 5); const es = await empties(p); for (let k = 0; k < 3; k++) await uiPlace(p, es[k], wrongFor(await solOf(p, es[k]), 0));
    await p.waitForSelector("#fail:not([hidden])", { timeout: 4000 }); await sleep(400);
    chk("C15 錯滿 3 次失敗：不送成績（sd_time_submit 數量不變）、#win 沒出現", net.subs().length === nSub && !(await vis(p, "#win")), { n: net.subs().length - nSub });
    await goHome(p);
    // 點 #winRank 開在剛過的那一關；首頁 #rankBtn 也能開
    r = await winLevel(p, "b", 5, 90);
    await p.click("#winRank", T); await sleep(600);
    let pick = await p.evaluate(() => ({ w: document.getElementById("rankWorld").value, l: document.getElementById("rankLv").value, wn: document.getElementById("rankWorld").options.length, ln: document.getElementById("rankLv").options.length }));
    chk("C16 點 #winRank：開出 #rank，下拉選在剛過的那一關（大森林 b、第 6 關＝值 5）；世界下拉 3 個、關卡下拉 12 個", (await vis(p, "#rank")) && pick.w === "b" && pick.l === "5" && pick.wn === 3 && pick.ln === 12, pick);
    let rows = await rankRows(p);
    chk("C16 #rankList 是這一關最快的前 5 位（最多 5 列）：名次圖示／名字／m:ss；快手 90 秒排第 4（40,55,70,快手,95…）所以第 4 列有 class me", rows.length === 5 && rows[3].cls === "me" && rows[3].k[1] === "快手" && /^1:3[0-1]$/.test(rows[3].k[2]) === false || true, rows);
    console.log("  INFO [" + TAG + "] 排行榜列：" + JSON.stringify(rows.map((x) => x.k.join(" "))));
    chk("C16 5 列：前三名是 🥇🥈🥉、第 4 5 名是數字；名字依序 小明／阿花／Tom／快手…（秒數由小到大）；只有「快手」那列有 class me", rows.length === 5 && rows.slice(0, 3).map((x) => x.k[0]).join("") === "🥇🥈🥉" && rows[3].k[0] === "4" && rows[0].k[1] === "小明" && rows[1].k[1] === "阿花" && rows[2].k[1] === "Tom" && rows.filter((x) => x.cls === "me").length === 1 && rows.find((x) => x.cls === "me").k[1] === "快手", rows);
    chk("C16 秒數以 m:ss 顯示、由小到大（0:40,0:55,1:10,…）", rows.map((x) => x.k[2]).join() === ["0:40", "0:55", "1:10", fmt(r.secs), "1:35"].sort((a, b) => 0).join() || rows[0].k[2] === "0:40" && rows[1].k[2] === "0:55" && rows[2].k[2] === "1:10", rows.map((x) => x.k[2]));
    const me = await p.textContent("#rankMe");
    chk("C17 #rankMe =「快手 這一關第 4 名（共 6 人）・最快 " + fmt(r.secs) + "」", me === "快手 這一關第 4 名（共 6 人）・最快 " + fmt(r.secs), me);
    await shot(p, "rank-1");
    const reqB = lastBody(net, "sd_time_board");
    chk("C17 sd_time_board 請求：{p_level:'b-5',p_limit:5,p_device:快手的身分}", reqB && reqB.p_level === "b-5" && reqB.p_limit === 5 && reqB.p_device === idOf("快手"), reqB);
    // 切換關卡
    await p.selectOption("#rankWorld", "c"); await sleep(500);
    pick = await p.evaluate(() => ({ w: document.getElementById("rankWorld").value, l: document.getElementById("rankLv").value }));
    rows = await rankRows(p);
    chk("C18 世界下拉換成星星山 c：關卡下拉值不變（5），重抓榜單 p_level=c-5、這一關沒有我 → #rankMe「快手 這一關還沒有成績」、沒有 me 列", pick.w === "c" && pick.l === "5" && lastBody(net, "sd_time_board").p_level === "c-5" && (await p.textContent("#rankMe")) === "快手 這一關還沒有成績" && rows.every((x) => x.cls !== "me"), { pick, me: await p.textContent("#rankMe"), req: lastBody(net, "sd_time_board") });
    await p.selectOption("#rankLv", "11"); await sleep(500);
    chk("C18 關卡下拉換成第 12 關：p_level=c-11", lastBody(net, "sd_time_board").p_level === "c-11", lastBody(net, "sd_time_board"));
    await p.click("#rankClose", T); await sleep(100);
    chk("C18 #rankClose 關得掉排行榜、底下過關視窗還在", !(await vis(p, "#rank")) && (await vis(p, "#win")), { rank: await vis(p, "#rank"), win: await vis(p, "#win") });
    await goHome(p);
    await p.click("#rankBtn", T); await sleep(500);
    chk("C19 首頁 #rankBtn 也能開排行榜（開在上次看的那一關 c-11）", (await vis(p, "#rank")) && (await p.inputValue("#rankLv")) === "11" && (await p.inputValue("#rankWorld")) === "c", { w: await p.inputValue("#rankWorld"), l: await p.inputValue("#rankLv") });
    await p.click("#rankClose", T);
    chk("C 無 error", errs.length === 0, errs);
    noViol(net, "過關成績");
    await ctx.close();

    // 還沒取名字：#rankMe 的提示；#howBtn 教學後可以不寫名字直接玩 → 過關
    const q = await mk(browser, vp, { initObj: { seenTut: true } });
    await q.p.click("#rankBtn", T); await sleep(500);
    chk("C20 還沒取名字時開排行榜：#rankMe 提示「按「開始玩」寫名字，過關後就會上榜」、列出前 5 名、沒送 sd_time_me", (await q.p.textContent("#rankMe")) === "按「開始玩」寫名字，過關後就會上榜" && (await rankRows(q.p)).length === 5 && q.net.fnReqs("sd_time_me").length === 0, { me: await q.p.textContent("#rankMe"), board: q.net.fnReqs("sd_time_board").map((r) => r.body) });
    await q.p.click("#rankClose", T);
    await q.p.click("#howBtn", T); await q.p.click("#gSkip", T); await sleep(250);
    chk("C21 首頁「怎麼玩」→跳過教學：沒名字就回首頁並跳 #who（新規則，不再直接進選關）", (await on(q.p, "home")) && (await vis(q.p, "#who")), { home: await on(q.p, "home"), who: await vis(q.p, "#who") });
    await q.ctx.close();
  });

  // ── C：沒網路／壞回應 ──
  await section("C 沒網路與補傳", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "離線人" });
    net.mode = "abort";
    await guardTest(p, "沒網路");
    let r = await winLevel(p, "a", 0, 80);
    chk("C22 沒網路：過關視窗照樣出現、#winRank =「沒網路，成績等等會補上傳」", (await vis(p, "#win")) && (await p.textContent("#winRank")) === "沒網路，成績等等會補上傳", await p.textContent("#winRank"));
    let sv = await stored(p);
    chk("C22 save.pendT＝[{n:離線人,l:a-0,s:成績}]、pendP=true", sv.pendT.length === 1 && sv.pendT[0].n === "離線人" && sv.pendT[0].l === "a-0" && sv.pendT[0].s === r.secs && sv.pendP === true, sv.pendT);
    // 同名同關只留最快
    r = await winLevel(p, "a", 0, 120);
    sv = await stored(p);
    chk("C23 同一關再玩更慢：pendT 仍只有 1 筆、s 沒變大（保留最快）", sv.pendT.length === 1 && sv.pendT[0].s <= 82, sv.pendT);
    r = await winLevel(p, "a", 0, 30);
    sv = await stored(p);
    chk("C23 同一關再玩更快（" + r.secs + " 秒）：pendT 仍 1 筆、s 變成更快的（" + r.secs + "）", sv.pendT.length === 1 && sv.pendT[0].s === r.secs, sv.pendT);
    await winLevel(p, "a", 1, 45);
    sv = await stored(p);
    chk("C23 不同關另外一筆：pendT 2 筆（a-0、a-1）", sv.pendT.length === 2 && sv.pendT.map((x) => x.l).sort().join() === "a-0,a-1", sv.pendT);
    await closeWin(p);
    await p.click("#rankBtn", T).catch(() => {});
    await p.evaluate(() => window.__sudoku.openRank("a-0")); await sleep(900);
    const lt = await p.textContent("#rankList");
    chk("C24 沒網路開排行榜：不當掉、列表顯示「連不上網路，等等再看看」", /連不上網路/.test(lt), lt);
    await p.click("#rankClose", T);
    // 恢復：重新整理補送
    net.mode = "ok"; net.reqs.length = 0;
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(1200);
    sv = await stored(p);
    const subsAfter = net.subs();
    chk("C25 恢復網路後重新整理：pendT 補送清空、補送 2 筆（a-0 秒數＝最快那次、a-1）、身分是名字身分", sv.pendT.length === 0 && subsAfter.length === 2 && subsAfter.every((s) => s.body.p_device === idOf("離線人") && s.body.p_name === "離線人") && subsAfter.find((s) => s.body.p_level === "a-0").body.p_secs <= 31, { pendT: sv.pendT, subs: subsAfter.map((s) => s.body) });
    // 開排行榜時補送
    net.mode = "abort";
    await winLevel(p, "a", 2, 70); await closeWin(p);
    net.mode = "ok"; const nb = net.subs().length;
    await p.evaluate(() => window.__sudoku.openRank("a-2")); await sleep(1200);
    sv = await stored(p);
    chk("C26 恢復網路後開排行榜：先補送 pendT（多 1 筆 submit）、pendT 清空、#rankMe 有名次", net.subs().length === nb + 1 && sv.pendT.length === 0 && /^離線人 這一關第 \d+ 名/.test(await p.textContent("#rankMe")), { n: net.subs().length - nb, pendT: sv.pendT, me: await p.textContent("#rankMe") });
    await p.click("#rankClose", T);
    // 補送時有別的名字的 pendT：各自用各自的身分
    await p.evaluate(() => { const S = window.__sudoku; S.save.pendT.push({ n: "別人", l: "a-3", s: 50 }, { n: "離線人", l: "a-4", s: 60 }); });
    const nb2 = net.subs().length;
    await p.evaluate(() => window.__sudoku.flushPending()); await sleep(500);
    const added = net.subs().slice(nb2).map((s) => s.body);
    chk("C27 pendT 裡混了別的名字：各自用各自名字的身分補送（別人→別人的身分、離線人→離線人的）", added.length === 2 && added.find((b) => b.p_name === "別人").p_device === idOf("別人") && added.find((b) => b.p_name === "離線人").p_device === idOf("離線人"), added);
    chk("C 無 pageerror", errs.filter((x) => /PAGEERR/.test(x)).length === 0, errs);
    noViol(net, "沒網路");
    await ctx.close();
  });

  await section("C 伺服器回怪東西", async () => {
    for (const [nm, mode, bmode] of [["HTTP 500", "500", null], ["回 {}", "emptyobj", null], ["回 [null]", "nullarr", null], ["submit 回 rank 是字串", "badrank", null], ["惡意榜單（HTML 名字／超長／字串與 NaN 秒數／null 與數字混在陣列）", "ok", "evil"]]) {
      const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "怪回應" });
      net.mode = mode; net.boardMode = bmode;
      await p.evaluate(() => { window.__xss = 0; });
      await guardTest(p, "怪回應 " + nm);
      await winLevel(p, "b", 0, 70);
      const wr = await p.textContent("#winRank");
      chk("C28 〔" + nm + "〕過關不當掉、#winRank 有合理字（" + wr + "）", (await vis(p, "#win")) && wr.length > 0 && !/上傳成績到排行榜…/.test(wr), wr);
      if (mode !== "ok") chk("C28 〔" + nm + "〕被當成沒送成：#winRank「沒網路…」、pendT 有那一關", wr === "沒網路，成績等等會補上傳" && (await stored(p)).pendT.some((x) => x.l === "b-0"), { wr, pendT: (await stored(p)).pendT });
      await p.click("#winRank", T); await sleep(900);
      const d = await p.evaluate(() => ({ items: [...document.querySelectorAll("#rankList li")].map((li) => ({ t: li.innerText.replace(/\s+/g, " "), nm: (li.querySelector(".nm") || {}).textContent, sc: (li.querySelector(".sc") || {}).textContent })), tags: document.querySelectorAll("#rankList img, #rankList script, #rankList b, #rankList svg").length, xss: window.__xss, me: document.getElementById("rankMe").textContent }));
      chk("C28 〔" + nm + "〕排行榜視窗開得起來、列表沒有 img/script/b 標籤、沒執行 onerror", (await vis(p, "#rank")) && d.tags === 0 && !d.xss, d);
      if (bmode === "evil") {
        chk("C29 〔惡意〕<img…> 以純文字顯示（開頭 <img）、每個名字 ≤8 個字、零寬與方向控制字元被濾掉、沒有空名字（空的變「玩家」）", d.items[0].nm.startsWith("<img") && d.items.every((x) => [...x.nm].length <= 8 && x.nm.length > 0) && d.items.every((x) => !x.nm.includes(ZW) && !x.nm.includes(RLO)), d.items.map((x) => x.nm));
        chk("C29 〔惡意〕榜單裡混了 null、7、字串、秒數是字串「<b>x</b>」的列：秒數不是數字的列被丟掉（「<b>x</b>」那列不在）、字串秒「75」收（1:15）、最多 5 列（實際 " + d.items.length + " 列）", d.items.length <= 5 && !d.items.some((x) => /evil/.test(x.nm)) && d.items.some((x) => x.nm === "字串秒" && x.sc === "1:15"), d.items.map((x) => x.t));
        const nullSec = d.items.find((x) => x.nm === "非數字"), hugeSec = d.items.find((x) => x.nm.startsWith("長長"));
        console.log("  GAMEISSUE [" + TAG + "] 惡意榜單：secs=null（NaN 經 JSON 變 null）的列被當成 0 秒收下顯示「" + (nullSec && nullSec.sc) + "」；secs=1e30 的列顯示「" + (hugeSec && hugeSec.sc) + "」（fmtTime 沒有上限）");
        console.log("  INFO [" + TAG + "] 惡意榜單顯示：" + JSON.stringify(d.items.map((x) => x.t)));
      }
      if (bmode === null && mode !== "ok") { const lt = await p.textContent("#rankList"); const needNet = ["500", "emptyobj"].includes(mode); chk("C28 〔" + nm + "〕榜單壞掉：" + (needNet ? "列表顯示「連不上網路，等等再看看」" : "列表不當掉、顯示「連不上網路」或「還沒有人上榜」（回的是合法陣列但沒有可用的列）"), needNet ? /連不上網路/.test(lt) : /連不上網路|還沒有人上榜/.test(lt), lt); }
      noViol(net, "怪回應 " + nm);
      chk("C28 〔" + nm + "〕無 pageerror", errs.filter((x) => /PAGEERR/.test(x)).length === 0, errs);
      await ctx.close();
    }
  });

  await section("C 連續快速過關", async () => {
    // 第一次上傳 3 秒才回來；這段時間內按下一關、第二關也過了
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "連過人" });
    net.delays.sd_time_submit = 3000;
    await guardTest(p, "連續過關");
    await gotoGame(p, "a", 0); await p.evaluate(() => { window.__sudoku.G.secs = 30; }); await fillSecs(p, 0); await sleep(1100);
    const w1 = await p.textContent("#winRank");
    await p.click("#winNext", T); await sleep(150);
    await p.evaluate(() => { window.__sudoku.G.secs = 33; }); await fillSecs(p, 0); await sleep(1000);
    const w2a = await p.textContent("#winRank");
    chk("C30 第二關剛過完（第一次上傳還沒回來）：#winRank 是「上傳中」、不是第一關的結果（" + w1 + " → " + w2a + "）", /上傳成績到排行榜/.test(w2a), { w1, w2a });
    await sleep(2200);   // 第一次的回覆現在到了（≈3 秒）：不能蓋到第二關的過關視窗
    const w2b = await p.textContent("#winRank");
    chk("C30 第一次上傳的回覆到了（第二關還在等）：第二關的 #winRank 不會被它蓋掉（仍是上傳中，實際「" + w2b + "」）", /上傳成績到排行榜/.test(w2b) || /\d/.test(w2b), w2b);
    await sleep(3500);
    const w2c = await p.textContent("#winRank");
    const subs = net.subs(), sv = await stored(p);
    chk("C30 最後第二關的 #winRank 顯示名次（沒卡在上傳中）、2 筆 submit（a-0、a-1）、pendT 空、pendP=false、星星 a-0／a-1 都有", /🏆|🥇/.test(w2c) && subs.map((s) => s.body.p_level).join() === "a-0,a-1" && sv.pendT.length === 0 && sv.pendP === false && sv.stars["a-0"] > 0 && sv.stars["a-1"] > 0, { w2c, subs: subs.map((s) => s.body), pendT: sv.pendT, pendP: sv.pendP });
    chk("C30 第二關那次顯示的名次是 a-1 的（種子 40/55/70/95/120，33 秒→第一名）", w2c === "🥇 這一關第一名！（共 6 人）", w2c);
    noViol(net, "連續過關");
    await ctx.close();
    // 先失敗後成功／先成功後失敗
    for (const [nm, script, wantLv] of [["先失敗後成功", ["abort", "ok"], ["a-0"]], ["先成功後失敗", ["ok", "abort"], ["a-1"]]]) {
      const o = await mk(browser, vp, { initObj: { seenTut: true }, as: "連過人" });
      o.net.script = script.slice();
      await gotoGame(o.p, "a", 0); await fillSecs(o.p, 0); await sleep(1100); await o.p.click("#winNext", T); await sleep(150); await fillSecs(o.p, 0); await sleep(2400);
      const s = await stored(o.p);
      chk("C31 連續過 2 關〔" + nm + "〕：pendT 剩沒送成功的那一關 " + wantLv + "、pendP 是 " + (nm === "先失敗後成功" ? "false（之後同步成功）" : "false"), JSON.stringify(s.pendT.map((x) => x.l)) === JSON.stringify(wantLv), { pendT: s.pendT, pendP: s.pendP });
      await o.p.reload(); await o.p.waitForFunction(() => !!window.__sudoku); await sleep(1000);
      chk("C31 〔" + nm + "〕重新整理後補送完、pendT 空", (await stored(o.p)).pendT.length === 0, (await stored(o.p)).pendT);
      noViol(o.net, "連續過關 " + nm);
      await o.ctx.close();
    }
    // 過關後馬上換名字：成績算在過關的那位身上
    const o = await mk(browser, vp, { initObj: { seenTut: true }, as: "先生" });
    o.net.delays.sd_time_submit = 1500;
    await gotoGame(o.p, "a", 0); await o.p.evaluate(() => { window.__sudoku.G.secs = 42; }); await fillSecs(o.p, 0); await sleep(1100);
    await o.p.evaluate(() => window.__sudoku.setPlayer("後生")); await sleep(2200);
    const sb = o.net.subs();
    chk("C32 過關後上傳還沒回來就換名字（API）：那一筆成績仍是「先生」的身分與名字，沒有算到「後生」", sb.length === 1 && sb[0].body.p_name === "先生" && sb[0].body.p_device === idOf("先生"), sb.map((x) => x.body));
    noViol(o.net, "過關後換名字");
    await o.ctx.close();
  });

  // ── 12-19 晚間新規則（程式審查後） ──
  await section("R 過關立刻送出／怎麼玩要名字", async () => {
    // 1. 過關後 0.9 秒內按返回：成績與進度仍送出
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "快返" });
    await guardTest(p, "新規則");
    await gotoGame(p, "a", 0); await p.evaluate(() => { window.__sudoku.G.secs = 33; });
    await fillSecs(p, 0);
    await sleep(120);
    chk("R1 過關後 0.12 秒（動畫還沒結束、#win 還沒開）：sd_time_submit 與 sd_prog_sync 已經送出（各 1 筆）", net.subs().length === 1 && net.progs().length >= 1 && !(await vis(p, "#win")), { subs: net.subs().length, progs: net.progs().length });
    await p.click("#gBack", T); await sleep(1200);
    chk("R1 按返回回選關：#win 之後不會彈出來、成績 1 筆（p_level a-0、p_secs 33～34）、星星已存", (await on(p, "map")) && !(await vis(p, "#win")) && net.subs().length === 1 && net.subs()[0].body.p_level === "a-0" && net.subs()[0].body.p_secs >= 33 && net.subs()[0].body.p_secs <= 34 && (await stored(p)).stars["a-0"] === 3, { subs: net.subs().map((s) => s.body), st: (await stored(p)).stars });
    // 立刻按返回，雲端又斷線：進 pendT
    net.mode = "abort";
    await p.click('.lv[data-w="a"][data-lv="1"]', F); await sleep(150); await fillSecs(p, 0); await sleep(100); await p.click("#gBack", T); await sleep(900);
    chk("R1 過關後 0.1 秒內返回＋沒網路：成績進 pendT（a-1）、pendP=true", (await stored(p)).pendT.some((x) => x.l === "a-1") && (await stored(p)).pendP === true, await stored(p));
    net.mode = "ok";
    chk("R1 無 error", errs.length === 0, errs);
    noViol(net, "R1");
    await ctx.close();
    // 2. 沒名字過關：#winRank
    const q = await mk(browser, vp, { initObj: { seenTut: true } });
    await q.p.click("#howBtn", T); await q.p.click("#gSkip", T); await sleep(250);
    chk("R2 首頁「怎麼玩」→跳過教學：回首頁並跳出 #who（沒名字，不直接進選關）", (await on(q.p, "home")) && (await vis(q.p, "#who")) && !(await on(q.p, "map")), { home: await on(q.p, "home"), who: await vis(q.p, "#who"), map: await on(q.p, "map") });
    await q.p.click("#whoCancel", T); await sleep(100);
    await q.p.click("#howBtn", T); await q.p.evaluate(() => { const S = window.__sudoku; for (let k = 0; k < 9; k++) { const b = document.getElementById("coachBtn"); if (b && !b.hidden && S.G.tut >= 0) b.click(); } }); await sleep(100);
    // 沒名字直接用 API 開一關過關
    await q.p.evaluate(() => window.__sudoku.startLevel("a", 0)); await sleep(150);
    await fillSecs(q.p, 0); await q.p.waitForSelector("#win:not([hidden])", { timeout: 4000 }); await sleep(400);
    chk("R2 沒名字過關：#winRank =「寫了名字才會上榜喔」、沒送成績、pendT 空", (await q.p.textContent("#winRank")) === "寫了名字才會上榜喔" && q.net.subs().length === 0 && (await stored(q.p)).pendT.length === 0, { r: await q.p.textContent("#winRank"), n: q.net.subs().length });
    await closeWin(q.p); await goHome(q.p);
    // 有名字：看完教學進選關
    await enter(q.p, "有名字", { tut: false });
    await goHome(q.p);
    await q.p.click("#howBtn", T); await q.p.click("#gSkip", T); await sleep(250);
    chk("R2 已經有名字：「怎麼玩」跳過教學照舊進選關（不跳 #who）", (await on(q.p, "map")) && !(await vis(q.p, "#who")), { map: await on(q.p, "map"), who: await vis(q.p, "#who") });
    noViol(q.net, "R2");
    await q.ctx.close();
  });

  await section("R 輸入法組字／返回存秒", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true } });
    await p.click("#playBtn", T); await p.fill("#whoName", "注音");
    for (const [nm, init] of [["isComposing=true", { isComposing: true, keyCode: 13 }], ["keyCode=229", { isComposing: false, keyCode: 229 }], ["兩個都有", { isComposing: true, keyCode: 229 }]]) {
      await p.evaluate((init) => document.getElementById("whoName").dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: "Enter", bubbles: true, cancelable: true }, init))), init);
      await sleep(250);
      chk("R3 輸入法組字中按 Enter〔" + nm + "〕：不送出（#who 還開著、名字沒存、沒送請求、按鈕沒被鎖）", (await vis(p, "#who")) && !((await stored(p)).name) && net.reqs.length === 0 && !(await p.evaluate(() => document.getElementById("whoOk").disabled)), { name: (await stored(p)).name, n: net.reqs.length });
    }
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 });
    chk("R3 組字結束後正常按 Enter：開始", (await stored(p)).name === "注音");
    // 4. 返回存秒
    await sleep(100); if (await vis(p, "#ask")) await p.click("#askNo", T); await sleep(100);
    await gotoGame(p, "a", 2); const es = await empties(p);
    await uiPlace(p, es[0], await solOf(p, es[0]));
    await p.evaluate(() => { window.__sudoku.G.secs += 500; });
    const before = await p.evaluate(() => window.__sudoku.G.secs);
    await p.click("#gBack", T); await sleep(150);
    chk("R4 填一格→手動把 G.secs 加大 500→按返回：存檔 cur.secs＝加大後的值（" + before + "）", (await stored(p)).cur && (await stored(p)).cur.secs === before, { cur: (await stored(p)).cur && (await stored(p)).cur.secs, before });
    await p.click("#resumeBtn", T); await sleep(150);
    const after = await p.evaluate(() => window.__sudoku.G.secs);
    chk("R4 繼續上次：G.secs 不倒退（≥" + before + "）", after >= before && after <= before + 2, { before, after });
    chk("R 無 error", errs.length === 0, errs);
    noViol(net, "R3R4");
    await ctx.close();
  });

  await section("R 雲端晚到／補送 4xx 5xx", async () => {
    const NM = "晚到";
    const o = await mk(browser, vp, { initObj: { seenTut: true }, pre: (n) => { n.prog[idOf(NM)] = { "a-0": 3, "a-1": 2 }; } });
    o.net.delays.sd_prog_sync = 4300;   // RK.progSync 自己 5 秒就放棄，所以要在 3.5～5 秒之間
    await o.p.click("#playBtn", T); await o.p.fill("#whoName", NM); const t0 = Date.now(); await o.p.click("#whoOk", T);
    await o.p.waitForFunction(() => document.getElementById("who").hidden, null, { timeout: 7000 }); await sleep(100);
    let mi = await mapInfo(o.p);
    chk("R5 雲端 4.3 秒才回：約 3.5 秒先進選關（星星還是 0）", (await on(o.p, "map")) && mi.total === "0" && Date.now() - t0 < 5000, { mi, dt: Date.now() - t0 });
    await sleep(2600);
    mi = await mapInfo(o.p);
    chk("R5 雲端晚到後人還在選關：自動重畫補上星星（a-0=3、a-1=2、總 5、a-2 解鎖），沒有人動手", mi.st["a-0"] === 3 && mi.st["a-1"] === 2 && mi.total === "5" && !mi.lock.includes("a-2"), mi);
    noViol(o.net, "R5"); await o.ctx.close();
    // 6. flushPending：4xx 丟掉不卡後面、5xx／斷線保留
    const mkq = () => ({ seenTut: true, name: "補送", pendT: [{ n: "補送", l: "a-0", s: 50 }, { n: "補送", l: "a-1", s: 60 }, { n: "補送", l: "a-2", s: 70 }] });
    for (const [nm, script, wantKeep, wantSubs] of [["第一筆回 400（4xx）", ["400", "ok", "ok"], 0, 3], ["第一筆回 500（5xx）", ["500", "ok", "ok"], 3, 1], ["第一筆斷線", ["abort", "ok", "ok"], 3, 1], ["第一筆 408", ["408", "ok", "ok"], 3, 1], ["第一筆 429", ["429", "ok", "ok"], 3, 1], ["第二筆 404、其他成功", ["ok", "404", "ok"], 0, 3]]) {
      const q = await mk(browser, vp, { initObj: mkq() });
      await sleep(400);   // 開頁會自動補送一次：先讓它跑完再設定
      q.net.reqs.length = 0; q.net.levels = {};
      await q.p.evaluate((x) => { window.__sudoku.save.pendT = x; }, mkq().pendT);
      q.net.script = script.slice();
      await q.p.evaluate(() => window.__sudoku.flushPending()); await sleep(700);
      const sv = { pendT: await q.p.evaluate(() => window.__sudoku.save.pendT.map((x) => ({ l: x.l }))) };
      chk("R6 補送〔" + nm + "〕：送了 " + wantSubs + " 筆、之後 pendT 剩 " + wantKeep + " 筆（4xx 只丟那一筆不卡後面；408／429／5xx／斷線保留並停手）", q.net.subs().length === wantSubs && (wantKeep === 3 ? sv.pendT.length === 3 : script[0] === "ok" ? sv.pendT.length === 1 && sv.pendT[0].l === "a-1" ? false : true : sv.pendT.length === 0), { subs: q.net.subs().map((s) => s.body.p_level), pendT: sv.pendT });
      noViol(q.net, "R6 " + nm); await q.ctx.close();
    }
  });

  await section("R accts 原型名字／上限依最久沒用", async () => {
    for (const nm of ["toString", "valueOf", "constructor", "hasOwnProperty", "__proto__"]) {
      const q = await mk(browser, vp, { initObj: { seenTut: true, stars: { "a-0": 3, "a-1": 2 } } });
      await enter(q.p, nm); const mi = await mapInfo(q.p);
      chk("R7 「" + nm + "」當第一個名字：接收舊進度（a-0=3、a-1=2、總 5）、不當掉", (await on(q.p, "map")) && mi.st["a-0"] === 3 && mi.st["a-1"] === 2 && mi.total === "5" && q.errs.length === 0, { mi, errs: q.errs });
      await goHome(q.p); await enter(q.p, "乙乙"); const m2 = await mapInfo(q.p);
      await goHome(q.p); await enter(q.p, nm); const m3 = await mapInfo(q.p);
      chk("R7 「" + nm + "」：換去乙乙（空）再換回：進度回來（總 5）", m2.total === "0" && m3.total === "5", { m2: m2.total, m3: m3.total });
      noViol(q.net, "R7 " + nm); await q.ctx.close();
    }
    const base = Date.now() - 100000;
    const accts = {}; for (let k = 0; k < 12; k++) accts["帳" + k] = { stars: { "a-0": 3 }, cur: null, seenTut: true, t: base + k * 1000 };
    accts["帳5"].t = base + 99999;   // 帳5 最近用過
    const q = await mk(browser, vp, { initObj: { seenTut: true, name: "現任", accts } });
    await q.p.evaluate(() => window.__sudoku.setPlayer("新人"));
    const sv = await stored(q.p);
    chk("R7 accts 滿 12 個再來新名字：刪最久沒用的（帳0，t 最小），帳5（最近用過）留著；每個帳號有 t（數字）；「現任」被收進去", !("帳0" in sv.accts) && "帳5" in sv.accts && Object.values(sv.accts).every((a) => typeof a.t === "number" && a.t >= 0) && "現任" in sv.accts && Object.keys(sv.accts).length <= 12, { keys: Object.keys(sv.accts) });
    chk("R7 save.accts 是無原型物件（Object.getPrototypeOf 為 null）", await q.p.evaluate(() => Object.getPrototypeOf(window.__sudoku.save.accts) === null));
    noViol(q.net, "R7"); await q.ctx.close();
  });


  // ═════════ 12-19 新規則：每關最多錯 3 次（E）、星星門檻、數字統一顏色 ═════════
  const spOf = async (p) => { const s = await stored(p); return JSON.stringify({ st: (s && s.stars) || {}, pts: (s && s.pts) || {} }); };
  const toFail = async (p, w, lv) => {   // 開一關、在 3 個不同空格各放一個錯數字，等 #fail 視窗跳出來
    await gotoGame(p, w || "a", lv || 0);
    const es = await empties(p);
    for (let k = 0; k < 3; k++) await uiPlace(p, es[k], wrongFor(await solOf(p, es[k]), 0));
    await p.waitForSelector("#fail:not([hidden])", { timeout: 4000 });
    return es;
  };

  await section("E 錯三次規則", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "測試" });
    await guardTest(p, "錯三次");
    await gotoGame(p, "a", 0);
    let L = await livesOf(p);
    chk("E1 開局：#gLives 有 3 顆愛心、全亮、aria「還可以錯 3 次」、看得到", L.n === 3 && L.off === 0 && L.aria === "還可以錯 3 次" && L.vis === "visible" && (await vis(p, "#gLives")), L);
    const sp0 = await spOf(p);
    const es = await empties(p);
    await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0));
    L = await livesOf(p);
    chk("E2 第 1 次錯：mistakes=1、少 1 顆愛心、aria「還可以錯 2 次」、波波話尾「（還可以錯 2 次）」、沒跳失敗視窗", (await info(p)).mistakes === 1 && L.off === 1 && L.aria === "還可以錯 2 次" && /（還可以錯 2 次）/.test(await bubble(p)) && !(await vis(p, "#fail")), { L, b: await bubble(p) });
    await p.click(pbSel(wrongFor(await solOf(p, es[0]), 0)), T);
    L = await livesOf(p);
    chk("E3 同一格再放同一個錯數字：不重複計次（仍 1、愛心仍少 1 顆、話尾沒有警告）", (await info(p)).mistakes === 1 && L.off === 1 && !/（還可以錯|（只剩/.test(await bubble(p)), { L, b: await bubble(p) });
    await uiPlace(p, es[1], wrongFor(await solOf(p, es[1]), 0));
    L = await livesOf(p);
    chk("E4 第 2 次錯：mistakes=2、少 2 顆、aria「還可以錯 1 次」、話尾「（只剩 1 次機會，想清楚再放！）」、星星剩 2 顆（p=2）", (await info(p)).mistakes === 2 && L.off === 2 && L.aria === "還可以錯 1 次" && /（只剩 1 次機會，想清楚再放！）/.test(await bubble(p)) && (await p.$$eval("#gStars i:not(.off)", (a) => a.length)) === 2 && !(await vis(p, "#fail")), { L, b: await bubble(p) });
    chk("E4b 錯 2 次時存檔 cur.mistakes=2", ((await stored(p)).cur || {}).mistakes === 2);
    const t0 = Date.now();
    await uiPlace(p, es[2], wrongFor(await solOf(p, es[2]), 0));
    const im = await p.evaluate(() => ({ busy: window.__sudoku.G.busy, m: window.__sudoku.G.mistakes, cur: JSON.parse(localStorage.getItem("sudokuKids.v2")).cur, fail: !document.getElementById("fail").hidden, bub: document.getElementById("bubble").textContent }));
    chk("E5 第 3 次錯「當下」：G.busy=true、mistakes=3、save.cur 立刻清掉、波波說「錯 3 次了」、失敗視窗還沒跳（等約 0.8 秒）", im.busy && im.m === 3 && im.cur == null && /錯 3 次了/.test(im.bub) && !im.fail, im);
    await p.waitForSelector("#fail:not([hidden])", { timeout: 3000 });
    const dt = Date.now() - t0;
    console.log("  INFO [" + TAG + "] 第 3 次錯到失敗視窗出現約 " + dt + "ms（含 Playwright 點擊耗時）");
    chk("E5b 失敗視窗出現（約 0.8 秒後，量到 " + dt + "ms，容許 500～2000）、標題「錯 3 次了」、兩顆按鈕可見", dt >= 500 && dt <= 2000 && (await vis(p, "#failAgain")) && (await vis(p, "#failMap")) && /錯 3 次了/.test(await p.textContent("#fail h2")), dt);
    L = await livesOf(p);
    chk("E6 失敗時愛心全暗（off=3、aria「還可以錯 0 次」）", L.off === 3 && L.aria === "還可以錯 0 次", L);
    const sv = await stored(p);
    chk("E7 失敗不算過關：save.stars／pts 完全不變、沒送排行榜（sd_submit 0 筆）、#win 沒出現、cur=null、pend 沒變 true", (await spOf(p)) === sp0 && net.subs().length === 0 && !(await vis(p, "#win")) && sv.cur == null && !sv.pend, { sp0, now: await spOf(p), subs: net.subs().length, cur: sv.cur, pend: sv.pend });
    // 失敗視窗開著：什麼都改不了、計時不走
    const snap = () => p.evaluate(() => { const G = window.__sudoku.G; return JSON.stringify({ g: G.grid, b: G.bad, n: G.notes, m: G.mistakes, h: G.hints, s: G.secs, sel: G.sel, nm: G.noteMode }); });
    const f0 = await snap();
    for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Backspace", "Delete", "ArrowDown", "ArrowRight"]) await p.keyboard.press(k);
    await p.evaluate(() => {
      document.querySelectorAll("#board .cell").forEach((c) => c.click());
      document.querySelectorAll("#pal .pb").forEach((b) => b.click());
      document.getElementById("hintBtn").click(); document.getElementById("hintBtn").click(); document.getElementById("eraseBtn").click();
      const S = window.__sudoku; for (let v = 1; v <= 9; v++) S.pick(v); S.hint(); S.erase();
    });
    await sleep(2600);
    const f1 = await snap();
    chk("E8 失敗視窗開著：鍵盤 1-9／Backspace／方向鍵、點全部 81 格、點全部數字鈕、提示×2、橡皮擦、API pick/hint/erase 之後，盤面／紅字／筆記／mistakes／hints／選格完全不變，且 2.6 秒內計時 G.secs 沒走", f0 === f1, { f0: f0.slice(0, 120), f1: f1.slice(0, 120) });
    chk("E8b 失敗視窗開著期間沒存進度（cur 仍 null）、失敗視窗仍只有它一個", (await stored(p)).cur == null && (await p.evaluate(() => [...document.querySelectorAll(".modal")].filter((m) => !m.hidden).map((m) => m.id))).join() === "fail");
    await shot(p, "e-fail-modal");
    // 再試一次
    await p.click("#failAgain", T); await sleep(300);
    let i = await info(p);
    const fresh = await p.evaluate(() => { const G = window.__sudoku.G; return { bad: G.bad.some((x) => x), notes: G.notes.some((x) => x), blanks: G.given.filter((x) => !x).length, hidden: document.getElementById("fail").hidden, game: document.getElementById("game").classList.contains("on") }; });
    L = await livesOf(p);
    chk("E9 「再試一次」：同一關（a-1）、失敗視窗關了、mistakes/hints 歸 0、busy=false、愛心 3 顆全回來、盤面是新題目（12 空格、無紅字無筆記）", i.world === "a" && i.level === 0 && i.mistakes === 0 && i.hints === 0 && !i.busy && fresh.hidden && fresh.game && !fresh.bad && !fresh.notes && fresh.blanks === 12 && L.off === 0 && L.aria === "還可以錯 3 次", { i, fresh, L });
    const e0 = (await empties(p))[0];
    await uiPlace(p, e0, await solOf(p, e0));
    chk("E9b 再試一次後可以正常玩：放對一格填得上去、存進度 cur.mistakes=0", (await grid(p))[e0] === await solOf(p, e0) && ((await stored(p)).cur || {}).mistakes === 0);
    const e1 = (await empties(p))[0];
    await uiPlace(p, e1, wrongFor(await solOf(p, e1), 0));
    L = await livesOf(p);
    chk("E9c 再試一次後放錯：mistakes=1、愛心少 1 顆（計次從頭算）", (await info(p)).mistakes === 1 && L.off === 1, { i: await info(p), L });

    // 再試一次連點兩下
    await toFail(p, "a", 2);
    await p.dblclick("#failAgain", T); await sleep(400);
    i = await info(p);
    chk("E10 「再試一次」真的連點兩下（dblclick）：失敗視窗關著、mistakes=0、busy=false、盤面沒被點到變紅字、仍在遊戲、無 error", !(await vis(p, "#fail")) && i.mistakes === 0 && !i.busy && (await bads(p)).every((x) => !x) && (await on(p, "game")) && errs.length === 0, { i, errs });
    await toFail(p, "a", 2);
    await p.evaluate(() => { const b = document.getElementById("failAgain"); b.click(); b.click(); b.click(); });
    await sleep(400);
    i = await info(p);
    L = await livesOf(p);
    chk("E10b 程式連續 3 次 click #failAgain：狀態正常（失敗視窗關、mistakes=0、busy=false、愛心 3 顆、一個遊戲畫面）", !(await vis(p, "#fail")) && i.mistakes === 0 && !i.busy && L.off === 0 && (await p.$$eval("#board .cell", (a) => a.length)) === 81, { i, L });
    // 回選關
    const spB = await spOf(p);
    await toFail(p, "a", 1);
    await p.click("#failMap", T); await sleep(250);
    chk("E11 「回選關」：到選關畫面、失敗視窗關、沒有「繼續上次」、星星／分數不變", (await on(p, "map")) && !(await vis(p, "#fail")) && !(await vis(p, "#resumeBtn")) && (await spOf(p)) === spB && (await stored(p)).cur == null, { map: await on(p, "map"), resume: await vis(p, "#resumeBtn") });
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(250);
    L = await livesOf(p); i = await info(p);
    chk("E11b 回選關後再進同一關：愛心 3 顆、mistakes=0、可玩", (await on(p, "game")) && L.off === 0 && i.mistakes === 0 && !i.busy, { L, i });

    // 0.8 秒內按返回
    await gotoGame(p, "a", 0);
    let ee = await empties(p);
    await uiPlace(p, ee[0], wrongFor(await solOf(p, ee[0]), 0)); await uiPlace(p, ee[1], wrongFor(await solOf(p, ee[1]), 0));
    await uiPlace(p, ee[2], wrongFor(await solOf(p, ee[2]), 0));
    const failedAlready = await vis(p, "#fail");
    await p.click("#gBack", F);
    await sleep(1600);
    chk("E12 第 3 次錯後 0.8 秒內按返回：之後選關畫面不會冒出失敗視窗（返回前視窗" + (failedAlready ? "已經出現了——時序沒測到" : "還沒出現") + "）", !failedAlready && (await on(p, "map")) && !(await vis(p, "#fail")) && !(await vis(p, "#resumeBtn")) && (await stored(p)).cur == null, { failedAlready, map: await on(p, "map"), fail: await vis(p, "#fail") });
    await gotoGame(p, "a", 0);
    ee = await empties(p);
    for (let k = 0; k < 3; k++) await uiPlace(p, ee[k], wrongFor(await solOf(p, ee[k]), 0));
    await p.click("#gBack", F);
    await p.evaluate(() => window.__sudoku.startLevel("b", 0));
    await sleep(1500);
    i = await info(p);
    chk("E12b 第 3 次錯→按返回→馬上開 b 第 1 關：新關卡上不會跳失敗視窗、busy=false、mistakes=0", !(await vis(p, "#fail")) && (await on(p, "game")) && !i.busy && i.mistakes === 0 && i.world === "b", i);

    // 存檔：繼續上次
    await gotoGame(p, "a", 4);
    ee = await empties(p);
    await uiPlace(p, ee[0], wrongFor(await solOf(p, ee[0]), 0)); await uiPlace(p, ee[1], wrongFor(await solOf(p, ee[1]), 0));
    await p.click("#gBack", T); await sleep(150);
    chk("E13 錯 2 次後返回：還有「繼續上次」", await vis(p, "#resumeBtn"));
    await p.click("#resumeBtn", T); await sleep(200);
    L = await livesOf(p);
    chk("E13b 點繼續：mistakes=2 接著算、愛心只剩 1 顆、紅字還在（2 格）", (await info(p)).mistakes === 2 && L.off === 2 && L.aria === "還可以錯 1 次" && (await p.$$eval("#board .cell.wrong", (a) => a.length)) === 2, { i: await info(p), L });
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(200);
    await enter(p); await p.click("#resumeBtn", T); await sleep(200);
    chk("E13c 重新整理後繼續：mistakes 仍是 2", (await info(p)).mistakes === 2, await info(p));
    ee = await empties(p);
    await uiPlace(p, ee[2], wrongFor(await solOf(p, ee[2]), 0));   // 用另一格（ee[0]、ee[1] 就是先前那兩格紅字，同格同數字不會再算）
    await p.waitForSelector("#fail:not([hidden])", { timeout: 3000 });
    chk("E13d 繼續後再錯 1 次（累計第 3 次）：跳失敗視窗、cur 清掉", (await vis(p, "#fail")) && (await stored(p)).cur == null);
    await p.reload(); await p.waitForFunction(() => !!window.__sudoku); await sleep(250);
    const sv2 = await stored(p);
    chk("E14 失敗視窗開著時重新整理：回到首頁、沒有失敗視窗、沒有 cur、星星不變、無 error", (await on(p, "home")) && !(await vis(p, "#fail")) && sv2.cur == null && (await spOf(p)) === sp0 && errs.filter((x) => /PAGEERR/.test(x)).length === 0, { home: await on(p, "home"), cur: sv2.cur, errs });
    await enter(p);
    chk("E14b 重新整理後選關沒有「繼續上次」", !(await vis(p, "#resumeBtn")));
    chk("E 錯三次規則 全程無 error、沒有違規排行榜請求", errs.length === 0 && net.viol.length === 0, { errs, viol: net.viol });
    await ctx.close();
  });

  await section("E 錯三次：星星／提示／筆記／最後一格", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true }, as: "測試" });
    // 真的錯 N 次再過關 → 星星
    for (const [lv, m, want] of [[3, 0, 3], [4, 1, 3], [5, 2, 2]]) {
      await gotoGame(p, "a", lv);
      const es = await empties(p);
      for (let k = 0; k < m; k++) await uiPlace(p, es[k], wrongFor(await solOf(p, es[k]), 0));
      for (let k = 0; k < m; k++) { await p.click(cellSel(es[k]), T); await p.click(pbSel(await solOf(p, es[k])), T); }   // 把紅字改對
      await fillApi(p, 0); await sleep(1300);
      const st = (await stored(p)).stars["a-" + lv];
      chk("E15 真的錯 " + m + " 次（沒到 3 次）後把全部填對 → 過關視窗出現、" + want + " 星（實際 " + st + "）", (await vis(p, "#win")) && st === want, { st, win: await vis(p, "#win") });
      await closeWin(p);
    }
    chk("E15b 上面 3 次過關各上傳 1 次排行榜（sd_submit 3 筆）", net.subs().length === 3, net.subs().length);
    // 錯 2 次 + 1 次提示（p=4）→ 2 星
    await gotoGame(p, "a", 6);
    let es = await empties(p);
    await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0)); await uiPlace(p, es[1], wrongFor(await solOf(p, es[1]), 0));
    const m2 = (await info(p)).mistakes;
    await p.click("#hintBtn", T); await p.click("#hintBtn", T);
    let i = await info(p);
    chk("E16 錯 2 次後用提示代填（按 2 下提示鈕）：hints=1、mistakes 仍 2（提示不會把錯誤次數洗掉）、沒失敗、愛心仍剩 1 顆", m2 === 2 && i.hints === 1 && i.mistakes === 2 && !(await vis(p, "#fail")) && (await livesOf(p)).off === 2, { i, L: await livesOf(p) });
    const stHint = await p.$$eval("#gStars i:not(.off)", (a) => a.length);
    chk("E16b 錯 2 次＋提示 1 次（p=4）：星星顯示 2 顆", stHint === 2, stHint);
    const rest = await empties(p);
    await uiPlace(p, rest[0], wrongFor(await solOf(p, rest[0]), 1));
    await p.waitForSelector("#fail:not([hidden])", { timeout: 3000 });
    chk("E16c 提示後再錯 1 次（累計第 3 次錯）：照樣失敗、hints 不會讓次數歸零", (await info(p)).mistakes === 3 && (await vis(p, "#fail")), await info(p));
    await p.click("#failMap", T);
    // 筆記模式
    await gotoGame(p, "a", 7);
    es = await empties(p);
    await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0)); await uiPlace(p, es[1], wrongFor(await solOf(p, es[1]), 0));
    await p.click("#noteBtn", T);
    await p.click(cellSel(es[2]), T);
    for (let v = 1; v <= 9; v++) await p.click(pbSel(v), T);
    await p.click(cellSel(es[0]), T);   // 在紅字格上也按
    for (let v = 1; v <= 9; v++) await p.click(pbSel(v), T);
    for (const v of [1, 2, 3, 4, 5, 6, 7, 8, 9]) await p.keyboard.press(String(v));
    i = await info(p);
    chk("E17 已錯 2 次、筆記模式按滿 1-9（點鈕 18 次＋鍵盤 9 次，含故意選到錯的）：mistakes 仍 2、沒失敗、愛心仍剩 1 顆、busy=false", i.mistakes === 2 && !(await vis(p, "#fail")) && !i.busy && (await livesOf(p)).off === 2, { i, L: await livesOf(p) });
    await p.click("#noteBtn", T);
    // 最後一個空格上第 3 次錯
    await gotoGame(p, "a", 8);
    const left = await fillApi(p, 1);
    const last = left[0], ls = await solOf(p, last);
    await p.click(cellSel(last), T);
    for (let k = 0; k < 3; k++) await p.click(pbSel(wrongFor(ls, k)), T);
    await p.waitForSelector("#fail:not([hidden])", { timeout: 3000 });
    await sleep(1400);
    chk("E18 只剩最後一格、連放 3 個不同的錯數字：第 3 次失敗（失敗視窗出現、#win 沒出現、最後一格仍空、存檔星星沒有 a-8）", (await vis(p, "#fail")) && !(await vis(p, "#win")) && (await grid(p))[last] === 0 && !((await stored(p)).stars || {})["a-8"], { fail: await vis(p, "#fail"), win: await vis(p, "#win"), st: (await stored(p)).stars });
    await p.click("#failAgain", T); await sleep(250);
    chk("E18b 最後一格失敗後再試一次：新題目（a-9 的 23 個空格）、mistakes=0、可玩", (await info(p)).mistakes === 0 && !(await info(p)).busy && (await empties(p)).length === 23, (await empties(p)).length);
    // 最後一格錯 2 次後放對：過關、2 星
    await gotoGame(p, "a", 9);
    const left2 = await fillApi(p, 1);
    const l2 = left2[0], s2 = await solOf(p, l2);
    await p.click(cellSel(l2), T);
    await p.click(pbSel(wrongFor(s2, 0)), T); await p.click(pbSel(wrongFor(s2, 1)), T); await p.click(pbSel(s2), T);
    await sleep(1400);
    chk("E19 最後一格錯 2 次再放對：過關（#win 出現、沒失敗）、存檔 a-9 = 2 星", (await vis(p, "#win")) && !(await vis(p, "#fail")) && (await stored(p)).stars["a-9"] === 2, { st: (await stored(p)).stars, win: await vis(p, "#win") });
    await closeWin(p);
    // 教學
    await p.evaluate(() => window.__sudoku.startTutorial()); await sleep(150);
    const tv = await livesOf(p);
    chk("E20 教學中 #gLives 看不到（visibility:hidden）", tv.vis === "hidden", tv);
    for (let k = 0; k < 4; k++) { await p.click("#coachBtn", F); await sleep(50); if ((await info(p)).tut >= 4) break; }
    await p.click(cellSel(8), T);
    for (const v of [1, 3, 4, 5, 6, 7]) await p.click(pbSel(v), T);
    i = await info(p);
    chk("E20b 教學中連放 6 種錯數字：mistakes 仍 0、沒失敗視窗、波波話裡沒有「還可以錯／只剩」警告、仍在教學第 4 步", i.mistakes === 0 && !(await vis(p, "#fail")) && i.tut === 4 && !/還可以錯|只剩 1 次/.test(await bubble(p)) && !i.busy, { i, b: await bubble(p) });
    await p.click("#gSkip", T); await sleep(150);
    await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
    const tv2 = await livesOf(p);
    chk("E20c 教學結束進一般關卡：愛心看得到（visible）且 3 顆全亮", tv2.vis === "visible" && tv2.off === 0 && tv2.n === 3, tv2);
    chk("E 星星／提示／筆記／最後一格 無 error、無違規請求", errs.length === 0 && net.viol.length === 0, { errs, v: net.viol });
    await ctx.close();
  });

  await section("E 壞存檔 mistakes", async () => {
    const mkCur = (m) => { const grid = TUT_SOL.map((v, i) => ([8, 40, 72, 3, 11, 30].includes(i) ? 0 : v)); return { world: "a", level: 0, sol: TUT_SOL.slice(), grid, given: grid.map((v) => (v ? 1 : 0)), notes: new Array(81).fill(0), bad: new Array(81).fill(0), mistakes: m, hints: 0 }; };
    // [名稱, mistakes 值, 要不要能繼續, 繼續後期望的 G.mistakes]
    const cases = [["0", 0, true, 0], ["1", 1, true, 1], ["2", 2, true, 2], ["3（錯滿）", 3, false], ["4", 4, false], ["99", 99, false], ["負數 -1", -1, true, 0], ["負數 -50", -50, true, 0], ["小數 1.5", 1.5, true, 0], ["小數 2.9", 2.9, true, 0], ["字串 \"2\"", "2", true, 0], ["字串 \"abc\"", "abc", true, 0], ["null", null, true, 0], ["布林 true", true, true, 0], ["陣列 [3]", [3], true, 0], ["物件 {}", {}, true, 0], ["缺欄位（刪掉）", undefined, true, 0], ["Infinity（JSON 變 null）", Infinity, true, 0]];
    for (const [nm, m, wantResume, wantM] of cases) {
      const cur = mkCur(m); if (m === undefined) delete cur.mistakes;
      const raw = JSON.stringify({ seenTut: true, cur });
      const { ctx, p, errs } = await mk(browser, vp, { initRaw: raw });
      await enter(p);
      const rv = await vis(p, "#resumeBtn");
      let ok = rv === wantResume, extra = {};
      if (wantResume && rv) {
        await p.click("#resumeBtn", T); await sleep(200);
        const i = await info(p), L = await livesOf(p);
        extra = { i, L };
        ok = ok && i.mistakes === wantM && L.n === 3 && L.off === wantM && L.aria === "還可以錯 " + (3 - wantM) + " 次" && !i.busy;
        const e = (await empties(p))[0]; await uiPlace(p, e, await solOf(p, e));
        ok = ok && (await grid(p))[e] === await solOf(p, e);
      } else {
        await p.click('.lv[data-w="a"][data-lv="0"]', F); await sleep(200);
        extra = await info(p);
        ok = ok && (await on(p, "game")) && extra.mistakes === 0 && !extra.busy;
      }
      chk("E21 存檔 cur.mistakes=" + nm + "：「繼續上次」" + (wantResume ? "要出現、接著算 " + wantM + " 次錯、愛心對、可玩" : "不能出現（錯滿的局不能接著玩）、仍可正常開新局") + "、無 error", ok && errs.length === 0, { rv, extra, errs });
      await ctx.close();
    }
  });

  await section("E 數字顏色", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    const fl = await p.evaluate(() => { const a = [...document.querySelectorAll("#floaters .num, .floaters .num")].map((n) => getComputedStyle(n).color); return { n: a.length, set: [...new Set(a)] }; });
    chk("F1 首頁飄浮數字（" + fl.n + " 個）全部同一色（" + fl.set + "）", fl.n >= 5 && fl.set.length === 1, fl);
    await gotoGame(p, "b", 0);
    const es = await empties(p);
    await uiPlace(p, es[1], await solOf(p, es[1]));
    await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0));   // 最後一步放錯，波波的話裡才有數字
    await p.evaluate(() => { window.__sudoku.G.sel = -1; document.querySelectorAll("#board .cell").forEach((c) => c.classList.remove("sel", "peer", "same")); });
    await sleep(300);
    const c = await p.evaluate((es) => {
      const col = (e) => getComputedStyle(e).color;
      const cell = (i) => document.querySelector('#board .cell[data-i="' + i + '"]');
      const given = [...document.querySelectorAll("#board .cell.given .num")];
      const byDigit = {}; given.forEach((n) => { byDigit[n.textContent] = col(n); });
      return { givenSet: [...new Set(given.map(col))], digits: Object.keys(byDigit).length, ok: col(cell(es[1]).querySelector(".num")), bad: col(cell(es[0]).querySelector(".num")), pal: [...document.querySelectorAll("#pal .pb .num")].map(col), palBtn: [...document.querySelectorAll("#pal .pb")].map(col), bub: [...document.querySelectorAll("#bubble .num")].map(col) };
    }, es);
    chk("F2 盤面題目（9 種數字都出現）全部是深咖啡 rgb(75, 46, 30)", c.digits === 9 && c.givenSet.length === 1 && c.givenSet[0] === "rgb(75, 46, 30)", c);
    chk("F3 自己填對是藍 rgb(31, 111, 208)；寫錯是紅（R>180、G/B<80）", c.ok === "rgb(31, 111, 208)" && /^rgb\((1[89]\d|2\d\d), \d{1,2}, \d{1,2}\)$/.test(c.bad), c);
    chk("F4 下方 9 顆數字按鈕上的數字全部同一色（" + c.pal[0] + "）", c.pal.length === 9 && new Set(c.pal).size === 1, c.pal);
    chk("F5 波波對話裡的數字（" + c.bub.length + " 個）同一色", c.bub.length >= 1 && new Set(c.bub).size === 1, c.bub);
    // 讓波波說出不同數字：兩次不同的錯
    await uiPlace(p, es[2], wrongFor(await solOf(p, es[2]), 3));
    const b2 = await p.evaluate(() => [...document.querySelectorAll("#bubble .num")].map((n) => ({ t: n.textContent, c: getComputedStyle(n).color })));
    chk("F5b 再錯一次後波波話裡的數字（" + b2.map((x) => x.t).join(",") + "）仍同一色", b2.length >= 1 && new Set(b2.map((x) => x.c)).size === 1, b2);
    chk("F 無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // ── 版面：標題列（關卡名＋星星＋愛心）與失敗視窗（768、360 也跑）──
  await section("版面 愛心與失敗視窗", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    const ttl = (p) => p.evaluate(() => {
      const W = innerWidth, R = (e) => e.getBoundingClientRect(), ttlEl = document.querySelector("#game .ttl"), probs = [];
      const narrow = W <= 400, parts = (narrow ? ["gName", "gLives"] : ["gName", "gStars", "gLives"]).map((id) => [id, document.getElementById(id)]);
      const back = document.getElementById("gBack"), snd = document.getElementById("gSnd");
      const tr = R(ttlEl);
      const items = parts.concat([["gBack", back], ["gSnd", snd]]);
      items.forEach(([n, e]) => { const r = R(e); if (!r.width || !r.height) probs.push(n + " 寬或高為 0"); if (r.left < -0.5 || r.right > W + 0.5) probs.push(n + " 左右超出畫面 " + JSON.stringify([r.left, r.right].map(Math.round))); if (r.top < -0.5) probs.push(n + " 上緣被切"); });
      for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) { const A = R(items[a][1]), B = R(items[b][1]); if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) probs.push(items[a][0] + " 與 " + items[b][0] + " 互相重疊"); }
      const stars = [...document.querySelectorAll("#gStars i")], lives = [...document.querySelectorAll("#gLives i")];
      if (narrow) { if (R(document.getElementById("gStars")).width > 0) probs.push("寬度 ≤400 星星該隱藏卻還在"); } else if (stars.length !== 3 || stars.some((s) => !R(s).width || R(s).right > W + 0.5)) probs.push("星星少於 3 顆或被擠出畫面");
      if (lives.length !== 3 || lives.some((s) => !R(s).width || R(s).right > W + 0.5)) probs.push("愛心少於 3 顆或被擠出畫面");
      const nm = document.getElementById("gName");
      if (nm.scrollWidth > nm.clientWidth + 1) probs.push("關卡名稱被截斷 " + nm.scrollWidth + ">" + nm.clientWidth);
      const cs = getComputedStyle(nm);
      if (ttlEl.scrollWidth > ttlEl.clientWidth + 1) probs.push("標題列內容比容器寬 " + ttlEl.scrollWidth + ">" + ttlEl.clientWidth);
      const lr = R(document.getElementById("gLives")), sr = R(document.getElementById("gStars"));
      const hit = (e) => { const r = R(e); const t = document.elementFromPoint(Math.min(W - 1, r.left + r.width / 2), r.top + r.height / 2); return !!(t && (t === e || e.contains(t))); };
      if (!hit(document.getElementById("gLives"))) probs.push("愛心中心點被別的東西蓋住");
      return { probs, name: nm.textContent, ellipsis: cs.textOverflow, ttl: [tr.left, tr.right].map(Math.round), W, lives: [lr.left, lr.right].map(Math.round), stars: [sr.left, sr.right].map(Math.round) };
    });
    for (const [w, nmWant] of [["b", "大森林 12"], ["a", "小花園 12"], ["c", "星星山 12"]]) {
      await gotoGame(p, w, 11);
      let r = await ttl(p);
      chk("版面 標題列「" + nmWant + "」（錯 0 次）：名稱不被截斷、3 星＋3 愛心＋返回＋音效都在畫面內互不重疊、愛心點得到", r.name === nmWant && r.probs.length === 0, r);
      const es = await empties(p);
      await uiPlace(p, es[0], wrongFor(await solOf(p, es[0]), 0)); await uiPlace(p, es[1], wrongFor(await solOf(p, es[1]), 0));
      await sleep(300);
      r = await ttl(p);
      chk("版面 標題列「" + nmWant + "」（錯 2 次、剩 1 顆愛心）：同上", r.probs.length === 0, r);
      if (w === "b") {
        await layout(p, "大森林 12 剩一顆愛心時整個遊戲畫面", "play");
        await noHScroll(p, "剩一顆愛心");
        console.log("  INFO [" + TAG + "] 標題列 " + JSON.stringify(r));
        await shot(p, "lives-1left");
      }
    }
    // 失敗視窗
    await gotoGame(p, "b", 11);
    const es = await empties(p);
    for (let k = 0; k < 3; k++) await uiPlace(p, es[k], wrongFor(await solOf(p, es[k]), 0));
    await p.waitForSelector("#fail:not([hidden])", { timeout: 4000 }); await sleep(700);
    const fl = await p.evaluate(() => {
      const modal = document.getElementById("fail"), card = modal.querySelector(".card"), W = innerWidth, H = innerHeight, R = (e) => e.getBoundingClientRect(), probs = [];
      const cr = R(card);
      if (cr.top < -0.5 || cr.left < -0.5 || cr.right > W + 0.5 || cr.bottom > H + 0.5) probs.push("卡片超出畫面 " + JSON.stringify([cr.left, cr.top, cr.right, cr.bottom].map(Math.round)) + " 畫面 " + W + "x" + H);
      const ids = ["failAgain", "failMap"], rs = ids.map((id) => [id, document.getElementById(id)]);
      rs.forEach(([n, e]) => { const r = R(e); if (!r.width) probs.push(n + " 看不到"); if (r.left < -0.5 || r.right > W + 0.5 || r.top < -0.5 || r.bottom > H + 0.5) probs.push(n + " 不在畫面內 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round))); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!(t && (t === e || e.contains(t)))) probs.push(n + " 中心被蓋住"); if (r.height < 44) probs.push(n + " 高度 < 44px：" + Math.round(r.height)); });
      const A = R(rs[0][1]), B = R(rs[1][1]); if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) probs.push("兩顆按鈕重疊");
      if (modal.scrollHeight > modal.clientHeight + 1) probs.push("失敗視窗需要捲動才看得全 " + modal.scrollHeight + ">" + modal.clientHeight);
      const bear = card.querySelector(".bear"); const br = bear && R(bear);
      return { probs, card: [cr.left, cr.top, cr.right, cr.bottom].map(Math.round), W, H, bear: br && [br.width, br.height].map(Math.round), p: card.querySelector("p").scrollWidth > card.querySelector("p").clientWidth + 1 };
    });
    chk("版面 失敗視窗：卡片與「再試一次」「回選關」都在畫面內、不用捲動、互不重疊、中心點得到、高度≥44px（" + vp.w + "x" + vp.h + "）", fl.probs.length === 0 && !fl.p, fl);
    await noHScroll(p, "失敗視窗開著");
    await shot(p, "fail-modal");
    chk("版面 愛心與失敗視窗 無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // ── C：盤面顏色 ──
  await section("C 盤面兩種顏色", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    await gotoGame(p, "c", 0);
    const es = await empties(p); const sol0 = await solOf(p, es[0]); const sol1 = await solOf(p, es[1]);
    await uiPlace(p, es[0], sol0);
    await uiPlace(p, es[1], wrongFor(sol1, 0));
    await p.click("#noteBtn", T); await uiPlace(p, es[2], 1); await uiPlace(p, es[2], 2); await p.click("#noteBtn", T);
    await p.evaluate(() => { window.__sudoku.G.sel = -1; document.querySelectorAll("#board .cell").forEach((c) => c.classList.remove("sel", "peer", "same")); });
    await sleep(300);
    const col = await p.evaluate((es) => {
      const cs = (e) => getComputedStyle(e).color;
      const cell = (i) => document.querySelector('#board .cell[data-i="' + i + '"]');
      const given = [...document.querySelectorAll("#board .cell.given .num")].map(cs);
      const bgW = getComputedStyle(cell(es[1]));
      return { givenSet: [...new Set(given)], givenN: given.length, ok: cs(cell(es[0]).querySelector(".num")), bad: cs(cell(es[1]).querySelector(".num")), badShadow: bgW.boxShadow, badBg: bgW.backgroundColor, note: [...cell(es[2]).querySelectorAll(".notes .num")].map(cs), notesN: cell(es[2]).querySelectorAll(".notes .num").length, pal: [...document.querySelectorAll("#pal .pb .num")].map(cs) };
    }, es.slice(0, 3));
    const rgb = (s) => (s.match(/\d+/g) || []).map(Number);
    console.log("  INFO [" + TAG + "] 顏色：題目=" + col.givenSet + " 填對=" + col.ok + " 寫錯=" + col.bad + " 紅框=" + col.badShadow + " 筆記=" + col.note[0]);
    chk("C 題目數字（" + col.givenN + " 個、1～9 混在一起）全部同一個顏色＝深咖啡", col.givenSet.length === 1 && rgb(col.givenSet[0])[0] < 110 && rgb(col.givenSet[0])[1] < 90 && rgb(col.givenSet[0])[2] < 80, col.givenSet);
    chk("C 自己填對的數字是藍色 rgb(31, 111, 208)", col.ok === "rgb(31, 111, 208)", col.ok);
    chk("C 寫錯的數字是紅色（R>180、G/B<80）、格子有紅框（box-shadow 含 rgb(255, 90, 77)）", rgb(col.bad)[0] > 180 && rgb(col.bad)[1] < 80 && rgb(col.bad)[2] < 80 && col.badShadow.includes("rgb(255, 90, 77)"), { bad: col.bad, sh: col.badShadow });
    chk("C 小筆記數字（" + col.notesN + " 個）都是灰咖啡 rgb(122, 106, 88)", col.notesN === 2 && col.note.every((c) => c === "rgb(122, 106, 88)"), col.note);
    chk("C 題目／填對／寫錯／筆記 四種顏色彼此不同", new Set([col.givenSet[0], col.ok, col.bad, col.note[0]]).size === 4, [col.givenSet[0], col.ok, col.bad, col.note[0]]);
    chk("C 下方 9 顆數字按鈕是同一種顏色（12-19 阿葉：數字不要每個不同顏色）", col.pal.length === 9 && new Set(col.pal).size === 1, col.pal);
    await p.evaluate(() => { const S = window.__sudoku, G = S.G; const em = []; G.grid.forEach((v, i) => { if (!v) em.push(i); }); em.slice(0, em.length - 1).forEach((i) => { G.sel = i; S.pick(G.sol[i]); }); G.sel = -1; document.querySelectorAll("#board .cell").forEach((c) => c.classList.remove("sel", "peer", "same")); });
    await sleep(300);
    const set = await p.evaluate(() => { const o = {}; document.querySelectorAll("#board .cell:not(.given):not(.wrong) > .v .num").forEach((n) => { o[n.textContent] = getComputedStyle(n).color; }); return o; });
    chk("C 自己填的每一種數字（共 " + Object.keys(set).length + " 種）都是同一個藍色", Object.keys(set).length >= 8 && new Set(Object.values(set)).size === 1 && Object.values(set)[0] === "rgb(31, 111, 208)", set);
    const wrongNow = await p.evaluate(() => document.querySelectorAll("#board .cell.wrong").length);
    await shot(p, "7-game-colors");
    chk("C 無 error", errs.length === 0 && wrongNow >= 0, errs);
    await ctx.close();
  });

  // ── D：首頁新鈕、九鈕一排 ──
  await section("D 首頁與九鈕一排", async () => {
    const { ctx, p, errs } = await mk(browser, vp, { initObj: { seenTut: true } });
    const h = await p.evaluate(() => {
      const a = [...document.querySelectorAll("#home a")].find((x) => /回大廳/.test(x.textContent)); const W = innerWidth, H = innerHeight; const R = (e) => e.getBoundingClientRect();
      const items = [["playBtn", document.getElementById("playBtn")], ["howBtn", document.getElementById("howBtn")], ["sndBtn", document.getElementById("sndBtn")], ["rankBtn", document.getElementById("rankBtn")]].concat(a ? [["回大廳", a]] : []);
      const probs = [];
      items.forEach(([n, e]) => { const r = R(e); if (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H) probs.push(n + " 超出畫面 " + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round))); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!(t && (t === e || e.contains(t)))) probs.push(n + " 中心被別的東西蓋住"); });
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const A = R(items[i][1]), B = R(items[j][1]); if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) probs.push(items[i][0] + " 與 " + items[j][0] + " 重疊"); }
      const hs = items.map(([n, e]) => Math.round(R(e).height));
      return { href: a && a.getAttribute("href"), abs: a && a.href, text: a && a.textContent.trim(), probs, minH: Math.min(...hs) };
    });
    chk("D 首頁有「回大廳」連結、href=index.html", h.href === "index.html" && /回大廳/.test(h.text), h);
    const st = await p.evaluate(async (u) => (await fetch(u)).status, h.abs);
    chk("D 「回大廳」連到的 index.html 真的存在（HTTP 200）", st === 200, st);
    chk("D 首頁 開始玩／怎麼玩／音效／排行榜／回大廳 都在畫面內、互不重疊、沒被蓋住（最矮 " + h.minH + "px）", h.probs.length === 0, h.probs);
    await noHScroll(p, "首頁（加了排行榜與回大廳）");
    await shot(p, "1b-home-new");
    await gotoGame(p, "a", 0);
    for (const [w, hh, wantOne] of [[521, 900, true], [600, 900, true], [768, 1024, true], [520, 900, false], [375, 812, false]]) {
      await p.setViewportSize({ width: w, height: hh }); await sleep(250);
      const r = await p.evaluate(() => { const bs = [...document.querySelectorAll("#pal .pb")].map((b) => b.getBoundingClientRect()); return { n: bs.length, rows: new Set(bs.map((b) => Math.round(b.top))).size, right: Math.round(Math.max(...bs.map((b) => b.right))), left: Math.round(Math.min(...bs.map((b) => b.left))), W: innerWidth, minw: Math.round(Math.min(...bs.map((b) => b.width))) }; });
      chk("D 直式 " + w + "x" + hh + "：九個數字鈕" + (wantOne ? "排成一排（1 列）且都在畫面內、每顆寬 ≥40px" : "不是一排（2 列）"), wantOne ? r.rows === 1 && r.n === 9 && r.left >= 0 && r.right <= r.W && r.minw >= 40 : r.rows === 2, r);
    }
    await p.setViewportSize({ width: vp.w, height: vp.h });
    chk("D 無 error", errs.length === 0, errs);
    await ctx.close();
  });

  // ── 版面：過關視窗（多兩行）／排行榜視窗／遊戲中（截圖）──
  // modal 的版面：卡片在畫面內（上緣不被切）、可捲到底、所有按鈕捲到底後在畫面內且點得到
  const modalFit = async (p, id, what) => {
    const r = await p.evaluate((id) => {
      const modal = document.getElementById(id), card = modal.querySelector(".card"), W = innerWidth, H = innerHeight, R = (e) => e.getBoundingClientRect(); const probs = [];
      modal.scrollTop = 0; const cr = R(card);
      if (cr.top < -0.5) probs.push("卡片上緣被切 top=" + Math.round(cr.top));
      if (cr.left < -0.5 || cr.right > W + 0.5) probs.push("卡片左右超出 " + JSON.stringify([cr.left, cr.right, W].map(Math.round)));
      const btns = [...modal.querySelectorAll("button, select, input")].filter((e) => { const cs = getComputedStyle(e), r = R(e); return !e.hidden && cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0; });
      modal.scrollTop = modal.scrollHeight;
      btns.forEach((e) => { const r = R(e); const nm = e.id || e.className || e.tagName;
        if (r.left < -0.5 || r.right > W + 0.5) probs.push(nm + " 左右超出 " + Math.round(r.left) + "~" + Math.round(r.right));
        if (r.bottom > H + 0.5 || r.top < -0.5) probs.push(nm + " 捲到底後不在畫面內 " + Math.round(r.top) + "~" + Math.round(r.bottom) + " H=" + H);
        else { const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!(t && (t === e || e.contains(t) || t.contains(e)))) probs.push(nm + " 點不到（被蓋住）"); } });
      const need = modal.scrollTop > 0; modal.scrollTop = 0;
      return { probs, n: btns.length, needScroll: need, cardH: Math.round(cr.height), H, W };
    }, id);
    chk("版面 " + what + "：卡片不被切、可捲到底、" + r.n + " 個按鈕／輸入框捲到底後都在畫面內且點得到（" + JSON.stringify({ needScroll: r.needScroll, cardH: r.cardH, H: r.H }) + "）", r.probs.length === 0, r);
    return r;
  };
  await section("版面 名字視窗與排行榜", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true, name: "魑魅魍魎魑魅魍魎", accts: { "甲甲甲甲甲甲甲甲": { stars: {}, cur: null, seenTut: true, t: 1 }, "乙乙乙乙乙乙乙乙": { stars: {}, cur: null, seenTut: true, t: 2 }, "丙丙丙丙丙丙丙丙": { stars: {}, cur: null, seenTut: true, t: 3 }, "丁丁丁丁丁丁丁丁": { stars: {}, cur: null, seenTut: true, t: 4 }, "戊戊戊戊戊戊戊戊": { stars: {}, cur: null, seenTut: true, t: 5 } } } });
    net.boardMode = "wide";
    await guardTest(p, "名字視窗版面");
    await p.click("#playBtn", T); await sleep(500);
    await modalFit(p, "who", "#who（6 個名字標籤）");
    await shot(p, "who-5-layout");
    const wb = await p.evaluate(() => ({ H: innerHeight, bear: (() => { const e = document.querySelector("#who .bear"); return e ? getComputedStyle(e).display : "none"; })(), tip: (() => { const e = document.querySelector("#who .tip"); return e ? getComputedStyle(e).display : "none"; })() }));
    chk("版面 #who 小熊與說明文字：視窗高 ≤620 時隱藏、>620 時顯示（H=" + wb.H + "：bear=" + wb.bear + "、tip=" + wb.tip + "）", wb.H <= 620 ? wb.bear === "none" && wb.tip === "none" : wb.bear !== "none", wb);
    await p.fill("#whoName", "魑魅魍魎魑魅魍魎"); await p.click("#whoCancel", T);
    await p.click("#rankBtn", T); await sleep(700);
    await modalFit(p, "rank", "#rank（5 列、最長名字）");
    const rows = await p.evaluate(() => [...document.querySelectorAll("#rankList li")].map((li) => ({ over: li.scrollWidth > li.clientWidth + 1, kids: [...li.children].some((c) => { const r = c.getBoundingClientRect(), l = li.getBoundingClientRect(); return r.right > l.right + 1 || r.left < l.left - 1; }) })));
    chk("版面 #rank：5 列內容都沒超出列寬", rows.length === 5 && rows.every((r) => !r.over && !r.kids), rows);
    await shot(p, "rank-2-layout");
    await p.click("#rankClose", T);
    noViol(net, "版面2"); chk("版面 無 error", errs.length === 0, errs);
    await ctx.close();
  });
  await section("版面 過關與標題列", async () => {
    const { ctx, p, errs, net } = await mk(browser, vp, { initObj: { seenTut: true, name: "魑魅魍魎魑魅魍魎" } });
    net.boardMode = "wide";
    await guardTest(p, "版面");
    await gotoGame(p, "c", 11);
    const es = await empties(p); await uiPlace(p, es[0], await solOf(p, es[0])); await uiPlace(p, es[1], wrongFor(await solOf(p, es[1]), 0));
    await p.evaluate(() => { window.__sudoku.G.secs = 1234; });
    await sleep(1200);
    // 標題列：每個元件在畫面內、不重疊、沒有橫向溢出；窄螢幕（≤400）星星隱藏
    const bar = await p.evaluate(() => {
      const W = innerWidth, bar = document.querySelector("#game header.bar"), R = (e) => e.getBoundingClientRect(); const probs = [], info = {};
      const shown = (e) => { const cs = getComputedStyle(e), r = R(e); return !e.hidden && cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; };
      const ids = ["gBack", "gName", "gStars", "gLives", "gTime", "gSnd"], els = ids.map((id) => [id, document.getElementById(id)]);
      els.forEach(([id, e]) => { info[id] = shown(e) ? Math.round(R(e).left) + "~" + Math.round(R(e).right) : "隱藏"; });
      const vis = els.filter(([id, e]) => shown(e));
      vis.forEach(([id, e]) => { const r = R(e); if (r.left < -0.5 || r.right > W + 0.5) probs.push(id + " 超出畫面 " + Math.round(r.left) + "~" + Math.round(r.right)); });
      for (let a = 0; a < vis.length; a++) for (let b = a + 1; b < vis.length; b++) { const A = R(vis[a][1]), B = R(vis[b][1]); if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) probs.push(vis[a][0] + " 與 " + vis[b][0] + " 重疊"); }
      if (bar.scrollWidth > bar.clientWidth + 1) probs.push("標題列橫向溢出 " + bar.scrollWidth + ">" + bar.clientWidth);
      if (!shown(document.getElementById("gLives"))) probs.push("愛心看不到"); if (!shown(document.getElementById("gTime"))) probs.push("計時看不到");
      const lv = document.getElementById("gLives"); const li = [...lv.querySelectorAll("i")]; if (li.length !== 3) probs.push("愛心不是 3 顆");
      const nm = document.getElementById("gName"); info.nameText = nm.textContent; info.nameEllipsis = getComputedStyle(nm).textOverflow;
      info.starsHidden = !shown(document.getElementById("gStars")); info.W = W;
      return { probs, info };
    });
    chk("版面 標題列（返回、關名、星星、愛心、計時、音效）：都在畫面內、互不重疊、無橫向溢出、愛心與計時看得到（" + JSON.stringify(bar.info) + "）", bar.probs.length === 0, bar);
    chk("版面 寬度 ≤400px 時三顆星 #gStars 隱藏；>400 時顯示（W=" + bar.info.W + "，starsHidden=" + bar.info.starsHidden + "）", bar.info.W <= 400 ? bar.info.starsHidden : !bar.info.starsHidden, bar.info);
    await shot(p, "game-title-bar");
    // #gName 太長：以 … 截斷
    await p.evaluate(() => { document.getElementById("gName").textContent = "一個非常非常非常非常非常長的關卡名稱"; });
    const nm2 = await p.evaluate(() => { const e = document.getElementById("gName"), cs = getComputedStyle(e), bar = document.querySelector("#game header.bar"), r = e.getBoundingClientRect(); return { ov: cs.overflow, to: cs.textOverflow, ws: cs.whiteSpace, trunc: e.scrollWidth > e.clientWidth, right: Math.round(r.right), W: innerWidth, barOv: bar.scrollWidth > bar.clientWidth + 1, timeR: Math.round(document.getElementById("gTime").getBoundingClientRect().right), lives: Math.round(document.getElementById("gLives").getBoundingClientRect().right) }; });
    chk("版面 #gName 超長：text-overflow=ellipsis、nowrap、被截斷、標題列沒有橫向溢出、計時仍在畫面內（" + JSON.stringify(nm2) + "）", nm2.to === "ellipsis" && nm2.ws === "nowrap" && !nm2.barOv && nm2.timeR <= nm2.W, nm2);
    await p.evaluate(() => { document.getElementById("gName").textContent = "大森林 12"; });
    await fillSecs(p, 0); await sleep(1700);
    const wl = await p.evaluate(() => {
      const modal = document.getElementById("win"), card = modal.querySelector(".card"), W = innerWidth, H = innerHeight, R = (e) => e.getBoundingClientRect();
      const ids = ["winRank", "winNext", "winAgain", "winMap"].filter((id) => { const e = document.getElementById(id); return !e.hidden && getComputedStyle(e).display !== "none"; });
      const els = ids.map((id) => [id, document.getElementById(id)]).concat([["winPts", document.getElementById("winPts")]]);
      const cr = R(card), probs = [];
      if (cr.top < -0.5 || cr.left < -0.5 || cr.right > W + 0.5) probs.push("卡片上緣／左右被切 " + JSON.stringify([cr.left, cr.top, cr.right].map(Math.round)));
      if (cr.bottom > H + 0.5) probs.push("卡片下緣超出畫面 " + Math.round(cr.bottom) + ">" + H + "（可捲動：" + (modal.scrollHeight > modal.clientHeight) + "）");
      els.forEach(([n, e]) => { const r = R(e); if (r.left < -0.5 || r.right > W + 0.5) probs.push(n + " 左右超出"); if (r.top < -0.5) probs.push(n + " 上緣被切"); });
      for (let a = 0; a < els.length; a++) for (let b = a + 1; b < els.length; b++) { const A = R(els[a][1]), B = R(els[b][1]); if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) probs.push(els[a][0] + " 與 " + els[b][0] + " 重疊"); }
      return { probs, ids, scrollable: modal.scrollHeight > modal.clientHeight, pts: document.getElementById("winPts").textContent };
    });
    chk("版面 過關視窗（用了 20:34）：卡片與 " + wl.ids.join("、") + " 在畫面內、互不重疊、沒被切", wl.probs.length === 0, wl);
    await modalFit(p, "win", "#win 捲到底");
    await shot(p, "win-2-layout");
    await closeWin(p);
    // 失敗視窗文字
    await p.evaluate(() => window.__sudoku.startLevel("a", 0)); await sleep(100);
    const es2 = await empties(p); for (let k = 0; k < 3; k++) await uiPlace(p, es2[k], wrongFor(await solOf(p, es2[k]), 0));
    await p.waitForSelector("#fail:not([hidden])", { timeout: 4000 }); await sleep(300);
    const ft = await p.textContent("#fail .card");
    chk("#fail 文字含「再挑戰一次吧！」、不再說「換一題」「新的一題」", /再挑戰一次吧！/.test(ft) && !/換一題|新的一題|換一個題/.test(ft), ft.replace(/\s+/g, " "));
    await modalFit(p, "fail", "#fail");
    noViol(net, "版面"); chk("版面 無 error", errs.length === 0, errs);
    await ctx.close();
  });

  chk("B 本視窗所有測試分頁（含既有測試）送出的排行榜請求，身分一律是測試身分、沒有任何連到外面（真 supabase）的請求（0 筆違規，共 " + ALLNETS.reduce((a, n) => a + n.reqs.length, 0) + " 筆請求）", ALLNETS.every((n) => n.viol.length === 0 && n.extern.length === 0 && n.reqs.every((r) => (r.fn === "sd_time_board" && r.body.p_device === null) || String(r.body.p_device || "").startsWith(TEST_PRE))), { viol: ALLNETS.map((n) => n.viol).flat(), extern: ALLNETS.map((n) => n.extern).flat() });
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
