import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { read } from "../src/sources/claude.mjs";
import { collect } from "../src/stats.mjs";
import { claude as c, tempHome, writeJsonl } from "./helpers.mjs";

const transcript = (home, name = "s1.jsonl") => join(home, ".claude", "projects", "-work-app", name);
const counts = async (home, opts = {}) => collect([await read({ home, ...opts })]);

test("a slash command counts as the user's only when the skill body follows", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.slash("review"), c.skillBody("/skills/review"),
    c.slash("compact"), // a built-in command: no skill body follows
  ]);
  const { skills } = await counts(home);
  assert.deepEqual(skills.map((s) => [s.name, s.uses.claude]), [["review", { user: 1, model: 0 }]]);
});

test("a command that is not a skill is not credited with a skill the model loads after it", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.slash("goal"), // a command, not a skill: no body of its own follows
    c.skillCall("t1", "audit"), c.toolResult("t1", "Launching skill: audit"), c.skillBody("/skills/audit"),
  ]);
  const { skills } = await counts(home);
  assert.deepEqual(skills.map((s) => [s.name, s.uses.claude]), [["audit", { user: 0, model: 1 }]]);
});

test("a Skill tool call counts as the model's only when it launched", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.prompt("ship it"),
    c.skillCall("t1", "deploy"), c.toolResult("t1", "Launching skill: deploy"),
    c.skillCall("t2", "missing"), c.toolResult("t2", "<tool_use_error>Unknown skill: missing</tool_use_error>"),
  ]);
  const { skills } = await counts(home);
  assert.deepEqual(skills.map((s) => [s.name, s.uses.claude]), [["deploy", { user: 0, model: 1 }]]);
});

test("a skill loaded twice in one turn is one use; a new turn is another", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.prompt("first"),
    c.skillCall("a", "deploy"), c.toolResult("a", "Launching skill: deploy"),
    c.skillCall("b", "deploy"), c.toolResult("b", "Launching skill: deploy"),
    c.prompt("second"),
    c.skillCall("c", "deploy"), c.toolResult("c", "Launching skill: deploy"),
  ]);
  assert.deepEqual((await counts(home)).skills[0].uses.claude, { user: 0, model: 2 });
});

test("entries a forked session copied are not counted again", async () => {
  const home = tempHome();
  const original = [c.slash("review"), c.skillBody("/skills/review")];
  writeJsonl(transcript(home, "a.jsonl"), original);
  writeJsonl(transcript(home, "b.jsonl"), [...original, c.prompt("go on"), c.skillCall("x", "deploy"), c.toolResult("x", "Launching skill: deploy")]);
  const byName = Object.fromEntries((await counts(home)).skills.map((s) => [s.name, s.uses.claude]));
  assert.deepEqual(byName, { review: { user: 1, model: 0 }, deploy: { user: 0, model: 1 } });
});

test("listed skills with no use are reported as never used", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.listing(["review", "plugin:lint", "deploy"]),
    c.slash("review"), c.skillBody("/skills/review"),
  ]);
  assert.deepEqual((await counts(home)).neverUsed, ["deploy", "plugin:lint"]);
});

test("a skill listed by name alone, without its description, is still installed", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [c.listing(["review", "plugin:lint", "deploy"], undefined, { nameOnly: ["plugin:lint", "deploy"] })]);
  assert.deepEqual((await counts(home)).neverUsed, ["deploy", "plugin:lint", "review"]);
});

test("installed skills go by the listed name the model calls, not Claude Code's internal name", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.listing(["guide", "helper"], undefined, { nameOnly: ["helper"], internalNames: ["0000:guide", "0000:helper"] }),
    c.prompt("how do I"), c.skillCall("t1", "guide"), c.toolResult("t1", "Launching skill: guide"),
  ]);
  assert.deepEqual((await counts(home)).neverUsed, ["helper"]);
});

test("--since drops earlier uses and listings", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [
    c.listing(["old"], "2025-12-01T00:00:00Z"),
    c.slash("old", "2025-12-01T00:00:00Z"), c.skillBody("/skills/old", "2025-12-01T00:00:01Z"),
    c.slash("new", "2026-02-01T00:00:00Z"), c.skillBody("/skills/new", "2026-02-01T00:00:01Z"),
  ]);
  const stats = await counts(home, { since: "2026-01-01T00:00:00Z" });
  assert.deepEqual(stats.skills.map((s) => s.name), ["new"]);
  assert.deepEqual(stats.neverUsed, []);
});

test("a missing transcript directory is reported, not counted as zero use", async () => {
  assert.deepEqual((await read({ home: tempHome() })).status, { state: "missing", sessions: 0 });
});

test("transcripts in an unknown shape are reported as not recognized", async () => {
  const home = tempHome();
  writeJsonl(transcript(home), [{ kind: "something else" }]);
  assert.equal((await read({ home })).status.state, "unrecognized");
});

test("--since counts only sessions with activity in the period", async () => {
  const home = tempHome();
  const old = { ...c.prompt("old", "2025-12-01T00:00:00Z"), sessionId: "s0" };
  writeJsonl(transcript(home, "old.jsonl"), [old]);
  writeJsonl(transcript(home, "new.jsonl"), [c.prompt("new", "2026-02-01T00:00:00Z")]);
  assert.equal((await read({ home, since: "2026-01-01T00:00:00Z" })).status.sessions, 1);
  assert.equal((await read({ home })).status.sessions, 2);
});
