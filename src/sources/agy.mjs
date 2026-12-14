// Antigravity CLI: one SQLite database per conversation under ~/.gemini/antigravity-cli/conversations.
// The format is undocumented: each step's payload is a protobuf message whose layout was found by
// inspection. Step 14 is user input, step 132 a tool call (5.4.2 tool name, 5.4.3 JSON arguments),
// and 5.1.1 the step's time in seconds.
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { at, strings, text } from "../protobuf.mjs";
import { readTargets } from "../readrule.mjs";

export const agent = "agy";

const USER_INPUT = 14;
const TOOL_CALL = 132;
const USER_SKILL = /<SKILL>The user requested you read and use the "([^"]+)" skill/g;

export function read({ home, since, progress = () => {} }) {
  const root = join(home, ".gemini", "antigravity-cli", "conversations");
  if (!existsSync(root)) return { agent, status: { state: "missing", sessions: 0 }, uses: [], available: new Set() };

  let DatabaseSync;
  try {
    ({ DatabaseSync } = process.getBuiltinModule("node:sqlite"));
  } catch {
    return { agent, status: { state: "unrecognized", sessions: 0, reason: "needs Node 22.13+ for node:sqlite" }, uses: [], available: new Set() };
  }

  const uses = [];
  const databases = readdirSync(root).filter((name) => name.endsWith(".db"));
  let recognized = 0;
  const active = new Set(); // conversations with activity in the period

  const scratch = mkdtempSync(join(tmpdir(), "skill-profiler-"));
  progress(0, databases.length);
  for (const [done, name] of databases.entries()) {
    let db;
    try {
      db = new DatabaseSync(copyOf(join(root, name), scratch), { readOnly: true });
      const rows = db.prepare("select idx, step_type, step_payload from steps order by idx").all();
      let turn = null;
      for (const { idx, step_type: kind, step_payload: payload } of rows) {
        if (!payload) continue;
        const bytes = new Uint8Array(payload);
        if (at(bytes, 1) === kind) recognized++;
        const seconds = at(bytes, 5, 1, 1);
        const time = typeof seconds === "number" ? new Date(seconds * 1000).toISOString() : "";
        if (kind === USER_INPUT) turn = `${name}:${idx}`;
        if (since && time && time < since) continue;
        active.add(name);
        if (!turn) continue;

        if (kind === USER_INPUT) {
          for (const s of strings(bytes)) for (const m of s.matchAll(USER_SKILL)) uses.push({ skill: m[1], caller: "user", turn, time });
        } else if (kind === TOOL_CALL) {
          for (const skill of skillsRead(text(at(bytes, 5, 4, 2)), text(at(bytes, 5, 4, 3)), home)) {
            uses.push({ skill, caller: "model", turn, time });
          }
        }
      }
    } catch {
      // A database that cannot be opened or lacks the steps table counts toward "unrecognized".
    } finally {
      db?.close();
      progress(done + 1, databases.length);
    }
  }
  rmSync(scratch, { recursive: true, force: true });

  const state = databases.length > 0 && recognized === 0 ? "unrecognized" : "ok";
  return { agent, status: { state, sessions: active.size }, uses, available: installed(home) };
}

// The CLI keeps its databases in WAL mode, and SQLite opening one creates -wal and -shm files
// beside it even read-only. Reading a copy leaves the CLI's directory untouched; it also works
// on Node 22.13, whose node:sqlite cannot open the immutable=1 URI that would avoid this.
function copyOf(database, scratch) {
  const copy = join(scratch, basename(database));
  copyFileSync(database, copy);
  if (existsSync(`${database}-wal`)) copyFileSync(`${database}-wal`, `${copy}-wal`); // writes not yet checkpointed
  return copy;
}

// A read of a file named SKILL.md directly inside skills/<name>/ — the CLI records no judgment of its own.
function skillsRead(tool, args, home) {
  let parsed;
  try {
    parsed = JSON.parse(args ?? "");
  } catch {
    return [];
  }
  const paths =
    tool === "read_file" && parsed.Path ? [parsed.Path]
    : tool === "run_command" && parsed.CommandLine ? readTargets(parsed.CommandLine, parsed.Cwd ?? "/", home)
    : [];
  return paths.filter(isSkillDoc).map(declaredName);
}

// The name in the skill's frontmatter, as installed() reports it; the folder name if unreadable.
function declaredName(doc) {
  let declared;
  try {
    declared = readFileSync(doc, "utf8").match(/^name:\s*(.+)$/m)?.[1]?.trim();
  } catch {}
  return declared || basename(dirname(doc));
}

function isSkillDoc(path) {
  return basename(path) === "SKILL.md" && basename(dirname(dirname(path))) === "skills";
}

// No recorded list of available skills exists, so this scans the skill directories on disk now.
function installed(home) {
  const names = new Set();
  for (const dir of [join(home, ".gemini", "config", "skills"), join(home, ".gemini", "skills")]) {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {}
    for (const entry of entries) {
      const doc = join(dir, entry.name, "SKILL.md");
      if (existsSync(doc)) names.add(declaredName(doc));
    }
  }
  return names;
}
