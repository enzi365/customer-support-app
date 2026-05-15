## v2 — Standard RAG with structured refusal (Phase 1)
Date: [today]
Used in: lib/generate.ts

[paste the full v2 prompt above]

### Rationale for v1 → v2
- Pivoted corpus from Basecamp employee handbook to Stripe webhook docs.
- Removed tier-labelling and contradiction-surfacing rules (scoped down per decisions.md entry on provenance feature).
- Added structured refusal with three explicit options. First option ("Talk to a person") implements the hybrid escalation decision — the refusal itself is the launchpad to human support.
- Kept citation rule and "use only provided context" rule from v1.

### Validation pending
- Run `npm run eval` after the prompt swap. Check that all refusal-test cases trigger the structured format, not flat declines.
- Check that Q01-style content questions still produce concise cited answers.