const LABELS = { claude: "claude", codex: "codex", agy: "agy" };
const STATE = { ok: "format ok", missing: "not found", unrecognized: "format not recognized" };

export function json(stats, { agents, since }) {
  return JSON.stringify({ since: since || null, agents, ...stats }, null, 2);
}

export function table({ skills, neverUsed, sources }, { agents }) {
  const nameWidth = Math.max(13, ...skills.map((s) => s.name.length)) + 2;
  const cell = 13; // "you  model" plus spacing, per agent
  const pad = (value, width) => String(value).padStart(width);
  const lines = [];

  let groups = " ".repeat(nameWidth);
  let header = "called by  →".padEnd(nameWidth);
  for (const agent of agents) {
    groups += LABELS[agent].padEnd(cell);
    header += "you  model".padEnd(cell);
  }
  lines.push(groups.trimEnd(), header + "last used");

  for (const row of skills) {
    let line = row.name.padEnd(nameWidth);
    for (const agent of agents) {
      const c = row.uses[agent] ?? { user: 0, model: 0 };
      line += (pad(c.user, 3) + pad(c.model, 7)).padEnd(cell);
    }
    lines.push(line + row.lastUsed.slice(0, 10));
  }
  if (skills.length === 0) lines.push("(no recorded use)");
  lines.push("you: /name or $name · model: loaded on its own", "");

  if (neverUsed.length) lines.push(`never used: ${neverUsed.join(", ")}`);
  lines.push(
    "sources: " +
      sources
        .map(({ agent, state, sessions }) =>
          state === "ok" ? `${LABELS[agent]} ${sessions} session${sessions === 1 ? "" : "s"}` : `${LABELS[agent]} ${STATE[state]}`,
        )
        .join(" · "),
  );
  return lines.join("\n");
}
