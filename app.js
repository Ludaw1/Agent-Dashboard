import { workflow } from "./agents.config.js";
import { agentTypes } from "./agent-types.js";
import { validateWorkflow, layers, createRun, resetFailed, execute } from "./engine.js";

const KEY = "agent-dashboard-runs";
const KEEP = 20;
const LABEL = { waiting: "Waiting", running: "Running", done: "Done", failed: "Failed" };
const $ = (id) => document.getElementById(id);

let latest = null;   // the run made since this page opened, the only one that can be retried
let viewing = null;  // the run on screen
let busy = false;
let openNode = null;
let runs = load();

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
    el("div", { className: `row${row.length === 1 ? " single" : ""}` }, ...row.map(drawNode))));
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
  const at = (id) => document.querySelector(`[data-node="${CSS.escape(id)}"]`).getBoundingClientRect();
  $("wires").replaceChildren(...viewing.nodes.flatMap((n) => n.needs.map((id) => {
    const a = at(id), b = at(n.id);
    const x1 = a.x + a.width / 2 - box.x, y1 = a.bottom - box.y;
    const x2 = b.x + b.width / 2 - box.x, y2 = b.top - box.y, mid = (y1 + y2) / 2;
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", `M${x1} ${y1}C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`);
    const from = viewing.nodes.find((m) => m.id === id).status;
    p.setAttribute("class", from === "failed" ? "failed" : from !== "done" ? "" : n.status === "running" ? "running" : "done");
    return p;
  })));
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
  if (o?.city) facts.push(["Weather", `${o.headline}, ${o.note}`], ["Feels like", `${Math.round(o.feels)}°C`],
    ["Wind", `${Math.round(o.wind)} km/h`], ["Humidity", `${o.humidity}%`], ["Rain or snow", `${o.rain} mm`], ["Reading taken", `${o.localTime} local time`]);
  $("detail-title").textContent = n.name;
  $("detail-body").replaceChildren(...[
    el("dl", { className: "facts" }, ...facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])),
    n.error && el("p", { className: "error", textContent: n.error }),
    o && !o.city && el("p", { textContent: o.note }),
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
  draw();
  drawHistory();
} catch (err) {
  viewing = null;
  $("status").textContent = `There is a mistake in agents.config.js: ${err.message}`;
  $("run").disabled = true;
}
