/* Cloudflare Pages ignores "send me part of this video" (Range) requests, which iPhones and Safari need.
   This answers them. GitHub Pages and Hostinger do this by themselves and ignore this file. */
// Cloudflare does not pass on file sizes here. A film missing from this list still works, only less efficiently.
const SIZES = {
  "bemart-lucky-letter-box.mp4": 23470690,
  "can-brunch-with-friends.mp4": 17543352,
  "can-cafe-visit.mp4": 10852230,
  "can-drinks-with-friends.mp4": 5854493,
  "can-iced-drink.mp4": 4697966,
  "can-v60-pour-over.mp4": 7241455,
  "company-crisis-warning-signs.mp4": 24203949,
  "dovi-loyalty-cards.mp4": 10011010,
  "dovi-treatment-offers.mp4": 21552980,
  "golden-drip-caramel-drink.mp4": 7007961,
  "golden-drip-caramel-pour.mp4": 5741637,
  "golden-drip-latte.mp4": 3883734,
  "more-academy-accounting.mp4": 24164099,
  "more-academy-english.mp4": 24341766,
  "nuvo-doctor-introduction.mp4": 5061639,
  "volta-breakfast.mp4": 7312351,
  "volta-burger-reveal.mp4": 5293633,
  "volta-chicken-burger.mp4": 6256270,
  "volta-crispy-chicken.mp4": 6431418,
  "volta-morning-afternoon-night.mp4": 3313639,
  "volta-peach-ice-tea.mp4": 4552671,
  "west-academy-courses.mp4": 15985238
};
/** Sends a stream with a known length, so players can show the full duration at once. */
function sized(body, length) {
  const s = new FixedLengthStream(length);
  body.pipeTo(s.writable).catch(() => {});      // the visitor closed the film
  return s.readable;
}

export async function onRequest({ request, env }) {
  const known = SIZES[new URL(request.url).pathname.split("/").pop()];
  const range = request.headers.get("Range");
  if (request.method !== "GET" || !range) {
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    if (res.ok) headers.set("Accept-Ranges", "bytes");
    if (res.status !== 200 || !res.body || !known || request.method !== "GET") return new Response(res.body, { status: res.status, headers });
    headers.set("Content-Length", String(known));
    return new Response(sized(res.body, known), { headers });
  }

  let res = await env.ASSETS.fetch(new Request(request.url));
  let size = known;
  if (!size && res.status === 200) {
    const all = await res.arrayBuffer();
    size = all.byteLength;
    res = new Response(all, res);
  }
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
  if (length === size) return new Response(sized(res.body, size), { status: 206, headers });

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
