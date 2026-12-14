# skillstats

English | [한국어](./README.ko.md)

Measure which agent skills you actually use — who invoked each one (you or the model), in which agent, and when — from the records Claude Code, Codex, and Antigravity CLI already keep on disk. Read-only; nothing to install into the agents.

Work in progress — the table below is the plan, not yet the implementation.

## Support

| Agent | Called by you (`/name`, `$name`) | Called by the model (loaded on its own) | Installed skills | Reads from |
|---|---|---|---|---|
| Claude Code | ✅ slash command followed by the skill's injected body | ✅ `Skill` tool call that launched | ✅ the skill list each session records | `~/.claude/projects/` |
| Codex | ✅ the `<skill>` block Codex injects | ⚠️ read of a listed `SKILL.md` | ✅ the "Available skills" list each session records | `~/.codex/sessions/`, `~/.codex/archived_sessions/` |
| Antigravity CLI | ✅ the `<SKILL>` note the CLI injects | ⚠️ read of a `SKILL.md` in `skills/<name>/` | ⚠️ skill directories on disk now | `~/.gemini/antigravity-cli/conversations/` |

✅ the agent's own record · ⚠️ not fully supported — see the note below

- **Codex, called by the model** — Codex decides this itself but writes its decision only to OpenTelemetry, never to disk. skillstats applies a simpler rule to the commands Codex ran; how often it agrees with Codex's own detector is measured and reported here.
- **Antigravity CLI, called by the model** — the CLI records no such decision at all. skillstats counts reads of a `SKILL.md` inside `skills/<name>/`.
- **Antigravity CLI, installed skills** — the CLI records no list of available skills. skillstats scans the skill directories on disk now, so skills removed since, and workspace skills, are missing.

Not supported: other agents, and Antigravity's IDE app (it stores conversations elsewhere). A source that cannot be read is reported as unknown, never as zero.
