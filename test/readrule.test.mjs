import assert from "node:assert/strict";
import { test } from "node:test";
import { readTargets } from "../src/readrule.mjs";

const home = "/home/u";
const targets = (script, cwd = "/work/app") => readTargets(script, cwd, home);

test("plain read commands yield the file they read", () => {
  assert.deepEqual(targets("cat /s/review/SKILL.md"), ["/s/review/SKILL.md"]);
  assert.deepEqual(targets("head -3 /s/review/SKILL.md"), ["/s/review/SKILL.md"]);
  assert.deepEqual(targets("head -n 40 /s/review/SKILL.md"), ["/s/review/SKILL.md"]);
  assert.deepEqual(targets("sed -n '1,120p' /s/review/SKILL.md"), ["/s/review/SKILL.md"]);
  assert.deepEqual(targets("nl -ba /s/review/SKILL.md"), ["/s/review/SKILL.md"]);
});

test("home, $HOME, and relative paths resolve", () => {
  assert.deepEqual(targets("cat ~/.agents/skills/review/SKILL.md"), ["/home/u/.agents/skills/review/SKILL.md"]);
  assert.deepEqual(targets('cat "$HOME/.agents/skills/review/SKILL.md"'), ["/home/u/.agents/skills/review/SKILL.md"]);
  assert.deepEqual(targets("cat review/SKILL.md", "/s"), ["/s/review/SKILL.md"]);
});

test("each command of a pipeline or list is checked", () => {
  assert.deepEqual(targets("cat /s/a/SKILL.md | head -5 && sed -n 1,20p /s/b/SKILL.md; echo done"), ["/s/a/SKILL.md", "/s/b/SKILL.md"]);
});

test("commands that do not read a file are ignored", () => {
  assert.deepEqual(targets("rg -n SKILL.md /s"), []);
  assert.deepEqual(targets("ls /s/review"), []);
  assert.deepEqual(targets("echo hi > /s/review/SKILL.md"), []);
  assert.deepEqual(targets("cp /s/review/SKILL.md /tmp/x"), []);
});

test("quoted paths with spaces stay whole", () => {
  assert.deepEqual(targets("cat '/my skills/review/SKILL.md'"), ["/my skills/review/SKILL.md"]);
});
