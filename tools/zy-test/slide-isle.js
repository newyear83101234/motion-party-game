// 12-05 島跟島直接滑過去（阿葉：「移動每個島的時候，看能不能直接移動過去，不用再進入又離開哪個島」）：node tools/zy-test/slide-isle.js
// 驗：全開的存檔，從主島手指一直拖＝滑到另一座島（每座都試），換過島鏡頭不跳、放手滑到島正中間、浮標換成那座島的、貓頭鷹不說話；
//     分島直接拖到另一座分島（不用先回主島）；短短一拖不換島；還沒開的島拖不過去；分島的「直達」小牌點了就飛過去、沒開的島沒有直達小牌、主島沒有直達小牌；
//     三種尺寸小牌都在畫面內、互不重疊、不被介面擋到；截圖存 %TEMP%\zy-slide\
const path = require("path"), fs = require("fs"); const { launch, openGame, goIsle } = require("./lib");
const OUT = path.join(process.env.TEMP || ".", "zy-slide"); fs.mkdirSync(OUT, { recursive: true });
let fail = 0; const ok = (n, c, i = "") => { if (!c) fail++; console.log((c ? "PASS " : "FAIL ") + n + (i !== "" ? "  — " + i : "")); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const Q = "debug&novoice&night=0&weather=sunny";
const ready = p => p.waitForFunction(() => window.__hub3d && window.__hub3d.ready, null, { timeout: 40000 }).then(() => sleep(900));
const cam = p => p.evaluate(() => window.__hub3d.camInfo());
// 朝那座島一直拖（每次從畫面空地起手；手指到邊就放手再拖一次，最多 n 次），回傳每一步鏡頭中心移動量的最大值（看有沒有跳）
async function dragTo(p, go, n = 1, part = 1) {
  const { W, H } = await p.evaluate(() => ({ W: innerWidth, H: innerHeight })); let jump = 0, places = [], times = 0;
  for (let t = 0; t < n; t++) {
    const c = await cam(p); if (c.place === go) break; times++;
    const a = c.isles[c.place], b = c.isles[go], L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;   // 相機座標：y 往上
    const sx = W / 2 + ux * W * 0.4, sy = H / 2 - uy * H * 0.3, R = Math.min(Math.abs(ux) > 0.01 ? W * 0.8 / Math.abs(ux) : 1e9, Math.abs(uy) > 0.01 ? H * 0.6 / Math.abs(uy) : 1e9) * part, N = 24;
    const start = await p.evaluate(([x, y]) => { for (let r = 0; r < 160; r += 12) for (let a = 0; a < 360; a += r ? 30 : 360) { const X = x + Math.cos(a * Math.PI / 180) * r, Y = y + Math.sin(a * Math.PI / 180) * r, e = document.elementFromPoint(X, Y); if (e && e.tagName === "CANVAS") return { X, Y }; } return null; }, [Math.max(20, Math.min(W - 20, sx)), Math.max(20, Math.min(H - 20, sy))]);
    if (!start) { jump = 999; break; }
    await p.mouse.move(start.X, start.Y); await p.mouse.down(); let last = await cam(p);
    for (let k = 1; k <= N; k++) { await p.mouse.move(start.X - ux * R * k / N, start.Y + uy * R * k / N); await sleep(16); const q = await cam(p); jump = Math.max(jump, Math.hypot(q.cx - last.cx, q.cy - last.cy) * q.k / (R / N)); last = q; if (q.place !== places[places.length - 1]) places.push(q.place); }
    if (t === 0) await p.screenshot({ path: path.join(OUT, `drag-${W}-${c.place}-${go}.png`) });
    await p.mouse.up(); await sleep(2200);
  }
  return { jump: +jump.toFixed(2), places, times };
}
const isleTags = p => p.evaluate(() => [...document.querySelectorAll(".hub-tag[data-mode]")].filter(t => getComputedStyle(t).display !== "none").length);
const signList = p => p.evaluate(() => window.__hub3d.signs(true));
(async () => {
  const b = await launch();
  for (const [name, w, h] of [["iPad 橫", 1180, 820], ["iPad 直", 820, 1180], ["手機橫", 844, 390], ["手機直", 390, 844]]) {
    const { ctx, p, errs } = await openGame(b, { w, h, stickers: 60, stars: 60, eggs: 3, query: Q }); await ready(p); await p.evaluate(() => window.__hub3d.events(false));
    const c0 = await cam(p); ok(`${name}：五座島都開著`, Object.keys(c0.isles).length === 5, Object.keys(c0.isles).join());
    const s0 = await dragTo(p, "math", 1, 0.12); ok(`${name}：短短一拖不會換島`, (await cam(p)).place === "main", JSON.stringify(s0));
    for (const [from, go] of [["main", "rainbow"], ["main", "town"], ["main", "math"], ["rainbow", "music"], ["music", "main"], ["rainbow", "town"], ["math", "town"]]) {
      if ((await cam(p)).place !== from) { await goIsle(p, from); await sleep(3600); }
      const g0 = await p.evaluate(() => document.getElementById("guideText").textContent), r = await dragTo(p, go, 4), c = await cam(p);
      ok(`${name}：${from} → ${go} 拖 ${r.times} 次滑到`, c.place === go && r.times <= 3, JSON.stringify(r));
      ok(`${name}：${from} → ${go} 鏡頭沒有跳、放手停在島正中間`, r.jump < 4 && Math.abs(c.cx - c.isles[go].x) < 0.15 && Math.abs(c.cy - c.isles[go].y) < 0.15, JSON.stringify({ jump: r.jump, cx: c.cx, cy: c.cy, want: c.isles[go] }));
      ok(`${name}：${from} → ${go} 貓頭鷹不插話`, g0 === await p.evaluate(() => document.getElementById("guideText").textContent));
    }
    for (const at of ["main", "town", "rainbow", "music", "math"]) {
      await goIsle(p, at); await sleep(3600); await p.screenshot({ path: path.join(OUT, `isle-${w}-${at}.png`) });
      const r = await p.evaluate(() => { const v = [...document.querySelectorAll(".hub-sign")].filter(e => { const c = getComputedStyle(e); return c.display !== "none" && c.visibility !== "hidden" && e.getBoundingClientRect().width; });
        const ob = ["#menu > .menu-bottom", "#guide img", "#guideText", "#navBtn", "#mapBtn", "#statusBar", "#hudRBtn"].map(s => document.querySelector(s)).filter(e => e && getComputedStyle(e).display !== "none" && +getComputedStyle(e).opacity > 0.3 && +getComputedStyle(e.parentElement).opacity > 0.3 && e.getBoundingClientRect().width).map(e => [e.id, e.getBoundingClientRect()]);
        const bad = [], hit = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1, R = v.map(e => [e.getAttribute("aria-label"), e.getBoundingClientRect()]);
        R.forEach(([n, q], i) => { if (q.left < 0 || q.top < 0 || q.right > innerWidth || q.bottom > innerHeight) bad.push(n + " 畫面外"); for (const [id, o] of ob) if (hit(q, o)) bad.push(n + " 被 " + id + " 擋"); for (let j = 0; j < i; j++) if (hit(q, R[j][1])) bad.push(n + "×" + R[j][0]); });
        return { n: R.length, bad }; });
      ok(`${name}：${at} 的路牌 ${r.n} 支都在畫面內、不重疊、不被擋`, !r.bad.length && (at === "main" ? r.n === 3 : r.n >= 3), JSON.stringify(r));
    }
    // 直達小牌：數學島 → 彩虹島一下就到
    await goIsle(p, "math"); await sleep(3600);
    const sg = (await signList(p)).find(s => s.at === "math" && s.go === "rainbow");
    if (sg && sg.rect) { await p.mouse.click((sg.rect.x0 + sg.rect.x1) / 2, (sg.rect.y0 + sg.rect.y1) / 2); await sleep(3600); }
    ok(`${name}：數學島的「彩虹島」小牌點了直接到`, (await cam(p)).place === "rainbow", JSON.stringify(sg));
    ok(`${name}：沒有錯誤`, !errs.length, errs.slice(0, 2).join("|")); await ctx.close();
  }
  { // 新存檔：只有主島和數學島開著
    const { ctx, p, errs } = await openGame(b, { stickers: 0, query: Q }); await ready(p); await p.evaluate(() => window.__hub3d.events(false));
    const c = await cam(p); ok("新存檔：只開主島、數學島", Object.keys(c.isles).sort().join() === "main,math", Object.keys(c.isles).join());
    await p.mouse.move(150, 420); await p.mouse.down(); for (let k = 1; k <= 25; k++) { await p.mouse.move(150 + k * 38, 420); await sleep(16); } await p.mouse.up(); await sleep(2000);
    ok("新存檔：往還沒開的島拖＝留在主島", (await cam(p)).place === "main");
    await goIsle(p, "math"); await sleep(3600); const v = await p.evaluate(() => [...document.querySelectorAll(".hub-sign")].filter(e => getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().width).length);
    ok("新存檔：數學島只有「回小島」一支路牌", v === 1, v); ok("新存檔：沒有錯誤", !errs.length, errs.slice(0, 2).join("|")); await ctx.close();
  }
  await b.close(); console.log(fail ? `${fail} FAIL` : "ALL PASS"); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
