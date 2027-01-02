import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

const COOKIE = "him_session";
const STATE = "him_oauth";
const YEAR = 60 * 60 * 24 * 400;

export function kakaoReady() {
  return !!(process.env.KAKAO_REST_KEY && process.env.KAKAO_CLIENT_SECRET && sessionSecret());
}

function sessionSecret() {
  return process.env.SESSION_SECRET || "";
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

export function siteOrigin(req) {
  const url = new URL(req.url);
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return url.origin;
  return (process.env.URL || process.env.DEPLOY_PRIME_URL || url.origin).replace(/\/$/, "");
}

export function redirectUri(req) {
  return siteOrigin(req) + "/api/kakao/callback";
}

export function parseCookies(req) {
  const out = {};
  String(req.headers.get("cookie") || "").split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i < 0) return;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function cookie(name, value, maxAge) {
  const secure = process.env.NODE_ENV === "production" || process.env.NETLIFY === "true" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearCookie(name) {
  return cookie(name, "", 0);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", sessionSecret()).update(body).digest("base64url");
  return body + "." + sig;
}

function unsign(token) {
  if (!token || !sessionSecret()) return null;
  const i = token.lastIndexOf(".");
  if (i < 0) return null;
  const body = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expect = crypto.createHmac("sha256", sessionSecret()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")); }
  catch (e) { return null; }
}

export function makeState() {
  return crypto.randomBytes(16).toString("hex");
}

export function stateCookie(state) {
  return cookie(STATE, state, 600);
}

export function readState(req) {
  return parseCookies(req)[STATE] || "";
}

export function cleanPhoto(url) {
  try {
    const next = new URL(String(url || "").replace(/^http:\/\//i, "https://"));
    if (next.protocol !== "https:") return "";
    if (!/(^|\.)kakaocdn\.net$/i.test(next.hostname) && !/(^|\.)kakao\.com$/i.test(next.hostname)) return "";
    return next.toString().slice(0, 500);
  } catch (e) {
    return "";
  }
}

export function sessionCookie(user) {
  return cookie(COOKIE, sign({
    id: String(user.id),
    name: String(user.name || "").slice(0, 30),
    photo: cleanPhoto(user.photo),
    exp: Date.now() + YEAR * 1000
  }), YEAR);
}

export function clearSessionCookies() {
  return [clearCookie(COOKIE), clearCookie(STATE)];
}

export function readSession(req) {
  const data = unsign(parseCookies(req)[COOKIE]);
  if (!data || !data.id || !data.exp || data.exp < Date.now()) return null;
  return { id: String(data.id), name: String(data.name || ""), photo: cleanPhoto(data.photo) };
}

// Keep login photos separate so progress sync from an older device cannot overwrite them.
export async function latestPhoto(store, id, fallback) {
  const record = await store.get("kakao-photo:" + id, { type: "json" });
  // An empty photo from Kakao explicitly supersedes older snapshots.
  return cleanPhoto(record?.photo ?? await fallback());
}

export function progressStore() {
  return getStore({ name: "him-progress", consistency: "strong" });
}

export function groupStore() {
  return getStore({ name: "him-group", consistency: "strong" });
}

export function cleanMeta(meta) {
  const src = meta && typeof meta === "object" ? meta : {};
  const read = {};
  Object.keys(src.read || {}).forEach((id) => { if (src.read[id]) read[id] = true; });
  const notes = {};
  Object.keys(src.notes || {}).forEach((id) => {
    const item = src.notes[id] || {};
    const text = String(item.text || "").trim().slice(0, 280);
    if (!text) return;
    notes[id] = { text, name: String(item.name || "").slice(0, 30), at: +item.at || Date.now() };
  });
  const shared = {};
  Object.keys(src.shared || {}).forEach((id) => { if (src.shared[id]) shared[id] = true; });
  const days = Array.isArray(src.days) ? src.days.map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(0, 400) : [];
  return { days, read, notes, shared };
}

export function cleanSettings(settings) {
  const src = settings && typeof settings === "object" ? settings : {};
  const size = ["s", "m", "l"].includes(src.size) ? src.size : "m";
  const rate = ["s", "m", "l"].includes(src.rate) ? src.rate : "m";
  const lang = src.lang === "en" ? "en" : src.lang === "ko" ? "ko" : null;
  const program = src.program === "web" || src.program === "esv" ? "esv" : ["krv", "woori"].includes(src.program) ? "woori" : null;
  return { lang, program, size, rate, name: String(src.name || "").slice(0, 30) };
}

// Keep only verse coordinates and state. An empty mark records a removal.
export function mergeMarks(previous, incoming) {
  const marks = { ...previous };
  for (const [key, entry] of Object.entries(incoming || {})) {
    if (!/^(?:[0-9]|[1-5]\d|6[0-5]):[1-9]\d{0,2}:[1-9]\d{0,2}$/.test(key)) continue;
    if (!Number.isSafeInteger(entry?.at) || entry.at <= (marks[key]?.at || 0)) continue;
    const color = ["yellow", "green", "blue", "pink", "purple"].includes(entry.color) ? entry.color : "";
    marks[key] = { color, bookmark: entry.bookmark === true, at: entry.at };
  }
  return marks;
}

// Use one calendar day for the whole community, including daylight saving changes.
export const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" });
// Find the next Pacific midnight even on 23- and 25-hour days.
export function nextMidnight(now, today) {
  let low = now, high = now + 26 * 3600000;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (calendar.format(mid) === today) low = mid;
    else high = mid;
  }
  return high;
}
