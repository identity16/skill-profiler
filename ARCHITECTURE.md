# Architecture

skill-profiler answers one question: **which agent skills are actually used?** For each skill it reports who invoked it (the user or the model), in which agent, and when — and which installed skills have no recorded use at all. That answer is what lets someone decide which skills to keep, rewrite, or retire.

All parts below are decided. A part that rests on a substitute rule rather than an agent's own record is marked ⚠️ here and in the README's support table.

## Principles

1. **Count only what a record backs.** A use counts when an agent's own on-disk record shows it. Where an agent records no judgment of its own, the substitute rule is written here and its agreement with the agent is measured.
2. **Post hoc, nothing running.** Everything is read after the fact from files the agents already write. Nothing has to be running, or installed into an agent, before a skill is used.
3. **Unknown is not zero.** A source that cannot be read, or whose format is not recognized, is reported as unknown — never folded into "no use".
4. **Read-only.** The CLI writes nothing anywhere and keeps no state, with one opt-in exception: anonymous telemetry (`src/telemetry.mjs`). It is off by default, asked once on an interactive run, and sends bucketed counts only — never skill names or paths. The stored choice and random install id live in `~/.config/skill-profiler/config.json`.

## Core concepts (decided)

A skill passes through four stages. skill-profiler counts the third.

```
installed ──▶ listed ──▶ loaded ──▶ followed
 on disk      offered     its body    the agent acts on it
              by name     entered     (steps, scripts, files)
                          the turn
```

- **Installed** — the skill's folder sits where an agent looks for skills.
- **Listed** — the agent puts the skill's name and description into a session. This is all the model sees until the skill loads, and it is what skill-profiler treats as installed: a skill an agent offered.
- **Loaded** — the skill's full instructions enter a turn, because the user named it or the model chose it from the listing. This is the event skill-profiler counts; in its output, a *use* is a load.
- **Followed** — the agent acts on the instructions: follows the steps, runs a bundled script, reads the skill's other files. Not counted. Records show it unevenly — a skill without scripts leaves no trace of being followed — and a script run in a later turn belongs to an earlier load.

What the stages tell apart: listed but never loaded means the skill is not needed or its description never fires; loaded only by the user means the description does not fire on its own. Whether a loaded skill helped is outside what records can show.

## Definitions (decided)

- **Use** — one load: one skill loaded into one agent turn.
- **Caller** — `user` when the user invoked the skill by name (a slash command or a skill mention the agent expanded); `model` when the model loaded it on its own.
- **Turn** — one user message and everything the agent does in response. Uses are deduplicated per (agent, session, turn, skill): loading the same skill twice in a turn is one use, and a read that follows a user invocation in the same turn is not counted again as a model use.

## Data flow

```
sources/claude.mjs ─┐
sources/codex.mjs  ─┼─▶ Record { agent, caller, skill, session, turn, time, agentVersion }
sources/agy.mjs    ─┘        │
                             ▼
installed.mjs ───────▶ dedupe per (agent, session, turn, skill) ─▶ aggregate ─▶ table | --json
(skill name ↔ SKILL.md paths)                                                  + source status
```

Each source module knows one agent's storage and emits common records plus a status (`ok`, `missing`, `unrecognized`, and how many sessions had activity in the period). Nothing downstream knows which agent a record came from beyond its `agent` field.

- **Reading in parallel** — histories run to gigabytes, and parsing JSONL is most of the run time. Claude and Codex files are parsed on worker threads (`parallel.mjs`, up to eight). A Codex rollout is self-contained, so each worker reads a whole rollout. A Claude transcript depends on reading order (only the first copy of a resumed entry counts), so workers only reduce each file to small records and the main thread replays them in order.
- **Progress** — each source reports files read out of files found; the CLI shows it on one stderr line, only when stderr is a terminal.

## Sources

### Claude Code (decided)

- **Where** — `~/.claude/projects/**/*.jsonl`, subagent transcripts included.
- **User** — a `<command-name>/X</command-name>` message followed, in the same turn, by the harness's meta message beginning `Base directory for this skill:`. The second message is what separates a skill from a built-in command such as `/compact`.
- **Model** — a `Skill` tool call whose result begins `Launching skill:` (a failed call is not a use).
- **Not counted** — the model reading a `SKILL.md` file directly. Claude Code does not treat that as invoking a skill.
- **Duplicates** — resumed and forked sessions copy earlier entries into new files; entries are deduplicated by their `uuid`.

### Codex

- **Where** — `~/.codex/sessions/**/*.jsonl` and `~/.codex/archived_sessions/`.
- **User** — a `<skill><name>X</name>…</skill>` block Codex injects into the user message when a skill is mentioned.
- **Model** ⚠️ — Codex does judge implicit use (`detect_implicit_skill_invocation_for_command`), but emits that judgment only as an OpenTelemetry event (`codex.skill_invocation`), never to disk. Post hoc, the substitute rule reads the commands Codex ran — `CommandExecution` items, or `exec_command` calls in older sessions — with their working directory, and counts a read command (`cat`, `head`, `tail`, `sed`, `nl`, `less`, `more`, `bat`) whose file argument resolves to the `SKILL.md` of a skill listed for that session. A git worktree or another clone holds its own copy of a project's skills, and the model may read that copy instead of the listed path: a read of `<dir>/skills/<name>/SKILL.md` also counts when exactly one listed skill's path ends the same way (from `<dir>` on). Two listed skills sharing that ending credit neither.
- **Agreement** — measured against Codex's own function at `rust-v0.173.0`, over 8,411 real commands (harness in `dev/codex-agreement/`). Of 281 commands either side counted, both picked the same skill in 118, only this rule in 162, only Codex in 1, and none disagreed on which skill. Every command only this rule counted is a real read Codex's parser does not follow: commands joined by `;` or a newline (140), one read command naming several files (13), and `~` paths (9). The one command only Codex counted ran a script under a skill's `scripts/` directory: Codex counts following a skill as invoking it, while skill-profiler counts loads only (see Core concepts). So the rule counts every load Codex's detector counts, plus reads the detector misses. The checkout rule above came later and is not part of this measurement; on a real history it added reads of worktree and clone copies only.
- **Re-checking** — the harness pins a Codex release tag; re-run it when Codex changes its detector.

### Antigravity CLI

- **Where** — `~/.gemini/antigravity-cli/conversations/*.db`: SQLite, with each step's payload a protobuf message. The format is undocumented; step types and field positions were found by inspection (14 = user input, 132 = tool call).
- **User** — the harness injects `<SKILL>The user requested you read and use the "X" skill…</SKILL>` into the user step.
- **Model** ⚠️ — Antigravity keeps no judgment of its own. Counted: a `read_file` tool call, or a `run_command` matching the same read rule as Codex, on a file named `SKILL.md` directly inside `skills/<name>/`.
- **Format drift** — if no step matches the expected shape, the source reports `unrecognized`, not zero. Tests pin synthetic payloads.

## Installed skills

Needed twice: to resolve a `SKILL.md` path to a skill name, and to list installed skills with no recorded use. Taken from what each agent recorded as available in each session, so a skill counts as installed exactly when an agent offered it — including skills since removed.

- **Claude Code** — the `skill_listing` attachment (names).
- **Codex** — the "Available skills" section, with each `SKILL.md` location; `rN` aliases resolve through the "Skill roots" list in the same section.
- **Antigravity CLI** ⚠️ — no recorded list has been found. Falls back to the skill directories on disk now (`~/.gemini/config/skills`, `~/.gemini/skills`), so skills removed since are missing and workspace skills are not seen.

## CLI

```
npx skill-profiler [--since 30d] [--agent claude,codex,agy] [--sort total] [--all | --never-used | --json]

last 30 days · 303 sessions · 60 skills used · 190 never used

               total    you  model   agents             last used
maintain-loop      8      0      8   claude             2026-11-30
…
… 45 more · --all to list them
you: /name or $name · model: loaded on its own

never used: 190 skills (standalone 112 · figma 19 · anthropic-skills 18 · …)
            --never-used to list them
sources: claude 253 sessions · codex 46 sessions · agy 4 sessions
```

- Default: every agent, all available history, every installed skill. The report fits one screen: a summary line, the 15 most used skills, and counts for the rest.
- Columns answer "called by": `you` and `model` summed across agents, the agents the skill was used in, then the last use. A one-line legend follows the table.
- `--all`: every used skill, with `you` and `model` per agent.
- `--sort column[:asc|desc]`: orders used skills by `total`, `you`, `model`, `last-used`, or `name`, in the table (before the top 15 are cut) and in `--json`. Names default to A→Z, the rest to highest first; ties fall back to the name. The never-used list stays alphabetical.
- `never used`: installed skills with no record, counted per plugin (the part before `:`). `--never-used` prints just their names, one per line.
- `sources`: sessions with activity in the period, per agent, and whether each format was recognized. Empty sessions are not counted.
- `--json`: the same content for other tools; the caller field is `user` or `model`.
- Color: on a terminal only, off with `NO_COLOR`, forced with `FORCE_COLOR`; `--json` and `--never-used` stay plain. Columns are padded before they are painted, so stripping the escape codes gives exactly the plain report. The README screenshot is rendered from the CLI's own escape codes (`dev/demo/render-svg.mjs`), so the image cannot show colors the terminal does not.

## Rejected alternatives

- **OpenTelemetry collector.** Gives Codex's own implicit judgment directly, but only while a collector is already running; anything emitted while it is down is lost, and history before setup is empty.
- **Counting any mention or read of a `SKILL.md` path.** Counts editing a skill and listing skills as using it.
- **Porting Codex's shell parser.** Exact agreement — including the misses above — but thousands of lines built on a bash grammar, and it must be re-ported on every Codex change.
- **Shipping Codex's detector as a native or WebAssembly binary.** Exact agreement, but adds a build toolchain and a binary per release.
- **Instructions inside each skill to log its own use.** Depends on the model following them; a miss is invisible.
- **Measuring skill quality (with/without A/B runs).** A different question from usage; out of scope.
- **Counting each skill's description size as an exposure cost.** Measured across a real set of skills it was small and uniform, so it did not change any decision.
