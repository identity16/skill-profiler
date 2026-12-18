import assert from "node:assert/strict";
import { test } from "node:test";
import { json, neverUsedList, sortSkills, table } from "../src/report.mjs";

const use = (name, uses, lastUsed = "2026-01-10T10:00:00Z") => ({ name, uses, lastUsed });
const stats = {
  skills: [use("deploy", { claude: { user: 1, model: 9 } }), use("review", { claude: { user: 2, model: 0 }, codex: { user: 0, model: 3 } }, "2026-01-12T10:00:00Z")],
  neverUsed: ["lint", "seo:audit", "seo:schema", "figma:sync"],
  sources: [{ agent: "claude", state: "ok", sessions: 3 }, { agent: "codex", state: "missing", sessions: 0 }],
};
const agents = ["claude", "codex"];

test("the summary opens with the period and totals", () => {
  const out = table(stats, { agents, period: "last 30 days" }).split("\n");
  assert.equal(out[0], "last 30 days · 3 sessions · 2 skills used · 4 never used");
});

test("the summary sums callers across agents and names the agents a skill was used in", () => {
  const out = table(stats, { agents, period: "all history" }).split("\n");
  assert.match(out[2], /^\s+total\s+you\s+model\s+agents\s+last used$/);
  assert.match(out[3], /^deploy\s+10\s+1\s+9\s+claude\s+2026-01-10$/);
  assert.match(out[4], /^review\s+5\s+2\s+3\s+claude,codex\s+2026-01-12$/);
  assert.ok(out.includes("you: /name or $name · model: loaded on its own"));
  assert.equal(out.at(-1), "sources: claude 3 sessions · codex not found");
});

test("the summary shows the most used skills and says how to see the rest", () => {
  const many = { ...stats, skills: Array.from({ length: 18 }, (_, i) => use(`s${i}`, { claude: { user: 0, model: 18 - i } })) };
  const out = table(many, { agents, period: "all history" }).split("\n");
  assert.ok(out.some((l) => l.startsWith("s14 ")));
  assert.ok(!out.some((l) => l.startsWith("s15 ")));
  assert.ok(out.includes("… 3 more · --all to list them"));
});

test("never-used skills are counted and grouped by plugin, not listed", () => {
  const out = table(stats, { agents, period: "all history" }).split("\n");
  const at = out.findIndex((l) => l.startsWith("never used:"));
  assert.equal(out[at], "never used: 4 skills (seo 2 · figma 1 · standalone 1)");
  assert.equal(out[at + 1].trim(), "--never-used to list them");
});

test("--all keeps the per-agent columns for every skill", () => {
  const out = table(stats, { agents, period: "all history", all: true }).split("\n");
  assert.match(out[3], /^called by  →\s+you  model\s+you  model\s+last used$/);
  assert.match(out[5], /^review\s+2\s+0\s+0\s+3\s+2026-01-12$/);
});

test("the never-used list is one name per line, for reading or piping", () => {
  assert.equal(neverUsedList(stats), "figma:sync\nlint\nseo:audit\nseo:schema");
});

test("JSON keeps the caller as user or model", () => {
  const parsed = JSON.parse(json(stats, { agents: ["claude"], since: "" }));
  assert.deepEqual(parsed.skills[0].uses.claude, { user: 1, model: 9 });
  assert.equal(parsed.since, null);
});

test("a single session reads as singular", () => {
  const one = { ...stats, sources: [{ agent: "claude", state: "ok", sessions: 1 }] };
  const out = table(one, { agents: ["claude"], period: "all history" }).split("\n");
  assert.match(out[0], /^all history · 1 session ·/);
  assert.equal(out.at(-1), "sources: claude 1 session");
});

test("color paints the same text: stripping the escape codes gives the plain report", () => {
  const strip = (s) => s.replace(/\x1b\[\d+m/g, "");
  for (const all of [false, true]) {
    const plain = table(stats, { agents, period: "all history", all });
    const painted = table(stats, { agents, period: "all history", all, color: true });
    assert.notEqual(painted, plain);
    assert.equal(strip(painted), plain);
  }
});

test("color marks the skill names and dims zero counts", () => {
  const out = table(stats, { agents, period: "all history", all: true, color: true }).split("\n");
  assert.ok(out[5].startsWith("\x1b[94mreview\x1b[0m"));
  assert.ok(out[5].includes("\x1b[1m  2\x1b[0m\x1b[2m      0\x1b[0m"));
});

test("skills sort by any column, in either direction, with ties broken by name", () => {
  const rows = [
    use("beta", { claude: { user: 3, model: 0 } }, "2026-01-05T00:00:00Z"),
    use("alpha", { claude: { user: 0, model: 3 } }, "2026-01-09T00:00:00Z"),
    use("gamma", { claude: { user: 1, model: 1 } }, "2026-01-01T00:00:00Z"),
  ];
  const order = (spec) => sortSkills(rows, spec).map((s) => s.name);
  assert.deepEqual(order("total"), ["alpha", "beta", "gamma"]);
  assert.deepEqual(order("total:asc"), ["gamma", "alpha", "beta"]);
  assert.deepEqual(order("you"), ["beta", "gamma", "alpha"]);
  assert.deepEqual(order("model"), ["alpha", "gamma", "beta"]);
  assert.deepEqual(order("last-used"), ["alpha", "beta", "gamma"]);
  assert.deepEqual(order("last-used:asc"), ["gamma", "beta", "alpha"]);
  assert.deepEqual(order("name"), ["alpha", "beta", "gamma"]);
  assert.deepEqual(order("name:desc"), ["gamma", "beta", "alpha"]);
});

test("an unknown sort column or direction is an error that names the choices", () => {
  assert.throws(() => sortSkills([], "cost"), /expected total, you, model, last-used, or name/);
  assert.throws(() => sortSkills([], "total:up"), /direction must be asc or desc/);
});
