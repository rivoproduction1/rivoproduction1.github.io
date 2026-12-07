/* RIVO dashboard: the database. Tables and the starting content are created by themselves on first use. */
import { SEED } from "./seed.js";

export class UserError extends Error {}      // a message that is safe to show in the dashboard

const TABLES = [
  // id is always 1, so a second administrator is impossible
  `CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS setup (id INTEGER PRIMARY KEY CHECK (id = 1), code TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, csrf TEXT NOT NULL, seen INTEGER NOT NULL, draft TEXT NOT NULL DEFAULT '{}')`,
  `CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, blurb TEXT NOT NULL DEFAULT '', name_ar TEXT NOT NULL DEFAULT '', blurb_ar TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0)`,
  // file is empty for the films that came with the website, and names the stored pieces for uploads
  `CREATE TABLE IF NOT EXISTS media (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL, path TEXT NOT NULL UNIQUE, file TEXT NOT NULL DEFAULT '', is_public INTEGER NOT NULL DEFAULT 0, mime TEXT NOT NULL, size INTEGER NOT NULL, width INTEGER NOT NULL DEFAULT 0, height INTEGER NOT NULL DEFAULT 0, duration TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, file TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, have INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS trash (file TEXT PRIMARY KEY, size INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, title_ar TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', description_ar TEXT NOT NULL DEFAULT '', client TEXT NOT NULL DEFAULT '', year TEXT NOT NULL DEFAULT '', duration TEXT NOT NULL DEFAULT '', category_id INTEGER NOT NULL REFERENCES categories (id), video_id INTEGER REFERENCES media (id), video_url TEXT NOT NULL DEFAULT '', thumb_id INTEGER REFERENCES media (id), featured INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)`
];

async function init(DB) {
  // The starting content goes in only once: deleted projects must never come back
  const fresh = !await DB.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settings'").first();
  const jobs = TABLES.map(t => DB.prepare(t));
  if (fresh) for (const [table, { cols, rows }] of Object.entries(SEED))
    jobs.push(DB.prepare(`INSERT OR IGNORE INTO ${table} (${cols}) SELECT ${cols.split(",").map((_, i) => `json_extract(value, '$[${i}]')`).join(", ")} FROM json_each(?)`).bind(JSON.stringify(rows)));
  await DB.batch(jobs);
}

/** Runs some database work. Creates the tables first if this is a brand-new database. */
export async function withDb(env, work) {
  if (!env.DB) throw new Error("No database is connected");
  try { return await work(env.DB); }
  catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await init(env.DB);
    return work(env.DB);
  }
}

export const rows = async (DB, sql, ...args) => (await DB.prepare(sql).bind(...args).all()).results;
export const row = (DB, sql, ...args) => DB.prepare(sql).bind(...args).first();
export const run = async (DB, sql, ...args) => (await DB.prepare(sql).bind(...args).run()).meta;

/** Splits a YouTube address into its id and shape. Returns null for anything else. */
export function youtube(url) {
  const m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(url);
  return m && { id: m[1], tall: url.includes("/shorts/") };
}
