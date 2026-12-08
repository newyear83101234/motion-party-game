// 畫畫樂園 App 版：把網頁版（repo 根目錄的 draw.html、js/draw*.js…）複製成 app/www，給 Capacitor 包進 iPad App。
// 網頁版檔案一個字都不改；App 版的差異全部在這支腳本裡：
//   1. 拿掉「獵魔女團」主題（theme id kpop：線稿、縮圖、魔法筆配色、扭蛋貼紙、世界背景、主題圖示、程式裡的 kpop 資料）
//   2. 加上 App 專用檔（app/overlay/）：家長關卡、存相簿改走原生、藏掉「加入主畫面」這類網頁才有的提示
//   3. 字型改用 App 專用子集（app/assets/huninn-app.woff2，含 App 專用檔的中文字），離線可用
// 修補點用「原字串必須剛好出現 1 次」比對：網頁版程式改了、對不上就整個停下來（寧可建置失敗，也不要靜靜漏改）。
//
// 用法（在哪個資料夾執行都可以）：
//   node app/build-www.mjs           產生 app/www（之後 npx cap sync ios）
//   node app/build-www.mjs --font    重新跟 Google Fonts 要 App 字型子集（要網路；介面加了新中文字時才需要）
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const APP = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(APP, "..");
const OUT = path.join(APP, "www");
const ASSETS = path.join(APP, "assets");
const OVERLAY = path.join(APP, "overlay");
const rel = p => path.relative(ROOT, p).split(path.sep).join("/");
const die = msg => { console.error("❌ " + msg); process.exit(1); };

// ── 1. 要拿掉的獵魔女團檔案（路徑相對 repo 根目錄） ──
const KPOP_STICKERS = ["rumi", "mira", "zoey", "derpy", "sussie", "goldmic"];
const EXCLUDE = [
  /^IMAGE\/draw\/lineart\/(thumbs\/|palette\/)?kpop-/,
  new RegExp("^IMAGE/draw/stickers/(" + KPOP_STICKERS.join("|") + ")\\.png$"),
  /^IMAGE\/draw\/world\/kpop\.jpg$/,
  /^IMAGE\/draw\/ui\/theme-kpop\.png$/,
];
// 只收這些副檔名（README、CREDITS.md、試聽檔 _seam.mp3 之類不進 App）
const KEEP_EXT = new Set([".png", ".jpg", ".json", ".mp3", ".svg"]);

// ── 2. 程式修補（每一筆的 find 必須在該檔剛好出現 1 次） ──
const PATCHES = [
  { file: "js/draw-rewards.js", why: "扭蛋貼紙拿掉獵魔女團這組",
    find: '  kpop: [["rumi", "💜"], ["mira", "💃"], ["zoey", "😆"], ["derpy", "🐯"], ["sussie", "🐦"], ["goldmic", "🎤"]],   // 獵魔女團（阿葉 11-01 加，自己家玩）\n', replace: "" },
  { file: "js/draw-rewards.js", why: "貼紙本分頁顏色拿掉 kpop",
    find: ', kpop: "#8f5cff" };', replace: " };" },
  { file: "js/draw-world.js", why: "我的世界拿掉演唱會舞台",
    find: "  kpop: { move: \"hop\", snack: \"🍜\", feet: [.5, .96], horizon: .42, size: .22, speed: .08 },   // 演唱會舞台：一跳一跳像在跳舞；HUNTR/X 愛吃泡麵\n", replace: "" },
  { file: "css/draw-world.css", why: "我的世界拿掉舞台背景色",
    find: '#world[data-theme="kpop"] .w-bg { background:\n  radial-gradient(circle at 50% 18%, rgba(255, 220, 120, .55) 0 6%, transparent 14%),\n  linear-gradient(#3b2a7a 0%, #b86bd6 40%, #4a2f8f 40.3%, #2e1d63 100%); }\n', replace: "" },
  { file: "js/draw-gallery.js", why: "存相簿：App 裡改走原生（app/overlay/js/draw-app.js 的 DrawApp.saveImage）",
    find: 'export async function saveToPhotos(blob, name = "我的畫.png") {\n',
    replace: 'export async function saveToPhotos(blob, name = "我的畫.png") {\n  if (!window.DrawApp?.saveImage) throw new Error("App 模組沒載入");   // App 版（build-www.mjs 加的）：寧可存檔失敗，也不退回沒有家長關卡的網頁存法\n  return window.DrawApp.saveImage(blob, name);\n' },
  { file: "js/draw.js", why: "註解裡的別家 App 名稱不帶進上架版",
    find: "// ── 刮刮樂驚喜（學 Bimi Boo）：", replace: "// ── 刮刮樂驚喜：" },
  { file: "draw.html", why: "「我的世界」是 Minecraft 的中文名，商店政策不能出現別家 App 名稱 → 改「我的小世界」",
    find: 'aria-label="我的世界" data-label="我的世界"', replace: 'aria-label="我的小世界" data-label="我的小世界"' },
  { file: "draw.html", why: "同上（慶祝欄按鈕的語音標籤）",
    find: 'aria-label="放進我的世界"', replace: 'aria-label="放進我的小世界"' },
  { file: "js/draw.js", why: "上一張最後用橡皮擦，開新的一張時換回畫筆（不然小孩一畫什麼都沒出現）",
    find: "    S.art = a; S.workId = null; S.done = false; S.autoOff = false;\n",
    replace: "    S.art = a; S.workId = null; S.done = false; S.autoOff = false;\n    if (S.tool === 'eraser') { S.tool = 'brush'; const bb = $('[data-tool=\"brush\"]'); $$('.tool').forEach(x => x.classList.toggle('on', x === bb)); refreshDims(); }   // App 版（build-www.mjs 加的）\n" },
  { file: "js/draw.js", why: "App 不連網，載入失敗的提示不能叫人連上網路",
    find: "載入失敗，請連上網路再開一次", replace: "載入失敗，請把 App 關掉再開一次" },
  { file: "draw.html", why: "網頁版的「加入主畫面」設定檔 App 用不到（檔案也沒複製進來）",
    find: '  <link rel="manifest" href="draw.webmanifest?v=13">\n', replace: "" },
  { file: "draw.html", why: "掛上 App 專用樣式",
    find: '  <link rel="stylesheet" href="css/draw.css?v=13">\n',
    replace: '  <link rel="stylesheet" href="css/draw.css?v=13">\n  <link rel="stylesheet" href="css/draw-app.css">\n' },
  { file: "draw.html", why: "掛上 App 專用程式（要比 draw.js 先跑：家長關卡在 window 的捕獲階段攔點擊）",
    find: '  <script type="module" src="js/draw.js?v=13"></script>\n',
    replace: '  <script src="js/draw-app.js"></script>\n  <script type="module" src="js/draw.js?v=13"></script>\n' },
];
// 網頁版改 ?v= 版號時，上面含 ?v=13 的修補點會對不上而停下來：把這裡的版號一起改掉即可
// （也可以改成自動抓，但「停下來讓人看一眼」比較安全：版號變了常常代表程式也改了）

// ── 小工具 ──
function walk(dir) {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...walk(p)); else out.push(p);
  }
  return out;
}
function copy(src, dst) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
const count = (s, sub) => s.split(sub).length - 1;

// 介面上會出現的中文字（不含註解）：跟 tools/draw-font.mjs 同一套規則
function cjkChars(files) {
  const chars = new Set("0123456789/+-×%");
  for (const f of files) {
    let s = fs.readFileSync(f, "utf8");
    s = f.endsWith(".html") ? s.replace(/<!--[\s\S]*?-->/g, "") : s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
    for (const ch of s) { const c = ch.codePointAt(0); if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xff00 && c <= 0xffef)) chars.add(ch); }
  }
  return chars;
}

// ── --font：重新產生 App 字型子集 ──
async function makeFont(chars) {
  const text = [...chars].sort().join("");
  const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
  const css = await (await fetch("https://fonts.googleapis.com/css2?family=Huninn&display=swap&text=" + encodeURIComponent(text), { headers: { "User-Agent": UA } })).text();
  const url = (css.match(/url\((https:[^)]+)\)\s*format\(['"]woff2['"]\)/) || [])[1];
  if (!url) die("Google Fonts 沒有回 woff2：\n" + css.slice(0, 300));
  const buf = Buffer.from(await (await fetch(url, { headers: { "User-Agent": UA } })).arrayBuffer());
  fs.mkdirSync(ASSETS, { recursive: true });
  fs.writeFileSync(path.join(ASSETS, "huninn-app.woff2"), buf);
  fs.writeFileSync(path.join(ASSETS, "huninn-app.chars.txt"), text + "\n");
  console.log(`🔤 App 字型：${chars.size} 個字 → app/assets/huninn-app.woff2（${(buf.length / 1024).toFixed(1)} KB）`);
}

// ── 主程式 ──
const want = new Set(process.argv.slice(2));
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 網頁版要複製的檔
const srcFiles = [
  path.join(ROOT, "draw.html"),
  ...fs.readdirSync(path.join(ROOT, "js")).filter(f => /^draw.*\.js$/.test(f)).map(f => path.join(ROOT, "js", f)),
  ...fs.readdirSync(path.join(ROOT, "css")).filter(f => /^draw.*\.css$/.test(f)).map(f => path.join(ROOT, "css", f)),
  ...walk(path.join(ROOT, "IMAGE/draw")).filter(f => KEEP_EXT.has(path.extname(f).toLowerCase())),
  ...walk(path.join(ROOT, "audio/draw")).filter(f => KEEP_EXT.has(path.extname(f).toLowerCase()) && !path.basename(f).startsWith("_")),
];
let skipped = 0, copied = 0;
for (const f of srcFiles) {
  const r = rel(f);
  if (EXCLUDE.some(re => re.test(r))) { skipped++; continue; }
  if (/^IMAGE\/draw\/lineart\/test-/.test(r)) continue;   // 開發用測試幾何圖（index.json 標 test:true）不進 App
  copy(f, path.join(OUT, r === "draw.html" ? "index.html" : r));   // Capacitor 預設開 index.html
  copied++;
}
// 獵魔女團檔案應該剛好 10 線稿＋10 縮圖＋10 配色＋6 貼紙＋1 世界＋1 主題圖示 = 38 個
if (skipped !== 38) die(`拿掉的獵魔女團檔案應該是 38 個，實際 ${skipped} 個：檔案有增減，請檢查 EXCLUDE 規則`);

// 線稿清單：拿掉 kpop 主題與它的 10 張
{
  const p = path.join(OUT, "IMAGE/draw/lineart/index.json");
  const d = JSON.parse(fs.readFileSync(p, "utf8"));
  const t0 = d.themes.length, a0 = d.arts.length;
  d.themes = d.themes.filter(t => t.id !== "kpop");
  d.arts = d.arts.filter(a => a.theme !== "kpop");
  if (t0 - d.themes.length !== 1 || a0 - d.arts.length !== 10) die(`index.json 應拿掉 1 主題 10 張，實際 ${t0 - d.themes.length} 主題 ${a0 - d.arts.length} 張`);
  // 跟網頁版一樣「一行一筆」，方便比對
  fs.writeFileSync(p, '{\n  "themes": [\n' + d.themes.map(t => "    " + JSON.stringify(t)).join(",\n") + '\n  ],\n  "arts": [\n'
    + d.arts.filter(a => !a.test).map(a =>"    " + JSON.stringify(a)).join(",\n") + "\n  ]\n}\n");
}
{
  const p = path.join(OUT, "IMAGE/draw/lineart/palette/list.json");
  const l = JSON.parse(fs.readFileSync(p, "utf8"));
  const n = l.filter(id => !id.startsWith("kpop-"));
  if (l.length - n.length !== 10) die(`palette/list.json 應拿掉 10 筆 kpop，實際 ${l.length - n.length}`);
  fs.writeFileSync(p, JSON.stringify(n));
}

// 程式修補
for (const pt of PATCHES) {
  const p = path.join(OUT, pt.file === "draw.html" ? "index.html" : pt.file);
  const s = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");   // Windows 取出來是 CRLF、雲端 Mac 是 LF：統一成 LF 再比對
  const n = count(s, pt.find);
  if (n !== 1) die(`修補點對不上（${pt.file}：${pt.why}）：要找的原字串出現 ${n} 次（應為 1）。網頁版程式改過了，請更新 app/build-www.mjs 的 PATCHES。`);
  fs.writeFileSync(p, s.replace(pt.find, () => pt.replace));   // 用函式：替換字串裡的 $ 才不會被當特殊符號
}

// App 專用檔
for (const f of walk(OVERLAY)) copy(f, path.join(OUT, path.relative(OVERLAY, f)));

// 背景音樂：網頁版那首是 Gemini Lyria 生成（Gemini API 條款不允許給 18 歲以下使用的服務），App 改用自製曲（app/make-bgm.py）
{
  const mp3 = path.join(ASSETS, "bgm-app.mp3"), meta = path.join(ASSETS, "bgm-app.json");
  if (!fs.existsSync(mp3) || !fs.existsSync(meta)) die("沒有 App 背景音樂：請執行 python app/make-bgm.py");
  const p = path.join(OUT, "audio/draw/audio.json");
  const d = JSON.parse(fs.readFileSync(p, "utf8"));
  if (!d.bgm) die("audio.json 沒有 bgm 欄位：網頁版音樂設定改過了，請檢查");
  d.bgm = JSON.parse(fs.readFileSync(meta, "utf8"));
  copy(mp3, path.join(OUT, d.bgm.file));
  fs.writeFileSync(p, JSON.stringify(d));
  fs.rmSync(path.join(OUT, "audio/draw/CREDITS.md"), { force: true });
}

// 字型：App 介面用到的中文字必須都在子集裡
const textFiles = walk(OUT).filter(f => /\.(html|js)$/.test(f));
const need = cjkChars(textFiles);
// 主題名稱、圖名寫在線稿清單裡，也會顯示在畫面上
for (const ch of JSON.stringify(Object.values(JSON.parse(fs.readFileSync(path.join(OUT, "IMAGE/draw/lineart/index.json"), "utf8"))))) { const c = ch.codePointAt(0); if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xff00 && c <= 0xffef)) need.add(ch); }
if (want.has("--font")) await makeFont(need);
const fontPath = path.join(ASSETS, "huninn-app.woff2"), charsPath = path.join(ASSETS, "huninn-app.chars.txt");
if (!fs.existsSync(fontPath) || !fs.existsSync(charsPath)) die("沒有 App 字型：請執行 node app/build-www.mjs --font（要網路）");
const have = new Set(fs.readFileSync(charsPath, "utf8").trim());
const missing = [...need].filter(c => !have.has(c));
if (missing.length) die(`App 字型缺 ${missing.length} 個字：${missing.join("")}\n  請執行 node app/build-www.mjs --font（要網路）重新產生，再 commit app/assets/`);
copy(fontPath, path.join(OUT, "fonts/huninn-draw.woff2"));   // draw.css 寫死這個檔名，直接換掉內容
copy(path.join(ASSETS, "OFL-Huninn.txt"), path.join(OUT, "fonts/OFL-Huninn.txt"));   // 字型授權（OFL）規定要跟著字型一起附上

// ── 3. 最後檢查：App 裡不能有獵魔女團、不能有任何連外網址 ──
const problems = [];
// 大小寫要分：draw-seek.css 的動畫名 skPop 不算
const KPOP_RE = new RegExp("kpop|KPop|K-pop|獵魔|HUNTR|huntr|\\b(" + KPOP_STICKERS.join("|") + ")\\b");
// JSON 只看「程式會拿去用」的值：audio.json 的 source 欄是給人看的音效出處（Freesound 網址），程式不會去連
const jsonText = s => { const out = []; const go = (v, k) => { if (k === "source") return; if (typeof v === "string") out.push(v); else if (v && typeof v === "object") for (const [kk, vv] of Object.entries(v)) go(vv, kk); }; go(JSON.parse(s), ""); return out.join("\n"); };
for (const f of walk(OUT)) {
  const r = path.relative(OUT, f).split(path.sep).join("/");
  if (KPOP_RE.test(r)) problems.push("檔名含獵魔女團：" + r);
  if (!/\.(html|js|css|json)$/.test(f)) continue;
  const raw = fs.readFileSync(f, "utf8"), s = f.endsWith(".json") ? jsonText(raw) : raw;
  const m = raw.match(KPOP_RE); if (m) problems.push(`${r} 還有「${m[0]}」`);
  for (const u of s.matchAll(/(?:https?:)?\/\/[a-z0-9-]+(\.[a-z0-9-]+)+[^\s"'`)]*/gi)) {
    if (/^(https?:)?\/\/www\.w3\.org\//.test(u[0])) continue;   // SVG 命名空間字串，不會連線
    if (!/^https?:/i.test(u[0]) && !/^\/\//.test(u[0])) continue;
    problems.push(`${r} 有網址：${u[0].slice(0, 80)}`);
  }
}
// 程式裡寫到的檔案都要真的在 App 裡（副檔名白名單會靜靜丟掉沒列到的檔，這裡把關）
for (const f of walk(OUT).filter(f => /\.(html|js|css)$/.test(f))) {
  const r = path.relative(OUT, f).split(path.sep).join("/"), s = fs.readFileSync(f, "utf8");
  const refs = new Set();
  for (const m of s.matchAll(/["'`(]((?:\.\.\/)?(?:js|css|IMAGE|audio|fonts)\/[A-Za-z0-9_\-./]+\.[a-z0-9]{2,5})(?:\?[^"'`)]*)?["'`)]/g)) refs.add(m[1]);
  if (f.endsWith(".html")) for (const m of s.matchAll(/(?:href|src)="([^"#?:]+)(?:\?[^"]*)?"/g)) refs.add(m[1]);
  for (const ref of refs) {
    const p = ref.startsWith("../") ? path.join(path.dirname(f), ref) : path.join(OUT, ref);
    if (!fs.existsSync(p)) problems.push(`${r} 用到的檔不在 App 裡：${ref}`);
  }
}
if (problems.length) die("App 檢查沒過：\n  " + problems.slice(0, 30).join("\n  "));

// 建置紀錄（看得出這份 www 是哪一版網頁做的）
let commit = "unknown";
try { commit = execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim(); } catch { /* 不是 git 目錄 */ }
const size = walk(OUT).reduce((s, f) => s + fs.statSync(f).size, 0);
fs.writeFileSync(path.join(OUT, "app-build.json"), JSON.stringify({ commit, files: walk(OUT).length, bytes: size }, null, 1) + "\n");
console.log(`✅ app/www 完成：複製 ${copied} 檔、拿掉獵魔女團 ${skipped} 檔、修補 ${PATCHES.length} 處、字型 ${need.size} 字；共 ${walk(OUT).length} 檔 ${(size / 1048576).toFixed(1)} MB（網頁版 commit ${commit}）`);
