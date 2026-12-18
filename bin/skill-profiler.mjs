#!/usr/bin/env node
import { homedir } from "node:os";
import { parseArgs } from "node:util";
import * as claude from "../src/sources/claude.mjs";
import * as codex from "../src/sources/codex.mjs";
import * as agy from "../src/sources/agy.mjs";
import { collect } from "../src/stats.mjs";
import { json, neverUsedList, sortSkills, table } from "../src/report.mjs";
import { askOnce, buildEvent, readConfig, send, setChoice, telemetryState } from "../src/telemetry.mjs";
import pkg from "../package.json" with { type: "json" };

const SOURCES = { claude, codex, agy };

const usage = `Usage: skill-profiler [--since 30d] [--agent ${Object.keys(SOURCES).join(",")}] [--sort total] [--all | --never-used | --json]

Counts which agent skills were used, who called each (you or the model),
and which installed skills were never used, from the agents' own records.

  --since       only uses on or after this: 30d, 12w, or a date (2026-01-31)
  --agent       comma-separated agents to read (default: all)
  --sort        order skills by total, you, model, last-used, or name;
                add :asc or :desc to flip (default: total, highest first)
  --all         every used skill, with each agent's counts
  --never-used  only the installed skills never used, one per line
  --json        machine-readable output
  --telemetry   opt in to anonymous usage stats (bucketed counts only)
  --no-telemetry  opt out; also DO_NOT_TRACK=1

Colors show on a terminal; NO_COLOR=1 turns them off, FORCE_COLOR=1 keeps them in a pipe.`;

let options;
try {
  ({ values: options } = parseArgs({
    options: {
      since: { type: "string" },
      agent: { type: "string" },
      sort: { type: "string" },
      json: { type: "boolean" },
      all: { type: "boolean" },
      "never-used": { type: "boolean" },
      telemetry: { type: "boolean" },
      "no-telemetry": { type: "boolean" },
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
try {
  sortSkills([], options.sort); // checked before reading, so a typo fails fast
} catch (error) {
  fail(`--sort: ${error.message}`);
}

const home = process.env.SKILL_PROFILER_HOME || homedir();
const results = [];
for (const agent of agents) results.push(await SOURCES[agent].read({ home, since, progress: progressLine(agent) }));
if (process.stderr.isTTY) process.stderr.write("\r\x1b[K");
const stats = collect(results);
stats.skills = sortSkills(stats.skills, options.sort);
if (options.json) console.log(json(stats, { agents, since }));
else if (options["never-used"]) console.log(neverUsedList(stats));
else console.log(table(stats, { agents, period: period(options.since), all: options.all, color: useColor() }));

await telemetry(stats);

// The usual switches: NO_COLOR turns color off, FORCE_COLOR turns it on for a pipe.
function useColor() {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return process.env.FORCE_COLOR !== "0";
  return Boolean(process.stdout.isTTY && process.stdout.hasColors());
}

// Reading takes seconds on a large history; on a terminal, one line shows it is moving.
function progressLine(agent) {
  if (!process.stderr.isTTY) return undefined;
  return (done, total) => process.stderr.write(`\r\x1b[Kreading ${agent} history… ${done}/${total} files`);
}

function period(value) {
  if (!value) return "all history";
  const relative = value.match(/^(\d+)([dw])$/);
  if (!relative) return `since ${value}`;
  const unit = relative[2] === "w" ? "week" : "day";
  return `last ${relative[1]} ${unit}${relative[1] === "1" ? "" : "s"}`;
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

// Opt-in only: ask once on an interactive table run, then send bucketed
// counts. Machine-readable output is never interrupted by a prompt.
async function telemetry(stats) {
  if (options.telemetry) setChoice(home, true);
  if (options["no-telemetry"]) setChoice(home, false);
  let state = telemetryState(home);
  if (state === "off") return;
  if (state === "ask") {
    if (options.json || options["never-used"] || !process.stdin.isTTY || !process.stderr.isTTY) return;
    const config = await askOnce(home);
    if (!config.telemetry) return;
    state = "on";
  }
  let config = readConfig(home);
  if (!config?.install_id) config = setChoice(home, true);
  const flags = ["since", "agent", "sort", "all", "never-used", "json"]
    .filter((name) => options[name] !== undefined && options[name] !== false)
    .map((name) => `--${name}`);
  await send(buildEvent(stats, { agents, flags, version: pkg.version, installId: config.install_id }));
}
