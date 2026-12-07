/* Films and images uploaded in the dashboard. Drafts are not served here. */
import { withDb, row } from "../../_lib/db.js";
import { sendFile } from "../../_lib/files.js";

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed", { status: 405 });
  const path = new URL(request.url).pathname.slice(1);
  const m = await withDb(env, DB => row(DB, "SELECT * FROM media WHERE path = ? AND is_public = 1 AND file != ''", path));
  if (!m) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return sendFile(env, request, m, { "Cache-Control": "public, max-age=86400" });
}
