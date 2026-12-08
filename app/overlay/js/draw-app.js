// 畫畫樂園 App 版專用（只在 App 裡有，網頁版沒有；app/build-www.mjs 會把它掛進 index.html，比 draw.js 先跑）
// 1. 家長關卡：設定齒輪、存到相簿都要大人答對一題乘法才繼續（Apple 兒童類別規定：連出 App、分享、設定這類放在大人區）
// 2. 存到相簿：網頁版用分享選單／下載（WKWebView 不支援 <a download>）；App 裡改成答對題目後走原生分享選單
// 3. 關於／隱私權政策：設定裡多一顆 ℹ️，App 內就看得到（不連網）
// 4. 網頁才有的東西藏起來（「加入主畫面」提示）：寫在 css/draw-app.css
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  document.documentElement.classList.add("app");

  // ── 家長關卡 ──
  // 題目：兩位數 × 一位數，用國字寫（十二～二十九 × 三～九）：小小孩看不懂國字、大一點的小孩心算也要想很久；大人一下就會
  const DIGIT = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  const zh = n => n < 10 ? DIGIT[n] : (n < 20 ? "十" : DIGIT[Math.floor(n / 10)] + "十") + (n % 10 ? DIGIT[n % 10] : "");
  const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const TRIES = 3, LOCK_MS = 60000;   // 連錯 3 次 → 1 分鐘內不出新題（不讓小孩一直換題亂猜）
  let gateOpen = null;   // 正在顯示的關卡（一次只開一個）
  // 答錯次數跨關卡累計（答對才歸零），鎖定時間存起來：關掉題目重開、或把 App 滑掉重開，都躲不掉冷卻
  const LOCK_KEY = "drawAppGateLock";
  let fails = 0, lockUntil = 0;
  try { const v = +localStorage.getItem(LOCK_KEY) || 0; if (v > Date.now() && v < Date.now() + LOCK_MS * 2) lockUntil = v; } catch { /* 讀不到就當沒鎖 */ }

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // 冷卻中：只顯示「請等一下」，2.5 秒後自己關掉
  function locked() {
    const box = el("div", "app-gate"), card = el("div", "ag-card");
    const s = Math.ceil((lockUntil - Date.now()) / 1000);
    card.append(el("p", "ag-title", "請大人來回答"), el("p", "ag-q", `答錯太多次了，請 ${s} 秒後再試`));
    box.append(card); document.body.append(box);
    return new Promise(r => setTimeout(() => { box.classList.add("bye"); setTimeout(() => box.remove(), 180); r(false); }, 2500));
  }

  // 回傳 Promise<boolean>：答對 true；按 ✖ 或錯 3 次 false
  function gate(why) {
    if (gateOpen) return gateOpen.promise;
    if (Date.now() < lockUntil) { const promise = locked(); gateOpen = { promise }; promise.then(() => { gateOpen = null; }); return promise; }
    let done, a, b, typed = "";
    const promise = new Promise(r => { done = r; });
    const box = el("div", "app-gate"), card = el("div", "ag-card");
    const title = el("p", "ag-title", "請大人來回答"), sub = el("p", "ag-sub", why ? `（${why}）` : "");
    const q = el("p", "ag-q"), ans = el("p", "ag-ans"), pad = el("div", "ag-pad");
    const close = el("button", "ag-close", "✖"); close.setAttribute("aria-label", "關閉");
    function ask() { a = rand(12, 29); if (a === 20) a = 21; b = rand(3, 9); typed = ""; q.textContent = `${zh(a)} 乘以 ${zh(b)} 等於多少？`; show(); }
    function show() { ans.textContent = typed || "　"; ans.classList.toggle("empty", !typed); }
    function finish(ok) {
      if (!gateOpen) return;
      gateOpen = null; box.classList.add("bye");
      setTimeout(() => box.remove(), 180);
      done(ok);
    }
    function submit() {
      if (!typed) return;
      if (+typed === a * b) { fails = 0; finish(true); return; }
      fails++;
      card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
      if (fails >= TRIES) { fails = 0; lockUntil = Date.now() + LOCK_MS; try { localStorage.setItem(LOCK_KEY, String(lockUntil)); } catch { /* 存不了就只鎖這一次開啟 */ } setTimeout(() => finish(false), 350); return; }
      ask();
    }
    for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✔"]) {
      const btn = el("button", "ag-key" + (k === "✔" ? " ok" : k === "⌫" ? " del" : ""), k);
      btn.setAttribute("aria-label", k === "✔" ? "確定" : k === "⌫" ? "刪掉一個字" : k);
      btn.dataset.sfx = "tap";
      btn.onclick = () => {
        if (k === "⌫") typed = typed.slice(0, -1);
        else if (k === "✔") return submit();
        else if (typed.length < 4) typed += k;
        show();
      };
      pad.append(btn);
    }
    close.onclick = () => finish(false);
    card.append(close, title, sub, q, ans, pad);
    box.append(card);
    // 點到灰色背景也當成取消（小孩亂點就關掉，不會卡在大人題目）
    box.addEventListener("click", e => { if (e.target === box) finish(false); });
    document.body.append(box);
    ask();
    gateOpen = { promise };
    return promise;
  }

  // 設定齒輪：打開設定前先過關卡（收起來不用）。draw.js 在手指放開時用 button.click() 觸發，
  // 這裡在 window 的「捕獲階段」先攔下來（比 draw.js 掛在 document 上的監聽還早），答對後再自己按一次
  // 手指放開後瀏覽器還會補送一個「真的」click（draw.js 自己會吞掉）；這裡比 draw.js 早攔，所以也要認得它：
  // 放開後 0.7 秒內的真 click 直接吞掉，不當成新的一下（不然關設定時會被當成又要開、跳出關卡）。
  // 沒有手指放開的真 click（例如 VoiceOver 點兩下）照樣要過關卡
  let passing = false, lastUp = 0;
  window.addEventListener("pointerup", () => { lastUp = performance.now(); }, true);
  window.addEventListener("click", e => {
    const t = e.target.closest?.("#tSet");
    if (!t || passing) return;
    if (e.isTrusted && performance.now() - lastUp < 700) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (t.closest(".setwrap")?.classList.contains("on")) return;   // 已經打開了，這一下是收起來
    e.stopImmediatePropagation(); e.preventDefault();
    if (gateOpen) return;
    gate("大人的設定").then(ok => {
      if (!ok) return;
      passing = true;
      try { t.click(); } finally { passing = false; }
    });
  }, true);

  // ── 關於／隱私權政策（設定裡的 ℹ️；設定本身已經在家長關卡後面） ──
  const ABOUT = [
    ["h", "畫畫樂園"],
    ["p", "給 3～10 歲小朋友的畫畫、著色遊戲。"],
    ["h", "隱私權政策"],
    ["p", "這個 App 不收集任何資料：不用帳號、沒有廣告、沒有追蹤、不會連上網路，也沒有任何第三方的分析工具。"],
    ["p", "小朋友的畫只存在這台 iPad 裡面（App 自己的儲存空間），App 不會把它上傳到任何地方。把 App 刪掉，畫也會一起刪掉。"],
    ["p", "如果這台 iPad 開了 iCloud 備份，iPad 系統可能會把 App 的資料一起備份到你的 iCloud；這由你的 Apple 帳號設定決定，不經過開發者。"],
    ["p", "因為 App 沒有收集任何資料，開發者手上沒有你或小朋友的資料，所以也沒有資料需要查閱或刪除。"],
    ["p", "「存到相簿」要大人答對題目，才會打開 iPad 的分享選單；由大人選「儲存影像」存進照片，或自己決定傳給誰。App 本身不會把畫傳出去。"],
    ["p", "有任何問題，請寫信到 newyear8310@gmail.com。完整的隱私權政策也在 App Store 上這個 App 的頁面。"],
    ["h", "素材來源"],
    ["p", "字型：jf open 粉圓（SIL Open Font License 1.1）。音效：Kenney、Freesound（CC0 公眾領域）與自製。背景音樂：開發者用程式自製。圖案：開發者用 AI 工具製作。"],
  ];
  function about() {
    const box = el("div", "app-gate app-about"), card = el("div", "ag-card ab-card");
    const close = el("button", "ag-close", "✖"); close.setAttribute("aria-label", "關閉");
    const body = el("div", "ab-body");
    for (const [tag, text] of ABOUT) body.append(el(tag === "h" ? "h3" : "p", null, text));
    const ver = el("p", "ab-ver");
    fetch("app-build.json").then(r => r.json()).then(j => { ver.textContent = "版本 " + (j.commit || ""); }).catch(() => {});
    body.append(ver);
    const bye = () => { box.classList.add("bye"); setTimeout(() => box.remove(), 180); };
    close.onclick = bye;
    box.addEventListener("click", e => { if (e.target === box) bye(); });
    card.append(close, body); box.append(card); document.body.append(box);
  }
  function addAboutButton() {
    const g = $(".setgroup");
    if (!g || $("#tAbout")) return;
    const b = el("button", "big tog", "ℹ️");
    b.id = "tAbout"; b.setAttribute("aria-label", "關於與隱私權政策");
    b.onclick = () => { $(".setwrap")?.classList.remove("on"); about(); };
    g.append(b);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addAboutButton); else addAboutButton();

  // ── 存到相簿 ──
  const blobToBase64 = blob => new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => bad(r.error);
    r.readAsDataURL(blob);
  });
  // 原生外掛（官方 @capacitor/filesystem、@capacitor/share）：App 啟動時 iOS 會把它們掛在 window.Capacitor.Plugins 上，
  // 不需要打包工具。網頁版（或外掛沒裝好）拿不到 → 回 null
  function plugins() {
    const C = window.Capacitor, P = C && C.Plugins;
    if (!C || !C.isNativePlatform?.() || !P?.Filesystem?.writeFile || !P?.Share?.share) return null;
    return P;
  }
  function flash(text, ms = 1600) {   // 借用 draw.js 的 #toast 外觀
    const t = $("#toast"); if (!t) return;
    t.textContent = text; t.classList.add("on");
    clearTimeout(flash.tm); flash.tm = setTimeout(() => t.classList.remove("on"), ms);
  }
  // draw-gallery.js 的 saveToPhotos 在 App 裡改呼叫這裡（build-www.mjs 的修補）。
  // 流程：大人答對題目 → 把圖寫進 App 的暫存資料夾 → 打開 iPad 分享選單（大人按「儲存影像」就進照片，也可以傳給家人）。
  // 回傳 "saved"（分享選單完成）或 "cancel"（大人沒答對、關掉分享選單）；其他錯誤往外丟，由呼叫的地方跳「沒存到相簿」
  let busy = false;
  async function saveImage(blob, name = "我的畫.png") {
    if (busy) return "cancel";   // 分享選單開著時又點一下：不要再開一次
    if (!(await gate("存到相簿"))) return "cancel";
    if (busy) return "cancel";   // 題目開著時點了兩次存檔：兩邊都會等到同一題答對，只讓第一個往下走
    const P = plugins();
    if (!P) throw new Error("找不到存相簿的原生功能");
    busy = true;
    const path = String(name).replace(/[\\/:*?"<>|]/g, "_");
    try {
      const { uri } = await P.Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: "CACHE" });
      try { await P.Share.share({ files: [uri] }); }
      catch (e) { if (/cancel/i.test(String((e && e.message) || e))) return "cancel"; throw e; }
      finally { P.Filesystem.deleteFile({ path, directory: "CACHE" }).catch(() => {}); }   // 暫存檔用完就刪
    } finally { busy = false; }
    if (!$("#snap.on")) flash("✅");   // 拍立得畫面自己會打勾，作品牆這邊另外給一個勾
    return "saved";
  }

  window.DrawApp = { gate, saveImage, about };
})();
