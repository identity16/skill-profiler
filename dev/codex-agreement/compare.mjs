#!/usr/bin/env node
// Usage: node compare.mjs extracted.jsonl oracle.jsonl
// Counts, per command, whether our rule and Codex's detector picked the same skill.
import { readFileSync } from "node:fs";

const lines = (file) => readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
const [ours, theirs] = [lines(process.argv[2]), lines(process.argv[3])];
const tally = { bothNone: 0, same: 0, onlyOurs: 0, onlyCodex: 0, differ: 0 };
const misses = [];
ours.forEach((row, i) => {
  const codex = theirs[i];
  if (!row.ours && !codex) tally.bothNone++;
  else if (row.ours === codex) tally.same++;
  else {
    const kind = !codex ? "onlyOurs" : !row.ours ? "onlyCodex" : "differ";
    tally[kind]++;
    misses.push({ kind, script: row.script.slice(0, 160) });
  }
});
const hits = tally.same + tally.onlyOurs + tally.onlyCodex + tally.differ;
console.log(JSON.stringify({ commands: ours.length, ...tally, agreementOnHits: hits ? +(tally.same / hits).toFixed(4) : null }, null, 2));
for (const m of misses) console.log(m.kind.padEnd(10), m.script);
