// 問 ChatGPT 文字問題（可附圖），把回覆存成文字檔：node tools/art/gpt_ask.js <題目.txt> <輸出.txt> [圖1 圖2 …]
// 生圖專用 Chrome 9229；自己開新視窗、只關自己開的分頁；背景分頁不會更新串流畫面 → 定時重新整理拿伺服器內容
const path = require("path"), fs = require("fs");
const G = require("child_process").execSync("npm root -g").toString().trim();
const { chromium } = require(path.join(G, "@playwright/mcp/node_modules/playwright"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const ED = '[contenteditable=true][aria-label], #prompt-textarea';
const SEND = 'button[aria-label="傳送"], #composer-submit-button, button[data-testid="send-button"]';
(async () => {
  const [qf, of, ...imgs] = process.argv.slice(2);
  const text = fs.readFileSync(qf, "utf8").trim();
  for (const f of imgs) if (!fs.existsSync(f)) throw new Error("圖不存在 " + f);
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + (process.env.GPT_PORT || 9229));
  const ctx = browser.contexts()[0], cdp = await browser.newBrowserCDPSession(), before = new Set(ctx.pages());
  await cdp.send("Target.createTarget", { url: "about:blank", newWindow: true });
  let p = null; for (let i = 0; i < 30 && !p; i++) { await sleep(300); p = ctx.pages().find(x => !before.has(x)) || null; }
  if (!p) throw new Error("開不出自己的分頁");
  let code = 1;
  try {
    await p.goto("https://chatgpt.com/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await p.waitForSelector(ED, { timeout: 60000 }); await sleep(2500);
    if (imgs.length) {   // 找可以一次收多張的上傳欄；沒有就一張一張傳
      const pick = async () => { const hs = await p.$$('input[type="file"]'); let multi = null; for (const h of hs) if (await h.evaluate(e => e.multiple)) { multi = h; break; } return { multi, first: hs[0] || null }; };
      const q0 = await pick();
      if (q0.multi) { await q0.multi.setInputFiles(imgs); await sleep(4000 + imgs.length * 2500); }
      else { if (!q0.first) throw new Error("找不到上傳欄"); for (const f of imgs) { const q = await pick(); await (q.multi || q.first).setInputFiles(f); await sleep(5000); } }
    }
    await p.keyboard.press("Escape"); await sleep(400);
    try { await p.click(ED, { timeout: 8000 }); } catch (e) { await p.focus(ED); }
    await p.keyboard.press("Control+A"); await p.keyboard.press("Delete"); await sleep(300);
    await p.keyboard.insertText(text); await sleep(800);
    for (let i = 0; i < 90; i++) { const ok = await p.evaluate(sel => { const b = document.querySelector(sel); return b && !b.disabled && b.getAttribute("aria-disabled") !== "true"; }, SEND); if (ok) break; await sleep(1000); }
    await p.click(SEND); log("已送出");
    const real = u => /\/c\/(?!local)[\w-]{20,}/.test(u);
    for (let i = 0; i < 60 && !real(p.url()); i++) await sleep(1000);
    const conv = real(p.url()) ? p.url() : null; log("對話", conv ? conv.replace(/\/c\/(.{8}).*/, "/c/$1…") : "（還是暫時網址）");
    const tail = text.replace(/\s/g, "").slice(-30);
    const read = () => p.evaluate(() => ({ t: (document.querySelector("main") || document.body).innerText, busy: !![...document.querySelectorAll("button")].find(b => /停止|Stop/i.test(b.getAttribute("aria-label") || "") || b.getAttribute("data-testid") === "stop-button") }));
    let prev = "", stable = 0, ans = "", t0 = Date.now(), lastReload = Date.now();
    while (Date.now() - t0 < 20 * 60000) {
      await sleep(8000);
      let r; try { r = await read(); } catch (e) { continue; }
      const flat = r.t.replace(/\s/g, ""), k = flat.lastIndexOf(tail);
      const cur = k >= 0 ? r.t.slice(Math.max(0, r.t.replace(/\s+$/, "").length - (flat.length - k - tail.length) * 1.3 | 0)) : "";
      const curFlatLen = k >= 0 ? flat.length - k - tail.length : 0;
      if (!r.busy && curFlatLen > 200 && flat === prev) { if (++stable >= 2) { ans = r.t; break; } } else stable = 0;
      prev = flat;
      if (conv && Date.now() - lastReload > 60000) { lastReload = Date.now(); try { await p.goto(conv, { waitUntil: "domcontentloaded", timeout: 60000 }); } catch (e) {} await sleep(5000); }
    }
    if (!ans) { const r = await read(); ans = r.t; log("逾時，存目前內容"); } else code = 0;
    fs.writeFileSync(of, ans, "utf8"); log("存檔", of, ans.length, "字");
  } catch (e) { log("FATAL", e.message.split("\n")[0]); }
  finally { await p.close().catch(() => {}); }
  process.exitCode = code; setTimeout(() => process.exit(code), 500);
})();
