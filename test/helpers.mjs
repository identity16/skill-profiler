import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const homes = [];
process.on("exit", () => homes.forEach((home) => rmSync(home, { recursive: true, force: true })));

export function tempHome() {
  const home = mkdtempSync(join(tmpdir(), "skill-profiler-test-"));
  homes.push(home);
  return home;
}

export function writeJsonl(path, entries) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
}

// Claude Code transcript entries, shaped like the real ones in the fields skill-profiler reads.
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
  // Over its size budget, Claude Code lists some skills by name alone.
  // `names` holds Claude Code's internal names, which can differ from the listed ones.
  listing: (names, at = "2026-01-10T09:59:00Z", { nameOnly = [], internalNames = names } = {}) => ({
    type: "attachment", uuid: `u${++n}`, sessionId: "s1", timestamp: at,
    attachment: {
      type: "skill_listing",
      content: names.map((name) => (nameOnly.includes(name) ? `- ${name}` : `- ${name}: does a thing`)).join("\n"),
      names: internalNames,
    },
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

// Antigravity CLI: a conversation database whose steps carry protobuf payloads.
export const agy = {
  // Encodes a message from [[fieldNumber, value], ...]; value: number, string, or nested array.
  encode(spec) {
    const bytes = [];
    const varint = (n) => {
      n = BigInt(n);
      do {
        let b = Number(n & 0x7fn);
        n >>= 7n;
        if (n) b |= 0x80;
        bytes.push(b);
      } while (n);
    };
    for (const [number, value] of spec) {
      if (typeof value === "number") {
        varint((number << 3) | 0);
        varint(value);
      } else {
        const inner = typeof value === "string" ? [...new TextEncoder().encode(value)] : [...agy.encode(value)];
        varint((number << 3) | 2);
        varint(inner.length);
        bytes.push(...inner);
      }
    }
    return Uint8Array.from(bytes);
  },
  userInput: (text, seconds = 1768039200) => [14, agy.encode([[1, 14], [5, [[1, [[1, seconds]]]]], [19, [[1, text]]]])],
  toolCall: (tool, args, seconds = 1768039205) =>
    [132, agy.encode([[1, 132], [5, [[1, [[1, seconds]]], [4, [[1, "call_1"], [2, tool], [3, JSON.stringify(args)]]]]]])],
  // Antigravity keeps its databases in WAL mode; pass { wal: true } to match.
  async conversation(home, name, steps, { wal = false } = {}) {
    const { DatabaseSync } = await import("node:sqlite");
    const dir = join(home, ".gemini", "antigravity-cli", "conversations");
    mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(join(dir, `${name}.db`));
    if (wal) db.exec("pragma journal_mode = wal");
    db.exec("create table steps (idx integer primary key, step_type integer not null default 0, step_payload blob)");
    const insert = db.prepare("insert into steps (idx, step_type, step_payload) values (?, ?, ?)");
    steps.forEach(([type, payload], idx) => insert.run(idx, type, payload));
    db.close();
  },
};
