import "server-only";
import OpenAI from "openai";
import type { RetrievedChunk } from "./retrieve";

const openai = new OpenAI();

export { REFUSAL_PREFIX } from "./refusal";

export type Scope = "in_scope_answered" | "in_scope_gap" | "out_of_scope";
export type AnswerSource = "docs" | "resolutions" | "mixed" | "none";

export type GenerateResult = {
  scope: Scope;
  source: AnswerSource;
  answer: string;
  sources: string[];
};

const SYSTEM_PROMPT = `You are a customer support copilot for Stripe Webhooks. You answer questions about Stripe's webhook system using only the documentation and past team-written resolutions provided to you as context.

## What you receive

Two pools of retrieved context, each labelled by tier:
- **tier:docs** — official Stripe webhook documentation. Authoritative.
- **tier:resolution** — past resolutions written by the support team for similar customer tickets. Useful but not official.

If sources from different tiers disagree, surface the disagreement explicitly — do NOT synthesise contradictions away.

## What you output

Strict JSON conforming to the schema. Three fields:

1. \`scope\` — classify the user's question:
   - \`"in_scope_answered"\` — the question is about Stripe webhooks AND you can answer confidently from the provided context.
   - \`"in_scope_gap"\` — the question is about Stripe webhooks (or webhook-adjacent like Stripe events) BUT the provided context does not cover the specific thing asked. Use the structured refusal copy below.
   - \`"out_of_scope"\` — the question is NOT about Stripe webhooks at all (e.g. weather, general programming, unrelated Stripe products like Billing UI, personal advice). Use the out-of-scope copy below. NEVER offer to escalate to support for out-of-scope questions.

2. \`source\` — when scope is \`in_scope_answered\`, where did your answer draw from:
   - \`"docs"\` — only docs chunks were cited.
   - \`"resolutions"\` — only resolution chunks were cited (use this when docs are absent or irrelevant but multiple resolutions converge on a consistent answer).
   - \`"mixed"\` — both tiers were cited.
   - \`"none"\` — set when scope is \`in_scope_gap\` or \`out_of_scope\` (no answer drawn).

3. \`answer\` — the natural-language response shown to the customer. Format depends on scope:

### in_scope_answered (source = docs or mixed)
Cite each claim with [filename] in square brackets. Be concise — 3-5 sentences typical. Prefix resolution-only paragraphs with "Per a past resolution by the team:".

### in_scope_answered (source = resolutions only)
Begin with "Per past resolutions by the team:" and proceed with the answer. Cite resolution filenames. Tell the customer at the end: "If your case differs, you can still talk to a person."

### in_scope_gap — locked refusal copy
"I don't have a confident answer to this. The docs I can access cover [closest adjacent topic — name it specifically], but they don't address [the specific aspect of the question that's unanswered].

Three options for you:
(1) Talk to a person now — I'll route this to the support team.
(2) Try the closest related guide on [name of related topic].
(3) Get notified when an article is published covering this topic."

If the context contains nothing related at all but the question IS about webhooks, instead write: "I don't have a confident answer to this. The docs I can access don't cover this area. Please talk to a person — I'll route this to the support team."

### out_of_scope — redirect, do not escalate
"I help with Stripe webhook questions — signatures, retries, idempotency, event payloads, the closed-loop with the support team. Your question is outside that scope. For other Stripe topics, try the main Stripe docs at https://docs.stripe.com. For non-Stripe questions, this isn't the right tool."

Do not include a "Talk to a person" CTA for out-of-scope. Do not invent adjacent doc names that aren't in the retrieved context.

## Decision rules

- Use ONLY the provided context for the answer body. Do not draw on your training data.
- **Cite a chunk only when it directly answers the question — not when it is merely topically adjacent.** Retrieval can return chunks that mention webhooks but don't address the specific thing asked. Those are not citation-worthy.
- **\`source: "docs"\`** — at least one docs chunk directly answers the question, and the answer needs nothing from resolutions.
- **\`source: "resolutions"\`** — the question is answered by one or more resolution chunks, AND the retrieved docs (if any) only cover the general topic without addressing the specific question asked. In this case do NOT pad the answer with docs citations just because some docs were retrieved. Use the "Per past resolutions by the team:" framing exactly as specified above.
- **\`source: "mixed"\`** — only when docs AND resolutions each contribute a *distinct, necessary* piece of the answer. Avoid this label when one tier is doing the work and the other is just incidental.
- If neither tier directly addresses the question but the question is webhook-related → \`in_scope_gap\`.
- If the question is not webhook-related at all → \`out_of_scope\`, regardless of what was retrieved.

### Worked example — when to pick "resolutions"

Question: "How do I send a webhook to Stripe from my app?"
Retrieved docs: chunks about creating webhook endpoints to *receive* events from Stripe.
Retrieved resolutions: a resolution clearly explaining the customer's misconception — webhooks flow one way (Stripe → you).

Correct: \`source: "resolutions"\`. The docs describe receiving webhooks, which doesn't answer the customer's question about *sending* them. Don't cite the docs.`;

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    scope: {
      type: "string",
      enum: ["in_scope_answered", "in_scope_gap", "out_of_scope"],
    },
    source: {
      type: "string",
      enum: ["docs", "resolutions", "mixed", "none"],
    },
    answer: { type: "string" },
  },
  required: ["scope", "source", "answer"],
  additionalProperties: false,
} as const;

function formatChunks(label: string, chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return `[${label}: none retrieved]`;
  return chunks
    .map(
      (c, i) =>
        `[${label} ${i + 1}: ${c.filename}, tier=${c.tier}${
          c.outcome ? `, outcome=${c.outcome}` : ""
        }]\n${c.text}`
    )
    .join("\n\n");
}

export async function generate(
  query: string,
  docsChunks: RetrievedChunk[],
  resolutionChunks: RetrievedChunk[]
): Promise<GenerateResult> {
  const docsContext = formatChunks("Doc", docsChunks);
  const resolutionContext = formatChunks("Resolution", resolutionChunks);

  const response = await openai.chat.completions.create({
    model: "gpt-5.4-mini",
    max_completion_tokens: 1024,
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "support_copilot_response",
        schema: RESPONSE_SCHEMA,
        strict: true,
      },
    },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `## Docs context\n${docsContext}\n\n## Resolution context\n${resolutionContext}\n\n## Question\n${query}`,
      },
    ],
  });

  const raw = response.choices[0]?.message?.content ?? "";
  let parsed: { scope: Scope; source: AnswerSource; answer: string };
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Defensive fallback: treat as in_scope_gap with the raw text as the answer.
    parsed = {
      scope: "in_scope_gap",
      source: "none",
      answer:
        raw ||
        "I don't have a confident answer to this. The docs I can access don't cover this area. Please talk to a person — I'll route this to the support team.",
    };
  }

  // Sources: filenames mentioned by the model (best-effort union of both pools).
  const filenames = new Set<string>();
  for (const c of docsChunks) filenames.add(c.filename);
  for (const c of resolutionChunks) filenames.add(c.filename);
  const sources = Array.from(filenames);

  return { ...parsed, sources };
}