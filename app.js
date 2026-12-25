import { blob, drips, fluidEdge, isStill, paintedCanvas, seeded, setStill, splash, weave } from "./paint.js";

// The Google Apps Script web app address (see gas/Code.gs). Enquiries need this.
const ENQUIRY_URL = "https://script.google.com/macros/s/AKfycbziBD2M_UZulQQpFG0C4A58gZlSjcI8hJTFaGUBZ1LmyNQeA_2qYPn1rzWXfjYYGqkx/exec";
const FIRST = 24; // paintings shown per room before "Show all"
const FRAMES = [["black", "Black", "#1b1b1d"], ["wood", "Natural wood", "#a5713f"], ["gold", "Gold", "#d6a63c"]];

const $ = s => document.querySelector(s);
const NIGHT = "#120c1c";

// el("p", {class: "x"}, "text", node): text is always set as text, never as HTML
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "vars") for (const [a, b] of Object.entries(v)) n.style.setProperty(a, b);
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter(x => x != null && x !== false));
  return n;
}

const lum = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const inkOn = bg => contrast(bg, "#ffffff") >= 4.5 ? "#ffffff" : NIGHT;   // white when readable, else near-black
const tint = bg => ({ "--bg": bg, "--ink": inkOn(bg) });
const money = n => "₹" + n.toLocaleString("en-IN");

/* ---------- wet paint ---------- */
const POTS = ["#ff5a4e", "#ffc928", "#2fd0d6", "#f58ac0", "#7ed957", "#8b5cf6"];
const vivid = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c); };
const pot = blob(), flow = paintedCanvas();
const easel = el("div", { class: "easel", "aria-hidden": "true" }, flow.canvas, pot.canvas, weave());   // paint, blob, then linen on top
document.body.prepend(easel);
const mixHex = (a, b, k) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
// Four paints for the background. Each is pulled back towards the room colour until text on it is easy to read.
function backdrop(bg, colors) {
  const ink = inkOn(bg), safe = c => { let k = .75; while (k > 0 && contrast(mixHex(bg, c, k), ink) < 4.9) k -= .05; return mixHex(bg, c, Math.max(0, k)); };
  const base = safe(bg), tone = ink === NIGHT ? "#ffffff" : "#000000";
  const picks = [...new Set(colors.map(safe))].filter(c => c !== base).slice(0, 2);
  while (picks.length < 2) picks.push(mixHex(base, tone, .16 + picks.length * .12));
  flow.colors([base, mixHex(base, tone, .22), ...picks]);
}
// The blob must never hide the words it swims behind, so it only wears colours that contrast with them
const wear = colors => { const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(), ink = inkOn(bg);
  pot.color([...colors, ...POTS].find(c => contrast(c, ink) >= 3 && contrast(c, bg) >= 1.35) || POTS[0]); };

let here = null;
// The page takes on the colour of whichever room you're standing in
const rooms = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  for (const [k, v] of Object.entries(tint(e.target.dataset.bg))) document.documentElement.style.setProperty(k, v);
  if (!workDialog) { const c = e.target.paints || POTS; wear(c); backdrop(e.target.dataset.bg, c); here = e.target; }
}), { rootMargin: "-45% 0px -54% 0px" });
const eye = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add("seen")), { threshold: .02 });

document.querySelectorAll(".pour").forEach(p => {
  const r = seeded("petrichor");
  p.append(drips("#2fd0d6", r, { base: 74, max: 120 }), drips("#ff5a4e", r, { base: 66, max: 95 }), drips("#ffc928", r, { base: 60, max: 70 }), drips(NIGHT, r, { base: 56, max: 34 }));
});
document.querySelectorAll("[data-still]").forEach(b => {
  const label = () => b.textContent = isStill() ? "Start the moving paint" : "Stop the moving paint";
  b.addEventListener("click", () => { setStill(!isStill()); document.documentElement.classList.toggle("still", isStill()); pot.refresh(); flow.refresh(); label(); });
  label();
});
document.documentElement.classList.toggle("still", isStill());

let workDialog = null;
let cat = { series: [], works: [], media: {} }, byId = new Map(), shown = [];
let filter = "all", query = "";
const src = (w, width) => `${cat.media[w.media].url}w/${w.id}/${width}.webp`;
const file = (w, name) => `${cat.media[w.media].url}w/${w.id}/${name}`;
const img = (w, sizes, lazy = true) => el("img", {
  src: src(w, w.widths[Math.min(1, w.widths.length - 1)]), srcset: w.widths.map(x => `${src(w, x)} ${x}w`).join(", "),
  sizes, alt: `${w.title}, painting by Ganesh Doddamani`, width: w.px[0], height: w.px[1], loading: lazy ? "lazy" : "eager", decoding: "async" });
const onSale = w => !w.sold && w.price && w.sale && w.sale < w.price;
const status = w => w.sold ? "Sold" : onSale(w) ? money(w.sale) : w.price ? money(w.price) : "";
const num = n => String(+n.toFixed(1));
const sizeText = w => w.size ? `${num(w.size[0])} × ${num(w.size[1])} in (${Math.round(w.size[0] * 2.54)} × ${Math.round(w.size[1] * 2.54)} cm), width × height` : "";

/* ---------- gallery ---------- */
const GALLERY = $("#rooms") ? "" : "gallery.html";   // painting links from other pages lead to the gallery
const hang = w => el("li", { vars: { "--r": (w.px[0] / w.px[1]).toFixed(4) } },
  el("a", { class: "hang", href: `${GALLERY}#work/${w.id}`, onpointerenter: () => wear(w.colors) },
    el("span", { class: "pic", vars: { "--c": w.colors[0] } }, img(w, "(max-width: 820px) 92vw, 34rem"),
      w.sold ? el("span", { class: "badge sold" }, "Sold") : onSale(w) ? el("span", { class: "badge" }, "On sale") : null),
    el("span", { class: "cap" }, el("span", {}, w.title), el("span", {}, w.sold ? "" : status(w)))));

function room(id, name, note, bg, works, all = false) {
  const colors = [...new Set(works.flatMap(w => w.colors))].sort((a, b) => vivid(b) - vivid(a)).slice(0, 12).filter(c => contrast(c, bg) > 1.25);
  const rnd = seeded(id), any = colors.length ? colors : POTS, calm = [...any, ...POTS, bg].filter(c => contrast(c, inkOn(bg)) >= 3);
  // splashes 1 and 3 sit clear of the words, so any colour goes; 2 and 4 can end up behind captions
  const paint = i => { const from = i % 2 ? calm : any; return from[Math.floor(rnd() * from.length)]; };
  const wall = el("ul", { class: "wall" }, (all ? works : works.slice(0, FIRST)).map(hang));
  const r = el("section", { class: "room", id: `room-${id}`, "aria-label": name, "data-bg": bg },
    el("div", { class: "splashes", "aria-hidden": "true" }, [0, 1, 2, 3].map(i => splash(paint(i), rnd))),
    el("header", {}, el("h2", {}, name), note && el("p", {}, note)), wall);
  if (!all && works.length > FIRST) r.append(el("button", { class: "btn more", type: "button", onclick: e => {
    wall.append(...works.slice(FIRST).map(hang)); e.target.remove();
  } }, `Show all ${works.length}`));
  r.paints = colors;
  eye.observe(r); rooms.observe(r);
  return r;
}

function draw() {
  const q = query.trim().toLowerCase();
  const hit = w => !q || [w.title, w.medium, w.desc, cat.series.find(s => s.id === w.series)?.name].join(" ").toLowerCase().includes(q);
  const pick = w => hit(w) && (filter === "all" || (filter === "sale" ? onSale(w) : w.series === filter));
  const rooms = cat.series.map(s => [s, cat.works.filter(w => w.series === s.id && pick(w))]).filter(([, ws]) => ws.length);
  shown = rooms.flatMap(([, ws]) => ws);
  $("#rooms").replaceChildren(...(rooms.length
    ? rooms.map(([s, ws]) => room(s.id, s.name, s.note, s.bg, ws, filter === s.id))
    : [el("p", { class: "loading", role: "status" }, "No paintings match that. Try another word or series.")]));
  document.querySelectorAll("#chips button").forEach(b => b.setAttribute("aria-pressed", b.value === filter));
}

function chips() {
  const chip = (id, name, bg) => el("button", { type: "button", value: id, vars: bg ? { "--c": bg, "--i": inkOn(bg) } : {}, onclick: () => {
    filter = id; draw(); $("#gallery").scrollIntoView();
  } }, name);
  $("#chips").replaceChildren(chip("all", "All"), ...(cat.works.some(onSale) ? [chip("sale", "On sale", "#ffc928")] : []),
    ...cat.series.filter(s => cat.works.some(w => w.series === s.id)).map(s => chip(s.id, s.name, s.bg)));
}

/* ---------- dialogs ---------- */
const close = () => el("button", { class: "x", type: "button", "aria-label": "Close", onclick: e => e.target.closest("dialog").close() }, "×");
function open(d, onclose) {
  d.addEventListener("close", () => { d.remove(); onclose?.(); });
  d.addEventListener("click", e => e.target === d && d.classList.contains("sheet") && outside(d, e) && d.close());
  document.body.append(d);
  d.showModal();
}
const outside = (d, e) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };

function showWork(id) {
  const w = byId.get(id);
  if (!w) { workDialog?.close(); return; }
  const list = shown.includes(w) ? shown : cat.works, at = list.indexOf(w);
  const go = d => { location.replace(`#work/${list[(at + d + list.length) % list.length].id}`); };
  const like = el("button", { class: "btn", type: "button", "aria-pressed": picks.has(id), "data-look": true, onclick: () => { toggle(id); label(); } });
  const label = () => { like.setAttribute("aria-pressed", picks.has(id)); like.textContent = picks.has(id) ? "Added to my list ✓" : "I'm interested"; };
  label();
  const kids = [close(),
    el("div", { class: "stage" }, img(w, "(max-width: 820px) 94vw, 70vw", false)),
    el("div", { class: "facts paper" },
      el("h2", { id: "work-title" }, w.title),
      el("p", { class: "price" }, w.sold ? "Sold" : onSale(w) ? [money(w.sale), el("del", { "aria-label": `was ${money(w.price)}` }, money(w.price))] : w.price ? money(w.price) : "Price on request"),
      el("p", {}, w.medium, w.medium && w.size ? el("br") : null, sizeText(w)),
      w.desc && el("p", { class: "desc" }, w.desc),
      el("div", { class: "swatches", "aria-hidden": "true" }, w.colors.slice(1).map(c => el("i", { vars: { "--c": c } }))),
      el("div", { class: "stack" }, like, w.size && el("button", { class: "btn line", type: "button", "data-look": true, onclick: () => showAR(w) }, "See how it looks")),
      list.length > 1 && el("div", { class: "steps" },
        el("button", { class: "btn line", type: "button", "aria-label": "Previous painting", onclick: () => go(-1) }, "←"),
        el("button", { class: "btn line", type: "button", "aria-label": "Next painting", onclick: () => go(1) }, "→")))];
  const fresh = !workDialog;
  if (fresh) {
    workDialog = el("dialog", { class: "work", tabindex: -1, "aria-labelledby": "work-title" });
  }
  workDialog.replaceChildren(easel, ...kids);
  backdrop(w.colors[0], w.colors.slice(1));
  if (!fresh) workDialog.focus();   // keep arrow keys and Escape working after the contents change
  pot.color(w.colors.slice(1).concat(POTS).find(c => contrast(c, w.colors[0]) > 1.35 && contrast(c, inkOn(w.colors[0])) >= 3) || POTS[0]);
  for (const [k, v] of Object.entries(tint(w.colors[0]))) workDialog.style.setProperty(k, v);
  workDialog.onkeydown = e => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); };
  workDialog.scrollTop = 0;
  document.title = `${w.title} | Ganesh Doddamani`;
  if (fresh) open(workDialog, () => {
    workDialog = null; document.body.prepend(easel); if (here) { const c = here.paints || POTS; wear(c); backdrop(here.dataset.bg, c); } document.title = "Gallery | Ganesh Doddamani"; fab();
    if (location.hash.startsWith("#work/")) history.replaceState(null, "", location.pathname + location.search);
  });
  fab();
}
const route = () => { const m = location.hash.match(/^#work\/([a-z0-9-]+)$/); if (m) showWork(m[1]); else workDialog?.close(); };

/* ---------- AR: Google's <model-viewer>, loaded only when asked for ---------- */
function showAR(w) {
  const mv = el("model-viewer", { src: file(w, "black.glb"), alt: `${w.title} in a frame`, ar: true, "ar-placement": "wall", "ar-scale": "fixed",
    "ar-modes": "webxr scene-viewer quick-look", "camera-controls": true, "disable-pan": true, "touch-action": "pan-y", "camera-orbit": "-18deg 84deg auto",
    "min-camera-orbit": "-80deg 45deg auto", "max-camera-orbit": "80deg 110deg auto", "shadow-intensity": "0.6", "interaction-prompt": "none" },
    el("button", { slot: "ar-button", type: "button", class: "btn ar-go" }, "Place it on my wall"));
  const say = el("p", { class: "say", role: "status" }, "Loading…");
  const url = location.href.split("#")[0] + `#work/${w.id}`;
  const ready = () => {
    if (mv.canActivateAR) say.textContent = "Tap “Place it on my wall”, then point your phone at the wall and move it slowly. It appears at its real size.";
    else say.replaceChildren("To see it on your own wall, open this painting on your phone. ", el("button", { class: "btn line", type: "button", onclick: async e => {
      try { await navigator.clipboard.writeText(url); e.target.textContent = "Link copied"; } catch { say.textContent = url; }
    } }, "Copy the link"));
  };
  mv.addEventListener("load", ready);
  mv.addEventListener("error", () => say.textContent = "The 3D view couldn't load. Please try again in a moment.");
  mv.addEventListener("ar-status", e => { if (e.detail.status === "failed") say.textContent = "Your phone couldn't start the camera view. Try again, or try another browser."; });
  import("./assets/model-viewer.min.js").catch(() => say.textContent = "The 3D view couldn't load. Please check your connection.");
  open(el("dialog", { class: "sheet", "aria-label": `See ${w.title} on your wall`, vars: tint(w.colors[0]) }, close(),
    el("h2", {}, "See how it looks"), mv,
    el("fieldset", { class: "frames" }, el("legend", { class: "vh" }, "Frame"), FRAMES.map(([id, name, c], i) =>
      el("label", {}, el("input", { type: "radio", name: "frame", class: "vh", checked: !i, onchange: () => mv.src = file(w, `${id}.glb`) }), el("i", { vars: { "--c": c } }), name))),
    say));
}

/* ---------- interest list + contact ---------- */
const KEY = "gd-picks";
let picks = new Set();
try { picks = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { /* private mode or damaged data: start empty */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...picks])); } catch { /* list lasts for this visit only */ } fab(); };
const toggle = id => { picks.has(id) ? picks.delete(id) : picks.add(id); save(); };

const fabBtn = el("a", { class: "fab", href: "contact.html", "data-look": true });
function fab() {
  if ($("#contact")) return;   // already on the contact page
  fabBtn.textContent = picks.size ? `Contact us (${picks.size})` : "Contact us";
  (workDialog?.open ? workDialog : document.body).append(fabBtn);   // stay reachable above an open painting
}

function contact(host) {
  const t0 = Date.now(), say = el("p", { class: "say", role: "status" }), list = el("ul", { class: "picked" });
  const intro = el("p", {}), send = el("button", { class: "btn", type: "submit" }, "Send");
  const fill = () => {
    intro.textContent = picks.size ? "You're asking about:" : "Tell us what you're looking for. To ask about a painting, open it in the gallery and press “I'm interested” first.";
    list.replaceChildren(...[...picks].map(id => byId.get(id)).filter(Boolean).map(w => el("li", {},
      el("img", { src: src(w, w.widths[0]), alt: "" }), w.title,
      el("button", { type: "button", "aria-label": `Remove ${w.title}`, onclick: () => { toggle(w.id); fill(); } }, "×"))));
  };
  fill();
  const field = (name, label, type, extra = {}) => el("label", {}, label, el(type === "textarea" ? type : "input", { name, type: type === "textarea" ? null : type, ...extra }));
  const form = el("form", { onsubmit: async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (!ENQUIRY_URL) { say.textContent = "The enquiry form isn't connected yet. Please check back soon."; return; }
    send.disabled = true; say.textContent = "Sending…";
    try {
      const r = await fetch(ENQUIRY_URL, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ ...f, works: [...picks], elapsed: Date.now() - t0 }) });
      const a = await r.json();
      if (!a.ok) throw new Error(a.error);
      picks.clear(); save();
      form.replaceWith(el("p", { class: "say", role: "status" }, "Thank you. Your message is on its way, and we'll reply to you directly."));
      intro.remove(); list.remove();
    } catch (err) {
      send.disabled = false;
      say.textContent = { invalid: "Please check your name and email address.", busy: "We've had a lot of messages today. Please try again tomorrow." }[err.message]
        || "That didn't send. Please check your connection and try again. Nothing you typed is lost.";
    }
  } },
    el("div", { class: "two" }, field("name", "Your name", "text", { required: true, minlength: 2, maxlength: 80, autocomplete: "name" }),
      field("phone", "Phone (optional)", "tel", { maxlength: 25, autocomplete: "tel" })),
    field("email", "Email", "email", { required: true, maxlength: 120, autocomplete: "email" }),
    field("message", "Message (optional)", "textarea", { rows: 4, maxlength: 2000 }),
    el("div", { class: "trap", "aria-hidden": "true" }, field("website", "Leave this empty", "text", { tabindex: -1, autocomplete: "off" })),
    send, say);
  host.replaceChildren(intro, list, form);
}

/* ---------- start ---------- */
document.querySelectorAll("[data-bg]").forEach(n => rooms.observe(n));
try {
  const r = await fetch("data/catalogue.json", { cache: "no-cache" });
  if (!r.ok) throw new Error(r.status);
  cat = await r.json();
  cat.works = cat.works.filter(w => !w.hidden && cat.media[w.media]);
  byId = new Map(cat.works.map(w => [w.id, w]));
  picks = new Set([...picks].filter(id => byId.has(id)));   // forget works that were removed
  const lead = byId.get("petrichor-103") || cat.works.find(w => w.px[0] > w.px[1] * 1.4) || cat.works[0];
  if ($("#hero-art") && lead) { $("#hero-art").href = `gallery.html#work/${lead.id}`; $("#hero-art").append(img(lead, "(max-width: 820px) 94vw, 60vw", false)); fluidEdge($("#hero-art")); }
  if ($("#latest")) {
    $("#latest").append(...cat.works.slice(0, 3).map(hang));   // the app puts new works first
    $("#doors").append(...cat.series.map(s => [s, cat.works.filter(w => w.series === s.id)]).filter(([, ws]) => ws.length).map(([s, ws]) => {
      const w = ws.find(w => w.id === "petrichor-3") || ws[0];
      return el("li", {}, el("a", { class: "hang", href: `gallery.html#room-${s.id}`, onpointerenter: () => wear(w.colors) },
        el("span", { class: "pic", vars: { "--c": w.colors[0] } }, img(w, "(max-width: 820px) 46vw, 30vw")),
        el("span", { class: "cap" }, el("span", {}, s.name), el("span", {}, `${ws.length} painting${ws.length > 1 ? "s" : ""}`))));
    }));
  }
  if ($("#rooms")) {
    $("#gallery").append(drips(NIGHT, seeded("bar"), { base: 2, min: 2, max: 40 }));
    chips(); draw();
    $("#q").addEventListener("input", e => { query = e.target.value; draw(); });
    const go = () => { route(); if (location.hash.startsWith("#room-")) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" }); };
    addEventListener("hashchange", go); go();
  } else if (location.hash.startsWith("#work/")) location.replace("gallery.html" + location.hash);   // links made before the gallery had its own page
  if ($("#contact")) contact($("#contact"));
} catch (e) {
  console.error(e);
  ($("#rooms") || $("#contact"))?.replaceChildren(el("p", { class: "loading", role: "alert" }, "The paintings couldn't load. Please refresh the page."));
}
fab();
