/* RIVO dashboard. Nothing below "Administrator only" runs without a valid login. */
import { UserError, withDb, row, run } from "../_lib/db.js";
import { session, csrfOk, view, salt, setup, login, changePassword, signOut, cookie } from "../_lib/auth.js";
import { uploadStart, uploadChunk, uploadFinish, emptyTrash, sendFile } from "../_lib/files.js";
import { ACTIONS, state, backup, syncMedia, checkProject, checkSettings, text, number } from "../_lib/content.js";
import { esc, loadSite, render, template } from "../_lib/site.js";

const SAFE = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; media-src 'self' blob: https:; frame-src 'self' https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const reply = (x, status = 200, extra = {}) => new Response(JSON.stringify(x), { status, headers: { ...SAFE, "Content-Type": "application/json; charset=utf-8", ...extra } });
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { ...SAFE, "Content-Type": "text/html; charset=utf-8", ...extra } });

export async function onRequest(ctx) {
  const { request, env, next } = ctx, url = new URL(request.url), at = url.pathname.replace(/^\/admin\/?/, "");
  if (at === "admin.js" || at === "admin.css") return next();
  if (url.pathname === "/admin") return new Response(null, { status: 302, headers: { ...SAFE, Location: "/admin/" } });
  if (!["", "api", "preview"].includes(at)) return reply({ error: "Not found." }, 404);
  const post = request.method === "POST";
  if (!post && request.method !== "GET") return reply({ error: "Not allowed." }, 405);
  // Saving is only accepted from this website's own pages
  if (post && request.headers.get("Origin") !== url.origin) return reply({ error: "This request did not come from the dashboard." }, 403);
  try {
    return await withDb(env, async DB => {
      const s = await session(DB, request);
      if (at === "") return html(page(await view(DB, s), s ? s.csrf : ""), 200, { "Content-Security-Policy": CSP });
      if (at === "preview") return s ? preview(DB, env, request, s) : new Response(null, { status: 303, headers: { ...SAFE, Location: "/admin/" } });
      return api(ctx, DB, s, url, post);
    });
  } catch (e) {
    if (e instanceof UserError) return at === "preview" ? html(note(e.message), 422, { "X-Frame-Options": "SAMEORIGIN" }) : reply({ error: e.message }, 422);
    console.error("Dashboard:", e && e.stack || e);
    const why = "The dashboard can’t reach its database right now. Please try again in a moment.";
    return at === "api" ? reply({ error: why }, 500) : html(note(why), 503);
  }
}

async function api({ request, env, waitUntil }, DB, s, url, post) {
  const a = url.searchParams.get("a") || "", secure = url.protocol === "https:";

  /* Open to visitors */
  if (!post && a === "salt") return reply(await salt(DB));
  if (post && (a === "setup" || a === "login")) return reply({ ok: true }, 200, { "Set-Cookie": cookie(await (a === "setup" ? setup : login)(DB, request, await input(request)), secure) });

  /* Administrator only */
  if (!s) return reply({ error: "Please sign in again." }, 401);
  if (post && !await csrfOk(s, request.headers.get("X-CSRF"))) return reply({ error: "Your session has ended. Reload the page and sign in again." }, 403);
  const tidy = () => waitUntil(emptyTrash(env).catch(e => console.error("Clearing deleted files:", e && e.message)));

  if (!post) {
    if (a === "state") { tidy(); return reply({ state: await state(DB, s.email) }); }
    if (a === "file") return file(DB, env, request, url);
    if (a === "backup") return new Response(await backup(DB), { headers: { ...SAFE, "Content-Type": "application/sql; charset=utf-8", "Content-Disposition": `attachment; filename="rivo-backup-${new Date().toISOString().slice(0, 10)}.sql"` } });
    return reply({ error: "Not found." }, 404);
  }
  if (a === "upload_chunk") return reply(await uploadChunk(env, url.searchParams.get("id"), Number(url.searchParams.get("offset")), request));
  const v = await input(request);
  if (a === "logout") { await signOut(DB, s); return reply({ ok: true }, 200, { "Set-Cookie": cookie("", secure) }); }
  if (a === "password") return reply({ ok: true }, 200, { "Set-Cookie": cookie(await changePassword(DB, request, v), secure) });
  if (a === "upload_start") return reply(await uploadStart(env, { name: text(v, "name", 200, "File name", true), size: v.size, kind: v.kind === "video" ? "video" : "image", stamp: text(v, "stamp", 100, "File date") }));
  if (a === "preview") {      // checked and kept with this login only, then shown by /admin/preview
    if (v.project) await checkProject(DB, v.project); else if (v.settings) await checkSettings(DB, v.settings.k, v.settings.v);
    await run(DB, "UPDATE sessions SET draft = ? WHERE token = ?", JSON.stringify(v), s.token);
    return reply({ ok: true });
  }
  let out;
  if (a === "upload_finish") out = await uploadFinish(env, { id: v.id, width: number(v, "width", "Width"), height: number(v, "height", "Height"), duration: text(v, "duration", 8, "Length") });
  else if (Object.hasOwn(ACTIONS, a)) out = await ACTIONS[a](DB, v);
  else return reply({ error: "Not found." }, 404);
  await syncMedia(DB);
  tidy();
  return reply({ ...(out && "id" in out || out && "media_id" in out ? out : {}), state: await state(DB, s.email) });
}
async function input(request) { try { const v = JSON.parse(await request.text()); return v && typeof v === "object" ? v : {}; } catch { return {}; } }

/** Shows or downloads a file inside the dashboard, including drafts. */
async function file(DB, env, request, url) {
  const m = await row(DB, "SELECT * FROM media WHERE id = ?", Number(url.searchParams.get("id")) || 0);
  if (!m) return reply({ error: "Not found." }, 404);
  if (!m.file) return new Response(null, { status: 302, headers: { ...SAFE, Location: "/" + m.path } });
  const name = m.path.split("/").pop();
  return sendFile(env, request, m, { "Cache-Control": "private, max-age=3600", ...(url.searchParams.has("save") ? { "Content-Disposition": `attachment; filename="${name}"` } : {}) });
}

/** The real website with changes that are not saved yet. */
async function preview(DB, env, request, s) {
  const v = JSON.parse(s.draft);
  const site = await loadSite(DB), path = async id => { const m = id && await row(DB, "SELECT * FROM media WHERE id = ?", id); return !m ? "" : m.file && !m.is_public ? `/admin/api?a=file&id=${m.id}` : "/" + m.path; };
  let go = "";
  if (v.project) {
    const p = await checkProject(DB, v.project), id = parseInt(v.project.id, 10) || 0;
    const c = await row(DB, "SELECT slug FROM categories WHERE id = ?", p.category_id);
    const film = { ...p, id, slug: c.slug, video_path: await path(p.video_id), thumb_path: await path(p.thumb_id) };
    const i = site.projects.findIndex(x => x.id === id);
    if (i < 0) site.projects.unshift(film); else site.projects[i] = film;
    go = p.featured ? `document.querySelector("#work").scrollIntoView({behavior:"instant"})` : `showCategory(${JSON.stringify(c.slug)});document.querySelector("#categories").scrollIntoView({behavior:"instant"})`;
  } else if (v.settings) {
    const k = v.settings.k;
    site[k] = await checkSettings(DB, k, v.settings.v);
    if (k === "about") site.portrait = { ...await row(DB, "SELECT width, height FROM media WHERE id = ?", site.about.portrait), path: await path(site.about.portrait) };
    const to = { about: "#about", stats: "#about .feats", contact: "#contact", social: "#contact" }[k];
    if (to) go = `document.querySelector("${to}").scrollIntoView({behavior:"instant"})`;
  }
  const bar = `<script>document.documentElement.classList.add("seen");${go}</script>`;
  const body = render(await (await template(env, request)).text(), site).replace(/(src|href|poster)="media\//g, '$1="/media/').replace(/"(thumbnail|video)":"media\//g, '"$1":"/media/').replace("</body>", () => bar + "</body>");
  return html(body, 200, { "X-Frame-Options": "SAMEORIGIN" });      // shown inside the dashboard
}

const note = t => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>RIVO Dashboard</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1C110B;color:#F4EDE0;font:17px/1.5 system-ui"><p style="padding:24px;max-width:40ch">${esc(t)}</p></body></html>`;
const page = (which, csrf) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="csrf" content="${esc(csrf)}">
<title>RIVO Dashboard</title>
<base href="/admin/">
<link rel="icon" href="/media/favicon.svg" type="image/svg+xml">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@300;400;600&family=Cormorant+Garamond:ital,wght@1,500&family=Instrument+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="admin.css">
</head>
<body data-view="${which}">
<div id="root"></div>
<div id="toasts" role="status" aria-live="polite"></div>
<noscript>The dashboard needs JavaScript.</noscript>
<script src="admin.js"></script>
</body>
</html>`;
