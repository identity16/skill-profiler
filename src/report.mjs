const LABELS = { claude: "claude", codex: "codex", agy: "agy" };
const STATE = { ok: "format ok", missing: "not found", unrecognized: "format not recognized" };
const TOP = 15;
const GROUPS = 3; // keeps the never-used line within a narrow terminal

// Columns a report can sort by. Each reads one value per skill; names sort A→Z by default, the rest high→low.
const SORT_KEYS = {
  total: (row) => callers(row).user + callers(row).model,
  you: (row) => callers(row).user,
  model: (row) => callers(row).model,
  "last-used": (row) => row.lastUsed,
  name: (row) => row.name,
};

// spec is "column" or "column:asc|desc". Ties fall back to the name, so the order is stable.
export function sortSkills(skills, spec = "total") {
  const [column, direction = column === "name" ? "asc" : "desc"] = spec.split(":");
  const key = SORT_KEYS[column];
  if (!key) throw new Error(`expected ${Object.keys(SORT_KEYS).slice(0, -1).join(", ")}, or name, got "${column}"`);
  if (direction !== "asc" && direction !== "desc") throw new Error(`direction must be asc or desc, got "${direction}"`);
  const sign = direction === "asc" ? 1 : -1;
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return [...skills].sort((a, b) => sign * compare(key(a), key(b)) || a.name.localeCompare(b.name));
}

export function json(stats, { agents, since }) {
  return JSON.stringify({ since: since || null, agents, ...stats }, null, 2);
}

// The default report fits one screen: totals per skill for the most used, and counts for the rest.
// `all` swaps in every skill with its per-agent columns.
export function table({ skills, neverUsed, sources }, { agents, period, all = false }) {
  const sessions = sources.reduce((sum, s) => sum + (s.state === "ok" ? s.sessions : 0), 0);
  const lines = [
    `${period} · ${plural(sessions, "session")} · ${skills.length} skill${skills.length === 1 ? "" : "s"} used · ${neverUsed.length} never used`,
    "",
  ];

  if (skills.length === 0) lines.push("(no recorded use)");
  else if (all) lines.push(...perAgent(skills, agents));
  else lines.push(...totals(skills, agents));
  lines.push("you: /name or $name · model: loaded on its own", "");

  if (neverUsed.length) lines.push(`never used: ${plural(neverUsed.length, "skill")} (${groups(neverUsed)})`, "            --never-used to list them");
  lines.push(
    "sources: " +
      sources
        .map(({ agent, state, sessions }) => (state === "ok" ? `${LABELS[agent]} ${plural(sessions, "session")}` : `${LABELS[agent]} ${STATE[state]}`))
        .join(" · "),
  );
  return lines.join("\n");
}

export function neverUsedList({ neverUsed }) {
  return [...neverUsed].sort().join("\n");
}

function totals(skills, agents) {
  const shown = skills.slice(0, TOP);
  const nameWidth = Math.max(13, ...shown.map((s) => s.name.length)) + 2;
  const agentWidth = agents.map((a) => LABELS[a]).join(",").length + 3;
  const lines = [" ".repeat(nameWidth) + "total    you  model   " + "agents".padEnd(agentWidth) + "last used"];
  for (const row of shown) {
    const c = callers(row);
    const usedIn = agents.filter((a) => row.uses[a] && row.uses[a].user + row.uses[a].model > 0).map((a) => LABELS[a]);
    lines.push(
      row.name.padEnd(nameWidth) +
        String(c.user + c.model).padStart(5) +
        String(c.user).padStart(7) +
        String(c.model).padStart(7) +
        "   " +
        usedIn.join(",").padEnd(agentWidth) +
        row.lastUsed.slice(0, 10),
    );
  }
  if (skills.length > TOP) lines.push(`… ${skills.length - TOP} more · --all to list them`);
  return lines;
}

function perAgent(skills, agents) {
  const nameWidth = Math.max(13, ...skills.map((s) => s.name.length)) + 2;
  const cell = 13; // "you  model" plus spacing, per agent
  const pad = (value, width) => String(value).padStart(width);
  let header = " ".repeat(nameWidth);
  let callers = "called by  →".padEnd(nameWidth);
  for (const agent of agents) {
    header += LABELS[agent].padEnd(cell);
    callers += "you  model".padEnd(cell);
  }
  const lines = [header.trimEnd(), callers + "last used"];
  for (const row of skills) {
    let line = row.name.padEnd(nameWidth);
    for (const agent of agents) {
      const c = row.uses[agent] ?? { user: 0, model: 0 };
      line += (pad(c.user, 3) + pad(c.model, 7)).padEnd(cell);
    }
    lines.push(line + row.lastUsed.slice(0, 10));
  }
  return lines;
}

function callers(row) {
  return Object.values(row.uses).reduce((sum, u) => ({ user: sum.user + u.user, model: sum.model + u.model }), { user: 0, model: 0 });
}

// Plugin skills are named "plugin:skill"; the rest stand alone.
function groups(names) {
  const counts = new Map();
  for (const name of names) {
    const group = name.includes(":") ? name.slice(0, name.indexOf(":")) : "standalone";
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = ranked.slice(0, GROUPS).map(([group, n]) => `${group} ${n}`);
  if (ranked.length > GROUPS) shown.push("…");
  return shown.join(" · ");
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}
