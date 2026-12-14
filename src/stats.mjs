// Turns each source's raw uses into one count per skill, agent, and caller.
//
// A use is one skill loaded into one turn. Within a turn, a skill counts once; when the
// user invoked it, any load the model made of the same skill in that turn is part of
// that invocation, not a second use.

export function collect(results) {
  const skills = new Map(); // name -> { name, uses: { agent: { user, model } }, lastUsed }
  const available = new Set();

  for (const { agent, uses, available: listed } of results) {
    for (const name of listed) available.add(name);

    const perTurn = new Map(); // turn + skill -> { skill, caller, time }
    for (const use of uses) {
      const key = `${use.turn}\u0000${use.skill}`;
      const prior = perTurn.get(key);
      if (!prior) perTurn.set(key, { ...use });
      else {
        if (use.caller === "user") prior.caller = "user";
        if (use.time && (!prior.time || use.time < prior.time)) prior.time = use.time;
      }
    }

    for (const { skill, caller, time } of perTurn.values()) {
      const row = skills.get(skill) ?? { name: skill, uses: {}, lastUsed: "" };
      const counts = (row.uses[agent] ??= { user: 0, model: 0 });
      counts[caller]++;
      if (time > row.lastUsed) row.lastUsed = time;
      skills.set(skill, row);
    }
  }

  const used = [...skills.values()].sort((a, b) => total(b) - total(a) || a.name.localeCompare(b.name));
  const neverUsed = [...available].filter((name) => !skills.has(name)).sort();
  const sources = results.map(({ agent, status }) => ({ agent, ...status }));
  return { skills: used, neverUsed, sources };
}

function total(row) {
  return Object.values(row.uses).reduce((sum, c) => sum + c.user + c.model, 0);
}
