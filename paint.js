// Wet paint: splashes, drips, and the blob that follows you about.
const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); n.append(...kids); return n; };

// Seeded random, so a room's splashes are the same on every visit
export function seeded(text) {
  let s = [...text].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0) | 0, 7);
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// Smooth closed curve through points
function smooth(p) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], f = v => v.map(n => n.toFixed(1)).join(" ");
  return `M${f(mid(p.at(-1), p[0]))}` + p.map((a, i) => `Q${f(a)} ${f(mid(a, p[(i + 1) % p.length]))}`).join("") + "Z";
}

export function splash(color, rnd) {
  const pts = [], n = 34, long = new Set(Array.from({ length: 7 }, () => Math.floor(rnd() * n)));
  let extra = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, r = long.has(i) ? 62 + rnd() * 30 : 40 + rnd() * 11;
    pts.push([100 + Math.cos(a) * r, 100 + Math.sin(a) * r]);
    if (long.has(i)) extra.push([a, r]);
  }
  const drops = extra.flatMap(([a, r]) => [1, 2].map(k => svg("circle", {
    cx: 100 + Math.cos(a + (rnd() - .5) * .3) * (r + k * 9 + rnd() * 8), cy: 100 + Math.sin(a + (rnd() - .5) * .3) * (r + k * 9 + rnd() * 8), r: (1.5 + rnd() * 4.5) / k })));
  return svg("svg", { viewBox: "0 0 200 200", class: "splash", fill: color, "aria-hidden": "true" }, svg("path", { d: smooth(pts) }), ...drops);
}

export function drips(color, rnd, { base = 30, min = 10, max = 150, wide = 1440 } = {}) {
  let x = -20, d = `M-20 -5V${base}`;
  while (x < wide) {
    const gap = 12 + rnd() * 60, w = 12 + rnd() * 30, f = 9 + rnd() * 9, len = min + rnd() ** 2.2 * (max - min), y = base;
    x += gap; d += `H${x.toFixed(1)}q${f} 0 ${f} ${f}v${len.toFixed(1)}a${w / 2} ${w / 2} 0 0 0 ${w} 0V${y + f}q0 ${-f} ${f} ${-f}`;
    x += 2 * f + w;
  }
  return svg("svg", { viewBox: `0 0 ${wide} ${base + max + 40}`, preserveAspectRatio: "xMinYMin slice", class: "drips", fill: color, "aria-hidden": "true" }, svg("path", { d: d + "V-5Z" }));
}

/* ---------- the background: slow wet paint on woven canvas ---------- */
const FRAG = `precision highp float;
uniform vec2 size, mouse; uniform float t; uniform vec3 a, b, c, d;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0., k = .5; for (int i = 0; i < 4; i++) { v += k * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; k *= .5; } return v; }
void main() {
  vec2 p = gl_FragCoord.xy / size.y, m = p - mouse; float near = exp(-dot(m, m) * 9.), s = near * 1.3;
  p = mouse + mat2(cos(s), -sin(s), sin(s), cos(s)) * m;                         // the pointer stirs the paint
  vec2 q = vec2(fbm(p * 1.5 + t * .05), fbm(p * 1.5 + vec2(5.2, 1.3) - t * .04));
  vec2 r = vec2(fbm(p * 1.3 + 3.2 * q + vec2(1.7, 9.2) + t * .06), fbm(p * 1.3 + 3.2 * q + vec2(8.3, 2.8) - t * .05));
  float f = fbm(p * 1.4 + 3. * r), ridge = fbm(vec2(f * 26., r.x * 14.));          // ridge: marks left by bristles
  vec3 col = mix(a, b, smoothstep(.3, .62, f)); col = mix(col, c, smoothstep(.42, .72, r.x)); col = mix(col, d, smoothstep(.5, .74, q.y) * .9);
  gl_FragColor = vec4(pow(col * (.965 + .07 * ridge), vec3(1. / 2.2)), 1.);       // mixed as light, so blends stay as readable as their parts
}`;

export function paintedCanvas() {
  const cv = document.createElement("canvas"); cv.className = "flow";
  const gl = cv.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  if (!gl) return { canvas: cv, colors() {}, refresh() {} };                       // no WebGL: the plain room colour shows instead
  const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 p; void main() { gl_Position = vec4(p, 0, 1); }")); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(pr)); return { canvas: cv, colors() {}, refresh() {} }; }
  gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "p"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "p"), 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(["size", "mouse", "t", "a", "b", "c", "d"].map(n => [n, gl.getUniformLocation(pr, n)]));
  const lin = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
  let cur = null, to = null, last = 0, raf = 0, T = 40, m = [.5, .5], mt = [.5, .5];
  const size = () => { const k = Math.min(.5, 900 / Math.max(innerWidth, innerHeight)); cv.width = innerWidth * k; cv.height = innerHeight * k; gl.viewport(0, 0, cv.width, cv.height); draw(); };  // soft shapes: a small buffer is plenty
  function draw() {
    if (!cur) return;
    gl.uniform2f(u.size, cv.width, cv.height); gl.uniform2f(u.mouse, ...m); gl.uniform1f(u.t, T);
    ["a", "b", "c", "d"].forEach((n, i) => gl.uniform3f(u[n], ...cur[i])); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  addEventListener("pointermove", e => { mt = [e.clientX / innerHeight, 1 - e.clientY / innerHeight]; }, { passive: true });
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - last < 30) return;                                                      // 30 a second is plenty for something this slow
    const dt = Math.min(.1, (t - last) / 1000); last = t; T += dt * 1.6;
    m = m.map((v, i) => v + (mt[i] - v) * .05); cur = cur?.map((c, i) => c.map((v, j) => v + (to[i][j] - v) * .07)); draw();
  }
  const refresh = () => { cancelAnimationFrame(raf); if (isStill()) { if (to) cur = to; draw(); } else if (!document.hidden) raf = requestAnimationFrame(frame); };
  document.addEventListener("visibilitychange", refresh);
  addEventListener("resize", size); size(); refresh();
  return { canvas: cv, refresh, colors(list) { to = list.map(lin); cur ??= to; if (isStill()) { cur = to; draw(); } } };
}

// The weave of an artist's canvas, as a small repeating tile laid over the paint
export function weave() {
  const n = 6, k = 16, c = document.createElement("canvas"); c.width = c.height = n * k;
  const g = c.getContext("2d"), rnd = seeded("linen");
  for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) {
    const over = (x + y) % 2, v = .03 + rnd() * .045;
    g.fillStyle = over ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${v})`; g.fillRect(x * n, y * n, n, n);
    g.fillStyle = `rgba(0,0,0,${v * 1.5})`; over ? g.fillRect(x * n, y * n + n - 1, n, 1) : g.fillRect(x * n + n - 1, y * n, 1, n);
  }
  const d = document.createElement("div"); d.className = "weave"; d.style.backgroundImage = `url(${c.toDataURL()})`; return d;
}

/* ---------- the blob ---------- */
const OFF = "gd-still";
const still = () => { try { return localStorage.getItem(OFF) === "1"; } catch { return false; } };
export const setStill = v => { try { localStorage.setItem(OFF, v ? "1" : "0"); } catch { /* this visit only */ } };
export const isStill = () => still() || matchMedia("(prefers-reduced-motion: reduce)").matches;

export function blob() {
  const cv = document.createElement("canvas"), g = cv.getContext("2d");
  cv.className = "blob"; cv.setAttribute("aria-hidden", "true");
  const touch = matchMedia("(hover: none)").matches, R = touch ? 25 : 34, N = 26;
  const nodes = Array.from({ length: N }, () => ({ x: innerWidth * .3, y: innerHeight * .62 }));
  const vel = { x: 0, y: 0 }, mouse = { x: innerWidth * .3, y: innerHeight * .62 };
  let drops = [], color = "#ff5a4e", want = color, hover = null, ring = null, last = performance.now(), moved = last, T = 0, seen = new WeakSet(), raf = 0, scale = 1;

  const size = () => { scale = Math.min(devicePixelRatio || 1, 1.5); cv.width = innerWidth * scale; cv.height = innerHeight * scale; };
  addEventListener("resize", size); size();

  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  let now3 = rgb(color);
  const splat = (x, y, n, power) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = power * (.3 + Math.random()); drops.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * .3, r: 3 + Math.random() * 9, life: 1 }); } };

  addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    mouse.x = e.clientX; mouse.y = e.clientY; moved = performance.now(); ring = null;
    hover = e.target.closest?.(".hang .pic, .hang, [data-look], .btn");
    if (hover?.matches(".hang")) hover = hover.querySelector(".pic");
  }, { passive: true });
  addEventListener("pointerdown", e => { mouse.x = e.clientX; mouse.y = e.clientY; moved = performance.now(); ring = null; splat(e.clientX, e.clientY, 14, 7); }, { passive: true });
  addEventListener("scroll", () => { ring = null; hover = null; moved = Math.max(moved, performance.now() - 1500); }, { passive: true, capture: true });

  // Paused for a moment? Go and show something worth seeing, once each.
  function look() {
    const root = cv.closest("dialog") ?? document.body;
    for (const e of root.querySelectorAll("[data-look]")) {
      const b = e.getBoundingClientRect();
      if (!seen.has(e) && b.width && b.top > 60 && b.bottom < innerHeight - 10 && b.left >= 0 && b.right <= innerWidth) { seen.add(e); return { e, from: T, laps: 2 }; }
    }
    return null;
  }
  // A lap round an element, hugging its edge
  const around = (e, turn) => {
    const b = e.getBoundingClientRect(), c = Math.cos(turn), s = Math.sin(turn), pad = Math.min(20, R * .6), sq = v => Math.sign(v) * Math.abs(v) ** .55;
    return [b.left + b.width / 2 + sq(c) * (b.width / 2 + pad), b.top + b.height / 2 + sq(s) * (b.height / 2 + pad)];
  };

  function step() {
    T += 1 / 120;
    let tx, ty, k = .035;
    const target = ring?.e ?? hover;
    if (target?.isConnected) {
      const b = target.getBoundingClientRect(), speed = Math.min(5, 1500 / (b.width + b.height) + 2.2);
      [tx, ty] = around(target, T * speed); k = .06;
      if (ring && (T - ring.from) * speed > ring.laps * 6.28) { ring = null; mouse.x = tx; mouse.y = ty; moved = performance.now(); }
    } else {
      const idle = (performance.now() - moved) / 1000, sway = touch || idle > 2 ? 46 : 15;    // curls about when left alone
      tx = mouse.x + Math.cos(T * 2.1) * sway + Math.cos(T * 3.7) * sway * .4; ty = mouse.y + Math.sin(T * 2.6) * sway;
      hover = null;
    }
    const h = nodes[0];
    vel.x = (vel.x + (tx - h.x) * k * .35) * .86; vel.y = (vel.y + (ty - h.y) * k * .35) * .86;
    h.x += vel.x; h.y += vel.y;
    for (let i = 1; i < N; i++) { nodes[i].x += (nodes[i - 1].x - nodes[i].x) * .26; nodes[i].y += (nodes[i - 1].y - nodes[i].y) * .26; }
    if (Math.hypot(vel.x, vel.y) > 11 && Math.random() < .06) splat(nodes[N - 1].x, nodes[N - 1].y, 1, 1.5);
    for (const d of drops) { d.x += d.vx * .5; d.y += d.vy * .5; d.vy += .07; d.vx *= .985; d.life -= .011; }
    drops = drops.filter(d => d.life > 0);
  }

  function frame(t) {
    raf = requestAnimationFrame(frame);
    const n = Math.min(6, Math.max(1, Math.round((t - last) / 8.33))); last = t;   // same speed on 60 and 144 Hz screens
    if (!ring && !hover && t - moved > 2600) ring = look();
    for (let i = 0; i < n; i++) step();
    const to = rgb(want); now3 = now3.map((c, i) => c + (to[i] - c) * .06);
    g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    g.fillStyle = g.strokeStyle = `rgb(${now3.map(Math.round)})`; g.lineCap = "round";
    for (let i = N - 1; i > 0; i--) { g.lineWidth = 2 * R * (1 - i / N) ** .8 * (1 + .1 * Math.sin(T * 5 - i * .7)); g.beginPath(); g.moveTo(nodes[i].x, nodes[i].y); g.lineTo(nodes[i - 1].x, nodes[i - 1].y); g.stroke(); }
    g.beginPath();                                                                  // wobbling head
    for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832, r = R * (1.06 + .1 * Math.sin(a * 3 + T * 4) + .07 * Math.sin(a * 5 - T * 5.3)); g.lineTo(nodes[0].x + Math.cos(a) * r, nodes[0].y + Math.sin(a) * r); }
    g.fill();
    for (const d of drops) { g.beginPath(); g.arc(d.x, d.y, d.r * d.life ** .5, 0, 6.2832); g.fill(); }
  }
  const go = () => { cancelAnimationFrame(raf); if (!document.hidden && !isStill()) { last = performance.now(); raf = requestAnimationFrame(frame); } else g.clearRect(0, 0, cv.width, cv.height); };
  document.addEventListener("visibilitychange", go);
  go();
  return { canvas: cv, color: c => { want = c; }, refresh: go, get head() { return nodes[0]; }, get circling() { return ring?.e ?? null; } };
}

// Slowly breathing paint edge for the opening picture
export function fluidEdge(node) {
  const draw = t => {
    const pts = Array.from({ length: 72 }, (_, i) => {
      const a = i / 72 * 6.2832, c = Math.cos(a), s = Math.sin(a), sq = v => Math.sign(v) * Math.abs(v) ** .42;
      const r = .955 + .022 * Math.sin(a * 5 + t) + .014 * Math.sin(a * 9 - t * 1.4) + .009 * Math.sin(a * 17 + t * .7);
      return `${(50 + 50 * sq(c) * r).toFixed(2)}% ${(50 + 50 * sq(s) * r).toFixed(2)}%`;
    });
    node.style.clipPath = `polygon(${pts})`;
  };
  draw(0);
  let on = false;
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) loop(performance.now()); }).observe(node);
  const loop = t => { if (!on || isStill()) return; draw(t / 1300); requestAnimationFrame(loop); };
}
