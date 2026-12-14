import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { listedSkills, read } from "../src/sources/codex.mjs";
import { collect } from "../src/stats.mjs";
import { codex as c, tempHome, writeJsonl } from "./helpers.mjs";

const rollout = (home, name = "rollout-1.jsonl") => join(home, ".codex", "sessions", "2026", "01", "10", name);

test("a skill the user named counts as the user's", async () => {
  const home = tempHome();
  writeJsonl(rollout(home), [c.meta(), c.turn("t1"), c.skillMention("review", "/skills/review/SKILL.md")]);
  const { skills } = collect([await read({ home })]);
  assert.deepEqual(skills.map((s) => [s.name, s.uses.codex]), [["review", { user: 1, model: 0 }]]);
});

test("a forked rollout repeating a turn does not count it twice", async () => {
  const home = tempHome();
  const turn = [c.turn("t1"), c.skillMention("review", "/skills/review/SKILL.md")];
  writeJsonl(rollout(home, "a.jsonl"), [c.meta("a"), ...turn]);
  writeJsonl(rollout(home, "b.jsonl"), [c.meta("b"), ...turn]);
  assert.deepEqual(collect([await read({ home })]).skills[0].uses.codex, { user: 1, model: 0 });
});

test("listed skills resolve rN aliases and absolute locations", async () => {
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

test("listed skills with no use are reported as never used", async () => {
  const home = tempHome();
  writeJsonl(rollout(home), [c.meta(), c.listing({ r0: "/s" }, [["review", "r0/review/SKILL.md"], ["deploy", "r0/deploy/SKILL.md"]]), c.turn("t1"), c.skillMention("review", "/s/review/SKILL.md")]);
  assert.deepEqual(collect([await read({ home })]).neverUsed, ["deploy"]);
});

test("missing and unrecognized rollouts are reported as such", async () => {
  assert.equal((await read({ home: tempHome() })).status.state, "missing");
  const home = tempHome();
  writeJsonl(rollout(home), [{ something: "else" }]);
  assert.equal((await read({ home })).status.state, "unrecognized");
});

test("the model reading a listed SKILL.md counts as the model's; other reads do not", async () => {
  const home = tempHome();
  writeJsonl(rollout(home), [
    c.meta(), c.listing({ r0: "/s" }, [["review", "r0/review/SKILL.md"]]),
    c.turn("t1"), c.command("head -3 /s/review/SKILL.md"), c.command("cat /s/review/notes.md"),
    c.turn("t2"), c.execCall("cat review/SKILL.md", "/s"),
    c.turn("t3"), c.command("cat /elsewhere/review/SKILL.md"),
  ]);
  assert.deepEqual(collect([await read({ home })]).skills[0].uses.codex, { user: 0, model: 2 });
});

test("a read of the same project skill in another checkout of the repository counts", async () => {
  const home = tempHome();
  writeJsonl(rollout(home), [
    c.meta(), c.listing({}, [["deploy", "/repo/.agents/skills/deploy/SKILL.md"], ["lint", "/repo/.agents/skills/lint/SKILL.md"]]),
    c.turn("t1"), c.command("cat .agents/skills/deploy/SKILL.md", "/worktrees/feature"), // a git worktree of /repo
    c.turn("t2"), c.command("cat /notes/skills/lint/SKILL.md"), // not a checkout's .agents/skills
  ]);
  const { skills } = collect([await read({ home })]);
  assert.deepEqual(skills.map((s) => [s.name, s.uses.codex]), [["deploy", { user: 0, model: 1 }]]);
});

test("another checkout's copy is not credited when two listed skills share its location", async () => {
  const home = tempHome();
  writeJsonl(rollout(home), [
    c.meta(), c.listing({}, [["deploy", "/a/.agents/skills/deploy/SKILL.md"], ["b:deploy", "/b/.agents/skills/deploy/SKILL.md"]]),
    c.turn("t1"), c.command("cat /worktrees/x/.agents/skills/deploy/SKILL.md"),
  ]);
  assert.deepEqual(collect([await read({ home })]).skills, []);
});

test("a read that follows the user naming the skill in the same turn is the user's call", async () => {
  const home = tempHome();
  writeJsonl(rollout(home), [
    c.meta(), c.listing({ r0: "/s" }, [["review", "r0/review/SKILL.md"]]),
    c.turn("t1"), c.skillMention("review", "/s/review/SKILL.md"), c.command("cat /s/review/SKILL.md"),
  ]);
  assert.deepEqual(collect([await read({ home })]).skills[0].uses.codex, { user: 1, model: 0 });
});

test("--since keeps a listing from before the cutoff for mapping later reads", async () => {
  const home = tempHome();
  const listing = c.listing({ r0: "/s" }, [["review", "r0/review/SKILL.md"]]);
  listing.timestamp = "2025-12-01T00:00:00Z";
  const later = c.command("cat /s/review/SKILL.md");
  later.timestamp = "2026-02-01T00:00:00Z";
  writeJsonl(rollout(home), [c.meta(), listing, c.turn("t1"), later]);
  const stats = collect([await read({ home, since: "2026-01-01T00:00:00Z" })]);
  assert.deepEqual(stats.skills[0].uses.codex, { user: 0, model: 1 });
});

test("--since counts only sessions with activity in the period", async () => {
  const home = tempHome();
  const at = (entry, time) => ({ ...entry, timestamp: time });
  writeJsonl(rollout(home, "old.jsonl"), [at(c.meta("c0"), "2025-12-01T00:00:00Z"), at(c.turn("t0"), "2025-12-01T00:00:01Z")]);
  writeJsonl(rollout(home, "new.jsonl"), [at(c.meta("c1"), "2026-02-01T00:00:00Z"), at(c.turn("t1"), "2026-02-01T00:00:01Z")]);
  assert.equal((await read({ home, since: "2026-01-01T00:00:00Z" })).status.sessions, 1);
  assert.equal((await read({ home })).status.sessions, 2);
});
