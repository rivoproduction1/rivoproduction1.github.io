/* RIVO dashboard: checking and saving projects, categories and website text. */
import { UserError, row, rows, run, youtube } from "./db.js";
import { SOCIAL, readSettings } from "./site.js";
import { MAX_VIDEO_MB, STORAGE } from "./files.js";

/* ---------- Checking input ---------- */
const arr = v => Array.isArray(v) ? v : [], obj = v => v && typeof v === "object" ? v : {};
export function text(o, k, max, label, required) {
  let v = o[k] ?? "";
  v = typeof v === "string" || typeof v === "number" ? String(v).replace(/\r/g, "").trim() : "";
  if (required && !v) throw new UserError(`${label} is required.`);
  if ([...v].length > max) throw new UserError(`${label} can have at most ${max} characters.`);
  return v;
}
const need = (o, k, max, label) => text(o, k, max, label, true);
function lines(o, k, count, max, label) {
  const v = arr(o[k]).map(x => text({ x }, "x", max, label)).filter(Boolean);
  if (!v.length) throw new UserError(`${label} can’t be empty.`);
  if (v.length > count) throw new UserError(`${label} can have at most ${count} entries.`);
  return v;
}
/** Arabic lists match the English list line by line, or stay empty. */
function linesAr(o, k, english, max, label) {
  if (!arr(o[k]).some(Boolean)) return [];
  const v = lines(o, k, 12, max, label);
  if (v.length !== english.length) throw new UserError(`${label} has ${v.length} entries, but the English has ${english.length}. Use the same number, or leave the Arabic empty.`);
  return v;
}
export function number(o, k, label) {
  const v = String(o[k] ?? "").trim();
  if (!/^\d{1,7}$/.test(v)) throw new UserError(`${label} must be a whole number.`);
  return +v;
}
async function mediaId(DB, v, kind) {
  const id = parseInt(v, 10) || 0;
  if (!id) return null;
  if (!await row(DB, "SELECT 1 FROM media WHERE id = ? AND kind = ?", id, kind)) throw new UserError("The chosen file no longer exists.");
  return id;
}

/* ---------- Projects ---------- */
const ready = p => {
  if (!p.video_id && !p.video_url) throw new UserError("Add a video before publishing.");
  if (!p.thumb_id) throw new UserError("Add a thumbnail before publishing.");
};
export async function checkProject(DB, v) {
  const url = text(v, "video_url", 500, "Video link");
  if (url && !youtube(url) && !/^https:\/\/[^\s"<>\\]+\.mp4(\?[^\s"<>\\]*)?$/i.test(url)) throw new UserError("Use a YouTube link, or a direct https:// link that ends in .mp4.");
  const cat = parseInt(v.category_id, 10) || 0;
  if (!await row(DB, "SELECT 1 FROM categories WHERE id = ?", cat)) throw new UserError("Choose a category.");
  const year = text(v, "year", 4, "Year"), duration = text(v, "duration", 8, "Length");
  if (year && !/^(19|20)\d\d$/.test(year)) throw new UserError("Enter the year as four digits, or leave it empty.");
  if (duration && !/^\d{1,2}(:\d\d){1,2}$/.test(duration)) throw new UserError("Enter the length like 01:30, or leave it empty.");
  return {
    title: need(v, "title", 150, "Title"), title_ar: text(v, "title_ar", 150, "Arabic title"),
    description: text(v, "description", 600, "Description"), description_ar: text(v, "description_ar", 600, "Arabic description"),
    client: text(v, "client", 120, "Client"), year, duration, category_id: cat,
    video_id: url ? null : await mediaId(DB, v.video_id, "video"), video_url: url, thumb_id: await mediaId(DB, v.thumb_id, "image"),
    featured: v.featured ? 1 : 0, published: v.published ? 1 : 0
  };
}
async function project_save(DB, v) {
  const p = await checkProject(DB, v), id = parseInt(v.id, 10) || 0, k = Object.keys(p);
  if (p.published) ready(p);
  if (id) {
    const m = await run(DB, `UPDATE projects SET ${k.map(x => x + " = ?").join(", ")}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, ...Object.values(p), id);
    if (!m.changes) throw new UserError("This project no longer exists.");
    return { id };
  }
  // New projects go first
  const m = await run(DB, `INSERT INTO projects (${k.join(", ")}, position) VALUES (${k.map(() => "?").join(", ")}, (SELECT COALESCE(MIN(position), 1) - 1 FROM projects))`, ...Object.values(p));
  return { id: m.last_row_id };
}
async function project_flag(DB, v) {
  if (v.flag !== "published" && v.flag !== "featured") throw new UserError("Unknown option.");
  const p = await row(DB, "SELECT * FROM projects WHERE id = ?", parseInt(v.id, 10) || 0);
  if (!p) throw new UserError("This project no longer exists.");
  if (v.flag === "published" && v.on) ready(p);
  await run(DB, `UPDATE projects SET ${v.flag} = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, v.on ? 1 : 0, p.id);
}
async function project_delete(DB, v) {
  const p = await row(DB, "SELECT * FROM projects WHERE id = ?", parseInt(v.id, 10) || 0);
  if (!p) return;
  await run(DB, "DELETE FROM projects WHERE id = ?", p.id);
  if (v.files) for (const m of [p.video_id, p.thumb_id]) if (m && !await used(DB, m)) await remove(DB, m);
}
const order = table => (DB, v) => {
  const ids = arr(v.ids).map(x => parseInt(x, 10) || 0).slice(0, 2000);
  return run(DB, `UPDATE ${table} SET position = (SELECT key + 1 FROM json_each(?1) WHERE value = ${table}.id) WHERE id IN (SELECT value FROM json_each(?1))`, JSON.stringify(ids));
};

/* ---------- Files ---------- */
const PORTRAIT = "(SELECT json_extract(v, '$.portrait') FROM settings WHERE k = 'about')";
const used = (DB, id) => row(DB, `SELECT 1 FROM media m WHERE m.id = ? AND (m.id IS ${PORTRAIT} OR EXISTS (SELECT 1 FROM projects p WHERE p.video_id = m.id OR p.thumb_id = m.id))`, id);
/** Visitors can open a file only while something published uses it. */
export const syncMedia = DB => run(DB, `UPDATE media SET is_public = NOT is_public WHERE is_public != (id IS ${PORTRAIT} OR EXISTS (SELECT 1 FROM projects p WHERE p.published = 1 AND (p.video_id = media.id OR p.thumb_id = media.id)))`);
const remove = (DB, id) => DB.batch([
  DB.prepare("INSERT OR IGNORE INTO trash (file, size) SELECT file, size FROM media WHERE id = ? AND file != ''").bind(id),
  DB.prepare("DELETE FROM media WHERE id = ?").bind(id)
]);
async function media_delete(DB, v) {
  const id = parseInt(v.id, 10) || 0;
  if (await used(DB, id)) throw new UserError("This file is in use. Remove it from its project first.");
  await remove(DB, id);
}
/** Puts a new file everywhere the old one is used, then deletes the old upload. Films that came with the website stay in the library. */
async function media_replace(DB, v) {
  const old = await row(DB, "SELECT * FROM media WHERE id = ?", parseInt(v.id, 10) || 0), now = await row(DB, "SELECT * FROM media WHERE id = ?", parseInt(v.by, 10) || 0);
  if (!old || !now || old.kind !== now.kind || old.id === now.id) throw new UserError("The chosen file no longer exists.");
  await DB.batch(old.kind === "video"
    ? [DB.prepare("UPDATE projects SET video_id = ?, duration = ?, updated_at = CURRENT_TIMESTAMP WHERE video_id = ?").bind(now.id, now.duration, old.id)]
    : [DB.prepare("UPDATE projects SET thumb_id = ?, updated_at = CURRENT_TIMESTAMP WHERE thumb_id = ?").bind(now.id, old.id),
       DB.prepare("UPDATE settings SET v = json_set(v, '$.portrait', ?) WHERE k = 'about' AND json_extract(v, '$.portrait') = ?").bind(now.id, old.id)]);
  if (old.file) await remove(DB, old.id);
}

/* ---------- Categories ---------- */
async function category_save(DB, v) {
  const a = [need(v, "name", 80, "Name"), text(v, "blurb", 200, "Short description"), text(v, "name_ar", 80, "Arabic name"), text(v, "blurb_ar", 200, "Arabic short description")], id = parseInt(v.id, 10) || 0;
  if (id) return void await run(DB, "UPDATE categories SET name = ?, blurb = ?, name_ar = ?, blurb_ar = ? WHERE id = ?", ...a, id);
  const slug = "c" + [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(16).padStart(2, "0")).join("");
  await run(DB, "INSERT INTO categories (name, blurb, name_ar, blurb_ar, slug, position) VALUES (?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM categories))", ...a, slug);
}
async function category_delete(DB, v) {
  const id = parseInt(v.id, 10) || 0, c = await row(DB, "SELECT (SELECT COUNT(*) FROM projects WHERE category_id = ?) AS films, (SELECT COUNT(*) FROM categories) AS cats", id);
  if (c.films) throw new UserError(`This category still has ${c.films} project${c.films === 1 ? "" : "s"}. Move them to another category first.`);
  if (c.cats < 2) throw new UserError("Keep at least one category.");
  await run(DB, "DELETE FROM categories WHERE id = ?", id);
}

/* ---------- Website text (Arabic is always optional) ---------- */
const TEXTS = [["button", 40, "Button"], ["work_title", 80, "Selected Work title"], ["work_intro", 200, "Selected Work text"], ["cats_title", 80, "Categories title"], ["cats_intro", 200, "Categories text"], ["contact_title", 100, "Contact title"], ["contact_text", 300, "Contact text"]];
const pairs = (v, a, list) => ({
  ...Object.fromEntries(list.map(([k, n, l]) => [k, need(v, k, n, l)])),
  ar: Object.fromEntries(list.map(([k, n, l]) => [k, text(a, k, n, "Arabic " + l.toLowerCase())]))
});
export async function checkSettings(DB, k, input) {
  const v = obj(input), a = obj(v.ar);
  switch (k) {
    case "home": return pairs(v, a, [["first", 40, "First name"], ["last", 40, "Last name"], ["role", 80, "Role"], ["headline", 160, "Headline"]]);
    case "texts": return pairs(v, a, TEXTS);
    case "about": {
      const o = { heading: need(v, "heading", 80, "Heading"), lead: need(v, "lead", 500, "Introduction"), paragraphs: lines(v, "paragraphs", 8, 1200, "Biography"),
        skills: lines(v, "skills", 12, 60, "Skills"), software: lines(v, "software", 8, 60, "Software"), portrait: await mediaId(DB, v.portrait, "image") };
      if (!o.portrait) throw new UserError("Choose a portrait.");
      return { ...o, ar: { heading: text(a, "heading", 80, "Arabic heading"), lead: text(a, "lead", 500, "Arabic introduction"),
        paragraphs: linesAr(a, "paragraphs", o.paragraphs, 1200, "Arabic biography"), skills: linesAr(a, "skills", o.skills, 60, "Arabic skills") } };
    }
    case "stats": {
      const i = arr(v.items).map(obj), ia = arr(a.items).map(obj);
      if (i.length !== 2) throw new UserError("Both statistics are required.");
      return { years: number(v, "years", "Years"), years_label: need(v, "years_label", 60, "Years label"),
        items: i.map(x => ({ n: number(x, "n", "Number"), label: need(x, "label", 40, "Label"), text: text(x, "text", 200, "Text") })),
        ar: { years_label: text(a, "years_label", 60, "Arabic years label"), items: i.map((_, n) => ({ label: text(obj(ia[n]), "label", 40, "Arabic label"), text: text(obj(ia[n]), "text", 200, "Arabic text") })) } };
    }
    case "contact": {
      const o = { phone: need(v, "phone", 30, "WhatsApp number"), instagram: need(v, "instagram", 60, "Instagram").replace(/^@/, ""), email: need(v, "email", 190, "Email") };
      if (!/^\+[\d ()-]{8,}$/.test(o.phone)) throw new UserError("Enter the WhatsApp number with its country code, like +20 109 588 9282.");
      if (!/^[\w.]{1,30}$/.test(o.instagram)) throw new UserError("Enter only your Instagram username.");
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(o.email)) throw new UserError("Enter a valid email address.");
      return o;
    }
    case "social": return Object.fromEntries(Object.entries(SOCIAL).map(([s, label]) => {
      const u = text(v, s, 300, label);
      if (u && !new RegExp(`^https://([\\w-]+\\.)*${s}\\.(com|net)/[^\\s"<>\\\\]+$`, "i").test(u)) throw new UserError(`Paste the full ${label} address, starting with https://, or leave it empty.`);
      return [s, u];
    }));
    case "seo": return { title: need(v, "title", 70, "Page title"), description: need(v, "description", 300, "Google description"), share_title: need(v, "share_title", 90, "Link preview title"), share_description: need(v, "share_description", 200, "Link preview text") };
    default: throw new UserError("Unknown setting.");
  }
}
const settings_save = async (DB, v) => { const out = await checkSettings(DB, v.k, v.v); await run(DB, "INSERT OR REPLACE INTO settings (k, v) VALUES (?, ?)", v.k, JSON.stringify(out)); };

export const ACTIONS = { project_save, project_flag, project_delete, category_save, category_delete, settings_save, media_delete, media_replace, projects_order: order("projects"), categories_order: order("categories") };

/** Everything the dashboard shows. */
export async function state(DB, email) {
  const [projects, categories, media, settings] = (await DB.batch([
    DB.prepare("SELECT * FROM projects ORDER BY position, id"), DB.prepare("SELECT * FROM categories ORDER BY position, id"),
    DB.prepare(`SELECT id, kind, name, path, file != '' AS uploaded, size, width, height, duration, is_public, created_at, (id IS ${PORTRAIT} OR EXISTS (SELECT 1 FROM projects p WHERE p.video_id = media.id OR p.thumb_id = media.id)) AS used FROM media ORDER BY id DESC`),
    DB.prepare("SELECT k, v FROM settings")
  ])).map(r => r.results);
  return { projects, categories, media, settings: readSettings(settings), email, max_video_mb: MAX_VIDEO_MB, storage: { used: media.reduce((n, m) => n + (m.uploaded ? m.size : 0), 0), limit: STORAGE } };
}

/** A copy of the content that phpMyAdmin can import into the Hostinger version. The login is not included. */
export async function backup(DB) {
  const T = {
    categories: "id, slug, name, blurb, name_ar, blurb_ar, position",
    media: "id, kind, name, path, is_public, mime, size, width, height, duration, created_at",
    projects: "id, title, title_ar, description, description_ar, client, year, duration, category_id, video_id, video_url, thumb_id, featured, published, position, created_at, updated_at",
    settings: "k, v"
  };
  const q = x => x === null ? "NULL" : typeof x === "number" ? String(x) : "'" + String(x).replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";
  let out = `-- RIVO Production content backup, ${new Date().toISOString()}\n-- Import in phpMyAdmin (Hostinger version). Videos and images are separate files.\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\nSTART TRANSACTION;\n`;
  for (const t in T) out += `DELETE FROM \`${t}\`;\n`;
  for (const t in T) for (const r of await rows(DB, `SELECT ${T[t]} FROM ${t}`)) out += `INSERT INTO \`${t}\` (${T[t]}) VALUES (${Object.values(r).map(q).join(", ")});\n`;
  return out + "COMMIT;\nSET FOREIGN_KEY_CHECKS = 1;\n";
}
