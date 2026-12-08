/* RIVO dashboard. Every change is sent to /admin/api and saved in the database. */
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const root = $("#root");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const csrfTag = $('meta[name="csrf"]');
const LOGO = `<div class="logo" role="img" aria-label="RIVO Production"><svg viewBox="60 52 1248 339" aria-hidden="true"><path fill-rule="evenodd" d="M60 52H290A106 106 0 0 1 308 262L405 390H307L176 204H274A42.5 42.5 0 0 0 274 119H60ZM60 204H158L201 266H137V390H60ZM462 52H540V390H462ZM584 52H674L777 307L880 52H970L827 390H730ZM1138 52a169.5 169.5 0 1 0 0 339a169.5 169.5 0 1 0 0-339ZM1081 130L1241 222L1081 315Z"/></svg><span aria-hidden="true">${[..."PRODUCTION"].map(c => `<i style="font-style:normal">${c}</i>`).join("")}</span></div>`;
let S = null;          // everything from the server
let dirty = false;     // unsaved text on this page
let uploading = 0;

/* ---------- Talking to the server ---------- */
async function api(action, body) {
  let res;
  try {
    res = await fetch("api?a=" + action, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF": csrfTag.content }, body: JSON.stringify(body) });
  } catch { throw new Error("No connection to the server. Check your internet and try again."); }
  const out = await res.json().catch(() => ({ error: "The server sent an unexpected reply. Please try again." }));
  if (out.state) S = out.state;
  if (!res.ok) throw new Error(out.error || "Something went wrong.");
  return out;
}
function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : ""); t.textContent = msg;
  $("#toasts").append(t);
  setTimeout(() => t.remove(), bad ? 8000 : 3500);
}
/** Runs a save, shows the result, and reports whether it worked. */
async function run(job, done) {
  try { await job(); if (done) toast(done); return true; }
  catch (e) { toast(e.message, true); return false; }
}
function ask(title, text, yes, extra = "") {
  return new Promise(resolve => {
    const d = document.createElement("dialog");
    d.innerHTML = `<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>${extra}<div class="actions"><button class="btn" data-no autofocus>Cancel</button><button class="btn bad" data-yes>${esc(yes)}</button></div>`;
    let answer = null;
    $("[data-no]", d).onclick = () => d.close();
    $("[data-yes]", d).onclick = () => { answer = { extra: !!$("input", d)?.checked }; d.close(); };
    d.onclose = () => { d.remove(); resolve(answer); };
    document.body.append(d); d.showModal();
  });
}

/* ---------- Files ---------- */
/** Public files load from the website itself. Drafts only open for the signed-in administrator. */
const src = id => { const m = S.media.find(x => x.id == id); return m && (m.is_public || !m.uploaded) ? "/" + m.path : "api?a=file&id=" + id; };
const mb = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
const clock = s => { s = Math.round(s); const p = n => String(n).padStart(2, "0"); return (s >= 3600 ? p(Math.floor(s / 3600)) + ":" : "") + p(Math.floor(s / 60) % 60) + ":" + p(s % 60); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const CHUNK = 4 * 1024 * 1024;

function sendChunk(id, offset, blob, onProgress) {
  return new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open("POST", `api?a=upload_chunk&id=${id}&offset=${offset}`);
    x.setRequestHeader("X-CSRF", csrfTag.content);
    x.setRequestHeader("Content-Type", "application/octet-stream");
    x.timeout = 180000;
    x.upload.onprogress = e => onProgress(offset + e.loaded);
    x.onload = () => {
      let r = {}; try { r = JSON.parse(x.responseText); } catch {}
      if (x.status === 200 && Number.isInteger(r.offset)) return ok(r.offset);
      const e = new Error(r.error || "The server refused part of the file."); e.final = x.status >= 400 && x.status < 500; fail(e);
    };
    x.onerror = x.ontimeout = () => fail(new Error("The connection was lost."));
    x.send(blob);
  });
}
/** Sends a file in small pieces. After a lost connection it continues where it stopped. */
async function upload(file, kind, info, onProgress) {
  const start = () => api("upload_start", { name: file.name, size: file.size, kind, stamp: file.lastModified });
  uploading++;
  try {
    let { id, offset } = await start(), fails = 0;
    while (offset < file.size) {
      try {
        const next = await sendChunk(id, offset, file.slice(offset, offset + CHUNK), n => onProgress(Math.min(n / file.size, 1)));
        if (next > offset) fails = 0; else if (++fails > 8) throw Object.assign(new Error("The server is not accepting the file."), { final: true });
        offset = next;
      } catch (e) {
        if (e.final || ++fails > 8) throw new Error(e.message + (e.final ? "" : " Choose the same file again to continue where it stopped."));
        onProgress(offset / file.size, "Connection lost. Trying again…");
        await wait(Math.min(1500 * fails, 10000));
        offset = await start().then(r => r.offset, () => offset);
      }
    }
    return (await api("upload_finish", { id, ...info })).media_id;
  } finally { uploading--; }
}
function readVideo(file) {
  return new Promise((ok, fail) => {
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); v.videoWidth ? ok({ width: v.videoWidth, height: v.videoHeight, duration: clock(v.duration) }) : fail(new Error("This file has no picture this browser can read. Export it as MP4 (H.264).")); };
    v.onerror = () => { URL.revokeObjectURL(url); fail(new Error("This video can’t be read. Export it as MP4 (H.264) and try again.")); };
    v.src = url;
  });
}
const toJpeg = (canvas, name) => new Promise((ok, fail) => canvas.toBlob(b => b ? ok(new File([b], name, { lastModified: Date.now() })) : fail(new Error("The image could not be prepared.")), "image/jpeg", .92));
/** Shrinks photos to a web-friendly size and turns them the right way up before uploading. */
async function uploadImage(file, onProgress) {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error("This image can’t be read. Use a JPG, PNG or WebP."); });
  const k = Math.min(1, 1920 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext("2d"); x.fillStyle = "#1C110B"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return upload(await toJpeg(c, file.name.replace(/\.\w+$/, "") + ".jpg"), "image", { width: c.width, height: c.height }, onProgress);
}
/** Makes a 1280×720 thumbnail from the frame on screen. Vertical films are cropped around the upper middle. */
async function uploadFrame(video, name) {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || video.readyState < 2) throw new Error("Wait for the video to load, then try again.");
  const c = document.createElement("canvas"); c.width = 1280; c.height = 720;
  const sw = Math.min(w, h * 16 / 9), sh = sw * 9 / 16;
  c.getContext("2d").drawImage(video, (w - sw) / 2, (h - sh) * (h > w ? .42 : .5), sw, sh, 0, 0, 1280, 720);
  return upload(await toJpeg(c, (name || "thumbnail") + ".jpg"), "image", { width: 1280, height: 720 }, () => {});
}
/** Connects a file button to an upload with a progress bar. */
function wireUpload(input, kind, onDone, done = "Uploaded.") {
  input.onchange = async () => {
    const file = input.files[0]; input.value = "";
    if (!file) return;
    const bar = document.createElement("div");
    bar.innerHTML = `<progress max="1" value="0" aria-label="Upload progress"></progress><p class="small muted">Preparing…</p>`;
    input.closest("[data-drop]").append(bar);
    input.disabled = true;
    const show = (p, msg) => { if (!isFinite(p)) return; $("progress", bar).value = p; $("p", bar).textContent = msg || (p < 1 ? `Uploading ${Math.round(p * 100)}%` : "Checking the file…"); };
    await run(async () => {
      if (kind === "video" && !/\.(mp4|m4v)$/i.test(file.name)) throw new Error("Only MP4 videos are supported. Export your film as MP4 (H.264).");
      const info = kind === "video" ? await readVideo(file) : null;
      const id = kind === "video" ? await upload(file, "video", info, show) : await uploadImage(file, show);
      await onDone(id, info);
    }, done);
    bar.remove(); input.disabled = false;
  };
}
function pickMedia(kind) {
  return new Promise(resolve => {
    const d = document.createElement("dialog"); d.className = "wide"; let picked = 0;
    const list = S.media.filter(m => m.kind === kind);
    d.innerHTML = `<h2>Choose ${kind === "video" ? "a video" : "an image"}</h2><input type="search" placeholder="Search by name" aria-label="Search by name"><div class="media"></div><div class="actions"><button class="btn" data-no>Cancel</button></div>`;
    const draw = () => { const t = $("input", d).value.toLowerCase(); $(".media", d).innerHTML = list.filter(m => m.name.toLowerCase().includes(t)).map(m => `<figure><button class="tile" data-id="${m.id}" aria-label="Choose ${esc(m.name)}">${tile(m)}</button><figcaption><b title="${esc(m.name)}">${esc(m.name)}</b></figcaption></figure>`).join("") || `<p class="empty">No files found.</p>`; };
    $("input", d).oninput = draw; draw();
    d.onclick = e => { const b = e.target.closest("[data-id]"); if (b) { picked = +b.dataset.id; d.close(); } if (e.target.closest("[data-no]")) d.close(); };
    d.onclose = () => { d.remove(); resolve(picked); };
    document.body.append(d); d.showModal();
  });
}
/** A video is shown by the thumbnail of the project that uses it. */
function tile(m) {
  const t = m.kind === "image" ? m.id : S.projects.find(p => p.video_id == m.id)?.thumb_id;
  return t ? `<img src="${src(t)}" alt="" loading="lazy">` : "▶";
}

/* ---------- Password ----------
   The password never leaves this browser. Only a long key made from it is sent. */
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const newSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
async function passKey(password, salt) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey("raw", e.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: e.encode("rivo-admin:" + salt), iterations: 600000 }, k, 256));
}
const strong = p => { if ([...p].length < 12) throw new Error("Use a password of at least 12 characters."); return p; };

/* ---------- Login screens ---------- */
function gate(view) {
  const mail = `<label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" required></label>`;
  const pass = (label, name, auto) => `<label class="field"><span>${label}</span><input name="${name}" type="password" autocomplete="${auto}" ${auto === "new-password" ? 'minlength="12"' : ""} required></label>`;
  const V = {
    login: ["Sign in", mail + pass("Password", "password", "current-password"), `<button type="button" class="link" data-go="forgot">Forgot your password?</button>`],
    setup: ["Create my account", `<p class="muted">Create the one administrator account. The setup code is in your Cloudflare account: open Storage &amp; databases, D1 SQLite Database, rivo-production, Explore Data, then click “setup” in the list.</p><label class="field"><span>Setup code</span><input name="code" type="text" autocomplete="off" spellcheck="false" required></label>` + mail + pass("Choose a password (12 characters or more)", "password", "new-password") + pass("Type the password again", "again", "new-password"), ""],
    forgot: ["Back to sign in", `<h2>Reset your password</h2><ol class="muted steps"><li>Sign in to your Cloudflare account and open Storage &amp; databases, D1 SQLite Database, rivo-production, Explore Data.</li><li>Type <b>DELETE FROM admin</b> in the query box and press Run. Your projects and text are not affected.</li><li>Come back to this page and reload it. It asks for a setup code. Click “setup” in the same list to see it, then choose a new password.</li></ol>`, ""]
  }[view];
  root.innerHTML = `<div class="gate"><form>${LOGO}${V[1]}<button class="btn main">${V[0]}</button>${V[2]}</form></div>`;
  const go = $("[data-go]"); if (go) go.onclick = () => gate(go.dataset.go);
  $("form").onsubmit = async e => {
    e.preventDefault();
    if (view === "forgot") return gate("login");
    const f = Object.fromEntries(new FormData(e.target)), b = $(".btn.main"); b.disabled = true;
    const ok = await run(async () => {
      if (view === "setup" && strong(f.password) !== f.again) throw new Error("The two passwords are not the same.");
      const salt = view === "setup" ? newSalt() : (await api("salt")).salt;
      await api(view, { email: f.email, code: f.code, salt, key: await passKey(f.password, salt) });
    });
    b.disabled = false;
    if (ok) location.reload();
  };
  $("input")?.focus();
}

/* ---------- Pages ---------- */
const catName = id => S.categories.find(c => c.id == id)?.name || "";
const thumb = p => p.thumb_id ? `<img class="thumb" src="${src(p.thumb_id)}" alt="" loading="lazy">` : `<div class="thumb"></div>`;
const state = p => `<span class="tag ${+p.published ? "live" : ""}">${+p.published ? "Published" : "Draft"}</span>`;
const field = (label, name, value, o = {}) => `<label class="field ${o.full ? "full" : ""}"><span>${label}</span>${o.rows ? `<textarea name="${name}" rows="${o.rows}" ${o.attr || ""}>${esc(value)}</textarea>` : `<input name="${name}" value="${esc(value)}" type="${o.type || "text"}" ${o.attr || ""}>`}${o.hint ? `<small>${o.hint}</small>` : ""}</label>`;
/** The Arabic twin of a field: written right to left, always optional. */
const arField = (label, name, value, o = {}) => field(label + " (Arabic)", name, value, { ...o, attr: 'dir="rtl" lang="ar" ' + (o.attr || "") });
const head = (title, right = "") => `<div class="head"><h1>${title}</h1><div class="row">${right}</div></div>`;
const moves = `<div class="move row" style="gap:0;flex-wrap:nowrap"><button class="ic" data-act="up" aria-label="Move up">↑</button><button class="ic" data-act="down" aria-label="Move down">↓</button></div>`;
/** Shows the real website, inside the dashboard, with changes that are not saved yet. */
async function showPreview(data) {
  if (!await run(() => api("preview", data))) return;
  const d = document.createElement("dialog"); d.className = "look"; d.setAttribute("aria-label", "Preview");
  d.innerHTML = `<div class="bar"><span>Preview. Not saved or published yet.</span><button class="btn">Close preview</button></div><iframe src="/admin/preview" title="Website preview" allow="autoplay; fullscreen"></iframe>`;
  $("button", d).onclick = () => d.close(); d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
}
const filter = { text: "", cat: "", state: "" }, mfilter = { text: "", kind: "" };

function overview(el) {
  const st = S.settings.stats.items, live = S.projects.filter(p => +p.published).length;
  const recent = [...S.projects].sort((a, b) => b.id - a.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  el.innerHTML = head("Overview", `<a class="btn main" href="#project/new">Add project</a>`) + `
   <div class="stats"><div><b>${S.projects.length}</b><span>Projects</span></div><div><b>${live}</b><span>Published</span></div><div><b>${S.projects.length - live}</b><span>Drafts</span></div>
   ${st.map(i => `<div><b>${(+i.n).toLocaleString("en-US")}+</b><span>${esc(i.label)}</span></div>`).join("")}</div>
   <h2 style="margin-bottom:14px">Recently added</h2>
   <ul class="list">${recent.map(p => `<li class="item recent">${thumb(p)}<div><h3><a href="#project/${p.id}">${esc(p.title)}</a></h3><span class="small muted">${esc(catName(p.category_id))}</span></div><div class="state">${state(p)}</div></li>`).join("") || `<li class="empty">No projects yet.</li>`}</ul>`;
}

/** Moves one entry past its visible neighbour and saves the full order. */
async function move(list, visible, id, dir, action) {
  const i = visible.findIndex(x => x.id == id), other = visible[i + dir];
  if (!other) return;
  const ids = list.map(x => x.id), from = ids.indexOf(visible[i].id);
  ids.splice(from, 1); ids.splice(ids.indexOf(other.id) + (dir > 0 ? 1 : 0), 0, visible[i].id);
  await run(() => api(action, { ids }));
}

function projects(el) {
  el.innerHTML = head("Projects", `<a class="btn main" href="#project/new">Add project</a>`) + `
   <div class="filters"><input type="search" placeholder="Search projects" aria-label="Search projects" value="${esc(filter.text)}">
   <select data-f="cat" aria-label="Category"><option value="">All categories</option>${S.categories.map(c => `<option value="${c.id}" ${filter.cat == c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
   <select data-f="state" aria-label="Status"><option value="">Published and drafts</option><option value="1" ${filter.state === "1" ? "selected" : ""}>Published</option><option value="0" ${filter.state === "0" ? "selected" : ""}>Drafts</option></select></div>
   <p class="small muted" style="margin-bottom:14px">The website shows projects in this order. A filled star ★ also puts a project in Selected Work.</p><ul class="list"></ul>`;
  let seen = [];
  const draw = () => {
    seen = S.projects.filter(p => (p.title + " " + p.client).toLowerCase().includes(filter.text.toLowerCase()) && (!filter.cat || p.category_id == filter.cat) && (!filter.state || p.published == filter.state));
    $(".list", el).innerHTML = seen.map(p => `<li class="item" data-id="${p.id}">${moves}${thumb(p)}<div><h3><a href="#project/${p.id}">${esc(p.title)}</a></h3><span class="small muted">${esc(catName(p.category_id))}${p.duration ? " · " + esc(p.duration) : ""}</span></div><div class="state">${state(p)}</div>
     <div class="tools row"><button class="ic star" data-act="featured" aria-pressed="${!!+p.featured}" aria-label="Show in Selected Work">${+p.featured ? "★" : "☆"}</button><button class="btn" data-act="published">${+p.published ? "Unpublish" : "Publish"}</button><button class="btn bad" data-act="delete">Delete</button></div></li>`).join("") || `<li class="empty">No projects match.</li>`;
  };
  draw();
  $("input", el).oninput = e => { filter.text = e.target.value; draw(); };
  el.querySelectorAll("select").forEach(s => s.onchange = () => { filter[s.dataset.f] = s.value; draw(); });
  $(".list", el).onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const id = b.closest("li").dataset.id, p = S.projects.find(x => x.id == id), act = b.dataset.act;
    b.disabled = true;
    if (act === "up" || act === "down") await move(S.projects, seen, id, act === "up" ? -1 : 1, "projects_order");
    else if (act === "delete") await removeProject(p);
    else await run(() => api("project_flag", { id, flag: act, on: !+p[act] }), act === "published" ? (+p.published ? "Moved to drafts." : "Published. It’s on your website now.") : (+p.featured ? "Removed from Selected Work." : "Added to Selected Work."));
    draw();
    $(`li[data-id="${id}"] [data-act="${act}"]`, el)?.focus();
  };
}
async function removeProject(p) {
  const a = await ask("Delete this project?", `“${p.title}” will be removed from your website. This can’t be undone.`, "Delete project", `<label class="check"><input type="checkbox"> Also delete its video and thumbnail files</label>`);
  return a ? run(() => api("project_delete", { id: p.id, files: a.extra }), "Project deleted.") : false;
}

function project(el, id) {
  const p = id === "new" ? { category_id: S.categories[0].id, featured: 0, published: 0, video_url: "" } : S.projects.find(x => x.id == id);
  if (!p) { location.hash = "#projects"; return; }
  let video = p.video_id, pic = p.thumb_id;
  el.innerHTML = head(id === "new" ? "New project" : "Edit project", `<a class="btn" href="#projects">Back to projects</a>`) + `<form class="editor"><div>
    <div class="card"><div class="grid2">
     ${field("Title", "title", p.title, { full: 1, attr: 'required maxlength="150"' })}
     ${arField("Title", "title_ar", p.title_ar, { full: 1, attr: 'maxlength="150"', hint: "Leave Arabic empty to show the English text." })}
     ${field("Description", "description", p.description, { rows: 4 })}${arField("Description", "description_ar", p.description_ar, { rows: 4 })}
     <label class="field"><span>Category</span><select name="category_id">${S.categories.map(c => `<option value="${c.id}" ${c.id == p.category_id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
     ${field("Length", "duration", p.duration, { hint: "Filled in when you upload a video." })}
     ${field("Client (optional)", "client", p.client)}${field("Year (optional)", "year", p.year, { attr: 'inputmode="numeric" maxlength="4"' })}
     <label class="check full"><input type="checkbox" name="featured" ${+p.featured ? "checked" : ""}> Also show in Selected Work</label>
    </div></div>
    <div class="actions"><button class="btn main" data-pub="1">${+p.published ? "Save changes" : "Publish"}</button><button class="btn" data-pub="0">${+p.published ? "Save and unpublish" : "Save as draft"}</button><button type="button" class="btn" id="look">Preview</button>${id === "new" ? "" : `<button type="button" class="btn bad" id="del">Delete</button>`}</div>
   </div><div>
    <div class="card" data-drop><h2>Video</h2><div id="vid"></div><div class="actions" style="margin-top:14px"><label class="btn">Upload MP4<input type="file" accept="video/mp4,.mp4,.m4v" id="upV"></label><button type="button" class="btn" id="libV">Media library</button></div>
     <p class="small muted" style="margin-top:12px">MP4 (H.264), up to ${S.max_video_mb} MB. Under 50 MB starts fastest.</p>
     <div style="margin-top:16px">${field("Or use a video link (YouTube)", "video_url", p.video_url, { attr: 'placeholder="https://"', hint: "Best for large films. It uses none of your storage. A direct link ending in .mp4 works too." })}</div></div>
    <div class="card" data-drop><h2>Thumbnail</h2><div id="pic"></div><div class="actions" style="margin-top:14px"><button type="button" class="btn" id="frame">Use current video frame</button><label class="btn">Upload image<input type="file" accept="image/jpeg,image/png,image/webp" id="upP"></label><button type="button" class="btn" id="libP">Media library</button></div></div>
   </div></form>`;
  const form = $("form", el);
  const draw = what => {
    if (what !== "pic") {
      const url = form.video_url.value.trim(), yt = url.match(/(?:v=|shorts\/|embed\/|youtu\.be\/)([\w-]{11})/);
      $("#vid").innerHTML = yt ? `<iframe class="preview" src="https://www.youtube-nocookie.com/embed/${yt[1]}" allow="fullscreen" title="YouTube preview"></iframe>` : url || video ? `<video class="preview" controls playsinline preload="metadata" src="${esc(url || src(video))}"></video>` : `<div class="none">No video yet</div>`;
      $("#frame").disabled = !!url || !video;
    }
    if (what !== "vid") $("#pic").innerHTML = pic ? `<img class="pic" src="${src(pic)}" alt="Current thumbnail">` : `<div class="none">No thumbnail yet</div>`;
  };
  draw();
  form.oninput = () => dirty = true;
  form.video_url.onchange = () => draw("vid");
  wireUpload($("#upV"), "video", (m, info) => { video = m; form.video_url.value = ""; form.duration.value = info.duration; dirty = true; if (form.isConnected) draw("vid"); });
  wireUpload($("#upP"), "image", m => { pic = m; dirty = true; if (form.isConnected) draw("pic"); });
  $("#libV").onclick = async () => { const m = await pickMedia("video"); if (m) { video = m; form.video_url.value = ""; form.duration.value = S.media.find(x => x.id == m)?.duration || ""; dirty = true; draw("vid"); } };
  $("#libP").onclick = async () => { const m = await pickMedia("image"); if (m) { pic = m; dirty = true; draw("pic"); } };
  $("#frame").onclick = async e => { e.target.disabled = true; await run(async () => { pic = await uploadFrame($("#vid video"), form.title.value); dirty = true; draw("pic"); }, "Thumbnail created."); e.target.disabled = false; };
  const read = published => ({ ...Object.fromEntries(new FormData(form)), id: p.id || 0, video_id: video, thumb_id: pic, published });
  $("#look").onclick = () => form.reportValidity() && showPreview({ project: read(true) });
  form.onsubmit = async e => {
    e.preventDefault();
    if (uploading) return toast("Wait for the upload to finish first.", true);
    const pub = e.submitter?.dataset.pub === "1", b = e.submitter; if (b) b.disabled = true;
    const ok = await run(() => api("project_save", read(pub)), pub ? "Saved. It’s on your website now." : "Saved as a draft.");
    if (b) b.disabled = false;
    if (ok) { dirty = false; location.hash = "#projects"; }
  };
  if ($("#del")) $("#del").onclick = async () => { if (await removeProject(p)) { dirty = false; location.hash = "#projects"; } };
}

function categories(el) {
  el.innerHTML = head("Categories", `<button class="btn main" id="add">Add category</button>`) + `<ul class="list">${S.categories.map(c => { const n = S.projects.filter(p => p.category_id == c.id).length; return `<li class="item cat" data-id="${c.id}">${moves}<div><h3>${esc(c.name)}</h3><span class="small muted">${n} project${n === 1 ? "" : "s"}${c.blurb ? " · " + esc(c.blurb) : ""}</span></div><div class="tools row"><button class="btn" data-act="edit">Edit</button><button class="btn bad" data-act="delete">Delete</button></div></li>`; }).join("")}</ul>`;
  const edit = c => {
    const d = document.createElement("dialog");
    d.innerHTML = `<form><h2>${c.id ? "Edit category" : "New category"}</h2><div style="display:grid;gap:16px;margin-top:16px">${field("Name", "name", c.name, { attr: 'required maxlength="80"' })}${arField("Name", "name_ar", c.name_ar, { attr: 'maxlength="80"' })}${field("Short description", "blurb", c.blurb, { attr: 'maxlength="200"' })}${arField("Short description", "blurb_ar", c.blurb_ar, { attr: 'maxlength="200"', hint: "Leave Arabic empty to show the English text." })}</div><div class="actions"><button class="btn main">Save</button><button type="button" class="btn" data-no>Cancel</button></div></form>`;
    $("[data-no]", d).onclick = () => d.close();
    d.onclose = () => d.remove();
    $("form", d).onsubmit = async e => { e.preventDefault(); if (await run(() => api("category_save", { id: c.id, ...Object.fromEntries(new FormData(e.target)) }), "Category saved.")) { d.close(); categories(el); } };
    document.body.append(d); d.showModal();
  };
  $("#add").onclick = () => edit({});
  $(".list", el).onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const c = S.categories.find(x => x.id == b.closest("li").dataset.id), act = b.dataset.act;
    if (act === "edit") return edit(c);
    if (act === "delete") { if (!await ask("Delete this category?", `“${c.name}” will be removed from your website.`, "Delete category") || !await run(() => api("category_delete", { id: c.id }), "Category deleted.")) return; }
    else await move(S.categories, S.categories, c.id, act === "up" ? -1 : 1, "categories_order");
    categories(el);
    $(`li[data-id="${c.id}"] [data-act="${act}"]`, el)?.focus();
  };
}

function media(el) {
  el.innerHTML = head("Media library", `<span class="small muted">${S.media.length} files · ${Math.round(S.storage.used / 1e6)} of ${Math.round(S.storage.limit / 1e6)} MB used by uploads</span>`) + `
   <div class="card" data-drop style="margin-bottom:24px"><div class="row"><label class="btn main">Upload video<input type="file" accept="video/mp4,.mp4,.m4v" id="mV"></label><label class="btn">Upload image<input type="file" accept="image/jpeg,image/png,image/webp" id="mI"></label></div><p class="small muted" style="margin-top:12px">Videos: MP4 (H.264), up to ${S.max_video_mb} MB. The films and photos that came with the website don’t use your storage.</p></div>
   <div class="filters"><input type="search" placeholder="Search files" aria-label="Search files" value="${esc(mfilter.text)}"><select aria-label="File type">${[["", "All files"], ["video", "Videos"], ["image", "Images"], ["unused", "Not used"]].map(([v, t]) => `<option value="${v}" ${mfilter.kind === v ? "selected" : ""}>${t}</option>`).join("")}</select></div><div class="media"></div>`;
  const draw = () => { $(".media", el).innerHTML = S.media.filter(m => m.name.toLowerCase().includes(mfilter.text.toLowerCase()) && (!mfilter.kind || m.kind === mfilter.kind || (mfilter.kind === "unused" && !m.used))).map(m => `<figure data-id="${m.id}" data-drop><button class="tile" data-act="view" aria-label="Preview ${esc(m.name)}">${tile(m)}</button><figcaption><b title="${esc(m.name)}">${esc(m.name)}</b><span class="muted">${m.kind === "video" ? "MP4" : "JPG"} · ${mb(+m.size)} · ${esc(m.created_at.slice(0, 10))}</span><div class="row" style="margin-top:6px">${m.used ? `<span class="tag">In use</span>` : `<button class="btn bad" data-act="delete">Delete</button>`}<label class="btn">Replace<input type="file" accept="${m.kind === "video" ? "video/mp4,.mp4,.m4v" : "image/jpeg,image/png,image/webp"}" aria-label="Replace ${esc(m.name)}"></label></div></figcaption></figure>`).join("") || `<p class="empty">No files match.</p>`;
    el.querySelectorAll(".media figure").forEach(f => {
      const m = S.media.find(x => x.id == f.dataset.id);
      // Uploads the new file first, then swaps it in everywhere the old one is used
      wireUpload($("input", f), m.kind, async by => { await api("media_replace", { id: m.id, by }); again(); }, m.uploaded ? "Replaced." : "Replaced. The original stays in your library.");
    });
  };
  const again = () => { if (el.isConnected && location.hash === "#media") media(el); };
  draw();
  $(".filters input", el).oninput = e => { mfilter.text = e.target.value; draw(); };
  $(".filters select", el).onchange = e => { mfilter.kind = e.target.value; draw(); };
  wireUpload($("#mV"), "video", again); wireUpload($("#mI"), "image", again);
  $(".media", el).onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const m = S.media.find(x => x.id == b.closest("figure").dataset.id);
    if (b.dataset.act === "delete") { if (await ask("Delete this file?", m.uploaded ? `“${m.name}” will be deleted from your storage. This can’t be undone.` : `“${m.name}” came with the website. It will be removed from this library, so you would need to upload it again to use it. Your original files are not touched.`, "Delete file") && await run(() => api("media_delete", { id: m.id }), "File deleted.")) media(el); return; }
    const d = document.createElement("dialog"); d.className = "wide";
    d.innerHTML = `<h2>${esc(m.name)}</h2>${m.kind === "video" ? `<video class="preview" controls autoplay playsinline src="${src(m.id)}"></video>` : `<img class="preview" src="${src(m.id)}" alt="">`}<p class="small muted" style="margin-top:10px">${m.width} × ${m.height}${m.duration ? " · " + esc(m.duration) : ""}</p><div class="actions"><button class="btn">Close</button><a class="btn" href="${m.uploaded ? `api?a=file&save&id=${m.id}` : "/" + m.path}" download>Download</a></div>`;
    $("button.btn", d).onclick = () => d.close(); d.onclose = () => d.remove();
    document.body.append(d); d.showModal();
  };
}

/** Saves or previews one group of website text. */
function wireSettings(form, k, read) {
  const v = () => read(Object.fromEntries(new FormData(form)));
  form.oninput = () => dirty = true;
  if ($("[data-look]", form)) $("[data-look]", form).onclick = () => showPreview({ settings: { k, v: v() } });
  form.onsubmit = async e => {
    e.preventDefault();
    const b = $(".btn.main", form); b.disabled = true;
    if (await run(() => api("settings_save", { k, v: v() }), "Saved. Your website is updated.")) dirty = false;
    b.disabled = false;
  };
}
const save = `<div class="actions"><button class="btn main">Save changes</button><button type="button" class="btn" data-look>Preview</button></div>`;
const byGap = s => s.replace(/\r/g, "").split(/\n\s*\n/).map(x => x.replace(/\n/g, " ").trim()).filter(Boolean);
const byLine = s => s.split("\n").map(x => x.trim()).filter(Boolean);

function about(el) {
  const a = S.settings.about, t = S.settings.stats, aa = a.ar || {}, ta = t.ar || {}; let portrait = a.portrait;
  el.innerHTML = head("About Me") + `<form class="card" id="fa"><h2>Biography and portrait</h2>
    <div data-drop style="margin-bottom:22px"><div id="por"></div><div class="actions" style="margin-top:14px"><label class="btn">Upload new portrait<input type="file" accept="image/jpeg,image/png,image/webp" id="upA"></label><button type="button" class="btn" id="libA">Media library</button></div><p class="small muted" style="margin-top:10px">Shown in About Me. Use a tall photo, then save.</p></div>
    <div class="grid2">${field("Heading", "heading", a.heading, { hint: "Put *stars* around a word to make it copper italic." })}${arField("Heading", "heading_ar", aa.heading)}
    ${field("Introduction", "lead", a.lead, { rows: 4 })}${arField("Introduction", "lead_ar", aa.lead, { rows: 4 })}
    ${field("Biography", "paragraphs", a.paragraphs.join("\n\n"), { rows: 14, hint: "Leave an empty line between paragraphs." })}${arField("Biography", "paragraphs_ar", (aa.paragraphs || []).join("\n\n"), { rows: 14, hint: "Same number of paragraphs as the English." })}
    ${field("Skills", "skills", a.skills.join("\n"), { rows: 7, hint: "One per line." })}${arField("Skills", "skills_ar", (aa.skills || []).join("\n"), { rows: 7, hint: "Same order as the English." })}
    ${field("Software", "software", a.software.join("\n"), { full: 1, rows: 4, hint: "One per line, like Adobe Premiere Pro. Shown in both languages." })}</div>${save}</form>
   <form class="card" id="fs"><h2>Statistics</h2><p class="small muted" style="margin:-8px 0 18px">The website adds the + after each number.</p><div class="grid2">
    ${field("Years", "years", t.years, { type: "number", attr: 'min="0" required' })}${field("Label", "years_label", t.years_label)}${arField("Label", "years_label_ar", ta.years_label, { full: 1 })}
    ${t.items.map((i, n) => field(`Number ${n + 1}`, "n" + n, i.n, { type: "number", attr: 'min="0" required' }) + field("Label", "label" + n, i.label) + field("Text", "text" + n, i.text) + arField("Label", "label_ar" + n, ta.items?.[n]?.label) + arField("Text", "text_ar" + n, ta.items?.[n]?.text, { full: 1 })).join("")}</div>${save}</form>`;
  const draw = () => $("#por").innerHTML = `<img class="portrait" src="${src(portrait)}" alt="Current portrait">`;
  draw();
  wireUpload($("#upA"), "image", m => { portrait = m; dirty = true; if ($("#por")) draw(); });
  $("#libA").onclick = async () => { const m = await pickMedia("image"); if (m) { portrait = m; dirty = true; draw(); } };
  wireSettings($("#fa"), "about", f => ({ ...f, portrait, paragraphs: byGap(f.paragraphs), skills: byLine(f.skills), software: byLine(f.software),
    ar: { heading: f.heading_ar, lead: f.lead_ar, paragraphs: byGap(f.paragraphs_ar), skills: byLine(f.skills_ar) } }));
  wireSettings($("#fs"), "stats", f => ({ years: f.years, years_label: f.years_label, items: [0, 1].map(n => ({ n: f["n" + n], label: f["label" + n], text: f["text" + n] })),
    ar: { years_label: f.years_label_ar, items: [0, 1].map(n => ({ label: f["label_ar" + n], text: f["text_ar" + n] })) } }));
}

/** English and Arabic side by side. */
const twins = (list, v) => list.map(([k, label, o]) => field(label, k, v[k], o) + arField(label, k + "_ar", v.ar?.[k], { rows: o?.rows })).join("");
const readTwins = list => f => ({ ...f, ar: Object.fromEntries(list.map(([k]) => [k, f[k + "_ar"]])) });
const stars = { hint: "Put *stars* around a word to make it copper italic." };
const HERO = [["first", "First name"], ["last", "Last name"], ["role", "Role"], ["headline", "Headline", stars]];
const SECTIONS = [["button", "Button on the first screen"], ["work_title", "Selected Work title", stars], ["work_intro", "Selected Work text", { rows: 2 }], ["cats_title", "Categories title"], ["cats_intro", "Categories text", { rows: 2 }], ["contact_title", "Contact title"], ["contact_text", "Contact text", { rows: 3 }]];

function homepage(el) {
  const { home: h, texts: x, seo: s } = S.settings;
  el.innerHTML = head("Homepage text") + `
   <p class="small muted" style="margin-bottom:20px">Leave an Arabic field empty to show the English text there.</p>
   <form class="card" id="fh"><h2>First screen</h2><div class="grid2">${twins(HERO, h)}</div>${save}</form>
   <form class="card" id="fx"><h2>Section titles</h2><div class="grid2">${twins(SECTIONS, x)}</div>${save}</form>
   <form class="card" id="fm"><h2>Google and link previews</h2><div class="grid2">${field("Page title", "title", s.title)}${field("Link preview title", "share_title", s.share_title)}${field("Google description", "description", s.description, { rows: 3 })}${field("Link preview text", "share_description", s.share_description, { rows: 3 })}</div><div class="actions"><button class="btn main">Save changes</button></div></form>`;
  wireSettings($("#fh"), "home", readTwins(HERO)); wireSettings($("#fx"), "texts", readTwins(SECTIONS)); wireSettings($("#fm"), "seo", f => f);
}

const NETWORKS = [["tiktok", "TikTok", "https://www.tiktok.com/@name"], ["facebook", "Facebook", "https://www.facebook.com/name"], ["youtube", "YouTube", "https://www.youtube.com/@name"], ["linkedin", "LinkedIn", "https://www.linkedin.com/in/name"], ["behance", "Behance", "https://www.behance.net/name"], ["vimeo", "Vimeo", "https://vimeo.com/name"]];
function contact(el) {
  const { contact: c, social: n } = S.settings;
  el.innerHTML = head("Contact and social") + `
   <form class="card" id="fc"><h2>Contact</h2><div class="grid2">${field("WhatsApp number", "phone", c.phone, { type: "tel", hint: "With country code, like +20 109 588 9282." })}${field("Instagram username", "instagram", c.instagram)}${field("Email", "email", c.email, { type: "email" })}</div>${save}</form>
   <form class="card" id="fn"><h2>More social links</h2><p class="small muted" style="margin:-8px 0 18px">Only the links you fill in appear on the website, under your contact details.</p><div class="grid2">${NETWORKS.map(([k, t, ex]) => field(t, k, n[k], { type: "url", attr: `placeholder="${ex}"` })).join("")}</div>${save}</form>`;
  wireSettings($("#fc"), "contact", f => f); wireSettings($("#fn"), "social", f => f);
}

function account(el) {
  const mine = S.media.filter(m => m.uploaded);
  el.innerHTML = head("Account and backup") + `
   <div class="card"><h2>Backup</h2><p class="muted" style="max-width:62ch">The backup holds your projects, categories and website text, ready to import into the Hostinger version later. Uploaded videos and images download separately.</p><div class="actions" style="margin-top:16px"><a class="btn" href="api?a=backup" download>Download backup</a>${mine.length ? `<button class="btn" id="all">Download uploaded files (${mine.length})</button>` : ""}</div></div>
   <form class="card" id="fp"><h2>Change password</h2><input type="text" name="username" autocomplete="username" value="${esc(S.email)}" readonly hidden><div class="grid2">${field("Current password", "current", "", { type: "password", attr: 'autocomplete="current-password" required' })}${field("New password", "password", "", { type: "password", attr: 'autocomplete="new-password" minlength="12" required', hint: "12 characters or more. Other devices are signed out." })}</div><div class="actions"><button class="btn main">Change password</button></div></form>`;
  if ($("#all")) $("#all").onclick = async e => {
    e.target.disabled = true;
    for (const m of mine) { const a = document.createElement("a"); a.href = `api?a=file&save&id=${m.id}`; a.download = ""; a.click(); await wait(1500); }
    e.target.disabled = false;
  };
  $("#fp").onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), b = $(".btn.main", e.target); b.disabled = true;
    const ok = await run(async () => {
      const salt = newSalt(), current = await passKey(f.current, (await api("salt")).salt);
      await api("password", { current, salt, key: await passKey(strong(f.password), salt) });
    }, "Password changed.");
    b.disabled = false;
    if (ok) { dirty = false; setTimeout(() => location.reload(), 1200); }
  };
}

/* ---------- Navigation ---------- */
const PAGES = { overview: ["Overview", overview], projects: ["Projects", projects], categories: ["Categories", categories], media: ["Media library", media], about: ["About Me", about], homepage: ["Homepage text", homepage], contact: ["Contact and social", contact], account: ["Account and backup", account] };
let here = "";
async function route() {
  if (location.hash === here) return;
  if (dirty || uploading) {
    const target = location.hash;
    history.replaceState(null, "", here || "#overview");
    if (!await ask(uploading ? "Stop the upload?" : "Leave without saving?", uploading ? "An upload is still running. Wait for it to finish, or leave and choose the file again later." : "Your changes on this page will be lost.", "Leave")) return;
    dirty = false; history.replaceState(null, "", target);
  }
  here = location.hash;
  const [name, id] = here.slice(1).split("/"), key = name === "project" ? "projects" : PAGES[name] ? name : "overview";
  document.querySelectorAll(".side nav a").forEach(a => a.hash === "#" + key ? (a.className = "on", a.setAttribute("aria-current", "page")) : (a.className = "", a.removeAttribute("aria-current")));
  const el = document.createElement("main");
  $("main").replaceWith(el);
  name === "project" ? project(el, id) : PAGES[key][1](el);
  scrollTo(0, 0);
}
async function app() {
  try { await api("state"); } catch (e) { root.innerHTML = `<div class="gate"><p>${esc(e.message)}</p></div>`; return; }
  root.innerHTML = `<div class="app"><aside class="side">${LOGO}<nav aria-label="Dashboard">${Object.entries(PAGES).map(([k, [t]]) => `<a href="#${k}">${t}</a>`).join("")}</nav><div class="foot"><a href="/" target="_blank" rel="noopener">View website ↗</a><button id="out">Sign out</button></div></aside><main></main></div>`;
  $("#out").onclick = async () => { if (await run(() => api("logout", {}))) { dirty = false; location.replace("/admin/"); location.reload(); } };
  addEventListener("hashchange", route);
  addEventListener("beforeunload", e => { if (dirty || uploading) e.preventDefault(); });
  if (!location.hash) history.replaceState(null, "", "#overview");
  route();
}
document.body.dataset.view === "app" ? app() : gate(document.body.dataset.view);
