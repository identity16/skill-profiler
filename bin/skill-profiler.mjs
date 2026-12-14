#!/usr/bin/env node
import { homedir } from "node:os";
import { parseArgs } from "node:util";
import * as claude from "../src/sources/claude.mjs";
import * as codex from "../src/sources/codex.mjs";
import * as agy from "../src/sources/agy.mjs";
import { collect } from "../src/stats.mjs";
import { json, table } from "../src/report.mjs";

const SOURCES = { claude, codex, agy };

const usage = `Usage: skill-profiler [--since 30d] [--agent ${Object.keys(SOURCES).join(",")}] [--json]

Counts which agent skills were used, who called each (you or the model),
and which installed skills were never used, from the agents' own records.

  --since   only uses on or after this: 30d, 12w, or a date (2026-01-31)
  --agent   comma-separated agents to read (default: all)
  --json    machine-readable output`;

let options;
try {
  ({ values: options } = parseArgs({
    options: {
      since: { type: "string" },
      agent: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  }));
} catch (error) {
  fail(error.message);
}
if (options.help) {
  console.log(usage);
  process.exit(0);
}

const agents = options.agent ? options.agent.split(",").map((a) => a.trim()) : Object.keys(SOURCES);
for (const agent of agents) if (!SOURCES[agent]) fail(`unknown agent "${agent}"`);
const since = options.since ? parseSince(options.since) : "";

const home = process.env.SKILL_PROFILER_HOME || homedir();
const results = [];
for (const agent of agents) results.push(await SOURCES[agent].read({ home, since, progress: progressLine(agent) }));
if (process.stderr.isTTY) process.stderr.write("\r\x1b[K");
const stats = collect(results);
console.log(options.json ? json(stats, { agents, since }) : table(stats, { agents }));

// Reading takes seconds on a large history; on a terminal, one line shows it is moving.
function progressLine(agent) {
  if (!process.stderr.isTTY) return undefined;
  return (done, total) => process.stderr.write(`\r\x1b[Kreading ${agent} history… ${done}/${total} files`);
}

function parseSince(value) {
  const relative = value.match(/^(\d+)([dw])$/);
  if (relative) {
    const days = Number(relative[1]) * (relative[2] === "w" ? 7 : 1);
    return new Date(Date.now() - days * 86_400_000).toISOString();
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) fail(`--since: expected 30d, 12w, or a date, got "${value}"`);
  return date.toISOString();
}

function fail(message) {
  console.error(`skill-profiler: ${message}\n\n${usage}`);
  process.exit(2);
}
