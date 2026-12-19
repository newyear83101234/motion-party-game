// 數獨小森林・排行榜（雲端跟方塊爆破同一個 Supabase 專案，各用各的表）
// 這把是 Supabase 的「publishable key」：設計上就是公開給網頁用的，不是秘密。
// 資料表本身不給讀寫；只能呼叫 sd_submit / sd_board / sd_me 三個函式（伺服器檢查分數範圍、名字長度、每個身分只留最高分）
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
export function cut8(v) { return [...cleanName(v)].slice(0, 8).join(""); }

// ───── 分數 ─────
// 每一關：難度分 × 星星數 ＋ 速度加分（越快越多，最多再加一份難度分）；同一關只算自己最好的一次，全部加起來就是總分
export const WORLD_PTS = { a: 100, b: 200, c: 300 };
export const SEC_PER_BLANK = 20;   // 每個空格給 20 秒；超過就沒有速度加分（不會扣分）
export function levelPts(wid, blanks, stars, secs) {
  const w = WORLD_PTS[wid] || 0, s = Math.min(3, Math.max(0, stars | 0));
  if (!w || !s) return 0;
  const limit = Math.max(1, blanks * SEC_PER_BLANK);
  const speed = Number.isFinite(secs) && secs >= 0 ? Math.round(w * Math.max(0, 1 - secs / limit)) : 0;
  return w * s + speed;
}
export const MAX_PER_LEVEL = 1200;

async function rpc(fn, body, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 7000);
  try {
    const r = await fetch(NET.url + fn, { method: "POST", headers: { apikey: NET.key, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    if (!r.ok) throw new Error(fn + " HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const okMe = (r) => (r && Number.isFinite(r.rank) && Number.isFinite(r.best) && Number.isFinite(r.players) ? { rank: r.rank, best: r.best, players: r.players } : null);

// 送總分：成功回 { rank, best, players }；沒網路／被擋回 null（呼叫的人自己記著之後補送）
export async function submit(dev, name, score, levels) {
  try {
    const r = await rpc("sd_submit", { p_device: dev, p_name: cut8(name) || "玩家", p_score: Math.max(0, Math.round(score)), p_levels: Math.max(0, levels | 0) });
    return okMe(r && r[0]);
  } catch (e) { return null; }
}
// 前五名：回陣列 [{ name, score, levels, is_me }]；失敗回 null
export async function board(dev) {
  try {
    const rows = await rpc("sd_board", { p_limit: 5, p_device: dev });
    if (!Array.isArray(rows)) return null;
    return rows.filter((r) => r && typeof r === "object").map((r) => ({ name: cut8(r.name) || "玩家", score: Number(r.score) || 0, levels: Number(r.levels) || 0, is_me: !!r.is_me }));
  } catch (e) { return null; }
}
export async function me(dev) {
  try { const r = await rpc("sd_me", { p_device: dev }); return Array.isArray(r) ? okMe(r[0]) || false : null; }   // false＝連得上但還沒上榜
  catch (e) { return null; }
}
