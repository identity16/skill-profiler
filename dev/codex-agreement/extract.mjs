#!/usr/bin/env node
// Emits one JSON line per command Codex ran in a session that listed skills:
// { script, cwd, skills: [[SKILL.md path, name], ...], ours: skill name or null }.
// Pipe it through the oracle (Codex's own detector) and compare.mjs to measure agreement.
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonLines, walk } from "../../src/files.mjs";
import { commandRun, listedSkills } from "../../src/sources/codex.mjs";
import { canonical, readTargets } from "../../src/readrule.mjs";

const home = process.env.SKILL_PROFILER_HOME || homedir();
for (const dir of ["sessions", "archived_sessions"]) {
  for (const file of walk(join(home, ".codex", dir), (name) => name.endsWith(".jsonl"))) {
    let cwd = "";
    const listed = new Map();
    for (const { type, payload } of jsonLines(file)) {
      if (!payload) continue;
      if (type === "turn_context") cwd = payload.cwd ?? cwd;
      if (type === "response_item" && payload.type === "message") {
        for (const part of payload.content ?? []) {
          if (part?.text?.includes("(file: ")) for (const [path, name] of listedSkills(part.text)) listed.set(canonical(path), name);
        }
      }
      const ran = commandRun(type, payload, cwd);
      if (!ran || listed.size === 0 || !ran.cwd.startsWith("/")) continue;
      const ours = readTargets(ran.script, ran.cwd, home).map((path) => listed.get(path)).find(Boolean) ?? null;
      console.log(JSON.stringify({ script: ran.script, cwd: ran.cwd, skills: [...listed], ours }));
    }
  }
}
