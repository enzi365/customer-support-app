# Resolution res-2024-10-17: Webhook handler returns 200 but work isn't completing

Date: 2024-10-17
Tags: idempotency, async-work, retries, race-conditions

## Customer question
We're seeing some events get processed multiple times in our system, and other events seemingly lost entirely. Our handler returns 200 immediately and queues the work asynchronously. The duplicates have the same event ID. Why?

## Resolution
This pattern looks fine on the surface but creates a subtle race condition.

When you return 200 before committing the work, Stripe marks the event as delivered. If the queued work then fails (network blip, worker crash, deploy mid-job), Stripe doesn't know — it already saw 200. Stripe won't retry. Your work is lost.

The other half: if your handler is slow and Stripe's 30-second timeout fires before you return 200, Stripe DOES retry. If you've meanwhile queued the work successfully, you now process the same event twice.

So you can simultaneously lose some events AND process others twice. Both modes manifest in the same codebase.

The fix is to commit the work synchronously where possible, OR use idempotency at the work level (see res-2025-01-22 on using event.id as a database key). Returning 200 should mean "this work is durably recorded," not "I'm thinking about it."

If you genuinely need async processing for slow work, the safe pattern is:
1. Synchronously insert the event into your DB (deduplicated on event.id with a UNIQUE constraint)
2. Return 200
3. A worker picks up the queued row and processes it separately

That way 200 means "we have it"; the actual work happening later doesn't risk loss because the event is durable.
