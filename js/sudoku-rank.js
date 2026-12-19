// 數獨小森林・排行榜（雲端跟方塊爆破同一個 Supabase 專案，各用各的表）
// 12-19 阿葉定案：每一關各自排名，比「這一關花了多久」，時間越短名次越前面。
// 這把是 Supabase 的「publishable key」：設計上就是公開給網頁用的，不是秘密。
// 資料表本身不給讀寫；只能呼叫 sd_time_submit / sd_time_board / sd_time_me 三個函式（伺服器檢查關卡、秒數範圍、名字長度；每個身分每關只留最快的一次）
const NET = { url: "https://vtfkmvnksnzxrlpmhidv.supabase.co/rest/v1/rpc/", key: "sb_publishable_v9oBuj-TyonYOCt0IzPDnA_73o1DPNT" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TEST_PRE = "00000000-0000-4000-8000-";   // 測試用身分：伺服器不讓它上榜
// 自動化測試開的瀏覽器、還有在自己電腦上開（localhost）的，一律用測試身分，不會弄髒真的排行榜
export const IS_TEST = !!(typeof navigator !== "undefined" && navigator.webdriver) || (typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname));

function randHex(n) { return [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join(""); }
export function newId() {
  if (IS_TEST) return TEST_PRE + randHex(6);
  try { return crypto.randomUUID(); } catch (e) {
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
}
export function okId(v) { return typeof v === "string" && UUID_RE.test(v) && (!IS_TEST || v.startsWith(TEST_PRE)); }

// 名字：去掉看不見的字元（零寬、文字方向控制…），最多 8 個字
function invisible(ch) {
  const c = ch.codePointAt(0);
  return c < 32 || c === 127 || (c >= 0x200b && c <= 0x200f) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2064) || (c >= 0x2066 && c <= 0x2069) || c === 0xfeff;
}
export function cleanName(v) { return [...String(v == null ? "" : v)].filter((ch) => !invisible(ch)).join("").trim().slice(0, 24); }
export function cut8(v) { return [...cleanName(v)].slice(0, 8).join("").trim(); }

// 名字就是帳號：同一個名字在哪一台都算同一個人 → 身分直接從名字算出來（不分大小寫、全形半形）
const idCache = new Map();
function fallbackHex(str) {   // 沒有 crypto.subtle 的舊瀏覽器用：四組 FNV 湊 32 個十六進位字
  let out = "";
  for (let k = 0; k < 4; k++) { let h = (0x811c9dc5 ^ (k * 0x9e3779b1)) >>> 0; for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } out += h.toString(16).padStart(8, "0"); }
  return out;
}
// 比對用的名字：英文不分大小寫、全形半形當一樣（AAS、aas、aAs 是同一個帳號）
export function nameKey(name) {
  let key = cut8(name);
  try { key = key.normalize("NFKC"); } catch (e) { /* 很舊的瀏覽器沒有 normalize */ }
  return key.toLowerCase();
}
export async function idFor(name) {
  const key = "sudoku-forest:" + nameKey(name);
  if (idCache.has(key)) return idCache.get(key);
  let hex;
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
    hex = [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  } catch (e) { hex = fallbackHex(key); }
  const id = IS_TEST ? TEST_PRE + hex.slice(0, 12)
    : hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-4" + hex.slice(13, 16) + "-" + "89ab"[parseInt(hex[16], 16) & 3] + hex.slice(17, 20) + "-" + hex.slice(20, 32);
  idCache.set(key, id);
  return id;
}
// 跟雲端對星星：送這台的 { "a-0": 3, … }，回合併後的（每關取比較多的）；失敗回 null
export async function progSync(dev, name, stars) {
  try {
    const r = await rpc("sd_prog_sync", { p_device: dev, p_name: cut8(name) || "玩家", p_stars: stars && typeof stars === "object" ? stars : {} }, 5000);
    return r && typeof r === "object" && !Array.isArray(r) ? r : null;
  } catch (e) { return null; }
}

// ───── 時間 ─────
export const HINT_SECS = 30;   // 用「提示」讓波波代填一格：成績加 30 秒（只是指出哪一格、自己填的不加）
export const MIN_SECS = 5, MAX_SECS = 86400;
export const LEVEL_RE = /^[abc]-([0-9]|1[01])$/;
export function finalSecs(secs, hintFills) {
  const s = (Number.isFinite(secs) && secs > 0 ? Math.floor(secs) : 0) + Math.max(0, hintFills | 0) * HINT_SECS;
  return Math.min(MAX_SECS, Math.max(MIN_SECS, s));
}
export function fmtTime(secs) {
  const s = Math.min(MAX_SECS, Math.max(0, Math.floor(Number(secs) || 0))), m = Math.floor(s / 60);
  return m + ":" + String(s % 60).padStart(2, "0");
}

async function rpc(fn, body, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 7000);
  try {
    const r = await fetch(NET.url + fn, { method: "POST", headers: { apikey: NET.key, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    if (!r.ok) { const err = new Error(fn + " HTTP " + r.status); err.status = r.status; throw err; }
    return await r.json();
  } finally { clearTimeout(t); }
}
const okMe = (r) => (r && Number.isFinite(r.rank) && Number.isFinite(r.best) && Number.isFinite(r.players) ? { rank: r.rank, best: r.best, players: r.players } : null);

// 送這一關的時間：成功回 { rank, best（自己這關最快幾秒）, players }；沒網路／被擋回 null（呼叫的人自己記著之後補送）
export async function submit(dev, name, level, secs) { return (await submitEx(dev, name, level, secs)).r; }
// 補送用：{ ok, r, drop }；drop＝伺服器明確說這筆不收（4xx），不用再送
export async function submitEx(dev, name, level, secs) {
  if (!LEVEL_RE.test(level)) return { ok: false, r: null, drop: true };
  try {
    const r = await rpc("sd_time_submit", { p_device: dev, p_name: cut8(name) || "玩家", p_level: level, p_secs: Math.min(MAX_SECS, Math.max(MIN_SECS, Math.round(secs))) });
    const m = okMe(r && r[0]);
    return { ok: !!m, r: m, drop: false };
  } catch (e) { return { ok: false, r: null, drop: e && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429 }; }
}
// 這一關最快的五位：回陣列 [{ name, secs, is_me }]；失敗回 null
export async function board(level, dev) {
  if (!LEVEL_RE.test(level)) return null;
  try {
    const rows = await rpc("sd_time_board", { p_level: level, p_limit: 5, p_device: dev });
    if (!Array.isArray(rows)) return null;
    return rows.filter((r) => r && typeof r === "object" && (typeof r.secs === "number" || typeof r.secs === "string") && Number(r.secs) >= 1 && Number(r.secs) <= MAX_SECS).map((r) => ({ name: cut8(r.name) || "玩家", secs: Number(r.secs), is_me: !!r.is_me }));
  } catch (e) { return null; }
}
export async function me(level, dev) {
  if (!LEVEL_RE.test(level)) return null;
  try { const r = await rpc("sd_time_me", { p_level: level, p_device: dev }); return Array.isArray(r) ? okMe(r[0]) || false : null; }   // false＝連得上但這一關還沒有成績
  catch (e) { return null; }
}
