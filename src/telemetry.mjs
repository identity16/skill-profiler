// Anonymous, opt-in usage telemetry.
//
// Off by default. On the first interactive run the user is asked once;
// the answer (and a random install id, only if they said yes) is kept in
// ~/.config/skill-profiler/config.json. DO_NOT_TRACK, CI, and
// SKILL_PROFILER_TELEMETRY=0 always win over a stored yes.
//
// An event carries bucketed counts only: no skill names, paths, or
// usernames ever leave the machine. See docs/TELEMETRY.md.

import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const ENDPOINT =
  process.env.SKILL_PROFILER_TELEMETRY_URL ||
  "https://skill-profiler-telemetry.identity16.workers.dev/event";

export function configPath(home) {
  const base = process.env.XDG_CONFIG_HOME && !process.env.SKILL_PROFILER_HOME
    ? process.env.XDG_CONFIG_HOME
    : join(home, ".config");
  return join(base, "skill-profiler", "config.json");
}

export function readConfig(home) {
  try {
    return JSON.parse(readFileSync(configPath(home), "utf8"));
  } catch {
    return null;
  }
}

export function writeConfig(home, config) {
  const path = configPath(home);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, JSON.stringify(config, null, 2) + "\n");
}

// "off" (never send, never ask), "on" (send), or "ask" (first interactive run).
export function telemetryState(home, env = process.env) {
  if (env.DO_NOT_TRACK || env.CI || env.SKILL_PROFILER_TELEMETRY === "0") return "off";
  if (env.SKILL_PROFILER_TELEMETRY === "1") return "on";
  const config = readConfig(home);
  if (config?.telemetry === true) return "on";
  if (config?.telemetry === false) return "off";
  return "ask";
}

export function bucket(n) {
  if (n === 0) return "0";
  if (n < 10) return "1-9";
  if (n < 50) return "10-49";
  if (n < 200) return "50-199";
  if (n < 1000) return "200-999";
  return "1000+";
}

export function buildEvent(stats, { agents, flags, version, installId }) {
  const sessions = stats.sources.reduce((sum, s) => sum + (s.sessions || 0), 0);
  return {
    event: "run",
    version,
    os: process.platform,
    node_major: Number(process.versions.node.split(".")[0]),
    agents,
    flags,
    sessions_bucket: bucket(sessions),
    skills_used_bucket: bucket(stats.skills.length),
    never_used_bucket: bucket(stats.neverUsed.length),
    install_id: installId,
  };
}

export async function send(event, endpoint = ENDPOINT) {
  if (!endpoint) return false;
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false; // telemetry must never break or slow the report
  }
}

// Asks once, on stderr so stdout stays clean. Default is yes; only an explicit no declines.
export async function askOnce(home, input = process.stdin, output = process.stderr) {
  const rl = createInterface({ input, output });
  const answer = await new Promise((resolve) =>
    rl.question(
      "\nSend anonymous usage stats? Bucketed counts only — no skill names, paths, or usernames.\n" +
        "You can change this anytime with --telemetry / --no-telemetry. [Y/n] ",
      resolve
    )
  );
  rl.close();
  const yes = !/^n(o)?$/i.test(answer.trim());
  const config = yes ? { telemetry: true, install_id: randomUUID() } : { telemetry: false };
  writeConfig(home, config);
  return config;
}

export function setChoice(home, yes) {
  const prior = readConfig(home);
  const config = yes
    ? { telemetry: true, install_id: prior?.install_id || randomUUID() }
    : { telemetry: false };
  writeConfig(home, config);
  return config;
}
