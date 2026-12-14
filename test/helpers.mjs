import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function tempHome() {
  return mkdtempSync(join(tmpdir(), "skillstats-"));
}

export function writeJsonl(path, entries) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}

// Claude Code transcript entries, shaped like the real ones in the fields skillstats reads.
let n = 0;
export const claude = {
  prompt: (text, at = "2026-01-10T10:00:00Z") => ({
    type: "user", uuid: `u${++n}`, sessionId: "s1", timestamp: at, message: { role: "user", content: text },
  }),
  slash: (name, at) => claude.prompt(`<command-message>${name}</command-message>\n<command-name>/${name}</command-name>`, at),
  skillBody: (dir, at = "2026-01-10T10:00:01Z") => ({
    type: "user", uuid: `u${++n}`, sessionId: "s1", timestamp: at, isMeta: true,
    message: { role: "user", content: [{ type: "text", text: `Base directory for this skill: ${dir}\n\n# skill` }] },
  }),
  skillCall: (id, skill, at = "2026-01-10T10:00:02Z") => ({
    type: "assistant", uuid: `u${++n}`, sessionId: "s1", timestamp: at,
    message: { role: "assistant", content: [{ type: "tool_use", id, name: "Skill", input: { skill } }] },
  }),
  toolResult: (id, text, at = "2026-01-10T10:00:03Z") => ({
    type: "user", uuid: `u${++n}`, sessionId: "s1", timestamp: at,
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: text }] },
  }),
  listing: (names, at = "2026-01-10T09:59:00Z") => ({
    type: "attachment", uuid: `u${++n}`, sessionId: "s1", timestamp: at,
    attachment: { type: "skill_listing", content: names.map((name) => `- ${name}: does a thing`).join("\n") },
  }),
};
