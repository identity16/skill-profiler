#!/usr/bin/env node
// Renders skill-profiler's colored output (stdin) as a terminal-style SVG for the README.
// The colors come from the CLI's own escape codes, so the image shows what a terminal shows.
// Usage: SKILL_PROFILER_HOME=<demo home> FORCE_COLOR=1 node bin/skill-profiler.mjs | node dev/demo/render-svg.mjs "npx skill-profiler" > docs/screenshot.svg
import { readFileSync } from "node:fs";

const command = process.argv[2] ?? "npx skill-profiler";
const output = readFileSync(0, "utf8").trimEnd().split("\n");
if (!output.some((line) => line.includes("\x1b["))) throw new Error("no colors in the input: run skill-profiler with FORCE_COLOR=1");
const lines = [`\x1b[92m$\x1b[0m ${command}`, "", ...output];
const plain = (line) => line.replace(/\x1b\[\d+m/g, "");
const CHAR = 8.4, LINE = 21, PAD = 22, TOP = 46;
const width = Math.ceil(Math.max(...lines.map((l) => plain(l).length)) * CHAR + PAD * 2);
const height = TOP + lines.length * LINE + PAD;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The SGR codes src/report.mjs uses, in a dark terminal theme.
const TEXT = "#e6edf3";
const SGR = { 1: { fill: TEXT, bold: true }, 2: { fill: "#484f58" }, 90: { fill: "#8b949e" }, 92: { fill: "#7ee787" }, 94: { fill: "#79c0ff" }, 35: { fill: "#d2a8ff" }, 33: { fill: "#e3b341" } };
const colored = (line) =>
  line
    .split(/(\x1b\[\d+m)/)
    .reduce(
      ({ out, style }, part) => {
        const code = part.match(/^\x1b\[(\d+)m$/);
        if (code) return { out, style: code[1] === "0" ? {} : SGR[code[1]] ?? {} };
        if (!part) return { out, style };
        return { out: out + `<tspan fill="${style.fill ?? TEXT}"${style.bold ? ' font-weight="700"' : ""}>${esc(part)}</tspan>`, style };
      },
      { out: "", style: {} },
    ).out;

const body = lines
  .map((line, i) => `<text x="${PAD}" y="${TOP + i * LINE}" xml:space="preserve">${colored(line)}</text>`)
  .join("\n  ");
console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="skill-profiler output: a summary line, then each skill with its total, how often you and the model called it, the agents it was used in, and its last use">
  <rect width="100%" height="100%" rx="10" fill="#0d1117"/>
  <circle cx="20" cy="18" r="6" fill="#ff5f57"/><circle cx="40" cy="18" r="6" fill="#febc2e"/><circle cx="60" cy="18" r="6" fill="#28c840"/>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="14">
  ${body}
  </g>
</svg>`);
