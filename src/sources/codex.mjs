// Codex: one JSONL rollout per session under ~/.codex/sessions (and archived_sessions).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { jsonLines, walk } from "../files.mjs";

export const agent = "codex";

export function read({ home, since }) {
  const roots = ["sessions", "archived_sessions"].map((dir) => join(home, ".codex", dir)).filter(existsSync);
  if (roots.length === 0) return { agent, status: { state: "missing", sessions: 0 }, uses: [], available: new Set() };

  const uses = [];
  const available = new Set();
  const sessions = new Set();
  let files = 0;
  let recognized = 0;

  for (const root of roots) {
    for (const file of walk(root, (name) => name.endsWith(".jsonl"))) {
      files++;
      let turn = null;
      let sessionAvailable = new Map(); // SKILL.md path -> skill name, as this session listed them

      for (const entry of jsonLines(file)) {
        const { type, payload, timestamp: time = "" } = entry;
        if (typeof type !== "string" || !payload) continue;
        recognized++;

        if (type === "session_meta") {
          if (payload.id) sessions.add(payload.id);
          continue;
        }
        if (type === "turn_context") {
          turn = payload.turn_id ?? turn;
          continue;
        }
        if (type !== "response_item" || payload.type !== "message") continue;
        if (since && time && time < since) continue;

        for (const part of payload.content ?? []) {
          const text = part?.text ?? "";
          if (text.includes("(file: ")) {
            for (const [path, name] of listedSkills(text)) {
              sessionAvailable.set(path, name);
              available.add(name);
            }
          }
          if (payload.role === "user" && turn) {
            // Codex injects the skill's body as <skill><name>…</name> when the user names it.
            for (const match of text.matchAll(/<skill>\s*<name>([^<]+)<\/name>/g)) {
              uses.push({ skill: match[1].trim(), caller: "user", turn, time });
            }
          }
        }
      }
    }
  }

  const state = files > 0 && recognized === 0 ? "unrecognized" : "ok";
  return { agent, status: { state, sessions: sessions.size }, uses, available };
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
