// scripts/fetch-stripe-docs.ts
// Fetches Stripe webhook-related docs from llms.txt and saves them locally
// as .md files in corpus/. Run before `npm run ingest`.

import fs from "fs/promises";
import path from "path";

const LLMS_TXT_URL = "https://docs.stripe.com/llms.txt";
const OUTPUT_DIR = "./corpus";

// URLs are kept if any pattern matches. Edit to broaden or narrow scope.
const URL_PATTERNS: RegExp[] = [
  /\/webhooks?\b/i,        // /webhooks, /webhooks/*
  /webhook_endpoint/i,     // /api/webhook_endpoints
  /\/events\b/i,           // /events, /api/events/types
  /event-destination/i,    // /event-destinations
  /cli\/listen/i,          // CLI webhook testing
];

const FETCH_DELAY_MS = 200;

type Link = { title: string; url: string };

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function parseLinks(llmsTxt: string): Link[] {
  // Matches markdown bullet links: `- [title](url)`
  const re = /^- \[([^\]]+)\]\((https?:\/\/[^)]+)\)/gm;
  const out: Link[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(llmsTxt)) !== null) {
    out.push({ title: m[1], url: m[2] });
  }
  return out;
}

function isRelevant(link: Link): boolean {
  return URL_PATTERNS.some((re) => re.test(link.url));
}

function deriveFilename(url: string): string {
  // https://docs.stripe.com/webhooks/signatures.md → webhooks-signatures.md
  const u = new URL(url);
  const slug =
    u.pathname.replace(/\.md$/, "").replace(/^\/+/, "").replace(/\/+/g, "-") ||
    "index";
  return `${slug}.md`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  console.log("Fetching Stripe llms.txt...");
  const llmsTxt = await fetchText(LLMS_TXT_URL);
  console.log(`  ${llmsTxt.length.toLocaleString()} characters`);

  const all = parseLinks(llmsTxt);
  console.log(`  ${all.length} total links parsed`);

  const relevant = all.filter(isRelevant);
  console.log(`  ${relevant.length} match webhook-related patterns`);
  console.log("");

  // Dedupe by URL
  const seen = new Set<string>();
  const unique = relevant.filter((l) => {
    if (seen.has(l.url)) return false;
    seen.add(l.url);
    return true;
  });

  if (unique.length === 0) {
    console.log(
      "No matching URLs. Either Stripe changed their llms.txt format, " +
        "or your URL_PATTERNS need adjustment. " +
        "Try: `curl https://docs.stripe.com/llms.txt | head -200` to inspect."
    );
    return;
  }

  console.log("URLs to fetch:");
  unique.forEach((l) => console.log(`  - ${l.url}`));
  console.log("");

  let okCount = 0;
  let failCount = 0;
  let totalChars = 0;

  for (const link of unique) {
    const filename = deriveFilename(link.url);
    const filepath = path.join(OUTPUT_DIR, filename);

    try {
      const body = await fetchText(link.url);
      const withSource = `Source URL: ${link.url}\nTitle: ${link.title}\n\n${body}`;
      await fs.writeFile(filepath, withSource, "utf-8");
      okCount++;
      totalChars += body.length;
      console.log(`  ✓ ${filename} (${body.length.toLocaleString()} chars)`);
    } catch (err) {
      failCount++;
      console.log(`  ✗ ${filename}: ${(err as Error).message}`);
    }

    await sleep(FETCH_DELAY_MS);
  }

  console.log("");
  console.log(`Done: ${okCount} fetched, ${failCount} failed`);
  console.log(
    `Total content: ${totalChars.toLocaleString()} chars (~${Math.round(
      totalChars / 4
    ).toLocaleString()} tokens)`
  );
  console.log(`Saved to: ${OUTPUT_DIR}/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});