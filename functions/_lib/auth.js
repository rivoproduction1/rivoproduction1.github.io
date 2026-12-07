/* RIVO dashboard: one administrator, one login.
   The browser turns the password into a long key (PBKDF2, 600,000 rounds) and only sends that key.
   The database keeps a hash of the key, so neither the password nor anything that signs in is stored. */
import { UserError, row, run } from "./db.js";

const IDLE = 8 * 3600000, WINDOW = 15 * 60000;
const COOKIE = "rivo_admin";
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
/** Compares two texts without giving away, through timing, where they differ. */
async function same(a, b) {
  const [x, y] = await Promise.all([sha(String(a)), sha(String(b))]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
export const cookie = (token, secure) => `${COOKIE}=${token}; Path=/admin; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}${token ? "" : "; Max-Age=0"}`;

/** The signed-in session, or null. */
export async function session(DB, request) {
  const token = (new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})(?:;|$)`).exec(request.headers.get("Cookie") || "") || [])[1];
  if (!token) return null;
  const id = await sha(token), now = Date.now();
  // Joined with admin: if the account is removed, every session stops working
  const s = await row(DB, "SELECT s.*, a.email FROM sessions s JOIN admin a ON a.id = 1 WHERE s.token = ? AND s.seen > ?", id, now - IDLE);
  if (s && now - s.seen > 300000) await run(DB, "UPDATE sessions SET seen = ? WHERE token = ?", now, id);
  return s;
}
export const csrfOk = (s, given) => same(s.csrf, given || "");

async function open(DB) {
  const token = random(32), now = Date.now();
  await DB.batch([
    DB.prepare("DELETE FROM sessions WHERE seen < ?").bind(now - IDLE),
    DB.prepare("INSERT INTO sessions (token, csrf, seen) VALUES (?, ?, ?)").bind(await sha(token), random(32), now)
  ]);
  return token;
}
export const signOut = (DB, s) => run(DB, "DELETE FROM sessions WHERE token = ?", s.token);

/** Counts a try and refuses it if there were too many. The count and the check are one step. */
async function attempt(DB, request) {
  const raw = request.headers.get("CF-Connecting-IP") || "", now = Date.now();
  const ip = await sha(raw.includes(":") ? raw.split(":").slice(0, 4).join(":") : raw);      // one IPv6 home or office counts as one visitor
  const [, r] = await DB.batch([
    DB.prepare("DELETE FROM attempts WHERE at < ?").bind(now - WINDOW),
    DB.prepare("INSERT INTO attempts (ip, at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM attempts WHERE ip = ?1) < 8 AND (SELECT COUNT(*) FROM attempts) < 1000").bind(ip, now)
  ]);
  if (!r.meta.changes) throw new UserError("Too many attempts. Wait 15 minutes and try again.");
  return () => run(DB, "DELETE FROM attempts WHERE ip = ?", ip);
}

/** Which screen a visitor gets. Without an account, a one-time setup code is written to the database, where only its owner can read it. */
export async function view(DB, s) {
  if (s) return "app";
  if (await row(DB, "SELECT 1 FROM admin")) return "login";
  await run(DB, "INSERT OR IGNORE INTO setup (id, code) VALUES (1, ?)", random(12));
  return "setup";
}
/** The salt is not secret. It makes the password key unique to this website. */
export const salt = async DB => ({ salt: (await row(DB, "SELECT salt FROM admin"))?.salt || "" });

const key = (v, label = "password") => { if (!/^[a-f0-9]{64}$/.test(String(v || ""))) throw new UserError(`The ${label} could not be read. Reload the page and try again.`); return String(v); };
const saltOk = v => { if (!/^[a-f0-9]{32}$/.test(String(v || ""))) throw new UserError("Reload the page and try again."); return String(v); };
const mail = v => { v = String(v || "").trim(); if (v.length > 190 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v)) throw new UserError("Enter a valid email address."); return v; };

export async function setup(DB, request, v) {
  const clear = await attempt(DB, request);
  const email = mail(v.email), k = key(v.key), s = saltOk(v.salt);
  const code = await row(DB, "SELECT code FROM setup");
  if (!code || !await same(code.code, String(v.code || "").trim())) throw new UserError("That setup code is not correct.");
  const made = await run(DB, "INSERT OR IGNORE INTO admin (id, email, salt, hash) VALUES (1, ?, ?, ?)", email, s, await sha(k));
  if (!made.changes) throw new UserError("The administrator account already exists.");
  await DB.batch([DB.prepare("DELETE FROM setup"), DB.prepare("DELETE FROM sessions")]);
  await clear();
  return open(DB);
}

export async function login(DB, request, v) {
  const clear = await attempt(DB, request);
  const a = await row(DB, "SELECT * FROM admin");
  const [right, ok] = await Promise.all([same((a?.email || "").toLowerCase(), String(v.email || "").trim().toLowerCase()), same(a?.hash || "", await sha(key(v.key)))]);
  if (!a || !right || !ok) throw new UserError("Email or password is not correct.");
  await clear();
  return open(DB);
}

export async function changePassword(DB, request, v) {
  const clear = await attempt(DB, request);
  const a = await row(DB, "SELECT * FROM admin");
  if (!await same(a.hash, await sha(key(v.current)))) throw new UserError("Your current password is not correct.");
  await DB.batch([DB.prepare("UPDATE admin SET salt = ?, hash = ?").bind(saltOk(v.salt), await sha(key(v.key, "new password"))), DB.prepare("DELETE FROM sessions")]);
  await clear();
  return open(DB);      // other devices are signed out
}
