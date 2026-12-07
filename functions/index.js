/* The public homepage, filled with the content saved in the dashboard. */
import { withDb } from "./_lib/db.js";
import { loadSite, render, template } from "./_lib/site.js";

export async function onRequest({ request, env, next }) {
  if (request.method !== "GET" && request.method !== "HEAD") return next();
  const page = await template(env, request), html = await page.text();
  let body = html;
  try { body = render(html, await withDb(env, loadSite)); }
  catch (e) { console.error("Public page shows its original content:", e && e.message); }
  return new Response(request.method === "HEAD" ? null : body, { headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin"
  } });
}
