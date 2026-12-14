import assert from "node:assert/strict";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { read } from "../src/sources/agy.mjs";
import { collect } from "../src/stats.mjs";
import { agy as a, tempHome } from "./helpers.mjs";

const mention = (name) => `/${name} go\n<SKILL>The user requested you read and use the "${name}" skill. The path to the skill file is:\n/s/skills/${name}/SKILL.md</SKILL>`;
const byName = (home) => Object.fromEntries(collect([read({ home })]).skills.map((s) => [s.name, s.uses.agy]));

test("a skill the user invoked counts as the user's, and its follow-up read is not counted again", async () => {
  const home = tempHome();
  await a.conversation(home, "c1", [a.userInput(mention("review")), a.toolCall("read_file", { Path: "/s/skills/review/SKILL.md" })]);
  assert.deepEqual(byName(home), { review: { user: 1, model: 0 } });
});

test("the model reading a SKILL.md inside skills/<name>/ counts as the model's", async () => {
  const home = tempHome();
  await a.conversation(home, "c1", [
    a.userInput("what does deploy do?"),
    a.toolCall("read_file", { Path: "/s/skills/deploy/SKILL.md" }),
    a.toolCall("run_command", { CommandLine: "cat /s/skills/lint/SKILL.md | head" }),
    a.toolCall("read_file", { Path: "/s/skills/loops/make-loop/SKILL.md" }), // a pack's source tree, not an installed skill
    a.toolCall("read_file", { Path: "/s/notes.md" }),
  ]);
  assert.deepEqual(byName(home), { deploy: { user: 0, model: 1 }, lint: { user: 0, model: 1 } });
});

test("installed skills come from the skill directories on disk", async () => {
  const home = tempHome();
  const dir = join(home, ".gemini", "config", "skills", "deploy-dir");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), "---\nname: deploy\ndescription: x\n---\n");
  await a.conversation(home, "c1", [a.userInput("hi")]);
  assert.deepEqual(collect([read({ home })]).neverUsed, ["deploy"]);
});

test("conversations in an unknown shape are reported as not recognized", async () => {
  const home = tempHome();
  await a.conversation(home, "c1", [[14, Uint8Array.from([0xff, 0xff])]]);
  assert.equal(read({ home }).status.state, "unrecognized");
  assert.equal(read({ home: tempHome() }).status.state, "missing");
});

test("--since counts only conversations with activity in the period", async () => {
  const home = tempHome();
  await a.conversation(home, "old", [a.userInput("hi", 1764547200)]); // 2025-12-01
  await a.conversation(home, "new", [a.userInput("hi", 1769904000)]); // 2026-02-01
  assert.equal(read({ home, since: "2026-01-01T00:00:00Z" }).status.sessions, 1);
  assert.equal(read({ home }).status.sessions, 2);
});

test("a read is credited to the name the skill declares, not its folder", async () => {
  const home = tempHome();
  const dir = join(home, ".gemini", "skills", "deploy-dir");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), "---\nname: deploy\ndescription: x\n---\n");
  await a.conversation(home, "c1", [a.userInput("hi"), a.toolCall("read_file", { Path: join(dir, "SKILL.md") })]);
  const stats = collect([read({ home })]);
  assert.deepEqual(stats.skills.map((s) => s.name), ["deploy"]);
  assert.deepEqual(stats.neverUsed, []);
});

test("reading leaves the conversations directory as it found it", async () => {
  const home = tempHome();
  await a.conversation(home, "c1", [a.userInput(mention("review"))], { wal: true });
  const dir = join(home, ".gemini", "antigravity-cli", "conversations");
  const before = readdirSync(dir).sort();
  assert.deepEqual(byName(home), { review: { user: 1, model: 0 } });
  assert.deepEqual(readdirSync(dir).sort(), before);
});
