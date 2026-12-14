# Architecture

skillstats answers one question: **which agent skills are actually used?** For each skill it reports who invoked it (the user or the model), in which agent, and when — and which installed skills have no recorded use at all. That answer is what lets someone decide which skills to keep, rewrite, or retire.

Status markers: **decided** parts are settled; **proposed** parts await a decision and are listed again under [Open decisions](#open-decisions).

## Principles

1. **Count only what a record backs.** A use counts when an agent's own on-disk record shows it. Where an agent records no judgment of its own, the substitute rule is written here and its agreement with the agent is measured.
2. **Post hoc, nothing running.** Everything is read after the fact from files the agents already write. Nothing has to be running, or installed into an agent, before a skill is used.
3. **Unknown is not zero.** A source that cannot be read, or whose format is not recognized, is reported as unknown — never folded into "no use".
4. **Read-only.** The CLI writes nothing anywhere and keeps no state.

## Definitions (decided)

- **Use** — one skill loaded into one agent turn.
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

Each source module knows one agent's storage and emits common records plus a status (`ok`, `missing`, `unrecognized`, and how many sessions were read). Nothing downstream knows which agent a record came from beyond its `agent` field.

## Sources

### Claude Code (decided)

- **Where** — `~/.claude/projects/**/*.jsonl`, subagent transcripts included.
- **User** — a `<command-name>/X</command-name>` message followed, in the same turn, by the harness's meta message beginning `Base directory for this skill:`. The second message is what separates a skill from a built-in command such as `/compact`.
- **Model** — a `Skill` tool call whose result begins `Launching skill:` (a failed call is not a use).
- **Not counted** — the model reading a `SKILL.md` file directly. Claude Code does not treat that as invoking a skill.
- **Duplicates** — resumed and forked sessions copy earlier entries into new files; entries are deduplicated by their `uuid`.

### Codex (user decided, model proposed)

- **Where** — `~/.codex/sessions/**/*.jsonl` and `~/.codex/archived_sessions/`.
- **User** — a `<skill><name>X</name>…</skill>` block Codex injects into the user message when a skill is mentioned.
- **Model** — Codex does judge implicit use (`detect_implicit_skill_invocation_for_command`), but emits that judgment only as an OpenTelemetry event (`codex.skill_invocation`), never to disk. Post hoc, the substitute rule reads `CommandExecution` items (the exact command and working directory Codex ran) and counts a read command whose file argument resolves to an installed skill's `SKILL.md`.
- **Agreement** — Codex's detector depends on its full shell parser, so the rule is not identical. Agreement is measured once against Codex's own function at the matching release tag, over real commands, and the result is recorded here. Codex's detector is not ground truth either: it misses some plain reads (for example `head -3 <path>`).
- **Versions** — sessions record the Codex version. Sessions newer than the last version the rule was checked against are reported as such.

### Antigravity CLI (user decided, model proposed)

- **Where** — `~/.gemini/antigravity-cli/conversations/*.db`: SQLite, with each step's payload a protobuf message. The format is undocumented; step types and field positions were found by inspection (14 = user input, 132 = tool call).
- **User** — the harness injects `<SKILL>The user requested you read and use the "X" skill…</SKILL>` into the user step.
- **Model** — Antigravity keeps no judgment of its own. Counted: a `read_file` tool call whose `Path` is an installed skill's `SKILL.md`, or a `run_command` that matches the same read rule as Codex.
- **Format drift** — if no step matches the expected shape, the source reports `unrecognized`, not zero. Tests pin synthetic payloads.

## Installed skills (proposed)

Needed twice: to resolve a `SKILL.md` path to a skill name, and to list installed skills with no recorded use. Discovered from the agents' skill directories (user-level, plugin caches, and project-level directories seen in session working directories). The exact directory list is still to be confirmed per agent.

## CLI (proposed)

```
npx skillstats [--since 30d] [--agent claude,codex,agy] [--json]
```

- Default: every agent, all available history, every installed skill.
- Table: one row per skill, `user/model` counts per agent, last use.
- `never used` line: installed skills with no record.
- `sources` line: sessions read per agent and whether each format was recognized.
- `--json`: the same content for other tools.

## Rejected alternatives

- **OpenTelemetry collector.** Gives Codex's own implicit judgment directly, but only while a collector is already running; anything emitted while it is down is lost, and history before setup is empty.
- **Counting any mention or read of a `SKILL.md` path.** Counts editing a skill and listing skills as using it.
- **Porting Codex's shell parser.** Exact agreement, but thousands of lines built on a bash grammar, and it must be re-ported on every Codex change.
- **Shipping Codex's detector as a native or WebAssembly binary.** Exact agreement, but adds a build toolchain and a binary per release.
- **Instructions inside each skill to log its own use.** Depends on the model following them; a miss is invisible.
- **Measuring skill quality (with/without A/B runs).** A different question from usage; out of scope.
- **Counting each skill's description size as an exposure cost.** Measured across a real set of skills it was small and uniform, so it did not change any decision.

## Open decisions

1. The CLI shape above.
2. The Codex model rule above, with agreement measured against Codex's detector.
3. The installed-skill directory list per agent.
