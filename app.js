import { workflow, views } from "./agents.config.js";
import { agentTypes } from "./agent-types.js";
import { validateWorkflow, layers, createRun, resetFailed, execute } from "./engine.js";
import { createGlobe } from "./globe.js";

const KEY = "agent-dashboard-runs-2";
const KEEP = 20;
const LABEL = { waiting: "Waiting", running: "Running", done: "Done", failed: "Failed" };
const $ = (id) => document.getElementById(id);

let latest = null;   // the run made since this page opened, the only one that can be retried
let viewing = null;  // the run on screen
let busy = false;
let openNode = null;
let runs = load();
let picked = null;   // name of the city chosen on the globe
const globe = createGlobe($("globe"), (name) => { picked = name; drawCity(); });

function load() {
  try { const r = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(r) ? r : []; } catch { return []; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(runs)); } catch { /* storage off or full: history lasts until the page closes */ }
}

// Builds an element. Text always goes in as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k) => k != null && k !== false));
  return e;
}
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const stamp = (t) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const took = (ms) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);
const workTime = (n) => n.steps.reduce((sum, s) => sum + (s.ms ?? 0), 0);

function drawFlow() {
  const focused = document.activeElement?.dataset?.node;
  $("rows").replaceChildren(...layers(viewing.nodes).map((row) =>
    el("div", { className: `row${row.length === 1 ? " single" : row.length > 3 ? " crowded" : ""}` }, ...row.map(drawNode))));
  if (focused) document.querySelector(`[data-node="${CSS.escape(focused)}"]`)?.focus();
  drawWires();
}

function drawNode(n) {
  const current = n.steps.at(-1);
  const note = n.status === "running" ? current?.label : n.status === "failed" ? "Tap to see why" : n.output?.note;
  const b = el("button", { className: `node ${n.status}`, type: "button" },
    el("span", { className: "name", textContent: n.name }),
    el("span", { className: `state ${n.status}`, textContent: LABEL[n.status] }),
    n.output && el("span", { className: "headline", textContent: n.output.headline }),
    note && el("span", { className: "note", textContent: note }));
  b.dataset.node = n.id;
  b.onclick = () => { openNode = n.id; $("detail-body").replaceChildren(); drawDetail(); $("detail").showModal(); };
  return b;
}

function drawWires() {
  const box = $("flow").getBoundingClientRect();
  const crowded = (e) => e.parentElement.classList.contains("crowded");
  const path = (id, need) => {
    const from = document.querySelector(`[data-node="${CSS.escape(need)}"]`);
    const to = document.querySelector(`[data-node="${CSS.escape(id)}"]`);
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const X = (x) => x - box.x, Y = (y) => y - box.y;
    // Into a crowded row: down the left rail. Out of one: down the right rail.
    if (crowded(to)) return `M${X(b.left - 14)} ${Y(a.bottom)}V${Y(b.top + b.height / 2 - 8)}q0 8 8 8H${X(b.left)}`;
    if (crowded(from)) return `M${X(a.right)} ${Y(a.top + a.height / 2)}h6q8 0 8 8V${Y(b.top)}`;
    const x1 = X(a.x + a.width / 2), x2 = X(b.x + b.width / 2), y1 = Y(a.bottom), y2 = Y(b.top), mid = (y1 + y2) / 2;
    return `M${x1} ${y1}C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`;
  };
  $("wires").replaceChildren(...viewing.nodes.flatMap((n) => n.needs.map((id) => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", path(n.id, id));
    const from = viewing.nodes.find((m) => m.id === id).status;
    p.setAttribute("class", from === "failed" ? "failed" : from !== "done" ? "" : n.status === "running" ? "running" : "done");
    return p;
  })));
}

// Every city in the run on screen, with its reading if its agent has one.
function allCities() {
  return viewing.nodes.filter((n) => n.type === "weather").flatMap((n) => {
    if (n.output) return [...n.output.cities.map((c) => ({ ...c, status: "done" })), ...n.output.leftOut.map((c) => ({ ...c, status: "failed" }))];
    return (workflow.find((a) => a.id === n.id)?.cities ?? []).map((c) => ({ ...c, status: n.status, problem: n.error }));
  });
}

function drawWorld() {
  const cities = allCities();
  globe.setCities(cities);
  const ready = cities.filter((c) => c.status === "done").sort((a, b) => b.temp - a.temp);
  $("cities").hidden = !ready.length;
  $("city-list").replaceChildren(...ready.map((c) => {
    const b = el("button", { type: "button" }, el("span", { textContent: c.name }),
      el("span", { className: "sky", textContent: c.sky }), el("span", { className: "temp", textContent: `${Math.round(c.temp)}°C` }));
    b.onclick = () => { picked = c.name; globe.select(c.name, true); drawCity(); $("world").scrollIntoView({ block: "start" }); };
    return el("li", {}, b);
  }));
  drawCity();
}

function drawCity() {
  const c = allCities().find((x) => x.name === picked);
  const text = !c ? "Drag to turn the globe, pinch to zoom, tap a pin for details."
    : c.status === "done" ? `${c.sky}, feels like ${Math.round(c.feels)}°C. Wind ${Math.round(c.wind)} km/h, humidity ${c.humidity}%, rain or snow ${c.rain} mm. Read at ${c.localTime} local time.`
    : c.status === "failed" ? c.problem : c.status === "running" ? "Fetching the weather now." : "No reading yet. Tap Run agents.";
  const title = c && `${c.name}${c.status === "done" ? `, ${Math.round(c.temp)}°C` : ""}`;
  if ($("city").textContent === (title ?? "") + text) return;
  $("city").replaceChildren(el("p", {}, title && el("strong", { textContent: title }), text));
}

function drawDetail() {
  const n = viewing.nodes.find((m) => m.id === openNode);
  if (!n) return;
  const rawOpen = $("detail-body").querySelector("details")?.open ?? false;
  const o = n.output;
  const facts = [["Status", LABEL[n.status]]];
  if (n.startedAt) facts.push(["Started", clock(n.startedAt)]);
  if (n.finishedAt) facts.push(["Work time", took(workTime(n))]);
  if (n.attempts > 1) facts.push(["Attempts", n.attempts]);
  $("detail-title").textContent = n.name;
  $("detail-body").replaceChildren(...[
    el("dl", { className: "facts" }, ...facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])),
    n.error && el("p", { className: "error", textContent: n.error }),
    o?.cities && el("table", { className: "readings" },
      el("tr", {}, ...["City", "Temp", "Sky", "Wind"].map((t) => el("th", { textContent: t }))),
      ...o.cities.map((c) => el("tr", {}, ...[c.name, `${Math.round(c.temp)}°C`, c.sky, `${Math.round(c.wind)} km/h`].map((t) => el("td", { textContent: t }))))),
    ...(o?.leftOut ?? []).map((c) => el("p", { className: "error", textContent: `${c.name} left out. ${c.problem}` })),
    o && !o.cities && el("p", { textContent: o.note }),
    n.steps.length ? el("ol", { className: "steps" }, ...n.steps.map((s) => el("li", {},
      el("span", { className: `state ${s.status}`, textContent: s.label }),
      el("span", { className: "time", textContent: s.ms == null ? clock(s.startedAt) : `${clock(s.startedAt)}, ${took(s.ms)}` }),
      s.detail && s.detail !== n.error && el("span", { className: "say", textContent: s.detail }))))
      : !n.error && el("p", { textContent: "This agent has not started yet." }),
    n.raw && el("details", { open: rawOpen }, el("summary", { textContent: "Raw data received" }),
      el("pre", { textContent: JSON.stringify(n.raw, null, 2) })),
  ].filter(Boolean));
}

function drawControls() {
  const failed = viewing.nodes.filter((n) => n.status === "failed");
  $("run").disabled = busy;
  $("run").textContent = busy ? "Running" : "Run agents";
  $("retry").hidden = busy || viewing !== latest || !failed.length;
  const text = !viewing.started ? "Ready. Tap Run agents to start."
    : viewing.status === "running" ? `${viewing.nodes.filter((n) => n.status === "done").length} of ${viewing.nodes.length} agents done`
    : `${viewing === latest ? "Finished" : "Viewing the run from"} ${stamp(viewing.finishedAt)}. ` +
      (failed.length ? `${failed.length} failed.` : "Every agent succeeded.");
  if ($("status").textContent !== text) $("status").textContent = text;
}

function drawHistory() {
  $("clear").hidden = !runs.length || busy;
  $("history").replaceChildren(...(runs.length ? runs.map((r) => {
    const failed = r.nodes.filter((n) => n.status === "failed").length;
    const last = r.nodes.at(-1);
    const b = el("button", { type: "button", disabled: busy },
      el("span", { textContent: stamp(r.startedAt) }),
      el("span", { className: "what", textContent: failed ? `${failed} of ${r.nodes.length} agents failed` : last.output.headline }));
    if (r.id === viewing.id) b.setAttribute("aria-current", "true");
    b.onclick = () => { viewing = r.id === latest?.id ? latest : r; draw(); drawHistory(); scrollTo({ top: 0 }); };
    return el("li", {}, b);
  }) : [el("li", { className: "empty", textContent: "Runs you make will be listed here, on this device only." })]));
}

function draw() {
  drawFlow();
  drawWorld();
  drawControls();
  if ($("detail").open) drawDetail();
}

async function go(retry) {
  if (busy) return;
  busy = true;
  if (retry) resetFailed(latest, workflow);
  else { latest = createRun(workflow); latest.started = true; }
  viewing = latest;
  draw();
  drawHistory();
  if (!retry && globe.zoom() < 1.2) globe.goTo(views[1]);
  try {
    await execute(latest, workflow, agentTypes, {
      onUpdate: draw,
      pause: () => ($("slow").checked ? new Promise((r) => setTimeout(r, 700)) : undefined),
    });
  } finally { busy = false; }
  // Keep a copy: a retry changes `latest` while the list is still showing the old result.
  runs = [structuredClone(latest), ...runs.filter((r) => r.id !== latest.id)].slice(0, KEEP);
  save();
  draw();
  drawHistory();
}

$("run").onclick = () => go(false);
$("retry").onclick = () => go(true);
$("clear").onclick = () => { if (confirm("Clear all past runs on this device?")) { runs = []; save(); drawHistory(); } };
$("close").onclick = () => $("detail").close();
$("detail").onclick = (e) => { if (e.target === $("detail")) $("detail").close(); };
new ResizeObserver(() => viewing && drawWires()).observe($("flow"));

try {
  validateWorkflow(workflow, agentTypes);
  viewing = createRun(workflow);
  $("views").append(...views.map((v) => el("button", { type: "button", textContent: v.name, onclick: () => globe.goTo(v) })));
  $("zoom-in").onclick = () => globe.zoomBy(1.5);
  $("zoom-out").onclick = () => globe.zoomBy(1 / 1.5);
  draw();
  drawHistory();
} catch (err) {
  viewing = null;
  $("status").textContent = `There is a mistake in agents.config.js: ${err.message}`;
  $("run").disabled = true;
}
