# skill-profiler

[![npm downloads](https://img.shields.io/npm/dt/skill-profiler)](https://www.npmjs.com/package/skill-profiler)

[English](./README.md) | 한국어

> 내가 실제로 쓰는 에이전트 스킬은 무엇이고, 그걸 부른 건 나였나 모델이었나?

스킬은 수십 개씩 설치됩니다. 매일 직접 부르는 것도, 모델이 알아서 불러오는 것도, 한 번도 실행되지 않는 것도 있습니다. skill-profiler는 Claude Code, Codex, Antigravity CLI가 이미 디스크에 남기는 세션 기록을 읽어, 스킬마다 사용 내역을 에이전트별·호출 주체별로 보여 줍니다.

<p align="center"><img src="docs/screenshot.svg" alt="npx skill-profiler 출력: 요약 한 줄, 스킬마다 합계와 'you'·'model' 호출 수, 사용한 에이전트, 마지막 사용일, 플러그인별 미사용 스킬 수, 읽은 소스" width="600"></p>

## 특징

- **누가 불렀는지.** 모든 사용은 *나*(`/review-pr`, `$review-pr`) 아니면 *모델*(스스로 스킬을 로드)입니다. 나만 부르는 스킬은 description이 모델을 움직이지 못하고 있다는 뜻이고, 모델이 자주 부르는 스킬은 더 이상 직접 입력하지 않아도 되는 스킬입니다.
- **한 번도 안 쓴 것.** 사용 기록이 없는 설치된 스킬을 플러그인별로 세고 `--never-used`로 목록을 보여 주므로, 무엇을 지울지 알 수 있습니다.
- **지난 기록에도 동작.** 에이전트가 이미 남긴 기록을 읽으므로, 처음 실행해도 디스크에 남은 모든 세션이 집계됩니다. 데몬도, 훅도, 미리 해 둘 설정도 없습니다.
- **에이전트를 한 표로.** Claude Code, Codex, Antigravity CLI를 같은 규칙으로 나란히 셉니다.
- **읽기 전용, 로컬 전용.** 에이전트 파일을 읽기 전용으로 열고, 익명 사용 통계에 동의한 경우를 빼면 어디에도 보내지 않습니다([텔레메트리](#텔레메트리) 참고). 런타임 의존성이 없습니다.

## 빠르게 시작하기

Node.js 22.13 이상이 필요합니다.

```sh
npx skill-profiler
```

```sh
npx skill-profiler --since 30d          # 최근 30일만 (12w, 2026-01-31도 가능)
npx skill-profiler --agent claude,codex # 이 에이전트만
npx skill-profiler --sort last-used:asc # 마지막 사용이 오래된 순 (total, you, model, last-used, name)
npx skill-profiler --all                # 사용한 스킬 전부, 에이전트별 횟수와 함께
npx skill-profiler --never-used         # 한 번도 안 쓴 스킬만, 한 줄에 하나씩
npx skill-profiler --json               # 같은 내용을 다른 도구용으로
```

## 핵심 개념

스킬은 네 단계를 거칩니다. skill-profiler가 세는 것은 세 번째입니다.

```
installed ──▶ listed ──▶ loaded ──▶ followed
 on disk      offered     its body    the agent acts on it
              by name     entered     (steps, scripts, files)
                          the turn
```

- **설치됨(installed)** — 에이전트가 스킬을 찾는 곳에 스킬 폴더가 있습니다.
- **목록에 오름(listed)** — 에이전트가 모델에게 스킬 이름과 description을 보여 줍니다. 스킬이 로드되기 전까지 모델이 보는 건 이것뿐입니다.
- **로드됨(loaded)** — 내가 스킬 이름을 불렀거나 모델이 목록에서 골라서, 전체 지시문이 대화에 들어옵니다. **skill-profiler에서 「사용」은 이것입니다.**
- **따름(followed)** — 에이전트가 지시대로 움직입니다: 절차를 밟고, 스크립트를 돌리고, 스킬의 다른 파일을 읽습니다. 세지 않습니다: 기록에 고르게 남지 않고, 스크립트 없는 스킬은 흔적이 없습니다.

목록에만 오르고 로드된 적 없으면 필요 없는 스킬이거나 description이 발동하지 않는 것입니다. 나만 로드했다면 description이 스스로는 발동하지 않는 것입니다. 로드된 스킬이 *도움이 됐는지*는 어떤 기록으로도 알 수 없습니다.

## 동작 방식

<p align="center"><img src="docs/how-it-works.svg" alt="세 에이전트의 세션 기록이 턴마다 '누가 불렀나: 나 또는 모델' 규칙 하나를 거쳐 표 하나가 된다" width="820"></p>

- **나** — 내가 스킬 이름을 불렀다는 에이전트의 기록: Claude Code의 slash command, Codex의 `$name` 언급, Antigravity의 스킬 요청.
- **모델** — 요청 없이 에이전트가 스킬을 로드한 기록: Claude Code의 `Skill` 도구 호출, Codex·Antigravity에서 스킬의 `SKILL.md`를 읽은 것.
- **턴당 한 번.** 한 턴에서 같은 스킬은 한 번만 세고, 내가 부른 뒤 이어지는 모델의 로드는 내 호출에 흡수됩니다.
- **알 수 없음은 0이 아닙니다.** 소스가 없거나 skill-profiler가 모르는 형식이면 `sources` 줄에 그 사실을 적고, 사용 0회로 세지 않습니다.
- **설치된 스킬**은 세션마다 기록된 스킬 목록에서 가져오므로, 에이전트가 제공했던 스킬이 곧 설치된 스킬입니다.

기각한 대안을 포함한 전체 설계는 [ARCHITECTURE.md](./ARCHITECTURE.md)에 있습니다.

## 지원 범위

| 에이전트 | 내가 부름 (`/name`, `$name`) | 모델이 부름 (스스로 로드) | 설치된 스킬 | 읽는 곳 |
|---|---|---|---|---|
| Claude Code | ✅ slash command 뒤에 주입된 스킬 본문 | ✅ 실행에 성공한 `Skill` 도구 호출 | ✅ 세션마다 기록되는 스킬 목록 | `~/.claude/projects/` |
| Codex | ✅ Codex가 주입한 `<skill>` 블록 | ⚠️ 목록에 있는 `SKILL.md`를 읽은 명령 | ✅ 세션마다 기록되는 "Available skills" 목록 | `~/.codex/sessions/`, `~/.codex/archived_sessions/` |
| Antigravity CLI | ✅ CLI가 주입한 `<SKILL>` 안내 | ⚠️ `skills/<name>/` 안의 `SKILL.md`를 읽음 | ⚠️ 지금 디스크의 스킬 디렉터리 | `~/.gemini/antigravity-cli/conversations/` |

✅ 에이전트 자신의 기록 · ⚠️ 완전히 지원하지 못함 — 아래 설명 참고

- **Codex, 모델이 부름** — Codex는 이 판정을 직접 하지만 OpenTelemetry로만 내보내고 디스크에는 남기지 않습니다. skill-profiler는 목록에 있는 `SKILL.md`를 읽은 명령(`cat`, `head`, `sed`, …)을 셉니다. 실제 세션에서 Codex 자체 판정기와 대조한 결과, Codex가 센 스킬 읽기는 모두 셌고, Codex의 파서가 놓치는 읽기(`;`로 이은 명령, `cat` 하나에 여러 파일, `~` 경로)도 셉니다. 같은 저장소의 다른 체크아웃(git worktree 등)에 있는 프로젝트 스킬 사본을 읽은 것도 셉니다. Codex는 스킬의 `scripts/` 디렉터리에 있는 스크립트 실행도 세지만, skill-profiler는 세지 않습니다. 그건 스킬을 로드한 게 아니라 따른 것이기 때문입니다. [ARCHITECTURE.md](./ARCHITECTURE.md#codex) 참고.
- **Antigravity CLI, 모델이 부름** — CLI가 이 판정을 아예 기록하지 않습니다. skill-profiler는 `skills/<name>/` 안의 `SKILL.md`를 읽은 것을 셉니다.
- **Antigravity CLI, 설치된 스킬** — CLI가 쓸 수 있는 스킬 목록을 기록하지 않습니다. skill-profiler는 지금 디스크의 스킬 디렉터리를 스캔하므로, 그 사이 지운 스킬과 워크스페이스 스킬은 빠집니다.

지원하지 않음: 그 밖의 에이전트, Antigravity IDE 앱(대화를 다른 곳에 저장).

## 출력

```
all history · 3 sessions · 5 skills used · 7 never used

               total    you  model   agents             last used
review-pr         20     13      7   claude,codex,agy   2026-02-09
…
you: /name or $name · model: loaded on its own

never used: 7 skills (db 3 · docs 2 · standalone 2)
            --never-used to list them
sources: claude 1 session · codex 1 session · agy 1 session
```

- 첫 줄은 기간 요약입니다. 행은 전체 사용 횟수 순이고, 가장 많이 쓴 15개만 보여 줍니다. `--all`은 전부를 에이전트별 `you`·`model`과 함께 보여 줍니다.
- `agents`는 그 스킬을 쓴 에이전트입니다. `last used`는 그중 가장 최근 사용일입니다.
- `never used`는 기간 안에 사용 기록이 없는 설치된 스킬을 플러그인별(이름의 `:` 앞부분)로 셉니다. 목록은 `--never-used`로 봅니다.
- 읽는 동안 터미널에 진행 표시 줄이 나오며, 출력에는 포함되지 않습니다.
- 터미널에서는 색이 들어갑니다. `NO_COLOR=1`이면 색을 끄고, `FORCE_COLOR=1`이면 파이프로 보내도 색을 유지합니다.
- `sources`는 에이전트별로 기간 안에 활동이 있었던 세션 수, 또는 읽지 못한 이유(`not found`, `format not recognized`)입니다.

`--json`은 같은 내용을 담으며, 호출 주체는 `user` 또는 `model`입니다:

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

## 이럴 땐 맞지 않습니다

- **스킬이 도움이 되는지 판단할 때.** skill-profiler는 사용을 셀 뿐 품질을 재지 않습니다. 자주 실행되는 스킬이 결과를 나쁘게 만들 수도 있습니다.
- **에이전트가 이미 지운 기록.** 디스크에 있는 것만 읽습니다. 오래된 세션을 정리하는 에이전트라면 그 기록도 함께 사라집니다.
- **그 밖의 에이전트.** 위 세 가지만 읽습니다. 새 기록 형식은 틀린 숫자가 아니라 `format not recognized`로 나타납니다.

## 텔레메트리

기본값은 꺼짐입니다. 처음 대화형으로 실행할 때 익명 사용 통계를 보낼지 한 번만 묻고, `--telemetry`와 `--no-telemetry`로 언제든 바꿀 수 있으며, `DO_NOT_TRACK=1`이 항상 우선합니다. CI와 비대화형 실행에서는 묻지도, 보내지도 않습니다.

이벤트는 구간으로 뭉갠 숫자뿐입니다. 버전, OS, Node 메이저 버전, 사용한 에이전트와 플래그, 세션·스킬 수의 구간(`10-49`, `200-999` 등)과 동의 시 생성되는 랜덤 설치 ID만 보냅니다. 스킬 이름, 경로, 사용자명은 절대 보내지 않습니다. 선택은 `~/.config/skill-profiler/config.json`에 저장되고, 거부하면 설치 ID도 지워집니다.

## 라이선스

MIT — [LICENSE](./LICENSE) 참고.
