# skillstats

English | [한국어](./README.ko.md)

> Which agent skills do you actually use, and did you call them or did the model?

You install skills by the dozen. Some you call every day, some the model picks up on its own, and some never run at all. skillstats reads the session records Claude Code, Codex, and Antigravity CLI already keep on disk, and shows each skill's use: per agent, split by who called it.

<p align="center"><img src="docs/screenshot.svg" alt="skillstats output: a table of skills with 'you' and 'model' call counts per agent, the last use, the skills never used, and the sources read" width="640"></p>

## Highlights

- **Who called it.** Every use is either *you* (`/review-pr`, `$review-pr`) or *the model* (it loaded the skill on its own). A skill only you ever call has a description that isn't triggering it; a skill the model calls often is one you could stop typing.
- **What never runs.** Installed skills with no recorded use are listed, so you know what to remove.
- **Works on the past.** It reads history the agents already wrote, so the first run covers every session still on disk. No daemon, no hook, nothing to set up in advance.
- **One table across agents.** Claude Code, Codex, and Antigravity CLI side by side, under the same rules.
- **Read-only and local.** It opens the agents' files read-only and sends nothing anywhere. No runtime dependencies.

## Quick start

Requires Node.js 22.13 or later.

```sh
npx github:identity16/skillstats
```

```sh
npx github:identity16/skillstats --since 30d          # only the last 30 days (also 12w, or 2026-01-31)
npx github:identity16/skillstats --agent claude,codex # only these agents
npx github:identity16/skillstats --json               # the same content, for other tools
```

## Core concepts

A skill passes through four stages. skillstats counts the third.

```
installed ──▶ listed ──▶ loaded ──▶ followed
 on disk      offered     its body    the agent acts on it
              by name     entered     (steps, scripts, files)
                          the turn
```

- **Installed** — the skill's folder sits where an agent looks.
- **Listed** — the agent shows the model the skill's name and description. That is all the model sees until the skill loads.
- **Loaded** — the full instructions enter the conversation, because you named the skill or the model chose it from the list. **This is a "use" in skillstats.**
- **Followed** — the agent acts on the instructions: runs its steps, its scripts, reads its other files. Not counted: records show it unevenly, and a skill without scripts leaves no trace of it.

Listed but never loaded: the skill isn't needed, or its description never fires. Loaded only by you: the description doesn't fire on its own. Whether a loaded skill *helped* is beyond what any record shows.

## How it works

<p align="center"><img src="docs/how-it-works.svg" alt="Session records from three agents feed one rule per turn, 'who called it: you or the model', which produces one table" width="820"></p>

- **You** — the agent recorded that you named the skill: Claude Code's slash command, Codex's `$name` mention, Antigravity's skill request.
- **The model** — the agent loaded the skill without being asked: Claude Code's `Skill` tool call, or a read of the skill's `SKILL.md` in Codex and Antigravity.
- **One use per turn.** The same skill twice in one turn counts once, and a call by you absorbs the model's load that follows it.
- **Unknown is not zero.** A source that is missing or in a format skillstats doesn't recognize is reported as such on the `sources` line, never as zero uses.
- **Installed skills** come from the skill list each session recorded, so a skill counts as installed exactly when an agent offered it.

The full design, including the alternatives that were rejected, is in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Support

| Agent | Called by you (`/name`, `$name`) | Called by the model (loaded on its own) | Installed skills | Reads from |
|---|---|---|---|---|
| Claude Code | ✅ slash command followed by the skill's injected body | ✅ `Skill` tool call that launched | ✅ the skill list each session records | `~/.claude/projects/` |
| Codex | ✅ the `<skill>` block Codex injects | ⚠️ read of a listed `SKILL.md` | ✅ the "Available skills" list each session records | `~/.codex/sessions/`, `~/.codex/archived_sessions/` |
| Antigravity CLI | ✅ the `<SKILL>` note the CLI injects | ⚠️ read of a `SKILL.md` in `skills/<name>/` | ⚠️ skill directories on disk now | `~/.gemini/antigravity-cli/conversations/` |

✅ the agent's own record · ⚠️ not fully supported — see the note below

- **Codex, called by the model** — Codex decides this itself but writes its decision only to OpenTelemetry, never to disk. skillstats counts commands that read a listed `SKILL.md` (`cat`, `head`, `sed`, …). Checked against Codex's own detector over real sessions, it counted every skill read Codex counted, plus reads Codex's parser misses (commands joined by `;`, several files in one `cat`, `~` paths). Codex also counts running a script from a skill's `scripts/` directory; skillstats doesn't, because that is following a skill, not loading it. See [ARCHITECTURE.md](./ARCHITECTURE.md#codex).
- **Antigravity CLI, called by the model** — the CLI records no such decision at all. skillstats counts reads of a `SKILL.md` inside `skills/<name>/`.
- **Antigravity CLI, installed skills** — the CLI records no list of available skills. skillstats scans the skill directories on disk now, so skills removed since, and workspace skills, are missing.

Not supported: other agents, and Antigravity's IDE app (it stores conversations elsewhere).

## Output

```
                 claude        codex         agy
called by  →     you  model    you  model    you  model   last used
review-pr         12      3      0      4      1      0   2026-02-09
…
you: /name or $name · model: loaded on its own

never used: changelog, migrate-db, release-notes
sources: claude 1 session · codex 1 session · agy 1 session
```

- Rows are sorted by total uses. `last used` is the latest use across the agents shown.
- `never used` lists installed skills with no use in the period.
- `sources` says how many sessions had activity in the period, per agent, or why an agent could not be read (`not found`, `format not recognized`).

`--json` carries the same content; the caller is `user` or `model`:

```json
{
  "since": null,
  "agents": ["claude", "codex", "agy"],
  "skills": [
    { "name": "review-pr", "uses": { "claude": { "user": 12, "model": 3 }, "codex": { "user": 0, "model": 4 }, "agy": { "user": 1, "model": 0 } }, "lastUsed": "2026-02-09T10:00:00Z" }
  ],
  "neverUsed": ["changelog", "migrate-db", "release-notes"],
  "sources": [{ "agent": "claude", "state": "ok", "sessions": 1 }]
}
```

## When not to use it

- **To judge whether a skill helps.** skillstats counts use, not quality. A skill that runs often can still make results worse.
- **For history the agent already deleted.** It reads only what is on disk. Agents that prune old sessions take their history with them.
- **For other agents.** Only the three above are read. A new record format shows up as `format not recognized`, not as wrong numbers.

## License

MIT — see [LICENSE](./LICENSE).
