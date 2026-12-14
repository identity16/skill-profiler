#!/usr/bin/env node
// Writes a synthetic home directory for the README screenshot: made-up skills, made-up sessions.
// Usage: node dev/demo/make-home.mjs <dir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agy, claude, codex, writeJsonl } from "../../test/helpers.mjs";

const home = process.argv[2];
const day = (d) => `2026-0${d < 32 ? 1 : 2}-${String(((d - 1) % 31) + 1).padStart(2, "0")}T10:00:00Z`;

// Claude Code: [skill, user calls, model calls, last day]
const claudePlan = [["review-pr", 12, 3, 40], ["write-tests", 0, 9, 38], ["deploy", 5, 0, 35], ["explain-diff", 1, 2, 20], ["fix-lint", 0, 1, 9]];
const listed = ["review-pr", "write-tests", "deploy", "explain-diff", "fix-lint", "docs:changelog", "docs:api-reference", "db:migrate", "db:seed", "db:backup", "scaffold"];
const claudeEntries = [claude.listing(listed, day(1))];
let call = 0;
for (const [skill, you, model, last] of claudePlan) {
  for (let i = 0; i < you; i++) claudeEntries.push(claude.slash(skill, day(last - i)), claude.skillBody(`/skills/${skill}`, day(last - i)));
  for (let i = 0; i < model; i++) {
    const id = `t${++call}`;
    claudeEntries.push(claude.prompt("work", day(last - i)), claude.skillCall(id, skill, day(last - i)), claude.toolResult(id, `Launching skill: ${skill}`, day(last - i)));
  }
}
writeJsonl(join(home, ".claude", "projects", "-work-app", "s1.jsonl"), claudeEntries);

// Codex: model reads of listed skills, and one the user named.
const codexEntries = [codex.meta("c1"), codex.listing({ r0: "/skills" }, listed.map((n) => [n, `r0/${n}/SKILL.md`]))];
let turn = 0;
for (const [skill, times] of [["review-pr", 4], ["write-tests", 2]]) {
  for (let i = 0; i < times; i++) codexEntries.push(codex.turn(`ct${++turn}`), codex.command(`sed -n '1,200p' /skills/${skill}/SKILL.md`));
}
codexEntries.push(codex.turn(`ct${++turn}`), codex.skillMention("deploy", "/skills/deploy/SKILL.md"));
writeJsonl(join(home, ".codex", "sessions", "2026", "02", "01", "rollout-1.jsonl"), codexEntries);

// Antigravity CLI: one invocation by name, one read by the model.
await agy.conversation(home, "c1", [
  agy.userInput(`/review-pr\n<SKILL>The user requested you read and use the "review-pr" skill. The path to the skill file is:\n/skills/review-pr/SKILL.md</SKILL>`),
  agy.userInput("tidy this up"),
  agy.toolCall("read_file", { Path: "/home/me/.gemini/config/skills/fix-lint/SKILL.md" }),
]);
for (const name of ["fix-lint", "release-notes"]) {
  const dir = join(home, ".gemini", "config", "skills", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: x\n---\n`);
}
