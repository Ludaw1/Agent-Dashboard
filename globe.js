// A globe drawn on a canvas, with a pin for each city.
import { geoOrthographic, geoPath, geoGraticule10, geoDistance, geoCircle, feature, mesh } from "./vendor/geo.js";

const RAD = Math.PI / 180;
const MIN = 1, MAX = 14;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Pin colours by temperature. All are light enough for dark text.
const STOPS = [[-20, [150, 170, 245]], [0, [150, 208, 240]], [10, [170, 222, 190]], [20, [246, 215, 120]], [30, [246, 165, 105]], [40, [240, 125, 110]]];
function tempColour(t) {
  const i = clamp(STOPS.findIndex(([s]) => t <= s), 1, STOPS.length - 1);
  const at = t > 40 ? STOPS.length - 1 : i;
  const [t0, a] = STOPS[at - 1], [t1, b] = STOPS[at];
  const k = clamp((t - t0) / (t1 - t0), 0, 1);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(" ")})`;
}

// The half of the Earth facing away from the Sun, close enough for shading.
function nightSide() {
  const now = new Date();
  const day = (now - Date.UTC(now.getUTCFullYear(), 0, 0)) / 864e5;
  const sunLat = -23.44 * Math.cos((2 * Math.PI * (day + 10)) / 365.25);
  const sunLon = 180 - (now.getUTCHours() + now.getUTCMinutes() / 60) * 15;
  return geoCircle().center([sunLon + 180, -sunLat]).radius(90)();
}

export function createGlobe(canvas, onPick) {
  const ctx = canvas.getContext("2d");
  const projection = geoOrthographic().clipAngle(90).precision(0.4);
  const path = geoPath(projection, ctx);
  const grid = geoGraticule10();
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let lon = 15, lat = 35, zoom = 1;
  let w = 0, h = 0, radius = 0;
  let cities = [], shown = [], selected = null;
  let coarse = null, fine = null;
  let moving = false, settle = 0, frame = 0, flight = 0;

  const load = async (name) => {
    const res = await fetch(new URL(`./vendor/countries-${name}.json`, import.meta.url));
    if (!res.ok) throw new Error(res.status);
    const topo = await res.json();
    return { land: feature(topo, topo.objects.land), borders: mesh(topo, topo.objects.countries, (a, b) => a !== b) };
  };
  load("110m").then((m) => { coarse = m; draw(); }).catch(() => {});
  load("50m").then((m) => { fine = m; draw(); }).catch(() => {});

  const draw = () => { frame ||= requestAnimationFrame(paint); };

  function paint() {
    frame = 0;
    if (!w) return;
    const css = getComputedStyle(canvas);
    const v = (n) => css.getPropertyValue(n).trim();
    const r = radius * zoom;
    projection.translate([w / 2, h / 2]).scale(r).rotate([-lon, -lat]);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const fill = (shape, colour) => { ctx.beginPath(); path(shape); ctx.fillStyle = colour; ctx.fill(); };
    const line = (shape, colour, width) => { ctx.beginPath(); path(shape); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke(); };
    fill({ type: "Sphere" }, v("--sea"));
    line(grid, v("--grid"), 1);
    // The light map keeps dragging smooth; the detailed one shows once it stops.
    const map = (moving ? coarse : fine) ?? coarse ?? fine;
    if (map) { fill(map.land, v("--land")); line(map.borders, v("--border"), 0.8); line(map.land, v("--border"), 0.8); }
    fill(nightSide(), v("--night"));
    line({ type: "Sphere" }, v("--border"), 1);
    pins(v);
  }

  function pins(v) {
    const centre = [lon, lat];
    const lift = 16 + 4 * Math.min(zoom, 4);
    shown = [];
    for (const c of cities) {
      const d = geoDistance(centre, [c.lon, c.lat]);
      if (d > 86 * RAD) continue;
      const [x, y] = projection([c.lon, c.lat]);
      // A pin stands straight out of the ground, so it leans away from the middle.
      const from = Math.hypot(x - w / 2, y - h / 2) || 1;
      const lean = Math.sin(d);
      const tx = x + ((x - w / 2) / from) * lean * lift, ty = y + ((y - h / 2) / from) * lean * lift - (1 - lean) * lift;
      if (tx < -40 || tx > w + 40 || ty < -20 || ty > h + 20) continue;
      shown.push({ c, x, y, tx, ty });
    }
    // The chosen city first, then the first city of each region, then the second, and so on.
    shown.sort((a, b) => (b.c.name === selected) - (a.c.name === selected) || a.c.rank - b.c.rank);
    const taken = [{ x: w - 48, y: h - 98, w: 48, h: 98 }]; // the zoom buttons
    for (const p of shown) {
      if (p.c.status !== "done") continue;
      const chosen = p.c.name === selected;
      const temp = `${Math.round(p.c.temp)}°`;
      const withName = chosen || zoom >= 2;
      for (const text of withName ? [`${p.c.name} ${temp}`, temp] : [temp]) {
        ctx.font = "600 13px system-ui, sans-serif";
        const bw = ctx.measureText(text).width + 12, bh = 21;
        const box = { x: clamp(p.tx - bw / 2, 2, Math.max(2, w - bw - 2)), y: p.ty - bh, w: bw, h: bh };
        if (!taken.some((t) => box.x < t.x + t.w + 2 && t.x < box.x + box.w + 2 && box.y < t.y + t.h + 2 && t.y < box.y + box.h + 2)) {
          taken.push(box); p.box = box; p.text = text; break;
        }
      }
    }
    const ink = v("--ink");
    for (const p of [...shown].reverse()) {
      const colour = p.c.status === "done" ? tempColour(p.c.temp) : v(`--${p.c.status}`);
      const chosen = p.c.name === selected;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      if (p.box) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.tx, p.ty); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(p.x, p.y, chosen ? 5 : p.c.status === "done" ? 3.5 : 3, 0, 7);
      if (p.c.status === "waiting") { ctx.strokeStyle = colour; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { ctx.fillStyle = colour; ctx.fill(); ctx.stroke(); }
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const p of [...shown].reverse()) {
      if (!p.box) continue;
      const b = p.box;
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 6);
      ctx.fillStyle = tempColour(p.c.temp); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = p.c.name === selected ? 2.5 : 0.75; ctx.stroke();
      ctx.fillStyle = "#10202a"; ctx.fillText(p.text, b.x + b.w / 2, b.y + b.h / 2 + 0.5);
    }
  }

  function touch() { // the view is changing: use the light map until it rests
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(() => { moving = false; draw(); }, 160);
    draw();
  }
  const stop = () => { cancelAnimationFrame(flight); flight = 0; };
  function turn(dx, dy) {
    const k = 1 / (radius * zoom * RAD);
    lon = ((lon - dx * k + 540) % 360 + 360) % 360 - 180;
    lat = clamp(lat + dy * k, -88, 88);
    touch();
  }
  function setZoom(z) { zoom = clamp(z, MIN, MAX); touch(); }

  function goTo(to) {
    stop();
    const a = { lon, lat, zoom }, turnBy = ((to.lon - lon + 540) % 360) - 180, z = to.zoom ?? zoom;
    if (still.matches) { lon = to.lon; lat = to.lat; setZoom(z); return; }
    const start = performance.now();
    const go = (now) => {
      const t = clamp((now - start) / 900, 0, 1), e = t * t * (3 - 2 * t);
      lon = a.lon + turnBy * e;
      lat = a.lat + (to.lat - a.lat) * e;
      setZoom(a.zoom * (z / a.zoom) ** e);
      flight = t < 1 ? requestAnimationFrame(go) : 0;
    };
    flight = requestAnimationFrame(go);
  }

  function pick(x, y) {
    const boxed = shown.find((p) => p.box && x >= p.box.x - 3 && x <= p.box.x + p.box.w + 3 && y >= p.box.y - 3 && y <= p.box.y + p.box.h + 3);
    const near = shown.map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.d - b.d)[0];
    const hit = boxed ?? (near?.d < 24 ? near.p : null);
    selected = hit?.c.name ?? null;
    draw();
    onPick(selected);
  }

  // One finger or the mouse turns, two fingers pinch.
  const fingers = new Map();
  let travelled = 0;
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.addEventListener("pointerdown", (e) => {
    stop();
    canvas.setPointerCapture(e.pointerId);
    if (!fingers.size) travelled = 0;
    fingers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  });
  canvas.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.offsetX - f.x, dy = e.offsetY - f.y;
    travelled += Math.hypot(dx, dy);
    const before = fingers.size === 2 ? spread() : 0;
    f.x = e.offsetX; f.y = e.offsetY;
    if (before) { travelled = 99; setZoom(zoom * (spread() / before)); }
    if (travelled > 6) turn(dx / fingers.size, dy / fingers.size);
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type === "pointerup" && !fingers.size && travelled <= 6) pick(e.offsetX, e.offsetY);
  };
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  // Trackpad pinch and Ctrl + wheel zoom. A plain wheel still scrolls the page.
  canvas.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); stop(); setZoom(zoom * Math.exp(-e.deltaY / 200));
  }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    const act = { ArrowLeft: () => turn(40, 0), ArrowRight: () => turn(-40, 0), ArrowUp: () => turn(0, 40), ArrowDown: () => turn(0, -40),
      "+": () => setZoom(zoom * 1.3), "=": () => setZoom(zoom * 1.3), "-": () => setZoom(zoom / 1.3) }[e.key];
    if (act) { e.preventDefault(); stop(); act(); }
  });

  new ResizeObserver(() => {
    w = canvas.clientWidth; h = canvas.clientHeight;
    radius = Math.min(w, h) / 2 - 22;
    canvas.width = w * devicePixelRatio; canvas.height = h * devicePixelRatio;
    paint();
  }).observe(canvas);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);
  setInterval(draw, 60000); // keeps the night side in step with the clock

  return {
    setCities(list) { cities = list; draw(); },
    select(name, fly) {
      selected = name;
      const c = cities.find((x) => x.name === name);
      if (fly && c) goTo({ lat: c.lat, lon: c.lon, zoom: Math.max(zoom, 3) });
      draw();
    },
    goTo,
    zoomBy: (k) => goTo({ lat, lon, zoom: clamp(zoom * k, MIN, MAX) }),
    zoom: () => zoom,
  };
}
