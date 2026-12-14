# skillstats

[English](./README.md) | 한국어

에이전트 스킬을 실제로 얼마나 쓰는지 측정합니다 — 스킬마다 누가 불렀는지(나인지 모델인지), 어느 에이전트에서, 언제. Claude Code, Codex, Antigravity CLI가 이미 디스크에 남기는 기록만 읽으며, 에이전트에 설치할 것은 없습니다.

작업 중입니다 — 아래 표는 계획이며 아직 구현 전입니다.

## 지원 범위

| 에이전트 | 내가 부름 (`/name`, `$name`) | 모델이 부름 (스스로 로드) | 설치된 스킬 | 읽는 곳 |
|---|---|---|---|---|
| Claude Code | ✅ slash command 뒤에 주입된 스킬 본문 | ✅ 실행에 성공한 `Skill` 도구 호출 | ✅ 세션마다 기록되는 스킬 목록 | `~/.claude/projects/` |
| Codex | ✅ Codex가 주입한 `<skill>` 블록 | ≈ 설치된 `SKILL.md`를 읽은 명령. Codex 자체 판정기와의 일치도를 실측 | ✅ 세션마다 기록되는 "Available skills" 목록 | `~/.codex/sessions/`, `~/.codex/archived_sessions/` |
| Antigravity CLI | ✅ CLI가 주입한 `<SKILL>` 안내 | ≈ 설치된 `SKILL.md`에 대한 `read_file` (CLI 자체 판정이 없음) | ? 기록된 목록을 아직 못 찾음. 스킬 디렉터리 스캔으로 대체 | `~/.gemini/antigravity-cli/conversations/` |

✅ 에이전트 자신의 기록 · ≈ 명시한 대체 규칙 · ? 미확인

지원하지 않음: 그 밖의 에이전트, Antigravity IDE 앱(대화를 다른 곳에 저장). 읽지 못한 소스는 0이 아니라 「알 수 없음」으로 표시합니다.
