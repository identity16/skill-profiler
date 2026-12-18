import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { claude as c, tempHome, writeJsonl } from "./helpers.mjs";

const bin = new URL("../bin/skill-profiler.mjs", import.meta.url).pathname;
const { NO_COLOR, FORCE_COLOR, ...env } = process.env;
const run = (home, ...args) => spawnSync(process.execPath, [bin, ...args], { env: { ...env, SKILL_PROFILER_HOME: home }, encoding: "utf8" });
const runWith = (extra, home, ...args) =>
  spawnSync(process.execPath, [bin, ...args], { env: { ...env, ...extra, SKILL_PROFILER_HOME: home }, encoding: "utf8" });

const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString();

function homeWithUses() {
  const home = tempHome();
  writeJsonl(join(home, ".claude", "projects", "-work-app", "s1.jsonl"), [
    c.slash("old", "2025-06-01T00:00:00Z"), c.skillBody("/skills/old", "2025-06-01T00:00:01Z"),
    c.slash("recent", daysAgo(10)), c.skillBody("/skills/recent", daysAgo(10)),
    c.slash("new", daysAgo(0)), c.skillBody("/skills/new", daysAgo(0)),
  ]);
  return home;
}
const names = (stdout) => JSON.parse(stdout).skills.map((s) => s.name);

test("--since takes days, weeks, or a date", () => {
  const home = homeWithUses();
  assert.deepEqual(names(run(home, "--json").stdout), ["new", "old", "recent"]);
  assert.deepEqual(names(run(home, "--json", "--since", "7d").stdout), ["new"]);
  assert.deepEqual(names(run(home, "--json", "--since", "2w").stdout), ["new", "recent"]);
  assert.deepEqual(names(run(home, "--json", "--since", "2025-06-02").stdout), ["new", "recent"]);
});

test("a --since it cannot read is an error, not an empty report", () => {
  const out = run(tempHome(), "--since", "lately");
  assert.equal(out.status, 2);
  assert.match(out.stderr, /--since: expected 30d, 12w, or a date, got "lately"/);
});

test("--agent limits the report to the named agents and rejects unknown ones", () => {
  const home = homeWithUses();
  assert.deepEqual(JSON.parse(run(home, "--json", "--agent", "codex").stdout).agents, ["codex"]);
  const out = run(home, "--agent", "cursor");
  assert.equal(out.status, 2);
  assert.match(out.stderr, /unknown agent "cursor"/);
});

test("--help prints usage and exits cleanly", () => {
  const out = run(tempHome(), "--help");
  assert.equal(out.status, 0);
  assert.match(out.stdout, /^Usage: skill-profiler/);
});

test("the report names its period", () => {
  const home = homeWithUses();
  assert.match(run(home).stdout, /^all history · /);
  assert.match(run(home, "--since", "30d").stdout, /^last 30 days · /);
  assert.match(run(home, "--since", "2w").stdout, /^last 2 weeks · /);
  assert.match(run(home, "--since", "2025-06-02").stdout, /^since 2025-06-02 · /);
});

test("--never-used prints only the unused skills, one per line", () => {
  const home = homeWithUses();
  writeJsonl(join(home, ".claude", "projects", "-work-app", "s2.jsonl"), [c.listing(["new", "idle", "plugin:spare"], daysAgo(0))]);
  const out = run(home, "--never-used");
  assert.equal(out.status, 0);
  assert.equal(out.stdout, "idle\nplugin:spare\n");
});

test("a pipe gets no color unless FORCE_COLOR asks, and NO_COLOR wins", () => {
  const home = homeWithUses();
  const escape = /\x1b\[/;
  assert.doesNotMatch(run(home).stdout, escape);
  assert.match(runWith({ FORCE_COLOR: "1" }, home).stdout, escape);
  assert.doesNotMatch(runWith({ FORCE_COLOR: "1", NO_COLOR: "1" }, home).stdout, escape);
  assert.doesNotMatch(runWith({ FORCE_COLOR: "1" }, home, "--json").stdout, escape);
});

test("--sort orders the report and its JSON", () => {
  const home = homeWithUses();
  assert.deepEqual(names(run(home, "--json", "--sort", "last-used").stdout), ["new", "recent", "old"]);
  assert.deepEqual(names(run(home, "--json", "--sort", "last-used:asc").stdout), ["old", "recent", "new"]);
  const rows = run(home, "--sort", "name:desc").stdout.split("\n").filter((l) => /^(new|old|recent) /.test(l));
  assert.deepEqual(rows.map((l) => l.split(" ")[0]), ["recent", "old", "new"]);
});

test("a --sort it cannot read is an error, not an unsorted report", () => {
  const out = run(tempHome(), "--sort", "popularity");
  assert.equal(out.status, 2);
  assert.match(out.stderr, /--sort: expected total, you, model, last-used, or name/);
});
