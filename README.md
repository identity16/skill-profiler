# skillstats

English | [한국어](./README.ko.md)

Measure which agent skills you actually use — who invoked each one (you or the model), in which agent, and when — from the records Claude Code, Codex, and Antigravity CLI already keep on disk. Read-only; nothing to install into the agents.

Work in progress — the table below is the plan, not yet the implementation.

## Support

| Agent | Called by you (`/name`, `$name`) | Called by the model (loaded on its own) | Installed skills | Reads from |
|---|---|---|---|---|
| Claude Code | ✅ slash command followed by the skill's injected body | ✅ `Skill` tool call that launched | ✅ the skill list each session records | `~/.claude/projects/` |
| Codex | ✅ the `<skill>` block Codex injects | ≈ read of an installed `SKILL.md`; agreement with Codex's own detector measured | ✅ the "Available skills" list each session records | `~/.codex/sessions/`, `~/.codex/archived_sessions/` |
| Antigravity CLI | ✅ the `<SKILL>` note the CLI injects | ≈ `read_file` of an installed `SKILL.md` (the CLI keeps no judgment of its own) | ? no recorded list found yet; falls back to scanning skill directories | `~/.gemini/antigravity-cli/conversations/` |

✅ the agent's own record · ≈ a stated substitute rule · ? unconfirmed

Not supported: other agents, and Antigravity's IDE app (it stores conversations elsewhere). A source that cannot be read is reported as unknown, never as zero.
