// Runs a workflow and records everything each agent does. No page code in here.

export function validateWorkflow(workflow, types) {
  const ids = new Set();
  for (const agent of workflow) {
    if (!agent.id || ids.has(agent.id)) throw new Error(`Agent id "${agent.id}" is missing or used twice.`);
    if (!types[agent.type]) throw new Error(`Agent "${agent.id}" has an unknown type "${agent.type}".`);
    ids.add(agent.id);
  }
  for (const agent of workflow)
    for (const need of agent.needs ?? [])
      if (!ids.has(need)) throw new Error(`Agent "${agent.id}" needs "${need}", which does not exist.`);
  layers(workflow);
}

// Groups agents into rows: each row only depends on the rows above it.
export function layers(workflow) {
  const rows = [];
  const placed = new Set();
  let left = [...workflow];
  while (left.length) {
    const row = left.filter((a) => (a.needs ?? []).every((n) => placed.has(n)));
    if (!row.length) throw new Error(`These agents wait on each other in a loop: ${left.map((a) => a.id).join(", ")}.`);
    row.forEach((a) => placed.add(a.id));
    rows.push(row);
    left = left.filter((a) => !placed.has(a.id));
  }
  return rows;
}

const blankNode = (agent, attempts = 0) => ({
  id: agent.id, name: agent.name, type: agent.type, needs: agent.needs ?? [],
  status: "waiting", steps: [], raw: null, output: null, error: null,
  startedAt: null, finishedAt: null, attempts,
});

export function createRun(workflow) {
  const now = Date.now();
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
    startedAt: now, finishedAt: null, status: "running",
    nodes: workflow.map((a) => blankNode(a)),
  };
}

// Puts failed agents, and everything that depends on them, back to waiting.
export function resetFailed(run, workflow) {
  const redo = new Set(run.nodes.filter((n) => n.status === "failed").map((n) => n.id));
  for (const row of layers(workflow))
    for (const a of row) if ((a.needs ?? []).some((n) => redo.has(n))) redo.add(a.id);
  run.nodes = run.nodes.map((n) =>
    redo.has(n.id) ? blankNode(workflow.find((a) => a.id === n.id), n.attempts) : n);
  run.status = "running";
  run.finishedAt = null;
}

// Runs every waiting agent as soon as the agents it needs have finished.
// `pause` is awaited after each step, so the page can slow things down to watch.
export async function execute(run, workflow, types, { onUpdate = () => {}, pause = async () => {} } = {}) {
  const node = (id) => run.nodes.find((n) => n.id === id);
  const jobs = new Map();

  const work = async (agent) => {
    const me = node(agent.id);
    const needs = agent.needs ?? [];
    await Promise.all(needs.map((id) => jobs.get(id)));
    if (me.status === "done") return;

    const type = types[agent.type];
    me.status = "running";
    me.startedAt = Date.now();
    me.attempts += 1;
    onUpdate(run);

    const step = async (label, fn) => {
      const s = { label, status: "running", startedAt: Date.now(), ms: null, detail: "" };
      me.steps.push(s);
      onUpdate(run);
      const t = performance.now();
      try {
        const result = await fn((detail) => { s.detail = detail; });
        s.status = "done";
        return result;
      } catch (err) {
        s.status = "failed";
        s.detail = err.message;
        throw err;
      } finally {
        s.ms = Math.round(performance.now() - t);
        onUpdate(run);
        await pause();
      }
    };

    try {
      const inputs = needs.map(node);
      const failed = inputs.filter((n) => n.status === "failed");
      if (failed.length && !(type.allowPartial && failed.length < inputs.length))
        throw new Error(`Could not start because ${failed.map((n) => n.name).join(", ")} failed.`);
      me.output = await type.run({ agent, workflow, inputs, step, setRaw: (r) => { me.raw = r; } });
      me.status = "done";
    } catch (err) {
      me.status = "failed";
      me.error = err.message;
    }
    me.finishedAt = Date.now();
    onUpdate(run);
  };

  for (const row of layers(workflow)) for (const a of row) jobs.set(a.id, work(a));
  await Promise.all(jobs.values());

  run.status = run.nodes.some((n) => n.status === "failed") ? "failed" : "done";
  run.finishedAt = Date.now();
  onUpdate(run);
  return run;
}
