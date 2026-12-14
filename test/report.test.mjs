import assert from "node:assert/strict";
import { test } from "node:test";
import { json, table } from "../src/report.mjs";

const stats = {
  skills: [{ name: "deploy", uses: { claude: { user: 1, model: 9 } }, lastUsed: "2026-01-10T10:00:00Z" }],
  neverUsed: ["review"],
  sources: [{ agent: "claude", state: "ok", sessions: 3 }, { agent: "codex", state: "missing", sessions: 0 }],
};

test("the table answers 'called by' per agent and explains its columns", () => {
  const out = table(stats, { agents: ["claude", "codex"] }).split("\n");
  assert.match(out[1], /^called by  →\s+you  model\s+you  model\s+last used$/);
  assert.match(out[2], /^deploy\s+1\s+9\s+0\s+0\s+2026-01-10$/);
  assert.ok(out.includes("you: /name or $name · model: loaded on its own"));
  assert.ok(out.includes("never used: review"));
  assert.equal(out.at(-1), "sources: claude 3 sessions · codex not found");
});

test("JSON keeps the caller as user or model", () => {
  const parsed = JSON.parse(json(stats, { agents: ["claude"], since: "" }));
  assert.deepEqual(parsed.skills[0].uses.claude, { user: 1, model: 9 });
  assert.equal(parsed.since, null);
});

test("a single session reads as singular", () => {
  const one = { ...stats, sources: [{ agent: "claude", state: "ok", sessions: 1 }] };
  assert.equal(table(one, { agents: ["claude"] }).split("\n").at(-1), "sources: claude 1 session");
});
