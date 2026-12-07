/* Cloudflare Pages ignores "send me part of this video" (Range) requests, which iPhones and Safari need.
   This answers them. GitHub Pages and Hostinger do this by themselves and ignore this file. */
export async function onRequest({ request, env }) {
  const range = request.headers.get("Range");
  if (request.method !== "GET" || !range) {
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    if (res.ok) headers.set("Accept-Ranges", "bytes");
    return new Response(res.body, { status: res.status, headers });
  }

  const res = await env.ASSETS.fetch(new Request(request.url));
  const size = Number(res.headers.get("Content-Length"));
  const m = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (res.status !== 200 || !size || !m || (!m[1] && !m[2])) return res;

  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  const headers = new Headers(res.headers);
  headers.set("Accept-Ranges", "bytes");
  if (start >= size || start > end) {
    await res.body.cancel();
    headers.delete("Content-Length");
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  const length = end - start + 1;
  headers.set("Content-Length", String(length));
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  if (length === size) return new Response(res.body, { status: 206, headers });

  // Skip to the first byte, pass on what was asked for, then stop reading
  const { readable, writable } = new FixedLengthStream(length);
  (async () => {
    const reader = res.body.getReader(), writer = writable.getWriter();
    let at = 0;
    try {
      while (at <= end) {
        const { done, value } = await reader.read();
        if (done) break;
        const from = Math.max(0, start - at), to = Math.min(value.length, end + 1 - at);
        if (from < to) await writer.write(value.subarray(from, to));
        at += value.length;
      }
      await writer.close();
    } catch (e) { await writer.abort(e).catch(() => {}); }      // the visitor closed the film
    await reader.cancel().catch(() => {});
  })();
  return new Response(readable, { status: 206, headers });
}
