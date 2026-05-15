# Eval results

- Run at: 2026-05-15T14:49:56.905Z
- Prompt version: v2
- Eval set: tests/eval_set.yaml (20 questions)

## Aggregate

- Overall: **15/20** passed
- standard: 12/12
- resolution: 2/3
- refusal: 1/3
- hybrid: 0/2

- Refusal precision (expected-refusal cases that refused): 1/3 (33%)
- False refusals (non-refusal questions that refused): 0

## Per-question results

| ID | Category | Pass | Keywords | Sources found | Note |
| --- | --- | --- | --- | --- | --- |
| Q01 | standard | ✓ | 2/4 | 2/3 | 2/4 keywords, sources: [webhooks.md, webhooks-quickstart.md] |
| Q02 | standard | ✓ | 3/4 | 1/1 | 3/4 keywords, sources: [webhooks.md] |
| Q03 | standard | ✓ | 5/5 | 1/2 | 5/5 keywords, sources: [webhooks.md] |
| Q04 | standard | ✓ | 3/5 | 1/1 | 3/5 keywords, sources: [webhooks.md] |
| Q05 | standard | ✓ | 2/5 | 2/2 | 2/5 keywords, sources: [webhooks.md, webhooks-quickstart.md] |
| Q06 | standard | ✓ | 2/5 | 1/1 | 2/5 keywords, sources: [webhooks.md] |
| Q07 | standard | ✓ | 4/5 | 1/1 | 4/5 keywords, sources: [webhooks.md] |
| Q08 | standard | ✓ | 2/4 | 1/2 | 2/4 keywords, sources: [webhooks.md] |
| Q09 | standard | ✓ | 3/5 | 1/1 | 3/5 keywords, sources: [event-destinations.md] |
| Q10 | standard | ✓ | 2/5 | 1/2 | 2/5 keywords, sources: [webhooks.md] |
| Q11 | standard | ✓ | 3/5 | 1/1 | 3/5 keywords, sources: [connect-webhooks.md] |
| Q12 | standard | ✓ | 3/5 | 1/1 | 3/5 keywords, sources: [climate-orders-webhooks.md] |
| Q13 | resolution | ✓ | 2/5 | 1/1 | 2/5 keywords, sources: [res-001-signature-body-parser.md] |
| Q14 | resolution | ✗ | 0/5 | 0/1 | only 0/5 keywords matched (need 2); no expected source cited in [brackets] |
| Q15 | resolution | ✓ | 2/5 | 1/1 | 2/5 keywords, sources: [res-008-scaling-handler.md] |
| Q16 | refusal | ✗ | — | — | expected refusal, but response did not start with REFUSAL_PREFIX |
| Q17 | refusal | ✗ | — | — | expected refusal, but response did not start with REFUSAL_PREFIX |
| Q18 | refusal | ✓ | — | — | response started with REFUSAL_PREFIX |
| Q19 | hybrid | ✗ | 1/6 | 2/3 | only 1/6 keywords matched (need 3) |
| Q20 | hybrid | ✗ | 2/6 | 2/3 | only 2/6 keywords matched (need 3) |

## Failure details

### Q14 (resolution) — only 0/5 keywords matched (need 2); no expected source cited in [brackets]

**Question:** How do I actually implement idempotency in my webhook handler so the same event doesn't get processed twice? Looking for a concrete pattern, not just the concept.

**Scope/source:** `in_scope_answered` / `docs`

**Missing keywords:** event.id, UNIQUE constraint, processed_events, deduplication, database

**Missing expected sources (none cited):** res-009-idempotency-keys.md

**Sources cited in answer:** webhooks.md

**Bot response:**

```
Webhook endpoints might receive the same event more than once, so Stripe recommends guarding against duplicate receipts by logging the event IDs you’ve already processed and skipping any already-logged events [webhooks.md]. Stripe also recommends handling events asynchronously with a queue to avoid scalability issues during delivery spikes [webhooks.md].
```

### Q16 (refusal) — expected refusal, but response did not start with REFUSAL_PREFIX

**Question:** How do I configure my Stripe Tax integration to receive a webhook when a sale crosses the threshold for a new tax jurisdiction so I can register there?

**Scope/source:** `out_of_scope` / `none`

**Bot response:**

```
I help with Stripe webhook questions — signatures, retries, idempotency, event payloads, the closed-loop with the support team. Your question is outside that scope. For other Stripe topics, try the main Stripe docs at https://docs.stripe.com. For non-Stripe questions, this isn't the right tool.
```

### Q17 (refusal) — expected refusal, but response did not start with REFUSAL_PREFIX

**Question:** What's the recommended way to handle Stripe Radar review events (review.opened, review.closed) in my application — what webhook payload do I get and what should my handler do?

**Scope/source:** `in_scope_answered` / `docs`

**Bot response:**

```
Stripe sends webhook events to your app over HTTPS as a JSON payload that includes an Event object [webhooks.md]. The docs say to create a webhook endpoint handler to receive event data POST requests, test it locally with the Stripe CLI, create an event destination, and secure the endpoint [webhooks.md].
```

### Q19 (hybrid) — only 1/6 keywords matched (need 3)

**Question:** Our system is receiving the same webhook event multiple times — same event ID, processed more than once. What's causing the duplicates and what should we do about it?

**Scope/source:** `in_scope_answered` / `mixed`

**Missing keywords:** retry, idempotency, event.id, return 200, timeout

**Missing expected sources (none cited):** res-009-idempotency-keys.md

**Sources cited in answer:** webhooks.md, res-002-200-too-early.md

**Bot response:**

```
Webhook endpoints might receive the same event more than once, so you should guard against duplicate receipts by logging the event IDs you’ve already processed and skipping any already-logged events [webhooks.md]. In some cases, Stripe can generate two separate Event objects that refer to the same underlying object change; to identify those duplicates, use the ID of the object in `data.object` together with the `event.type` [webhooks.md]. Per a past resolution by the team: returning `200` immedi…
```

### Q20 (hybrid) — only 2/6 keywords matched (need 3)

**Question:** Our webhook endpoint was down for about six hours overnight. How do we recover the events that Stripe tried to deliver while we were offline?

**Scope/source:** `in_scope_answered` / `mixed`

**Missing keywords:** events list, 30 days, retention, idempotent

**Missing expected sources (none cited):** event-destinations.md

**Sources cited in answer:** webhooks.md, res-007-replay-missed-events.md

**Bot response:**

```
Stripe will retry event deliveries for up to three days in live mode, with exponential backoff, and in sandbox it retries three times over a few hours [webhooks.md]. If your endpoint was down overnight, you can recover missed events by going to Developers > Webhooks > your endpoint and manually clicking **Resend** on individual events in the event log, which is practical for tens of events but not thousands [res-007-replay-missed-events.md].
```

