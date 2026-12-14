import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function* walk(dir, keep) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path, keep);
    else if (entry.isFile() && keep(entry.name)) yield path;
  }
}

// Lines that fail to parse are skipped: a transcript being written can end mid-line.
export function* jsonLines(file) {
  let data;
  try {
    data = readFileSync(file, "utf8");
  } catch {
    return;
  }
  for (const line of data.split("\n")) {
    if (!line) continue;
    try {
      yield JSON.parse(line);
    } catch {}
  }
}
