/* RIVO dashboard: uploaded films and images. Each file is kept in KV storage as numbered 4 MB pieces. */
import { UserError, row, rows, run } from "./db.js";

export const CHUNK = 4 * 1024 * 1024;
export const MAX_VIDEO_MB = 200, MAX_IMAGE_MB = 12;
export const STORAGE = 950_000_000;        // a little under the free 1 GB
const key = (file, n) => `f/${file}/${n}`;
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
const mime = kind => kind === "video" ? "video/mp4" : "image/jpeg";

async function piece(env, file, n) {
  // A piece uploaded seconds ago can take a moment to show up everywhere
  for (let i = 0; i < 4; i++) {
    const b = await env.MEDIA.get(key(file, n), { type: "arrayBuffer", cacheTtl: i ? 60 : 86400 });
    if (b) return b;
    await new Promise(r => setTimeout(r, 800));
  }
  throw new Error(`Missing piece ${n} of ${file}`);
}

/** Sends a stored file. Players ask for parts of a film, so that is supported too. */
export async function sendFile(env, request, m, extra = {}) {
  const size = m.size, headers = new Headers({ "Content-Type": m.mime, "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", ...extra });
  let a = 0, b = size - 1, status = 200;
  const r = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
  if (r && (r[1] || r[2])) {
    if (r[1]) { a = +r[1]; if (r[2]) b = Math.min(b, +r[2]); } else a = Math.max(0, size - +r[2]);
    if (a > b) { headers.set("Content-Range", `bytes */${size}`); return new Response(null, { status: 416, headers }); }
    status = 206; headers.set("Content-Range", `bytes ${a}-${b}/${size}`);
  }
  headers.set("Content-Length", String(b - a + 1));
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const first = Math.floor(a / CHUNK), last = Math.floor(b / CHUNK);
  const start = await piece(env, m.file, first);      // a missing file fails here, before anything is sent
  const { readable, writable } = new FixedLengthStream(b - a + 1);
  (async () => {
    const w = writable.getWriter();
    try {
      for (let n = first; n <= last; n++) {
        const buf = n === first ? start : await piece(env, m.file, n), from = Math.max(0, a - n * CHUNK), to = Math.min(buf.byteLength, b + 1 - n * CHUNK);
        await w.write(new Uint8Array(buf, from, to - from));
      }
      await w.close();
    } catch (e) { await w.abort(e).catch(() => {}); }      // the visitor closed the film
  })();
  return new Response(readable, { status, headers });
}

/* ---------- Uploading ---------- */
export async function storageUsed(DB) {
  return (await row(DB, "SELECT (SELECT COALESCE(SUM(size), 0) FROM media WHERE file != '') + (SELECT COALESCE(SUM(size), 0) FROM uploads) + (SELECT COALESCE(SUM(size), 0) FROM trash) AS n")).n;
}

/** Removes the stored pieces of deleted files. Anything that fails stays on the list and is tried again later. */
export async function emptyTrash(env) {
  for (const t of await rows(env.DB, "SELECT * FROM trash LIMIT 3")) {
    const n = Math.ceil(t.size / CHUNK);
    for (let i = 0; i < n; i += 5) await Promise.all(Array.from({ length: Math.min(5, n - i) }, (_, k) => env.MEDIA.delete(key(t.file, i + k))));
    await run(env.DB, "DELETE FROM trash WHERE file = ?", t.file);
  }
}

/** Starts an upload, or finds how far an interrupted one got. */
export async function uploadStart(env, { name, size, kind, stamp }) {
  const DB = env.DB, max = kind === "video" ? MAX_VIDEO_MB : MAX_IMAGE_MB, now = Date.now();
  if (kind === "video" && !/\.(mp4|m4v)$/i.test(name)) throw new UserError("Only MP4 videos are supported. Export your film as MP4 (H.264).");
  if (!Number.isInteger(size) || size < 1) throw new UserError("The file is empty.");
  if (size > max * 1048576) throw new UserError(`This file is too large. The limit is ${max} MB.` + (kind === "video" ? " For bigger films, use a YouTube link." : ""));
  // Uploads abandoned for two days make room again
  const old = now - 2 * 86400000;
  await DB.batch([DB.prepare("INSERT OR IGNORE INTO trash (file, size) SELECT file, size FROM uploads WHERE at < ?").bind(old), DB.prepare("DELETE FROM uploads WHERE at < ?").bind(old)]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode([name, size, kind, stamp].join("|"))));
  const id = [...digest].map(b => b.toString(16).padStart(2, "0")).join("");
  const have = await row(DB, "SELECT have FROM uploads WHERE id = ?", id);
  if (have) { await run(DB, "UPDATE uploads SET at = ? WHERE id = ?", now, id); return { id, offset: have.have }; }
  if (await storageUsed(DB) + size > STORAGE) throw new UserError("Your free storage is full. Delete files you no longer use, or add this film with a YouTube link.");
  await run(DB, "INSERT INTO uploads (id, file, kind, name, size, at) VALUES (?, ?, ?, ?, ?, ?)", id, hex(12), kind, name, size, now);
  return { id, offset: 0 };
}

const upload = async (DB, id) => { const u = await row(DB, "SELECT * FROM uploads WHERE id = ?", String(id)); if (!u) throw new UserError("This upload was not found. Please start it again."); return u; };

export async function uploadChunk(env, id, offset, request) {
  const u = await upload(env.DB, id);
  if (u.have !== offset || offset >= u.size) return { offset: u.have };        // the browser continues from here, whatever happened before
  const want = Math.min(CHUNK, u.size - offset);
  if (+(request.headers.get("Content-Length") || want) !== want) throw new UserError("The upload does not match the chosen file.");
  const body = await request.arrayBuffer();
  if (body.byteLength !== want) throw new UserError("The upload does not match the chosen file.");
  try { await env.MEDIA.put(key(u.file, offset / CHUNK), body); }
  catch (e) {
    if (/limit/i.test(e.message)) throw new UserError("Today’s free upload limit is used up. Choose the same file again tomorrow to continue where it stopped.");
    throw e;
  }
  await run(env.DB, "UPDATE uploads SET have = ?, at = ? WHERE id = ? AND have = ?", offset + want, Date.now(), u.id, offset);
  return { offset: offset + want };
}

/** Looks inside an MP4 and returns its video format, such as avc1 (H.264). */
async function mp4Codec(env, u) {
  const kept = new Map();
  const read = async (pos, len) => {
    const out = new Uint8Array(len);
    for (let i = 0; i < len;) {
      const n = Math.floor((pos + i) / CHUNK), at = (pos + i) % CHUNK;
      if (!kept.has(n)) { if (kept.size > 3) kept.delete(kept.keys().next().value); kept.set(n, new Uint8Array(await piece(env, u.file, n))); }
      const part = kept.get(n).subarray(at, at + len - i);
      if (!part.length) return out;
      out.set(part, i); i += part.length;
    }
    return out;
  };
  const tag = (b, i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
  async function boxes(pos, end) {
    const list = [];
    while (pos + 8 <= end && list.length < 400) {
      const b = await read(pos, Math.min(16, end - pos)), v = new DataView(b.buffer), type = tag(b, 4);
      let len = v.getUint32(0), head = 8;
      if (len === 1 && b.length === 16) { len = Number(v.getBigUint64(8)); head = 16; } else if (len === 0) len = end - pos;
      if (len < head || pos + len > end) break;
      list.push({ type, start: pos + head, end: pos + len });
      pos += len;
    }
    return list;
  }
  const top = await boxes(0, u.size);
  if (top[0]?.type !== "ftyp") return null;
  const moov = top.find(b => b.type === "moov");
  if (!moov) return null;
  for (const trak of (await boxes(moov.start, moov.end)).filter(b => b.type === "trak")) {
    let box = trak;
    for (const want of ["mdia", "minf", "stbl", "stsd"]) {
      const inside = await boxes(box.start, box.end);
      if (want === "minf") {
        const hdlr = inside.find(b => b.type === "hdlr");
        if (!hdlr || tag(await read(hdlr.start, 12), 8) !== "vide") { box = null; break; }
      }
      box = inside.find(b => b.type === want);
      if (!box) break;
    }
    if (box) return tag(await read(box.start, 16), 12);
  }
  return null;
}

export async function uploadFinish(env, { id, width, height, duration }) {
  const DB = env.DB, u = await upload(DB, id);
  if (u.have !== u.size) throw new UserError("The upload is not complete yet. Please try again.");
  const discard = async why => {
    await DB.batch([DB.prepare("INSERT OR IGNORE INTO trash (file, size) VALUES (?, ?)").bind(u.file, u.size), DB.prepare("DELETE FROM uploads WHERE id = ?").bind(u.id)]);
    throw new UserError(why);
  };
  if (u.kind === "video") {
    const codec = await mp4Codec(env, u);
    if (!codec) await discard("This is not a working MP4 video.");
    if (codec !== "avc1" && codec !== "avc3") await discard("This video is not H.264, so it would not play in every browser. Export it as MP4 with H.264 and try again.");
  } else {
    const b = new Uint8Array(await piece(env, u.file, 0));
    if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) await discard("This image could not be read.");
  }
  const base = u.name.replace(/\.\w+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50).replace(/^-+|-+$/g, "") || u.kind;
  const path = `media/u/${base}-${u.file.slice(0, 12)}.${u.kind === "video" ? "mp4" : "jpg"}`;
  const done = await DB.batch([
    DB.prepare("INSERT INTO media (kind, name, path, file, mime, size, width, height, duration) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(u.kind, u.name, path, u.file, mime(u.kind), u.size, width, height, duration),
    DB.prepare("DELETE FROM uploads WHERE id = ?").bind(u.id)
  ]);
  return { media_id: done[0].meta.last_row_id };
}
