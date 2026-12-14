#!/usr/bin/env node
// Renders skill-profiler's text output (stdin) as a terminal-style SVG for the README.
// Usage: SKILL_PROFILER_HOME=<demo home> node bin/skill-profiler.mjs | node dev/demo/render-svg.mjs "npx skill-profiler" > docs/screenshot.svg
import { readFileSync } from "node:fs";

const command = process.argv[2] ?? "npx skill-profiler";
const lines = [`$ ${command}`, "", ...readFileSync(0, "utf8").trimEnd().split("\n")];
const CHAR = 8.4, LINE = 21, PAD = 22, TOP = 46;
const width = Math.ceil(Math.max(...lines.map((l) => l.length)) * CHAR + PAD * 2);
const height = TOP + lines.length * LINE + PAD;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const colored = (line, i) => {
  if (i === 0) return `<tspan fill="#7ee787">$</tspan> <tspan fill="#e6edf3">${esc(line.slice(2))}</tspan>`;
  if (line === "") return "";
  if (i === 2) return `<tspan fill="#e6edf3" font-weight="700">${esc(line)}</tspan>`; // the summary line
  if (/^\s+(claude|total)|^called by|^you:|^sources:|^…|^\s+--/.test(line)) return `<tspan fill="#8b949e">${esc(line)}</tspan>`;
  if (/^never used:/.test(line)) return `<tspan fill="#e3b341">never used:</tspan><tspan fill="#e6edf3">${esc(line.slice(11))}</tspan>`;
  // A skill row: name, then counts (zeros dimmed), then the date.
  return line.replace(/^(\S+)(.*?)([a-z,]+\s+)?(\d{4}-\d{2}-\d{2})?$/, (_, name, counts, agents = "", date = "") =>
    `<tspan fill="#79c0ff">${esc(name)}</tspan>` +
    counts.replace(/(\s+)(\d+)/g, (_, space, n) => `${space}<tspan fill="${n === "0" ? "#484f58" : "#e6edf3"}" font-weight="${n === "0" ? 400 : 700}">${n}</tspan>`) +
    `<tspan fill="#d2a8ff">${esc(agents)}</tspan><tspan fill="#8b949e">${date}</tspan>`);
};

const body = lines
  .map((line, i) => `<text x="${PAD}" y="${TOP + i * LINE}" xml:space="preserve">${colored(line, i)}</text>`)
  .join("\n  ");
console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="skill-profiler output: a summary line, then each skill with its total, how often you and the model called it, the agents it was used in, and its last use">
  <rect width="100%" height="100%" rx="10" fill="#0d1117"/>
  <circle cx="20" cy="18" r="6" fill="#ff5f57"/><circle cx="40" cy="18" r="6" fill="#febc2e"/><circle cx="60" cy="18" r="6" fill="#28c840"/>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14">
  ${body}
  </g>
</svg>`);
