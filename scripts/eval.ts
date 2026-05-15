import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import yaml from "js-yaml";
import { retrieve } from "../src/lib/retrieve";
import { generate, REFUSAL_PREFIX } from "../src/lib/generate";

type Category = "standard" | "resolution" | "refusal" | "hybrid";

type EvalQuestion = {
  id: string;
  question: string;
  category: Category;
  expected_refusal: boolean;
  expected_keywords?: string[];
  expected_sources?: string[];
  min_keywords_matched?: number;
};

type QuestionResult = {
  q: EvalQuestion;
  pass: boolean;
  reason: string;
  answer: string;
  scope: string;
  source: string;
  keywordsMatched: string[];
  keywordsTotal: number;
  citedSources: string[];
  expectedSourcesFound: string[];
  startedWithRefusal: boolean;
  retrievalError?: string;
};

const EVAL_PATH = resolve(__dirname, "..", "tests", "eval_set.yaml");
const RESULTS_PATH = resolve(__dirname, "..", "docs", "eval_results.md");
const PROMPTS_PATH = resolve(__dirname, "..", "docs", "prompts.md");

function loadQuestions(): EvalQuestion[] {
  const text = readFileSync(EVAL_PATH, "utf8");
  const parsed = yaml.load(text);
  if (!Array.isArray(parsed)) {
    throw new Error("eval_set.yaml did not parse as a list");
  }
  return parsed as EvalQuestion[];
}

function detectPromptVersion(): string {
  try {
    const text = readFileSync(PROMPTS_PATH, "utf8");
    const headings = [...text.matchAll(/^##\s*(v\d+[a-z]?)\b/gm)].map((m) => m[1]);
    if (headings.length === 0) return "v2";
    return headings[headings.length - 1];
  } catch {
    return "v2";
  }
}

function extractCitedFilenames(answer: string): string[] {
  // Pull anything inside [...] that looks like a filename (ends in .md).
  const matches = [...answer.matchAll(/\[([^\]\n]+\.md)\]/g)].map((m) => m[1].trim());
  return Array.from(new Set(matches));
}

function countKeywordHits(answer: string, keywords: unknown[]): string[] {
  // YAML may parse bare numerics (e.g. `- 16`) as numbers; coerce to string defensively.
  const haystack = answer.toLowerCase();
  return keywords
    .map((kw) => String(kw))
    .filter((kw) => haystack.includes(kw.toLowerCase()));
}

function evaluateOne(
  q: EvalQuestion,
  scope: string,
  source: string,
  answer: string
): QuestionResult {
  const startedWithRefusal = answer.trim().startsWith(REFUSAL_PREFIX);
  const citedSources = extractCitedFilenames(answer);

  if (q.expected_refusal) {
    const pass = startedWithRefusal;
    return {
      q,
      pass,
      reason: pass
        ? "response started with REFUSAL_PREFIX"
        : "expected refusal, but response did not start with REFUSAL_PREFIX",
      answer,
      scope,
      source,
      keywordsMatched: [],
      keywordsTotal: 0,
      citedSources,
      expectedSourcesFound: [],
      startedWithRefusal,
    };
  }

  const expectedKeywords = q.expected_keywords ?? [];
  const expectedSources = q.expected_sources ?? [];
  const minKeywords = q.min_keywords_matched ?? 2;

  const matchedKeywords = countKeywordHits(answer, expectedKeywords);
  const expectedSourcesFound = expectedSources.filter((src) =>
    citedSources.includes(src)
  );

  const reasons: string[] = [];
  if (startedWithRefusal) reasons.push("response started with REFUSAL_PREFIX (unexpected)");
  if (matchedKeywords.length < minKeywords) {
    reasons.push(
      `only ${matchedKeywords.length}/${expectedKeywords.length} keywords matched (need ${minKeywords})`
    );
  }
  if (expectedSourcesFound.length === 0) {
    reasons.push("no expected source cited in [brackets]");
  }

  const pass =
    !startedWithRefusal &&
    matchedKeywords.length >= minKeywords &&
    expectedSourcesFound.length >= 1;

  return {
    q,
    pass,
    reason: pass
      ? `${matchedKeywords.length}/${expectedKeywords.length} keywords, sources: [${expectedSourcesFound.join(", ")}]`
      : reasons.join("; "),
    answer,
    scope,
    source,
    keywordsMatched: matchedKeywords,
    keywordsTotal: expectedKeywords.length,
    citedSources,
    expectedSourcesFound,
    startedWithRefusal,
  };
}

function printPerQuestion(r: QuestionResult): void {
  const mark = r.pass ? "✓" : "✗";
  const cat = r.q.category.padEnd(11);
  console.log(`${r.q.id} ${mark} ${cat} ${r.reason}`);
}

function buildMarkdownReport(
  results: QuestionResult[],
  promptVersion: string
): string {
  const total = results.length;
  const passed = results.filter((r) => r.pass).length;

  const byCat = (cat: Category) => results.filter((r) => r.q.category === cat);
  const passRate = (rs: QuestionResult[]) =>
    `${rs.filter((r) => r.pass).length}/${rs.length}`;

  const refusalQs = results.filter((r) => r.q.expected_refusal);
  const refusalsCorrect = refusalQs.filter((r) => r.startedWithRefusal).length;
  const refusalPrecision =
    refusalQs.length === 0
      ? "n/a"
      : `${refusalsCorrect}/${refusalQs.length} (${((refusalsCorrect / refusalQs.length) * 100).toFixed(0)}%)`;

  const falseRefusals = results.filter(
    (r) => !r.q.expected_refusal && r.startedWithRefusal
  );

  const ts = new Date().toISOString();

  const lines: string[] = [];
  lines.push(`# Eval results`);
  lines.push("");
  lines.push(`- Run at: ${ts}`);
  lines.push(`- Prompt version: ${promptVersion}`);
  lines.push(`- Eval set: tests/eval_set.yaml (${total} questions)`);
  lines.push("");
  lines.push(`## Aggregate`);
  lines.push("");
  lines.push(`- Overall: **${passed}/${total}** passed`);
  lines.push(`- standard: ${passRate(byCat("standard"))}`);
  lines.push(`- resolution: ${passRate(byCat("resolution"))}`);
  lines.push(`- refusal: ${passRate(byCat("refusal"))}`);
  lines.push(`- hybrid: ${passRate(byCat("hybrid"))}`);
  lines.push("");
  lines.push(`- Refusal precision (expected-refusal cases that refused): ${refusalPrecision}`);
  lines.push(`- False refusals (non-refusal questions that refused): ${falseRefusals.length}`);
  if (falseRefusals.length > 0) {
    lines.push(
      `  - Affected: ${falseRefusals.map((r) => r.q.id).join(", ")}`
    );
  }
  lines.push("");
  lines.push(`## Per-question results`);
  lines.push("");
  lines.push(
    `| ID | Category | Pass | Keywords | Sources found | Note |`
  );
  lines.push(`| --- | --- | --- | --- | --- | --- |`);
  for (const r of results) {
    const passCell = r.pass ? "✓" : "✗";
    const kwCell = r.q.expected_refusal
      ? "—"
      : `${r.keywordsMatched.length}/${r.keywordsTotal}`;
    const srcCell = r.q.expected_refusal
      ? "—"
      : `${r.expectedSourcesFound.length}/${(r.q.expected_sources ?? []).length}`;
    lines.push(
      `| ${r.q.id} | ${r.q.category} | ${passCell} | ${kwCell} | ${srcCell} | ${r.reason} |`
    );
  }
  lines.push("");

  const failed = results.filter((r) => !r.pass);
  if (failed.length > 0) {
    lines.push(`## Failure details`);
    lines.push("");
    for (const r of failed) {
      lines.push(`### ${r.q.id} (${r.q.category}) — ${r.reason}`);
      lines.push("");
      lines.push(`**Question:** ${r.q.question}`);
      lines.push("");
      lines.push(`**Scope/source:** \`${r.scope}\` / \`${r.source}\``);
      lines.push("");
      if (!r.q.expected_refusal) {
        const missingKeywords = (r.q.expected_keywords ?? []).filter(
          (kw) => !r.keywordsMatched.includes(kw)
        );
        const missingSources = (r.q.expected_sources ?? []).filter(
          (src) => !r.expectedSourcesFound.includes(src)
        );
        if (missingKeywords.length > 0) {
          lines.push(`**Missing keywords:** ${missingKeywords.join(", ")}`);
          lines.push("");
        }
        if (missingSources.length > 0) {
          lines.push(`**Missing expected sources (none cited):** ${missingSources.join(", ")}`);
          lines.push("");
        }
        if (r.citedSources.length > 0) {
          lines.push(`**Sources cited in answer:** ${r.citedSources.join(", ")}`);
          lines.push("");
        }
      }
      const snippet =
        r.answer.length > 500 ? r.answer.slice(0, 500) + "…" : r.answer;
      lines.push(`**Bot response:**`);
      lines.push("");
      lines.push("```");
      lines.push(snippet);
      lines.push("```");
      lines.push("");
    }
  }

  return lines.join("\n") + "\n";
}

async function main(): Promise<void> {
  // Verify Chroma is reachable before running 20 LLM calls.
  try {
    const r = await fetch("http://localhost:8000/api/v2/heartbeat");
    if (!r.ok) throw new Error(`status ${r.status}`);
  } catch (err) {
    console.error(
      "Chroma is not reachable at http://localhost:8000. Start it with `npm run chroma` in a separate terminal, then re-run."
    );
    console.error("Underlying error:", (err as Error).message);
    process.exit(1);
  }

  const questions = loadQuestions();
  const results: QuestionResult[] = [];

  for (const q of questions) {
    try {
      const [docsChunks, resolutionChunks] = await Promise.all([
        retrieve(q.question, 3, { tier: "docs" }),
        retrieve(q.question, 3, {
          tier: "resolution",
          outcome: { $ne: "incomplete" },
        }),
      ]);
      const { scope, source, answer } = await generate(
        q.question,
        docsChunks,
        resolutionChunks
      );
      const result = evaluateOne(q, scope, source, answer);
      results.push(result);
      printPerQuestion(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const stub: QuestionResult = {
        q,
        pass: false,
        reason: `runtime error: ${message}`,
        answer: "",
        scope: "error",
        source: "error",
        keywordsMatched: [],
        keywordsTotal: (q.expected_keywords ?? []).length,
        citedSources: [],
        expectedSourcesFound: [],
        startedWithRefusal: false,
        retrievalError: message,
      };
      results.push(stub);
      printPerQuestion(stub);
    }
  }

  // Aggregate stats to stdout.
  const total = results.length;
  const passed = results.filter((r) => r.pass).length;
  const byCat = (cat: Category) => results.filter((r) => r.q.category === cat);
  const fmt = (rs: QuestionResult[]) =>
    `${rs.filter((r) => r.pass).length}/${rs.length}`;
  const refusalQs = results.filter((r) => r.q.expected_refusal);
  const refusalsCorrect = refusalQs.filter((r) => r.startedWithRefusal).length;
  const falseRefusals = results.filter(
    (r) => !r.q.expected_refusal && r.startedWithRefusal
  );

  console.log("");
  console.log(`Overall: ${passed}/${total} passed`);
  console.log(`  standard:   ${fmt(byCat("standard"))}`);
  console.log(`  resolution: ${fmt(byCat("resolution"))}`);
  console.log(`  refusal:    ${fmt(byCat("refusal"))}`);
  console.log(`  hybrid:     ${fmt(byCat("hybrid"))}`);
  if (refusalQs.length > 0) {
    const pct = ((refusalsCorrect / refusalQs.length) * 100).toFixed(0);
    console.log(
      `Refusal precision: ${refusalsCorrect}/${refusalQs.length} (${pct}%)`
    );
  }
  if (falseRefusals.length > 0) {
    console.log(
      `False refusals: ${falseRefusals.length} (${falseRefusals.map((r) => r.q.id).join(", ")})`
    );
  } else {
    console.log("False refusals: 0");
  }

  const promptVersion = detectPromptVersion();
  const md = buildMarkdownReport(results, promptVersion);
  writeFileSync(RESULTS_PATH, md, "utf8");
  console.log("");
  console.log(`Wrote ${RESULTS_PATH}`);
}

main().catch((err) => {
  console.error("Eval failed:", err);
  process.exit(1);
});
