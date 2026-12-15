// Claude Code: one JSONL transcript per session under ~/.claude/projects, subagents included.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { jsonLines, walk } from "../files.mjs";
import { mapFiles } from "../parallel.mjs";

const SKILL_BODY = "Base directory for this skill:";
const LAUNCHED = "Launching skill:";

export const agent = "claude";

export async function read({ home, since, progress = () => {} }) {
  const root = join(home, ".claude", "projects");
  if (!existsSync(root)) return { agent, status: { state: "missing", sessions: 0 }, uses: [], available: new Set() };

  const list = [...walk(root, (name) => name.endsWith(".jsonl"))];
  progress(0, list.length);
  const transcripts = await mapFiles(list, import.meta.url, "summarize", { onDone: (done) => progress(done, list.length) });
  return replay(transcripts, since);
}

// What one transcript says that counting needs, in order: one small record per entry.
// Reading and parsing is the slow part; this keeps it apart from the order-dependent replay.
export function summarize(file) {
  const records = [];
  for (const entry of jsonLines(file)) {
    if (typeof entry.uuid !== "string" || typeof entry.type !== "string") continue;
    const record = { uuid: entry.uuid, session: entry.sessionId, time: entry.timestamp ?? "" };
    const content = entry.message?.content;
    if (entry.type === "attachment" && entry.attachment?.type === "skill_listing") {
      record.listing = listedSkills(entry.attachment.content);
    } else if (startsTurn(entry)) {
      record.startsTurn = true;
      record.command = commandName(entry);
    } else if (entry.type === "user" && entry.isMeta && text(content).startsWith(SKILL_BODY)) {
      record.skillBody = true;
    } else if (entry.type === "assistant") {
      record.skillCalls = (Array.isArray(content) ? content : [])
        .filter((part) => part?.type === "tool_use" && part.name === "Skill" && part.input?.skill)
        .map((part) => [part.id, String(part.input.skill)]);
    } else if (entry.type === "user" && Array.isArray(content)) {
      record.launched = content
        .filter((part) => part?.type === "tool_result" && text(part.content).startsWith(LAUNCHED))
        .map((part) => part.tool_use_id);
    }
    records.push(record);
  }
  return records;
}

// Transcripts in reading order, each a list of summarize() records.
function replay(transcripts, since) {
  const uses = [];
  const available = new Set();
  const sessions = new Set();
  const seen = new Set(); // resumed and forked sessions copy earlier entries into new files
  let recognized = 0;

  for (const records of transcripts) {
    let turn = null;
    let command = null; // a slash command waiting for the skill body that proves it was a skill
    const skillCalls = new Map(); // tool_use id -> skill name

    for (const record of records) {
      recognized++;
      if (seen.has(record.uuid)) {
        if (record.startsTurn) ({ turn, command } = { turn: record.uuid, command: record.command });
        continue;
      }
      seen.add(record.uuid);
      const { time } = record;
      const before = Boolean(since && time && time < since);
      if (record.session && !before) sessions.add(record.session);

      if (record.listing) {
        if (!before) for (const name of record.listing) available.add(name);
        continue;
      }
      if (record.startsTurn) {
        turn = record.uuid;
        command = record.command;
        continue;
      }
      if (before) continue;

      if (record.skillBody) {
        if (command && turn) uses.push({ skill: command, caller: "user", turn, time });
        command = null;
      } else if (record.skillCalls) {
        // A skill's body arrives before the model replies; one arriving later belongs to a Skill call.
        command = null;
        for (const [id, skill] of record.skillCalls) skillCalls.set(id, skill);
      } else if (record.launched && turn) {
        for (const id of record.launched) if (skillCalls.has(id)) uses.push({ skill: skillCalls.get(id), caller: "model", turn, time });
      }
    }
  }

  const state = transcripts.length > 0 && recognized === 0 ? "unrecognized" : "ok";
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

// One line per skill: "- name: description", or "- name" alone when Claude Code cut the
// description to fit its size budget. Plugin skills carry "plugin:name", so split at the first ": ".
// The attachment's `names` field is no substitute: it holds Claude Code's internal names,
// which can differ from the name the model sees and calls.
function listedSkills(content) {
  return String(content ?? "")
    .split("\n")
    .map((line) => line.match(/^- (.+?)(?:: |$)/)?.[1])
    .filter(Boolean);
}
