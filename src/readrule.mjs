// The substitute rule for "the model loaded a skill on its own" where the agent records
// no judgment of its own: a shell command that reads a file with a plain read command.
// It is deliberately small; README and ARCHITECTURE.md say how often it agrees with
// Codex's own detector.
import { realpathSync } from "node:fs";
import { basename, isAbsolute, join, normalize } from "node:path";

const READERS = new Set(["cat", "head", "tail", "sed", "nl", "less", "more", "bat", "batcat"]);
const TAKES_VALUE = { head: ["-n", "-c"], tail: ["-n", "-c"], sed: ["-e", "-f"], nl: ["-b", "-v", "-i", "-w", "-s"] };

// Absolute paths of the files a shell script reads with a read command.
export function readTargets(script, cwd, home) {
  const targets = [];
  for (const words of simpleCommands(script)) {
    while (words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[0])) words.shift();
    const program = words.length ? basename(words[0]) : "";
    if (!READERS.has(program)) continue;

    const takesValue = TAKES_VALUE[program] ?? [];
    let sedScript = program === "sed"; // sed's first operand is its script unless -e gave one
    for (let i = 1; i < words.length; i++) {
      const word = words[i];
      if (word === "-e" && program === "sed") sedScript = false;
      if (takesValue.includes(word)) {
        i++;
        continue;
      }
      if (word.startsWith("-") && word !== "-") continue;
      if (sedScript) {
        sedScript = false;
        continue;
      }
      targets.push(resolve(word, cwd, home));
    }
  }
  return targets;
}

// A path in the form the comparison uses: symlinks resolved when the file still exists.
export function canonical(path) {
  try {
    return realpathSync(path);
  } catch {
    return normalize(path);
  }
}

function resolve(word, cwd, home) {
  let path = word;
  if (path === "~" || path.startsWith("~/")) path = join(home, path.slice(1));
  else if (path.startsWith("$HOME/") || path.startsWith("${HOME}/")) path = join(home, path.slice(path.indexOf("/")));
  else if (!isAbsolute(path)) path = join(cwd || "/", path);
  return canonical(path);
}

// Splits a script into the words of each simple command, honoring quotes and breaking
// at pipes, lists, and newlines. Substitutions and redirects are not followed.
function simpleCommands(script) {
  const commands = [];
  let words = [];
  let word = "";
  let started = false;
  const endWord = () => {
    if (started) words.push(word);
    word = "";
    started = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
  };

  for (let i = 0; i < script.length; i++) {
    const ch = script[i];
    if (ch === "'") {
      const end = script.indexOf("'", i + 1);
      word += script.slice(i + 1, end === -1 ? undefined : end);
      started = true;
      i = end === -1 ? script.length : end;
    } else if (ch === '"') {
      let j = i + 1;
      while (j < script.length && script[j] !== '"') {
        if (script[j] === "\\" && j + 1 < script.length) j++;
        word += script[j++];
      }
      started = true;
      i = j;
    } else if (ch === "\\" && i + 1 < script.length) {
      word += script[++i];
      started = true;
    } else if (ch === "|" || ch === ";" || ch === "&" || ch === "\n" || ch === "(" || ch === ")") {
      endCommand();
    } else if (ch === ">" || ch === "<") {
      endWord();
      while (script[i + 1] === ">" || script[i + 1] === "&") i++;
      while (script[i + 1] === " ") i++;
      let j = i + 1; // skip the redirect's target
      while (j < script.length && !" \t\n|;&".includes(script[j])) j++;
      i = j - 1;
    } else if (ch === " " || ch === "\t") {
      endWord();
    } else {
      word += ch;
      started = true;
    }
  }
  endCommand();
  return commands;
}
