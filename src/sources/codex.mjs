// Codex: one JSONL rollout per session under ~/.codex/sessions (and archived_sessions).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { jsonLines, walk } from "../files.mjs";
import { mapFiles } from "../parallel.mjs";
import { canonical, readTargets } from "../readrule.mjs";

export const agent = "codex";

export async function read({ home, since, progress = () => {} }) {
  const roots = ["sessions", "archived_sessions"].map((dir) => join(home, ".codex", dir)).filter(existsSync);
  if (roots.length === 0) return { agent, status: { state: "missing", sessions: 0 }, uses: [], available: new Set() };

  const list = roots.flatMap((root) => [...walk(root, (name) => name.endsWith(".jsonl"))]);
  progress(0, list.length);
  const rollouts = await mapFiles(list, import.meta.url, "readRollout", { args: { home, since }, onDone: (done) => progress(done, list.length) });

  const uses = rollouts.flatMap((r) => r.uses);
  const available = new Set(rollouts.flatMap((r) => r.available));
  const sessions = new Set(rollouts.flatMap((r) => r.sessions));
  const recognized = rollouts.reduce((sum, r) => sum + r.recognized, 0);
  const state = list.length > 0 && recognized === 0 ? "unrecognized" : "ok";
  return { agent, status: { state, sessions: sessions.size }, uses, available };
}

// One rollout on its own: nothing here depends on another file, so rollouts are read in parallel.
export function readRollout(file, { home, since }) {
  const uses = [];
  const available = new Set();
  const sessions = new Set();
  let recognized = 0;
  let turn = null;
  let cwd = "";
  const sessionAvailable = new Map(); // SKILL.md path -> skill name, as this session listed them
  const byLocation = new Map(); // ".agents/skills/<dir>/SKILL.md" -> skill name, or null when two share it
  let session = null;

  for (const entry of jsonLines(file)) {
    const { type, payload, timestamp: time = "" } = entry;
    if (typeof type !== "string" || !payload) continue;
    recognized++;

    const before = Boolean(since && time && time < since);
    if (type === "session_meta") session = payload.id ?? session;
    if (session && !before) sessions.add(session); // a session counts when it has activity in the period
    if (type === "session_meta") continue;
    if (type === "turn_context") {
      turn = payload.turn_id ?? turn;
      cwd = payload.cwd ?? cwd;
      continue;
    }
    // The model reading a listed SKILL.md with a read command (a substitute rule, see readrule.mjs).
    const ran = commandRun(type, payload, cwd);
    if (ran) {
      if (before || !turn) continue;
      for (const path of readTargets(ran.script, ran.cwd, home)) {
        const skill = sessionAvailable.get(path) ?? byLocation.get(checkoutLocation(path));
        if (skill) uses.push({ skill, caller: "model", turn: payload.turn_id ?? turn, time });
      }
      continue;
    }
    if (type !== "response_item" || payload.type !== "message") continue;

    for (const part of payload.content ?? []) {
      const text = part?.text ?? "";
      if (text.includes("(file: ")) {
        for (const [path, name] of listedSkills(text)) {
          sessionAvailable.set(canonical(path), name); // kept across --since: later reads map through it
          const location = checkoutLocation(canonical(path));
          if (location) byLocation.set(location, byLocation.has(location) && byLocation.get(location) !== name ? null : name);
          if (!before) available.add(name);
        }
      }
      if (payload.role === "user" && turn && !before) {
        // Codex injects the skill's body as <skill><name>…</name> when the user names it.
        for (const match of text.matchAll(/<skill>\s*<name>([^<]+)<\/name>/g)) {
          uses.push({ skill: match[1].trim(), caller: "user", turn, time });
        }
      }
    }
  }
  return { uses, available: [...available], sessions: [...sessions], recognized };
}

// A project skill lives at <repository>/<dir>/skills/<name>/SKILL.md, and another checkout of the
// same repository (a git worktree) holds a copy the model may read instead of the listed path.
// The part from <dir> on identifies the skill across checkouts.
function checkoutLocation(path) {
  const parts = path.split("/");
  return parts.length >= 5 && parts.at(-3) === "skills" && parts.at(-1) === "SKILL.md" ? parts.slice(-4).join("/") : undefined;
}

// The skills section lists "- name: description (file: <location>)". Newer Codex shortens
// locations to "rN/…" and defines each rN under "### Skill roots" in the same text.
export function listedSkills(text) {
  const roots = new Map();
  for (const match of text.matchAll(/^- `(r\d+)` = `([^`]+)`/gm)) roots.set(match[1], match[2]);

  const skills = [];
  for (const match of text.matchAll(/^- (.+?): .*\(file: ([^)]+)\)\s*$/gm)) {
    const [, name, location] = match;
    const alias = location.match(/^(r\d+)\/(.*)$/);
    const path = alias && roots.has(alias[1]) ? `${roots.get(alias[1])}/${alias[2]}` : location;
    skills.push([path, name]);
  }
  return skills;
}

// The script and working directory of a command Codex ran. Newer rollouts record each run as a
// CommandExecution item; older ones only keep the exec_command call.
export function commandRun(type, payload, cwd) {
  if (type === "event_msg" && payload.type === "item_completed" && payload.item?.type === "CommandExecution") {
    const { command, cwd: ranIn } = payload.item;
    const script = Array.isArray(command) ? (/^-l?c$/.test(command[1] ?? "") ? command[2] : command.join(" ")) : String(command ?? "");
    return { script, cwd: String(ranIn ?? cwd).replace(/^file:\/\//, "") };
  }
  if (type === "response_item" && payload.type === "function_call" && (payload.name === "exec_command" || payload.name === "shell")) {
    try {
      const args = JSON.parse(payload.arguments);
      const script = Array.isArray(args.command) ? (/^-l?c$/.test(args.command[1] ?? "") ? args.command[2] : args.command.join(" ")) : args.cmd;
      return script ? { script, cwd: args.workdir ?? cwd } : null;
    } catch {
      return null;
    }
  }
  return null;
}
