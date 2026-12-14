# identity16/skill-profiler

A CLI that measures which agent skills are actually used — who invoked each one (the user or the model), in which agent, and when — from the records the agents already keep on disk.

## Invariants

1. **Count only what a record backs.** A use is counted only when an agent's own record shows it. Where a harness keeps no judgment of its own, the rule used instead is stated in the README, and its agreement with the harness is measured, not assumed.
2. **Unknown is not zero.** When a source cannot be read or its format is not recognized, say so instead of reporting no use.
3. **Read-only, zero traces.** The CLI never writes into agent data or the projects it looks at, and keeps no state of its own.
4. **Agent-neutral.** Each agent is one source module behind a common record shape; no agent's private mechanism leaks into the others.
5. **Nothing specific to the author's situation.** This repo is public, so everything in it — code, docs, tests, fixtures, commit messages, PR descriptions — carries only what the tool needs. Leave out the author's machines, accounts, employer, projects, and the incidents behind a fix. Fixtures are synthetic; examples use neutral placeholders, never real identifiers.

## Conventions

- Everything is written in English. Exception: `README.ko.md` is the Korean translation of the README — keep the two in sync when the README changes.
- No runtime dependencies beyond Node; a new dependency is a decision, not a default.
- Tests run with `npm test` (`node --test`), on synthetic fixtures only.
- `ARCHITECTURE.md` is the design of record: sources, rules, rejected alternatives, and open decisions. Update it in the same change whenever a design decision changes.

## Test-driven

Every change to behavior starts with a test, so each counting rule is pinned down before code depends on it.

1. **Red** — write a test that states the behavior in its name and run it: it must fail, and for the reason you expect. A test that passes on the first run proves nothing; fix the test.
2. **Green** — write the least code that makes it pass, then run the whole suite.
3. **Refactor** — clean up with the suite green. A refactor changes no test.

- **Bugs start as a failing test.** A bug found in real records is first reduced to a synthetic fixture that reproduces it (invariant 5: no real data in tests), then fixed.
- **Test and change share one commit**, and every commit passes `npm test`, so history stays bisectable.
- **Test through public surfaces** — a source's `read()`, `collect()`, the report functions, or the CLI — not private helpers, so tests survive refactors.
- **New record formats need a fixture** in `test/helpers.mjs` shaped like the real entries in the fields skill-profiler reads, and nothing more.

## Releasing

`npm version patch` (or `minor`), then `git push --follow-tags`. The tag runs `.github/workflows/publish.yml`, which tests, publishes to npm through trusted publishing, and opens the GitHub release. Nothing is published from a local machine.
