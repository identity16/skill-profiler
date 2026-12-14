import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { listedSkills, read } from "../src/sources/codex.mjs";
import { collect } from "../src/stats.mjs";
import { codex as c, tempHome, writeJsonl } from "./helpers.mjs";

const rollout = (home, name = "rollout-1.jsonl") => join(home, ".codex", "sessions", "2026", "01", "10", name);

test("a skill the user named counts as the user's", () => {
  const home = tempHome();
  writeJsonl(rollout(home), [c.meta(), c.turn("t1"), c.skillMention("review", "/skills/review/SKILL.md")]);
  const { skills } = collect([read({ home })]);
  assert.deepEqual(skills.map((s) => [s.name, s.uses.codex]), [["review", { user: 1, model: 0 }]]);
});

test("a forked rollout repeating a turn does not count it twice", () => {
  const home = tempHome();
  const turn = [c.turn("t1"), c.skillMention("review", "/skills/review/SKILL.md")];
  writeJsonl(rollout(home, "a.jsonl"), [c.meta("a"), ...turn]);
  writeJsonl(rollout(home, "b.jsonl"), [c.meta("b"), ...turn]);
  assert.deepEqual(collect([read({ home })]).skills[0].uses.codex, { user: 1, model: 0 });
});

test("listed skills resolve rN aliases and absolute locations", () => {
  const text = c.listing({ r0: "/home/u/.agents/skills", r1: "/plugins/one" }, [
    ["review", "r0/review/SKILL.md"],
    ["plugin:lint", "r1/SKILL.md"],
    ["old", "/home/u/.codex/skills/old/SKILL.md"],
  ]).payload.content[0].text;
  assert.deepEqual(listedSkills(text), [
    ["/home/u/.agents/skills/review/SKILL.md", "review"],
    ["/plugins/one/SKILL.md", "plugin:lint"],
    ["/home/u/.codex/skills/old/SKILL.md", "old"],
  ]);
});

test("listed skills with no use are reported as never used", () => {
  const home = tempHome();
  writeJsonl(rollout(home), [c.meta(), c.listing({ r0: "/s" }, [["review", "r0/review/SKILL.md"], ["deploy", "r0/deploy/SKILL.md"]]), c.turn("t1"), c.skillMention("review", "/s/review/SKILL.md")]);
  assert.deepEqual(collect([read({ home })]).neverUsed, ["deploy"]);
});

test("missing and unrecognized rollouts are reported as such", () => {
  assert.equal(read({ home: tempHome() }).status.state, "missing");
  const home = tempHome();
  writeJsonl(rollout(home), [{ something: "else" }]);
  assert.equal(read({ home }).status.state, "unrecognized");
});
