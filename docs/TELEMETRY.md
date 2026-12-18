# Telemetry

skill-profiler can send anonymous usage stats so I can tell how many people
actually use it, which agents they read, and which flags matter. It is
**off by default** and nothing is sent unless you opt in.

## Opting in and out

- On the first interactive run, skill-profiler asks once, on stderr.
  Pressing Enter accepts; answering `n` declines. The question never appears in `--json`,
  `--never-used`, piped, or CI runs.
- `--telemetry` opts in, `--no-telemetry` opts out, anytime.
- `DO_NOT_TRACK=1`, `CI`, and `SKILL_PROFILER_TELEMETRY=0` always win
  over a stored yes. `SKILL_PROFILER_TELEMETRY=1` opts in without asking.
- Your choice is stored in `~/.config/skill-profiler/config.json`.
  Opting out deletes the install id from that file.

## What is sent

One event per run, after the report prints. Counts are bucketed into
ranges, never exact numbers.

| Field | Example | Notes |
| --- | --- | --- |
| `event` | `"run"` | |
| `version` | `"0.4.1"` | skill-profiler version |
| `os` | `"darwin"` | `darwin`, `linux`, or `win32` |
| `node_major` | `22` | |
| `agents` | `["claude", "codex"]` | agents read in this run |
| `flags` | `["--sort"]` | flag names only, never their values |
| `sessions_bucket` | `"200-999"` | one of `0`, `1-9`, `10-49`, `50-199`, `200-999`, `1000+` |
| `skills_used_bucket` | `"50-199"` | same ranges |
| `never_used_bucket` | `"10-49"` | same ranges |
| `install_id` | `"3f6b2a90-…"` | random UUID generated when you opt in |

The collector also records the UTC day the event arrived and the country
Cloudflare reports for the request. Your IP address is not stored.

## What is never sent

- Skill names — they can contain internal project names
- File paths, usernames, or hostnames
- Session content, prompts, or anything an agent wrote
- Flag values, such as the date in `--since`

## How it is sent

A single HTTPS POST to a Cloudflare Worker that validates every field
against the allowlist above and inserts the event into a D1 (SQLite)
database. Sending is fire-and-forget with a 1.5-second timeout: if it
fails, the report is unaffected and nothing is retried or queued.

The client code is [`src/telemetry.mjs`](../src/telemetry.mjs); the event
shape is covered by [`test/telemetry.test.mjs`](../test/telemetry.test.mjs),
including a test that no skill name can appear in an event.
