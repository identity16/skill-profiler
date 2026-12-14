import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import * as claudeSource from "../src/sources/claude.mjs";
import * as codexSource from "../src/sources/codex.mjs";
import * as agySource from "../src/sources/agy.mjs";
import { agy, claude as c, codex, tempHome, writeJsonl } from "./helpers.mjs";

// Reading thousands of transcripts takes seconds; each source reports how far it has got.
test("each source reports progress over every file it reads", async () => {
  const home = tempHome();
  writeJsonl(join(home, ".claude", "projects", "-a", "s1.jsonl"), [c.prompt("hi")]);
  writeJsonl(join(home, ".claude", "projects", "-b", "s2.jsonl"), [c.prompt("hi")]);
  writeJsonl(join(home, ".codex", "sessions", "2026", "01", "10", "r1.jsonl"), [codex.meta("c1")]);
  await agy.conversation(home, "g1", [agy.userInput("hi")]);

  for (const [source, files] of [[claudeSource, 2], [codexSource, 1], [agySource, 1]]) {
    const calls = [];
    await source.read({ home, since: "", progress: (done, total) => calls.push([done, total]) });
    assert.deepEqual(calls.at(0), [0, files], source.agent);
    assert.deepEqual(calls.at(-1), [files, files], source.agent);
  }
});
