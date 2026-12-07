/* RIVO Production: fills index.html with the content saved in the dashboard.
   index.html keeps the original text between <!--c:name--> and <!--/c--> marks, as a fallback. */
import { rows, youtube } from "./db.js";

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Escapes text, then turns *word* into the italic accent used in headings. */
const em = s => esc(s).replace(/\*([^*]+)\*/g, "<em>$1</em>");
/** The Arabic version of a text. Empty means the page keeps the English. */
const ar = v => ` data-ar="${esc(v || "")}"`;
const json = x => JSON.stringify(x).replace(/[<>&]/g, c => "\\u00" + c.charCodeAt(0).toString(16));
const count = n => Number(n).toLocaleString("en-US");

export const SOCIAL = { tiktok: "TikTok", facebook: "Facebook", youtube: "YouTube", linkedin: "LinkedIn", behance: "Behance", vimeo: "Vimeo" };

/** Everything the public page shows. Drafts are never included. */
export async function loadSite(DB) {
  const [projects, categories, settings, portrait] = (await DB.batch([
    DB.prepare(`SELECT p.*, c.slug, v.path AS video_path, t.path AS thumb_path FROM projects p JOIN categories c ON c.id = p.category_id
      LEFT JOIN media v ON v.id = p.video_id LEFT JOIN media t ON t.id = p.thumb_id WHERE p.published = 1 ORDER BY p.position, p.id`),
    DB.prepare("SELECT slug, name, blurb, name_ar, blurb_ar FROM categories ORDER BY position, id"),
    DB.prepare("SELECT k, v FROM settings"),
    DB.prepare("SELECT path, width, height FROM media WHERE id = (SELECT json_extract(v, '$.portrait') FROM settings WHERE k = 'about')")
  ])).map(r => r.results);
  return { projects, categories, portrait: portrait[0], ...readSettings(settings) };
}
export const readSettings = list => Object.fromEntries(list.map(r => [r.k, JSON.parse(r.v)]));

function film(r) {
  const yt = r.video_url ? youtube(r.video_url) : null;
  return {
    title: r.title, titleAr: r.title_ar, description: r.description, descriptionAr: r.description_ar, client: r.client, year: r.year,
    category: r.slug, duration: r.duration, featured: !!r.featured, video: yt ? "" : r.video_url || r.video_path || "",
    youtube: yt ? yt.id : "", tall: !!yt && yt.tall, thumbnail: r.thumb_path || ""
  };
}

function blocks(s) {
  const { home: h, about: a, stats: t, contact: c, seo, texts: x, social } = s;
  const ha = h.ar || {}, aa = a.ar || {}, ta = t.ar || {}, xa = x.ar || {};
  const name = `${h.first} ${h.last}`, nameAr = `${ha.first || ""} ${ha.last || ""}`.trim();
  const p = s.portrait || { path: "media/portrait.jpg", width: 715, height: 1254 };
  const links = Object.keys(SOCIAL).filter(k => social[k]);
  const by = f => Object.fromEntries(s.categories.map(k => [k.slug, f(k)]));
  return {
    title: `<title>${esc(seo.title)}</title>`,
    description: `<meta name="description" content="${esc(seo.description)}">`,
    "og-title": `<meta property="og:title" content="${esc(seo.share_title)}">`,
    "og-description": `<meta property="og:description" content="${esc(seo.share_description)}">`,
    name: `<h1 class="name"><span${ar(ha.first)}>${esc(h.first)}</span> <span class="last"${ar(ha.last)}>${esc(h.last)}</span></h1>`,
    role: `<p class="role"${ar(ha.role)}>${esc(h.role)}</p>`,
    headline: `<p class="headline"${ar(ha.headline)}>${em(h.headline)}</p>`,
    button: `<span${ar(xa.button)}>${esc(x.button)}</span>`,
    "work-title": `<h2${ar(xa.work_title)}>${em(x.work_title)}</h2>`,
    "work-intro": `<p id="workIntro"${ar(xa.work_intro)}>${esc(x.work_intro)}</p>`,
    "cats-title": `<h2${ar(xa.cats_title)}>${em(x.cats_title)}</h2>`,
    "cats-intro": `<p${ar(xa.cats_intro)}>${esc(x.cats_intro)}</p>`,
    portrait: `<img src="${esc(p.path)}" alt="Portrait of ${esc(name)}" width="${+p.width}" height="${+p.height}" loading="lazy">`,
    "about-title": `<h2${ar(aa.heading)}>${em(a.heading)}</h2>`,
    "about-lead": `<p class="about-lead"${ar(aa.lead)}>${esc(a.lead)}</p>`,
    "about-text": a.paragraphs.map((q, i) => `<p${ar(aa.paragraphs?.[i])}>${esc(q)}</p>`).join("\n     "),
    stats: t.items.map((i, k) => `<div class="feat"><span class="feat-n" role="img" aria-label="${count(i.n)}+"><span data-count="${+i.n}">${count(i.n)}</span><i>+</i></span><h3${ar(ta.items?.[k]?.label)}>${esc(i.label)}</h3><p${ar(ta.items?.[k]?.text)}>${esc(i.text)}</p></div>`).join("\n   "),
    years: `<p class="years"><b><span class="n" data-count="${+t.years}">${+t.years}</span><i>+</i></b><span${ar(ta.years_label)}>${esc(t.years_label)}</span></p>`,
    skills: a.skills.map((k, i) => `<li${ar(aa.skills?.[i])}>${esc(k)}</li>`).join(""),
    software: a.software.map(k => { const i = k.indexOf(" "); return i < 0 ? `<li><b>${esc(k)}</b></li>` : `<li>${esc(k.slice(0, i))} <b>${esc(k.slice(i + 1))}</b></li>`; }).join(""),
    "contact-title": `<h2${ar(xa.contact_title)}>${em(x.contact_title)}</h2>`,
    "contact-text": `<p class="lede rv"${ar(xa.contact_text)}>${esc(x.contact_text)}</p>`,
    social: links.length ? `<ul class="social mono rv">${links.map(k => `<li><a href="${esc(social[k])}" rel="noopener">${SOCIAL[k]}</a></li>`).join("")}</ul>` : "",
    footer: `<span${ar(nameAr)}>${esc(name)}</span>`,
    data: `<script>
window.RIVO_PROJECTS = ${json(s.projects.map(film))};
window.RIVO_CATEGORIES = ${json(by(k => k.name))};
window.RIVO_BLURBS = ${json(by(k => k.blurb))};
window.RIVO_CATEGORIES_AR = ${json(by(k => [k.name_ar, k.blurb_ar]))};
window.RIVO_CONTACT = ${json({ whatsapp: c.phone.replace(/\D/g, ""), whatsappDisplay: c.phone, instagram: c.instagram, email: c.email })};
window.RIVO_FIRST = ${json(h.first)};
window.RIVO_FIRST_AR = ${json(ha.first || "")};
</script>`
  };
}

export function render(html, site) {
  const b = blocks(site);
  return html.replace(/<!--c:([\w-]+)-->[\s\S]*?<!--\/c-->/g, (all, k) => k in b ? b[k] : all);
}
/** The page as it is stored with the website. */
export async function template(env, request) {
  const res = await env.ASSETS.fetch(new Request(new URL("/", request.url)));
  if (!res.ok) throw new Error("index.html could not be read: " + res.status);
  return res;
}
