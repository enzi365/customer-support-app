import fs from "fs";
import path from "path";

export type RawDoc = { filename: string; content: string };

const EXCLUDE = new Set(["README.md", "LICENSE.md", "CONTRIBUTING.md"]);

export function loadCorpus(dir: string): RawDoc[] {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .filter((f) => !EXCLUDE.has(f));

  return files.map((filename) => ({
    filename,
    content: fs.readFileSync(path.join(dir, filename), "utf-8"),
  }));
}
