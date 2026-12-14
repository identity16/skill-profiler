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

// Codex rollout entries.
export const codex = {
  meta: (id = "c1", version = "0.173.0") => ({ type: "session_meta", timestamp: "2026-01-10T09:00:00Z", payload: { id, cli_version: version, cwd: "/work/app" } }),
  turn: (turnId, cwd = "/work/app") => ({ type: "turn_context", timestamp: "2026-01-10T10:00:00Z", payload: { turn_id: turnId, cwd } }),
  message: (role, text, at = "2026-01-10T10:00:00Z") => ({
    type: "response_item", timestamp: at, payload: { type: "message", role, content: [{ type: "input_text", text }] },
  }),
  skillMention: (name, path) => codex.message("user", `<skill>\n<name>${name}</name>\n<path>${path}</path>\n---\nbody\n</skill>`),
  listing: (roots, entries) =>
    codex.message(
      "developer",
      "<skills_instructions>\n## Skills\n### Skill roots\n" +
        Object.entries(roots).map(([alias, path]) => `- \`${alias}\` = \`${path}\``).join("\n") +
        "\n### Available skills\n" +
        entries.map(([name, location]) => `- ${name}: does a thing (file: ${location})`).join("\n") +
        "\n</skills_instructions>",
    ),
  command: (script, cwd = "/work/app", turnId) => ({
    type: "event_msg", timestamp: "2026-01-10T10:00:05Z",
    payload: { type: "item_completed", turn_id: turnId, item: { type: "CommandExecution", command: ["/bin/zsh", "-lc", script], cwd: `file://${cwd}` } },
  }),
  execCall: (cmd, workdir = "/work/app") => ({
    type: "response_item", timestamp: "2026-01-10T10:00:05Z",
    payload: { type: "function_call", name: "exec_command", arguments: JSON.stringify({ cmd, workdir }) },
  }),
};
