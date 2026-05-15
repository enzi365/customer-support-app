**Decision: Phase 2a multi-role foundation — seed users**
- Considered: Sticking with CLAUDE.md's `customer@example.com / agent@example.com / admin@example.com`, vs. the task brief's `sam@acme.com / alex@stripesupport.com / morgan@stripesupport.com`.
- Chose: Task brief — Sam (customer/acme.com), Alex (agent/stripesupport.com), Morgan (admin/stripesupport.com).
- Rationale: Real-feeling names + domains read more like a SaaS app than placeholder addresses. Roles + count are unchanged.
- Resolved: CLAUDE.md (lines 35–38) was updated to match the new seeds; brief is the source of truth.

**Decision: Phase 2a — cookie-based hardcoded auth**
- Considered: NextAuth dev provider; signed JWT; plain cookie storing the user id.
- Chose: Plain cookie (`user_id` = integer) read via `next/headers` `cookies()`, set by `/api/login` after looking up the seed user for the chosen role.
- Rationale: Matches CLAUDE.md's "NO real auth" decision and is the smallest thing that supports per-request role-gating server-side. Role-gating lives in each protected page (`getCurrentUser()` + `redirect('/')`).
- What I'd revisit: Add a signed value if we ever pretend this is secure. Not now.

**Decision: Phase 2a — SQLite via better-sqlite3, schema on import**
- Considered: drizzle/prisma migration tooling, raw `Database#exec` on import.
- Chose: Raw `db.exec(CREATE TABLE IF NOT EXISTS …)` at module load + one-shot seed when `users` is empty. WAL mode enabled.
- Rationale: Prototype scale — no need for a migration tool yet. `IF NOT EXISTS` is idempotent; seed-on-empty avoids resetting state across dev restarts.
- What I'd revisit: If the schema starts mutating column-by-column, switch to a numbered migrations folder.

**Decision: Phase 2a — refusal detection lives in `/api/ask`, not in `generate`**
- Considered: Having `generate()` return a boolean, doing string-match on the route.
- Chose: String-match for `"I don't have a confident answer"` prefix on the route side when writing the ticket row.
- Rationale: The refusal format is locked in CLAUDE.md; `generate()` stays a thin LLM wrapper. If the prefix ever changes, both the prompt (in `lib/generate.ts`) and the detector (in `app/api/ask/route.ts`) need to move together — small enough surface that this is acceptable.
- What I'd revisit: If we add more structured-output checks (gap detection, tier conflicts), promote this into a shared `lib/parseAnswer.ts`.

**Decision: Phase 2a — accent colour**
- Considered: indigo-600, blue-600, emerald-600.
- Chose: indigo-600 (task brief suggestion).
- Rationale: Stripe-adjacent palette without aping Stripe purple; reads as "real product."
- What I'd revisit: Once a logo/visual identity exists, lock to a custom shade.

**Decision: Phase 2b — REFUSAL_PREFIX moved to `lib/refusal.ts`**
- Considered: Keep it in `lib/generate.ts` (server-only), duplicate the string in the client.
- Chose: New `lib/refusal.ts` with `REFUSAL_PREFIX` and `isRefusal()` helper, re-exported from `lib/generate.ts` for backward compat.
- Rationale: The customer UI needs to detect refusals client-side to render the "Talk to a person" CTA inline. A `server-only` file can't be imported into a `"use client"` module, so the constant has to live in a shared, non-server-only file.
- What I'd revisit: If we add structured-output parsing (tier conflict detection, gap detection), promote this into a richer `lib/parseAnswer.ts` alongside `isRefusal`.

**Decision: Phase 2b — ratings model is one row per (ticket_id, user_id)**
- Considered: Append-only ratings table (every click is a new row, latest wins), vs. one row per user-per-ticket with toggle-off-on-repeat.
- Chose: One row per user-per-ticket. Clicking the same thumb twice deletes the row.
- Rationale: The brief specified upsert + same-value-toggle. Makes admin queries trivially "what is the current rating for ticket X" without windowing over history. Loses the click-trail for analytics, but that's not in scope until Phase 4.
- What I'd revisit: If the admin dashboard wants engagement metrics (how often customers reconsider), switch to append-only with a `current` flag or a separate audit table.

**Decision: Phase 2b — escalation requires `status='open'`**
- Considered: Allow re-escalation as a no-op; allow any status to escalate.
- Chose: 409 if a ticket is already escalated or resolved.
- Rationale: Escalation is a one-way state change; treating a no-op as 200 would hide bugs. The UI also disables the link after success, so the route 409 is a defence-in-depth check, not a user-visible code path.
- What I'd revisit: When ticket reopen flows exist (resolved → re-opened), revisit the allowed state transitions.

**Decision: Phase 2b — agent detail page uses HTML `<details>` for "Context the bot used" collapse**
- Considered: Client component with `useState`, headless-UI disclosure, native `<details>`.
- Chose: Native `<details>` with Tailwind `group-open` variants.
- Rationale: Keeps the entire `/agent/[id]` route as a server component (no client bundle for this section), matches the no-animation constraint, works without JS.
- What I'd revisit: If the section needs to react to other state on the page (filter, search), promote to a client component.

**Decision: Phase 2b — agent detail "escalated at" shows `created_at`**
- Considered: Add an `escalated_at` column to `tickets`, infer from ratings/audit log, just use `created_at`.
- Chose: Display `ticket.created_at` for now.
- Rationale: The schema in CLAUDE.md / Phase 2a doesn't include `escalated_at`. The brief didn't ask for it as a schema change, and adding a column to a working prototype just to render one timestamp adds churn. The customer-asks-to-the-escalation gap is usually seconds (same chat session).
- What I'd revisit: If the demo story emphasises "how long this ticket has been waiting," add `escalated_at TEXT` and backfill on the status transition.

**Decision: Phase 2b — `/api/tickets` filter rules**
- Considered: One route per audience (`/api/tickets/mine`, `/api/tickets/queue`), one route with query params and role-gating.
- Chose: One route. `?customer_id=current|N` for the customer history; `?status=escalated` for the agent queue; bare GET defaults to "my tickets" for customers, "all tickets" for agents/admin.
- Rationale: Smaller surface area, single auth check. Customer is force-scoped to their own user id.
- What I'd revisit: If admin filters get richer (date range, rating, gap-only), split or move to query-builder.

**Decision: deferred escalated_at column.** The lag between question and escalation in this demo is sub-minute, so a separate timestamp wouldn't show measurable difference vs. created_at. Display created_at labelled "Asked" for now. Would add the column if escalation lag became a meaningful metric (e.g., in a real support queue with backlog).

**Decision: Phase 3a — Closed-loop resolutions refined to outcome-aware embedding.**
- Considered: Keep CLAUDE.md's original "embed every resolution as tier:resolution" rule; gate embedding on the close outcome; gate retrieval visibility on outcome too.
- Chose: Embed only post-escalation resolutions (i.e., ticket had at least one agent message). Always tag with `outcome=('solved' | 'incomplete')`. Customer-facing bot retrieval filters to `outcome='solved'`; agent similar-resolutions panel returns the whole resolution tier (no outcome filter).
- Rationale: The bot should never repeat a known-bad answer to a new customer, but agents benefit from seeing past dead ends (it stops them re-running the same failed playbook). Pre-escalation closes have no team-authored content to embed — the bot's answer is already in the docs corpus.
- What I'd revisit: If agents start writing post-mortem notes on pre-escalation refusals, those would also want embedding (probably as a different tier, not `resolution`).
- CLAUDE.md updated to match.

**Decision: Phase 3a — migration tooling via inline PRAGMA user_version, not a migrations/ folder. Revises Phase 2a's "raw db.exec on import" decision.**
- Considered: External migration tool (drizzle-kit, knex), a numbered `migrations/NNN_*.sql` folder loaded by lib/db.ts, inline TS migration functions gated on `PRAGMA user_version`.
- Chose: Inline. lib/db.ts holds a `runMigrations()` function. Each version step is an `if (current < N)` block that runs DDL + data movement inside a transaction and then sets `PRAGMA user_version = N`. Module load calls `runMigrations()` once before preparing statements.
- Rationale: The schema isn't being touched by anyone but Claude in a few sessions; a folder of SQL files is overkill until a real team is collaborating. Inline TS keeps the schema state machine readable in one place, gives full access to data transforms (the v1→v2 step needs to read old `tickets.question` rows and INSERT into `messages`), and survives `git diff` review without a tool.
- What I'd revisit: When the schema mutates *frequently*, or when a non-Claude developer joins, promote to a `migrations/NNNN_*.ts` folder so changes are reviewable in isolation. Until then, inline is right.

**Decision: Phase 3b — resolved is a terminal state in this prototype. No reopen flow. If a customer disagrees with the resolution outcome, they ask a new question and a new ticket is created.**

**Decision: Phase 4.5 — bot classifies query scope via structured-output JSON in the main LLM call.**
- Considered: (A) structured-output classifier inside the main LLM call; (B) cheap classifier LLM call before retrieval that short-circuits to canned copy; (C) retrieval-distance threshold heuristic.
- Chose: (A). Schema is `{ scope: in_scope_answered | in_scope_gap | out_of_scope, source: docs | resolutions | mixed | none, answer: string }`. Enforced via OpenAI `response_format: json_schema, strict: true`.
- Rationale: one LLM call (latency-neutral), the model classifies with full retrieved-context visibility, and the JSON contract is type-safe. (B) doubles latency for the common in-scope case. (C) is fragile across embedding-model versions and produces false positives in both directions.
- What I'd revisit: if structured-output formatting starts degrading citation quality in the `answer` field, split scope into a tiny pre-call and keep generation free-form. Eval set will catch this.

**Decision: Phase 4.5 — two-tier retrieval, model picks source.**
- Considered: (i) trust the model with both docs + resolutions in context, let it decide which to draw from; (ii) explicit code thresholds ("docs top-distance < 0.5 OR resolutions converge from ≥2 threads under 0.4") gating which tier the LLM sees.
- Chose: (i). `/api/ask` retrieves docs (k=3, tier=docs) and resolutions (k=3, tier=resolution, outcome ≠ incomplete) in parallel, passes both pools to `generate()` with tier labels, model returns `source` in the structured output to declare which it drew from.
- Rationale: brittle distance thresholds in code don't survive embedding model upgrades and produce surprising boundary behaviour. The model with both tiers visible can make context-dependent judgments (e.g. surface tier disagreement explicitly, per the locked CLAUDE.md rule). Eval set covers regressions.
- What I'd revisit: if the model picks weak resolutions over silence too often, switch to (ii) with empirically-tuned thresholds.

**Decision: Phase 4.5 — `agent_flag` replaces `is_known_gap` as a tri-state TEXT column.**
- Considered: keep `is_known_gap` boolean and add `is_out_of_scope` boolean (validated mutually exclusive at the route); use a single TEXT column with enum values (`null | 'knowledge_gap' | 'out_of_scope'`).
- Chose: single TEXT column. Migration v2→v3 backfills `is_known_gap=1` → `agent_flag='knowledge_gap'` then drops the old column.
- Rationale: two booleans permit an impossible-but-unrepresented state ("both flags set"). Single enum column is the natural representation of "pick at most one of these flags." The agent UI's 3-radio picker maps 1:1 to the column values.
- What I'd revisit: if we ever need overlapping flags (e.g. "knowledge gap AND wrong product"), add a separate flag column for the new dimension rather than denormalising into booleans.

**Decision: Phase 4.5 — message-level `refusal_kind` replaces `bot_refused` boolean.**
- Same migration v2→v3 also drops `messages.bot_refused`, adds `messages.refusal_kind TEXT` (`null | 'in_scope_gap' | 'out_of_scope'`) and `messages.answer_source TEXT` (`null | 'docs' | 'resolutions' | 'mixed' | 'none'`).
- Backfill: every existing bot message with `bot_refused = 1` → `refusal_kind = 'in_scope_gap'`. We can't retroactively distinguish past out-of-scope refusals from past gap refusals — assuming gap is the lossless-default (it preserves the existing dashboard counts).

**Decision: Phase 4.5 — out-of-scope tickets are excluded from the deflection-rate denominator AND numerator.**
- Considered: count out-of-scope as deflections (they're self-served, after all); count as non-deflections (a deflection failure); exclude entirely from both sides.
- Chose: exclude entirely. The product never claimed to help with non-webhook questions; counting them either way distorts the headline metric.
- Rationale: deflection rate should measure "of the in-scope questions, how many did we self-serve." Wrong-door traffic is a routing problem, surfaced separately on the dashboard as "Out-of-scope traffic" — different action (fix routing/expectations) than deflection failures (fix docs).
- What I'd revisit: if out-of-scope volume becomes a meaningful fraction (>10%) of total traffic, consider a secondary "wrong-door rate" KPI to make the routing problem more visible.

**Decision: Phase 4.6 — thumbs up/down ratings removed entirely.**
- Removed: `ratings` table (dropped in migration v3→v4), `/api/feedback` route, `Rating` type + helpers from lib/db.ts, `listLowRatedAnswers` admin dashboard table, "Ratings on this ticket" section on admin drill-down, thumbs UI + `rate()` function from customer chat.
- Rationale: solved/incomplete already captures whether the answer was satisfactory at the *ticket* level. The thumbs were measuring answer-quality at the *message* level, which is a different but partially-redundant signal — and one we never reliably acted on (the admin's Low-rated answers table was a soft signal with no follow-up workflow). Cutting two metrics down to one sharpens the product: solved/incomplete is the closure metric, knowledge-gap flags are the docs-quality metric, no third signal needed.
- What I'd revisit: if admins ask "which bot answers consistently miss the mark?" and there's no proxy in solved/incomplete (e.g. customers escalate without bothering to thumb-down), reintroduce a lighter quality signal — maybe a single "this answer was unhelpful" link that just escalates with a tag, no separate rating table.

**Decision: Phase 4.6 — customer owns ticket closure exclusively. Agent and admin cannot resolve.**
- `/api/resolve` now rejects any role !== 'customer'. Agent's "Resolve this ticket" section is gone from `/agent/[id]`. Customer's Mark Solved / Mark Incomplete widget is unchanged.
- Rationale: agents prematurely closing a ticket before the customer verifies the fix corrupts the outcome signal (counts as solved when the customer might have pushed back). Customer-only closure makes the outcome metric mean what it says: "the asker is satisfied." Trade-off accepted: customers who never come back leave the ticket stuck in escalated forever — the admin's queue will show the backlog and the agent can move on.
- What I'd revisit: if "ghosted" tickets become a meaningful fraction (>15%) of escalated queue, add a cron/sweep that auto-closes long-idle escalated tickets as `outcome='stale'` (separate from solved/incomplete) so the metric is honest about "we don't know" without lying.

**Decision: Phase 4.6 — agent flagging split from ticket closure; new `/api/flag` endpoint.**
- Previously: agent set `agent_flag` + `gap_note` as a side-effect of resolving the ticket. Now: agent calls POST `/api/flag` independently while the ticket is escalated. Closure flows through `/api/resolve` (customer-only). The two actions are decoupled.
- Rationale: keeps the customer-only-closure rule clean while preserving the agent's first-hand "this is a docs gap" / "this is out-of-scope traffic" signal. Agent UI on `/agent/[id]` now has two separate sections — "Reply to customer" and "Flag this ticket" (3-radio picker + adaptive note). Flag is editable as long as the ticket is escalated; gets locked along with the rest of the thread when the customer closes.
- What I'd revisit: if agents want to flag tickets they observed but didn't reply on (e.g. admin reassignment scenarios), widen the auth gate. Currently agent-only by route validation.

**Decision: Phase 4.5 — source-selection prompt tightened so the bot picks `source: "resolutions"` when docs are only topically adjacent.**
- Before: the system prompt said "if retrieved docs are absent or off-topic AND resolutions converge, answer from resolutions." In practice the model treated any topically-adjacent docs chunk as cite-worthy, so it nearly always picked `source: "mixed"` even when the docs didn't actually address the question (e.g. customer asks "how do I send a webhook to Stripe", docs about receiving webhooks get cited as padding).
- After: prompt now says "cite a chunk only when it directly answers the question, not when it is merely topically adjacent." Plus a worked example for the reverse-direction-misconception case. Definitions of `docs` / `resolutions` / `mixed` sharpened around what each source must contribute.
- Verified: "How do I send a webhook to Stripe?" → `source: resolutions`, answer led by "Per past resolutions by the team:" + closing "If your case differs, you can still talk to a person." escalation hint. "How do I implement idempotency?" → same pattern, drew from `res-009-idempotency-keys.md`. Docs-direct questions (signature verification) still use `source: docs` or `mixed` where appropriate.
- Rationale: the user's spec was explicit — when resolutions are the actual source of the answer and docs are only topically adjacent, the bot should answer from resolutions with the locked framing, not pad with adjacent docs citations. The model was technically capable; it just needed sharper instructions about what counts as "directly answering."
- What I'd revisit: if the model swings the other way (picks `resolutions` when docs actually do directly answer), reintroduce a softer phrasing. The eval set should cover both directions.

**Decision: Phase 4.5 — out-of-scope refusal copy redirects without offering human escalation.**
- The locked refusal copy in CLAUDE.md applies only to `in_scope_gap`. New out-of-scope copy: "I help with Stripe webhook questions — signatures, retries, idempotency, event payloads, the closed-loop with the support team. Your question is outside that scope. For other Stripe topics, try the main Stripe docs at https://docs.stripe.com. For non-Stripe questions, this isn't the right tool."
- Rationale: routing an out-of-scope question to the team wastes everyone's time and corrupts the deflection-failure signal. Honest redirect ("try docs.stripe.com") is better UX than escalation that goes nowhere.
- What I'd revisit: if the redirect copy reads dismissive in real demos, soften the phrasing. The structural decision (no escalation CTA) stays.

**Decision: Phase 4 polish — `lib/retrieve.ts` casts to Chroma's exported `Where` type.**
- Before: `where as Record<string, unknown>` — passed dev but failed `next build` because Chroma's Where is a discriminated union, not a generic record.
- After: `import type { Where } from "chromadb"` + `where as Where`. `tsc --noEmit` is now clean.
- Why this matters: `npm run build` will be needed for submission packaging; carrying a known type error there is a footgun under deadline.

**Decision: Phase 4 polish — `/api/resolve` reports actual Chroma embed outcome, not just "we tried."**
- Before: response sent `embedded: hasAgentMessages` — i.e. "did we attempt to embed", not "did it succeed." If Chroma was down at resolve time, the agent UI saw `embedded: true` while the DB recorded `embedded_to_chroma=0`. Silent divergence.
- After: response sends `embed_attempted: hasAgentMessages` AND `embedded: <actual Chroma result>`. The local variable that drives the DB write and the response is now the same value.
- Why this matters: the closed-loop is the product's differentiator; lying to the agent about whether their resolution actually joined the corpus undermines the loop's trust model. The fix is also a precondition for the re-embed script (next decision) — operators need an honest signal of when re-embedding is needed.

**Decision: Phase 4 polish — `scripts/reembed-pending.ts` re-pushes resolutions where the initial Chroma embed failed.**
- Considered: (a) a script (runnable as `npm run reembed-pending`); (b) an admin "Re-embed" button on the drill-down resolution-metadata section; (c) accept that failed embeds stay broken forever.
- Chose: (a) the script.
- Rationale: (c) is unacceptable because a single Chroma blip permanently strands a resolution outside the closed loop. (b) would reverse the Phase 4 "admin drill-down is a strictly read-only mirror, no override actions" decision I just locked in — a real scope reversal for a corner case. (a) ships fast, doesn't touch any locked decision, and is composable into a future deploy/demo-prep checklist. Trade-off: it's a manual step the operator has to remember to run; if that becomes painful in practice, we'd revisit by promoting it to a cron or to a UI button.
- What I'd revisit: if the failure happens often enough that "remember to run the script" becomes friction, build it into a deploy hook or a `npm run pre-demo` aggregate.

**Decision: Phase 4 — deflection rate excludes open tickets from numerator and denominator.**
- Considered: (a) literal brief reading where open tickets count as deflections (per the original spec); (b) exclude open from both sides so the metric reports "rate among decided tickets."
- Chose: (b). Denominator = tickets where `status != 'open'`; numerator = resolved-without-escalation (status='resolved' AND no agent messages).
- Rationale: Open tickets are pending — counting them as wins inflates deflection in early days when most tickets haven't been touched yet. Excluding them gives a stable "of the decided population, what fraction was self-served" — the metric reads honestly even when most tickets are still in flight. The "of decided questions" wording on the card surface preserves that semantic.
- What I'd revisit: If pending tickets become rare in real use (most are resolved quickly), the difference between the two definitions vanishes and either is fine. Could expose both as a hover/tooltip if anyone asks.

**Decision: Phase 4 — admin dashboard metric set picks deflection + outcomes + closed-loop counter as headline; drops resolution-volume-by-agent.**
- Considered: Add a "resolutions by agent" leaderboard or per-agent throughput card; include average-time-to-resolution; include rating averages per agent.
- Chose: Four KPIs only — total tickets, deflection rate, resolution outcomes (solved/incomplete split), resolutions embedded as knowledge.
- Rationale: The headline metrics should answer "is the product working" — not "who's pulling their weight." Per-agent stats are ops/people-management questions, not product questions, and they're noisy at small N (one or two agents). The four picked KPIs map directly to the product hypothesis: (i) volume → does anyone use it; (ii) deflection → does the bot help; (iii) outcomes → when humans are needed, do they close cleanly; (iv) embedded → is the closed-loop actually growing the corpus.
- What I'd revisit: If the team scales past a handful of agents, a per-agent throughput / quality view becomes useful. Bolt-on, not core.

**Decision: Phase 4 — knowledge gaps surfaced as one combined table, agent-flagged ranked above bot-detected.**
- Considered: Two side-by-side tables ("Bot refusals" + "Agent-flagged gaps"); one combined table with source badges.
- Chose: One combined table. Source column has a small pill ("Agent flagged" indigo / "Bot detected" slate). Agent-flagged rows sort first, then bot-detected by occurrence count desc.
- Rationale: From the admin's POV, both signals point at the same thing — "the docs don't cover this." Forcing the admin to scan two tables and mentally union them is friction. Agent-flagged is the higher-confidence signal (an agent saw it firsthand, wrote a note), so it leads; bot refusals are the volume signal underneath.
- What I'd revisit: If admins want to filter to "agent-only" or "bot-only" view (e.g., to triage docs work by certainty level), add a toggle. Not needed at MVP scale.

**Decision: Phase 4 — admin ticket drill-down is a read-only mirror of the agent view; no admin override controls.**
- Considered: Give admin the ability to re-resolve, override outcome, edit gap note, or force re-embedding a resolution.
- Chose: Strictly read-only. Admin can navigate to any ticket, see the full conversation + ratings + resolution metadata, but cannot mutate.
- Rationale: Override controls demand an audit log (who-overrode-what-when) and a clear story about Chroma re-sync when an outcome is flipped post-hoc. That's a meaningful chunk of work for a behaviour ("admin corrects a misclassified resolution") that's plausibly not even needed at MVP scale. Read-only ships fast and removes the temptation to silently mutate state mid-demo.
- What I'd revisit: If admins regularly find misclassifications, add a single "re-tag outcome" action with explicit Chroma re-embed and an audit row. Don't add it speculatively.

**Decision: customer may have multiple open tickets simultaneously; no auto-close on new question.**
- Considered: (a) auto-resolve the previous open ticket as solved when the customer asks a new question, (b) gate the new-question UX behind "you have an open ticket — resolve it first?", (c) accept multiple opens.
- Chose: (c).
- Rationale: auto-close inferring solved or incomplete from "the customer asked something else" is a guess and would corrupt the outcome signal that drives Chroma embedding and admin analytics. Forcing the customer to resolve first removes agency for the common case of "I want to ask something unrelated." Multiple open tickets is the honest representation of real-world support interactions, where customers ask things and move on without explicit closure.
- What I'd revisit: a soft "you have N open tickets" hint on the sidebar header if it becomes UX clutter for real users. For MVP demo with sub-10 tickets, not needed.

**Decision: resolve widget (Solved/Incomplete) remains visible on refusal-style bot responses.**
- Considered: hide the resolve widget when bot_refused = 1 and require either escalation or no action; show only the Incomplete option on refusals; leave both options visible.
- Chose: leave both options visible.
- Rationale: a refusal is not always unhelpful. The structured refusal offers three options (talk to a person, try a related guide, get notified). If the customer follows option 2 and resolves their question elsewhere, Solved is a legitimate close. Forcing escalation or hiding closure removes customer agency. The semantic awkwardness ("Solved" on a refusal) is minor; the alternative — choosing for the customer — is worse.
- What I'd revisit: if rating data showed customers frequently marking Solved on refusals, would investigate whether the refusal copy needs to be more decisive, or whether the customer is closing out of fatigue rather than satisfaction.

**Decision: Phase 3b — seeded resolutions retroactively tagged as `outcome='solved'`.**
- Considered: Backfill the existing seeded resolution chunks with `outcome='solved'`; change the customer-side retrieval filter to admit `outcome IN ('solved', null)`; leave seeds untagged and accept that the customer bot won't surface them.
- Chose: Backfill. Wipe-and-reseed `tier='resolution'` chunks via a one-off `scripts/wipe-resolution-tier.ts` + the updated `scripts/seed-resolutions.ts` which now writes `outcome: 'solved'` on every chunk.
- Rationale: The seeded past resolutions are curated examples of resolutions that worked — otherwise they wouldn't be useful as reference material. Tagging them `solved` aligns with that assumption and keeps the customer retrieval filter simple (`{outcome: { $ne: 'incomplete' }}`) instead of bolting on null-handling.
- What I'd revisit: If we ever add seeded "known dead-end" resolutions specifically as agent-only references, those would seed with `outcome='incomplete'`.

**Decision: Phase 3b — `RetrievalFilters` keeps named fields with an inline operator escape hatch.**
- Considered: Refactor to a general Chroma-style where object (`Record<string, scalar | {$op: val}>`); keep typed named fields and accept `outcome?: string | { $ne: string }`.
- Chose: Named fields with an operator-or-scalar union for `outcome` only. `tier` stays a plain string.
- Rationale: The two filter fields actually used (`tier`, `outcome`) have stable, well-known shapes. Naming them gives autocompletion, refuses junk filters at the type level, and keeps the call sites readable (`{ outcome: { $ne: 'incomplete' } }`). The general where-object form is more extensible but loses these guarantees and pushes Chroma-schema knowledge to every caller. If a third operator-needing field appears, we widen this type at that point.
- What I'd revisit: If filters grow past three fields, or if we need `$or` across multiple fields, swap to the general form.

**Decision: Phase 3a — pre-escalation closes do not trigger Chroma embedding.**
- Considered: Embed every resolved ticket regardless of escalation; embed only when there's agent-authored content; embed pre-escalation closes as a separate tier.
- Chose: Only embed when there's at least one agent message on the ticket. Pre-escalation closes still record `tickets.resolution_outcome` so the admin dashboard can count them, but they don't add anything to Chroma.
- Rationale: Pre-escalation = the bot answered, the customer marked solved/incomplete, no human ever touched it. Embedding the bot's own answer back into Chroma would create a feedback loop (the bot would start retrieving its prior answers as if they were team-authored resolutions). The actual signal — "the customer found this useful or not" — is captured by the rating + outcome columns, not by embedding.
- What I'd revisit: If we ever want to surface highly-rated bot answers as canonical answers, that's a separate "promotion" step, not the resolution flow.

**Decision: Phase 2b ships with single-question tickets (one customer question, one bot answer, optional escalation). Multi-message conversation threads after escalation will be added in Phase 3 alongside the resolution flow.**
Considered:
(a) Single-shot tickets — customer asks once, bot answers, escalation goes to agent who writes one resolution, ticket closes.
(b) Full conversation continuity — every interaction (customer-bot pre-escalation, customer-agent post-escalation) is part of a continuous thread that persists across reloads.
(c) Hybrid — single-shot pre-escalation (one Q, one A), multi-message thread post-escalation between customer and agent until either party marks resolved.
Chose: (c). Pre-escalation stays one-shot to keep the bot's retrieval simple (no multi-turn RAG). Post-escalation becomes a real back-and-forth so the customer isn't stuck if the agent's first reply doesn't help. The ticket only closes when either party explicitly marks it resolved.
Implication for Phase 3: a new messages table will be introduced. Tickets table becomes thread-metadata; question, bot_answer, bot_refused, retrieved_chunks migrate into messages rows. The /api/ask endpoint will write two messages per call (customer + bot) instead of writing to ticket columns. A new /api/messages endpoint will handle post-escalation message append. A new /api/resolve endpoint will handle close-with-outcome.
Also for Phase 3: resolution close requires an outcome — solved or incomplete. Solved resolutions get embedded into Chroma as tier='resolution', outcome='solved', visible to the bot for customer queries. Incomplete resolutions get embedded as tier='resolution', outcome='incomplete' but filtered out of customer-facing bot retrieval — they remain visible in the agent's similar-resolutions panel so agents can see past dead ends.
What I'd revisit: full conversation continuity if the product evolved beyond MVP into a sustained-engagement support tool. For an evaluation prototype, Phase 3's hybrid is the right scope.
