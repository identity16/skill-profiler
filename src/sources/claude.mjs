// Claude Code: one JSONL transcript per session under ~/.claude/projects, subagents included.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { jsonLines, walk } from "../files.mjs";

const SKILL_BODY = "Base directory for this skill:";
const LAUNCHED = "Launching skill:";

export const agent = "claude";

export function read({ home, since, progress = () => {} }) {
  const root = join(home, ".claude", "projects");
  if (!existsSync(root)) return { agent, status: { state: "missing", sessions: 0 }, uses: [], available: new Set() };

  const uses = [];
  const available = new Set();
  const sessions = new Set();
  const seen = new Set(); // resumed and forked sessions copy earlier entries into new files
  let recognized = 0;
  let files = 0;

  const list = [...walk(root, (name) => name.endsWith(".jsonl"))];
  progress(0, list.length);
  for (const file of list) {
    files++;
    let turn = null;
    let command = null; // a slash command waiting for the skill body that proves it was a skill
    const skillCalls = new Map(); // tool_use id -> skill name

    for (const entry of jsonLines(file)) {
      if (typeof entry.uuid !== "string" || typeof entry.type !== "string") continue;
      recognized++;
      if (seen.has(entry.uuid)) {
        if (startsTurn(entry)) ({ turn, command } = { turn: entry.uuid, command: commandName(entry) });
        continue;
      }
      seen.add(entry.uuid);
      const time = entry.timestamp ?? "";
      if (entry.sessionId && !(since && time && time < since)) sessions.add(entry.sessionId);

      if (entry.type === "attachment" && entry.attachment?.type === "skill_listing") {
        if (since && time && time < since) continue;
        for (const name of listedSkills(entry.attachment.content)) available.add(name);
        continue;
      }
      if (startsTurn(entry)) {
        turn = entry.uuid;
        command = commandName(entry);
        continue;
      }
      if (since && time && time < since) continue;

      const content = entry.message?.content;
      if (entry.type === "user" && entry.isMeta && text(content).startsWith(SKILL_BODY)) {
        if (command && turn) uses.push({ skill: command, caller: "user", turn, time });
        command = null;
        continue;
      }
      if (entry.type === "assistant") {
        // A skill's body arrives before the model replies; one arriving later belongs to a Skill call.
        command = null;
        if (!Array.isArray(content)) continue;
        for (const part of content) {
          if (part?.type === "tool_use" && part.name === "Skill" && part.input?.skill) {
            skillCalls.set(part.id, String(part.input.skill));
          }
        }
        continue;
      }
      if (entry.type === "user" && Array.isArray(content)) {
        for (const part of content) {
          if (part?.type !== "tool_result" || !skillCalls.has(part.tool_use_id)) continue;
          if (text(part.content).startsWith(LAUNCHED) && turn) {
            uses.push({ skill: skillCalls.get(part.tool_use_id), caller: "model", turn, time });
          }
        }
      }
    }
    progress(files, list.length);
  }

  const state = files > 0 && recognized === 0 ? "unrecognized" : "ok";
  return { agent, status: { state, sessions: sessions.size }, uses, available };
}

function startsTurn(entry) {
  if (entry.type !== "user" || entry.isMeta) return false;
  const content = entry.message?.content;
  if (typeof content === "string") return true;
  return Array.isArray(content) && !content.some((part) => part?.type === "tool_result");
}

function commandName(entry) {
  return text(entry.message?.content).match(/<command-name>\/([^<\s]+)<\/command-name>/)?.[1] ?? null;
}

function text(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part) => (typeof part === "string" ? part : part?.text ?? "")).join("");
}

// "- name: description" per line; plugin skills carry "plugin:name", so split at the first ": ".
function listedSkills(content) {
  return String(content ?? "")
    .split("\n")
    .map((line) => line.match(/^- (.+?): /)?.[1])
    .filter(Boolean);
}
