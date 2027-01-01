// 姿勢模仿秀畫面測試：獨立 headless Chromium（不碰共用瀏覽器、靜音、假鏡頭）
// 先開本機伺服器（8765），用法：node tools/pose-test/ui.js [輸出資料夾]；PP_URL 可指到線上
// 測試照片從 VIDEO/kpop_dance.mp4 抽格（AI 舞者，不是真人）：10 秒＝T 字、28 秒＝叉腰、2 秒＝手放低站著
const path = require("path"), fs = require("fs"), cp = require("child_process");
const G = cp.execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
function findShell() {
  const base = path.join(process.env.LOCALAPPDATA, "ms-playwright");
  const d = fs.readdirSync(base).filter((n) => n.startsWith("chromium_headless_shell-")).sort().pop();
  return path.join(base, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
}
const ROOT = path.resolve(__dirname, "../..");
const URL = process.env.PP_URL || "http://127.0.0.1:8765/pose-photo.html";
const OUT = process.argv[2] || path.join(process.env.TEMP, "pp-shots");
fs.mkdirSync(OUT, { recursive: true });
const results = []; let bad = 0;
const check = (name, ok, info = "") => { if (!ok) bad++; results.push((ok ? "✅ " : "❌ ") + name + (info ? "  " + info : "")); };

// 準備測試照片與假鏡頭影片（假鏡頭是橫的，人放中間縮小，直式螢幕裁切後手才不會被切掉）
const PH = path.join(OUT, "_photos"); fs.mkdirSync(PH, { recursive: true });
const video = path.join(ROOT, "VIDEO", "kpop_dance.mp4");
const photo = (t) => { const f = path.join(PH, `k${t}.jpg`); if (!fs.existsSync(f)) cp.execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", video, "-frames:v", "1", "-q:v", "3", f]); return f; };
const T_POSE = photo(10), HIPS = photo(28), LOW = photo(2);
const BLANK = path.join(PH, "blank.jpg");
if (!fs.existsSync(BLANK)) cp.execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x406080:s=720x1280", "-frames:v", "1", BLANK]);
const BROKEN = path.join(PH, "broken.jpg"); fs.writeFileSync(BROKEN, "this is not a picture, just some text padding ".repeat(40));
const CAM = path.join(PH, "cam.mjpeg");
if (!fs.existsSync(CAM)) cp.execFileSync("ffmpeg", ["-v", "error", "-y", "-loop", "1", "-i", T_POSE, "-t", "2", "-r", "10", "-vf", "scale=-2:720,pad=1280:720:(ow-iw)/2:0:0x203050", "-c:v", "mjpeg", "-q:v", "3", CAM]);
for (const f of [T_POSE, HIPS, LOW, BLANK, CAM]) if (!fs.existsSync(f) || fs.statSync(f).size < 1000) { console.error("測試素材沒產生：" + f); process.exit(2); }

const VIEWS = { phone: [390, 844], small: [360, 640], tablet: [820, 1180], phoneLand: [844, 390] };

(async () => {
  const launch = (extra) => chromium.launch({ headless: true, executablePath: findShell(), args: ["--mute-audio", ...extra] });
  const browser = await launch(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=" + CAM]);
  const errs = [];
  const open = async (br, vn, q = "") => {
    const [w, h] = VIEWS[vn];
    const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, permissions: ["camera"] });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(vn + " PAGEERR " + e.message));
    p.on("console", (m) => { if (m.type() === "error") errs.push(vn + " CONSOLE " + m.text().slice(0, 200)); });
    await p.goto(URL + q); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(400);
    return { ctx, p, w, h };
  };
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + ".png") });
  const state = (p) => p.evaluate(() => __pp.state);
  const txt = (p, id) => p.evaluate((i) => document.getElementById(i).textContent, id);
  const shown = (p, id) => p.evaluate((i) => { const e = document.getElementById(i); return !!e.offsetParent && getComputedStyle(e).visibility !== "hidden"; }, id);
  // 從相簿選一張 → 等到有結果
  const upload = async (p, file, input = "#fAlbum") => {
    if ((await state(p)) !== "sCam") await p.evaluate(() => __pp.show("sCam"));
    await p.evaluate(() => __pp.reset()); await p.waitForTimeout(150);
    await p.setInputFiles(input, file);
    await p.waitForFunction(() => __pp.result, null, { timeout: 90000 });
    return p.evaluate(() => { const r = __pp.result; return { ok: r.ok, score: r.score, stars: r.stars, reason: r.reason, hint: r.hint }; });
  };
  const insideView = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== "hidden").every((e) => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.width >= 40 && r.height >= 40; }), sel);
  const painted = (p, id) => p.evaluate((i) => { const c = document.getElementById(i); if (!c.width || c.clientHeight < 60) return false; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4 * 97) if (d[k] > 0) n++; return n > 50; }, id);

  // ===== 手機直式：自由玩完整流程 =====
  {
    const { ctx, p } = await open(browser, "phone");
    await p.waitForTimeout(900); await shot(p, "phone-01-home");
    check("首頁顯示、人形有畫出來", (await state(p)) === "sHome" && (await painted(p, "cvHome")));
    check("首頁三顆玩法按鈕都在畫面內", await insideView(p, "#sHome button"));
    await p.tap("#bFree"); await p.waitForTimeout(300);
    const first = await p.evaluate(() => ({ s: __pp.state, lv: __pp.core.poseById(__pp.pose).lv, name: document.getElementById("pName").textContent }));
    check("自由玩 → 看姿勢，第一個是簡單的", first.s === "sPose" && first.lv === 1 && first.name.length > 0, JSON.stringify(first));
    const before = await p.evaluate(() => __pp.pose); await p.tap("#bNextPose"); await p.waitForTimeout(150);
    check("換一個姿勢會換", (await p.evaluate(() => __pp.pose)) !== before);
    await p.tap("#bPick"); await p.waitForTimeout(250); await shot(p, "phone-02-pick");
    check("選姿勢列出全部", (await p.$$eval("#grid .cell", (a) => a.length)) === (await p.evaluate(() => __pp.core.POSES.length)));
    await p.evaluate(() => [...document.querySelectorAll("#grid .cell")].find((c) => c.textContent.includes("T 字站")).click()); await p.waitForTimeout(600);
    check("點 T 字站 → 回到看姿勢", (await state(p)) === "sPose" && (await p.evaluate(() => __pp.pose)) === "tpose" && (await painted(p, "cvPose")));
    await shot(p, "phone-03-pose");

    // 真的走鏡頭：假鏡頭畫面是 T 字的人
    await p.tap("#bCam");
    await p.waitForFunction(() => document.getElementById("vid").videoWidth > 0, null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(500); await shot(p, "phone-04-camera");
    check("鏡頭打開、沒有錯誤畫面", await p.evaluate(() => document.getElementById("vid").videoWidth > 0 && !document.getElementById("camErr").classList.contains("on")));
    check("拍照頁有對位紙板和角落小範本", (await painted(p, "cvGhost")) && (await painted(p, "cvCoach")));
    check("後鏡頭預設倒數 3 秒", (await txt(p, "tLab")) === "3 秒");

    // 里維 #3：倒數到一半換鏡頭，快門不能卡死
    await p.tap("#bShot"); await p.waitForTimeout(700);
    check("倒數中顯示數字", await p.evaluate(() => document.getElementById("cnt").classList.contains("on")));
    await p.tap("#bFlip"); await p.waitForTimeout(1600);
    check("倒數中換鏡頭 → 倒數收掉、沒有跳去分數頁", (await state(p)) === "sCam" && !(await p.evaluate(() => document.getElementById("cnt").classList.contains("on"))));
    await p.tap("#bFlip"); await p.waitForTimeout(800);
    await p.tap("#bTimer"); await p.tap("#bTimer"); await p.tap("#bTimer");
    check("倒數鈕可切到不倒數", (await txt(p, "tLab")) === "不倒數", await txt(p, "tLab"));
    await p.tap("#bShot");
    await p.waitForFunction(() => __pp.state === "sScore" && __pp.result, null, { timeout: 90000 });
    let r = await p.evaluate(() => ({ ok: __pp.result.ok, score: __pp.result.score, stars: __pp.result.stars }));
    check("換鏡頭後快門仍可用；鏡頭拍 T 字的人 × T 字站 → 高分", r.ok && r.score >= 70, JSON.stringify(r));
    await p.waitForTimeout(3200); await shot(p, "phone-05-score-high");
    check("分數畫面顯示同一個分數與星星", await p.evaluate(() => parseInt(document.getElementById("scNum").textContent) === __pp.result.score && document.querySelectorAll("#scStars i.on").length === __pp.result.stars && document.getElementById("scTxt").textContent.length > 0));
    check("最高分有存起來", await p.evaluate(() => JSON.parse(localStorage.getItem("pp_best")).tpose === __pp.result.score));
    check("離開拍照頁後鏡頭有關掉", await p.evaluate(() => !document.getElementById("vid").srcObject));

    // 從相簿選：擺對高分、擺錯低分
    r = await upload(p, T_POSE); check("相簿 T 字的人 × T 字站 → 高分", r.ok && r.score >= 70, JSON.stringify(r));
    await p.evaluate(() => __pp.setPose("hips"));
    r = await upload(p, T_POSE); check("T 字的人 × 叉腰 → 低分，而且有說怎麼改", r.ok && r.score <= 35 && /手|腳|身體/.test(r.hint), JSON.stringify(r));
    await p.waitForTimeout(2200); await shot(p, "phone-06-score-low");
    check("低分時數字縮小不強調", await p.evaluate(() => document.getElementById("scNum").classList.contains("low")));
    r = await upload(p, HIPS); check("叉腰的人 × 叉腰 → 高分", r.ok && r.score >= 60, JSON.stringify(r));
    await p.evaluate(() => __pp.setPose("tpose"));
    r = await upload(p, HIPS); check("叉腰的人 × T 字站 → 低分", r.ok && r.score <= 35, JSON.stringify(r));
    await p.evaluate(() => __pp.setPose("handsup"));
    r = await upload(p, LOW); check("手放低站著 × 萬歲 → 低分", r.ok && r.score <= 35, JSON.stringify(r));
    r = await upload(p, BLANK); check("沒有人的照片 → 不給分、請重拍、不能按下一個", !r.ok && (await txt(p, "scFailTxt")).includes("找不到人") && !(await shown(p, "bNext")), JSON.stringify(r));
    await shot(p, "phone-07-noperson");
    r = await upload(p, BROKEN); check("壞掉的檔案 → 說照片打不開", !r.ok && (await txt(p, "scFailTxt")).includes("打不開"), JSON.stringify(r));
    await p.tap("#bRetry"); await p.waitForTimeout(300); check("再拍一次 → 回拍照頁", (await state(p)) === "sCam");

    // 里維 #2：比對完馬上離開再換姿勢，分數不能記到別的姿勢
    await p.evaluate(() => { localStorage.removeItem("pp_best"); for (const k in __pp.best) delete __pp.best[k]; __pp.setPose("tpose"); });
    r = await upload(p, T_POSE);
    await p.evaluate(() => { __pp.show("sPose"); __pp.setPose("hips"); }); await p.waitForTimeout(2500);
    const bestNow = await p.evaluate(() => JSON.stringify(__pp.best));
    check("動畫中離開換姿勢 → 分數只記在原本的姿勢", JSON.parse(bestNow).tpose === r.score && JSON.parse(bestNow).hips == null, bestNow);
    await p.evaluate(() => __pp.setPose("tpose")); r = await upload(p, T_POSE);
    await p.tap("#bNext"); await p.waitForTimeout(300);
    check("下一個 → 換新姿勢", (await state(p)) === "sPose" && (await p.evaluate(() => __pp.pose)) !== "tpose");
    await ctx.close();
  }

  // ===== 闖關：5 關、每關最多拍 2 次、最後有成績 =====
  {
    const { ctx, p } = await open(browser, "phone");
    await p.tap("#bStage"); await p.waitForTimeout(300);
    const g0 = await p.evaluate(() => ({ s: __pp.state, list: __pp.game.list, lv: __pp.game.list.map((id) => __pp.core.poseById(id).lv) }));
    check("闖關：抽 5 個不重複、由易到難", g0.s === "sPose" && new Set(g0.list).size === 5 && g0.lv.join("") === "11223", JSON.stringify(g0));
    check("闖關：顯示第幾關、不能換姿勢", (await txt(p, "pBest")).includes("第 1／5 關") && !(await shown(p, "bNextPose")) && !(await shown(p, "bPick")));
    await shot(p, "stage-01-pose");
    let r = await upload(p, T_POSE); await p.waitForTimeout(300);
    check("闖關：拍第 1 次後還能再拍", (await shown(p, "bRetry")) && (await txt(p, "bNext")) === "下一關");
    r = await upload(p, T_POSE); await p.waitForTimeout(300);
    check("闖關：拍第 2 次後只能下一關", !(await shown(p, "bRetry")) && (await shown(p, "bNext")));
    const exp = [r.score];
    for (let i = 1; i < 5; i++) {
      await p.tap("#bNext"); await p.waitForTimeout(250);
      check(`闖關：第 ${i + 1} 關的姿勢照順序`, (await p.evaluate(() => __pp.pose)) === g0.list[i] && (await txt(p, "pBest")).includes(`第 ${i + 1}／5 關`));
      r = await upload(p, T_POSE); exp.push(r.ok ? r.score : 0); await p.waitForTimeout(200);
    }
    check("闖關：最後一關按鈕寫看成績", (await txt(p, "bNext")) === "看成績");
    await p.tap("#bNext"); await p.waitForTimeout(500); await shot(p, "stage-02-end");
    const end = await p.evaluate(() => ({ s: __pp.state, scores: __pp.game.scores, res: __pp.game.result, big: document.getElementById("endBig").textContent, rows: document.querySelectorAll("#endList .erow").length, saved: localStorage.getItem("pp_stage") }));
    const stars = exp.reduce((n, s) => n + (s >= 85 ? 3 : s >= 65 ? 2 : s >= 40 ? 1 : 0), 0);
    check("闖關：成績頁的分數、星星跟每關結果一致", end.s === "sEnd" && JSON.stringify(end.scores) === JSON.stringify(exp) && end.res.stars === stars && end.big.includes(`${stars}／15`) && end.rows === 5 && +end.saved === stars, JSON.stringify(end));
    check("闖關：成績頁按鈕在畫面內", await insideView(p, "#sEnd button"));
    await p.tap("#bAgain"); await p.waitForTimeout(300);
    check("闖關：再玩一次 → 重新從第 1 關", (await state(p)) === "sPose" && (await txt(p, "pBest")).includes("第 1／5 關") && (await p.evaluate(() => __pp.game.scores.every((s) => s === 0))));
    { const rf = await upload(p, BLANK);
      check("闖關：還沒拍成功就失敗 → 可以跳過這關", !rf.ok && (await txt(p, "bNext")) === "跳過這關");
      await p.tap("#bNext"); await p.waitForTimeout(250);
      check("闖關：跳過 → 這關 0 分、進第 2 關", (await txt(p, "pBest")).includes("第 2／5 關") && (await p.evaluate(() => __pp.game.scores[0] === 0))); }
    await p.tap("#bPoseBack"); await p.waitForTimeout(200);
    check("闖關：中途按返回會先問要不要離開", await p.evaluate(() => document.getElementById("ovQuit").classList.contains("on")));
    await shot(p, "stage-03-quit");
    await p.tap("#bQuitYes"); await p.waitForTimeout(200); check("離開 → 回首頁", (await state(p)) === "sHome");
    await ctx.close();
  }

  // ===== 多人比分：3 人 3 回合 =====
  {
    const { ctx, p } = await open(browser, "phone");
    await p.tap("#bParty"); await p.waitForTimeout(300);
    await p.tap('.nbtn[data-n="3"]'); await p.waitForTimeout(150); await shot(p, "party-01-setup");
    check("多人：選 3 人", (await txt(p, "pList")).replace(/\s/g, "") === "🐶🐱🐰");
    await p.tap("#bPartyGo"); await p.waitForTimeout(300);
    const list = await p.evaluate(() => __pp.game.list);
    check("多人：第 1 回合輪到小狗", (await txt(p, "pBest")).includes("第 1／3 回合") && (await txt(p, "pBest")).includes("小狗") && (await txt(p, "bCam")).includes("小狗"));
    await shot(p, "party-02-pose");
    const files = [T_POSE, HIPS, LOW], tot = [0, 0, 0], st = [0, 0, 0]; let orderOk = true, labels = [];
    for (let round = 0; round < 3; round++) for (let turn = 0; turn < 3; turn++) {
      if ((await p.evaluate(() => __pp.pose)) !== list[round] || !(await txt(p, "pBest")).includes(["小狗", "小貓", "兔子"][turn])) orderOk = false;
      let r = await upload(p, files[turn]);
      if (!r.ok) { // 沒拍到全身之類：不算分，重拍一張一定偵測得到的
        check("多人：拍失敗不算分、可以重拍或跳過", (await shown(p, "bRetry")) && (await txt(p, "bNext")) === "跳過");
        r = await upload(p, T_POSE);
      }
      tot[turn] += r.score; st[turn] += r.stars; await p.waitForTimeout(150);
      labels.push(await txt(p, "bNext"));
      if (round === 0 && turn === 0) { await p.waitForTimeout(2500); await shot(p, "party-03-score"); check("多人：打完分不能自己重拍", !(await shown(p, "bRetry")) && !(await shown(p, "bScoreBack"))); }
      await p.tap("#bNext"); await p.waitForTimeout(250);
    }
    check("多人：每回合同一個姿勢、照順序輪流", orderOk);
    check("多人：按鈕文字照進度變", labels[0].includes("小貓") && labels[1].includes("兔子") && labels[2] === "下一回合" && labels[8] === "看排名", labels.join("|"));
    await p.waitForTimeout(400); await shot(p, "party-04-end");
    const end = await p.evaluate(() => ({ s: __pp.state, total: __pp.game.total, stars: __pp.game.stars, rank: __pp.game.result.rank.map((r) => r.i), rows: [...document.querySelectorAll("#endList .erow")].map((e) => e.textContent) }));
    const expRank = [0, 1, 2].sort((a, b) => st[b] - st[a] || tot[b] - tot[a]);
    check("多人：總分、星星跟每次結果一致", end.s === "sEnd" && JSON.stringify(end.total) === JSON.stringify(tot) && JSON.stringify(end.stars) === JSON.stringify(st), JSON.stringify(end.total) + " vs " + JSON.stringify(tot));
    check("多人：排名照星星、再照分數", JSON.stringify(end.rank) === JSON.stringify(expRank) && end.rows.length === 3, end.rows.join(" / "));
    await p.tap("#bEndHome"); await p.waitForTimeout(200); check("多人：回首頁", (await state(p)) === "sHome");
    // 里維複審 #1：倒數中又從相簿選照片，同一個人不能被記兩次分
    await p.tap("#bParty"); await p.waitForTimeout(200); await p.tap("#bPartyGo"); await p.waitForTimeout(200);
    await p.tap("#bCam"); await p.waitForFunction(() => document.getElementById("vid").videoWidth > 0, null, { timeout: 15000 }).catch(() => {});
    await p.evaluate(() => __pp.reset()); await p.tap("#bShot"); await p.waitForTimeout(500);
    await p.setInputFiles("#fAlbum", T_POSE);
    await p.waitForFunction(() => __pp.result, null, { timeout: 90000 }); await p.waitForTimeout(3800);
    const once = await p.evaluate(() => ({ total: __pp.game.total[0], score: __pp.result.score, cnt: document.getElementById("cnt").classList.contains("on"), s: __pp.state }));
    check("倒數中改選相簿 → 倒數取消、只記一次分", once.total === once.score && !once.cnt && once.s === "sScore", JSON.stringify(once));
    // 里維複審 #3：多人拍失敗可以跳過，這一次算 0 分、換下一位
    await p.tap("#bNext"); await p.waitForTimeout(250);
    const rf = await upload(p, BLANK);
    check("多人：拍失敗可以按跳過", !rf.ok && (await txt(p, "bNext")) === "跳過");
    await p.tap("#bNext"); await p.waitForTimeout(250);
    check("多人：跳過 → 0 分、換第 3 位（這局是 3 人）", await p.evaluate(() => __pp.game.n === 3 && __pp.game.total[1] === 0 && __pp.game.round === 0 && __pp.game.turn === 2 && __pp.state === "sPose"));
    await ctx.close();
  }

  // ===== 各種螢幕：按鈕都在畫面內、夠大 =====
  for (const vn of ["small", "tablet", "phoneLand"]) {
    const { ctx, p } = await open(browser, vn);
    await p.waitForTimeout(400); await shot(p, vn + "-home");
    check(vn + " 首頁：按鈕在畫面內", await insideView(p, "#sHome button"));
    await p.evaluate(() => __pp.setPose("tree")); await p.waitForTimeout(500); await shot(p, vn + "-pose");
    check(vn + " 看姿勢：按鈕在畫面內、人形有畫出來", (await insideView(p, "#sPose button")) && (await painted(p, "cvPose")));
    await p.evaluate(() => __pp.show("sCam")); await p.waitForTimeout(800); await shot(p, vn + "-camera");
    check(vn + " 拍照頁：按鈕在畫面內", await insideView(p, "#sCam .camTop button, #sCam .camBot button"));
    const r = await upload(p, T_POSE); await p.waitForTimeout(2600); await shot(p, vn + "-score");
    check(vn + " 分數頁：按鈕在畫面內、照片有顯示", (await insideView(p, "#sScore button")) && (await p.evaluate(() => document.getElementById("cvPhoto").clientHeight > 100)), "T 字的人 × 大樹＝" + r.score);
    await p.evaluate(() => __pp.show("sParty")); await p.waitForTimeout(200);
    check(vn + " 多人設定：按鈕在畫面內", await insideView(p, "#sParty button"));
    check(vn + " 沒有橫向捲動", await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await ctx.close();
  }
  await browser.close();

  // ===== 鏡頭打不開：有替代路線（直式、橫式都要按得到）=====
  {
    const b2 = await launch([]);
    for (const [vn, size] of [["直式", [390, 844]], ["橫式", [844, 390]]]) {
      const ctx = await b2.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true });
      const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push("nocam PAGEERR " + e.message));
      await p.goto(URL + "?pose=tpose"); await p.waitForTimeout(400);
      await p.tap("#bCam"); await p.waitForTimeout(1500); await shot(p, "nocam-" + (vn === "直式" ? "portrait" : "landscape"));
      check(`鏡頭打不開（${vn}）→ 顯示替代按鈕、快門收起來`, (await p.evaluate(() => document.getElementById("camErr").classList.contains("on"))) && !(await shown(p, "bShot")));
      const hit = await p.evaluate(() => ["bSysCam", "bAlbum2", "bCamBack"].map((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === e || e.contains(t); }));
      check(`鏡頭打不開（${vn}）→ 三顆按鈕都按得到、沒被蓋住`, hit.every(Boolean), hit.join(","));
      await p.evaluate(() => __pp.reset()); await p.setInputFiles("#fCam", T_POSE);
      await p.waitForFunction(() => __pp.result, null, { timeout: 90000 });
      check(`改用手機相機拍的照片一樣能打分（${vn}）`, await p.evaluate(() => __pp.result.ok && __pp.result.score >= 70));
      await ctx.close();
    }
    await b2.close();
  }

  check("沒有程式錯誤", errs.length === 0, errs.slice(0, 5).join(" | "));
  console.log(results.join("\n")); console.log(bad ? `\n有 ${bad} 項失敗` : `\n${results.length} 項全部通過`); console.log("截圖：" + OUT);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(results.join("\n")); console.error("測試中斷：", e); process.exit(2); });
