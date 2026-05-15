# Resolution res-2025-01-22: How to implement idempotency for webhook handlers

Date: 2025-01-22
Tags: idempotency, deduplication, database, event-id

## Customer question
The docs mention idempotency for webhook handlers but don't show a concrete implementation. How are teams actually doing this?

## Resolution
The simplest and most reliable pattern: use the event's `id` field (looks like `evt_1NaB2c3D4e5F6g7H8i9J0`) as a UNIQUE key in a `processed_events` table in your database.

Pseudo-code for a typical handler:

```js
async function handleWebhook(event) {
  // Try to insert event.id into processed_events.
  // If it already exists (unique constraint violation), skip the work.
  const inserted = await db.processed_events
    .insert({
      id: event.id,
      type: event.type,
      processed_at: new Date(),
    })
    .onConflictDoNothing();

  if (!inserted) {
    // We've already processed this event.
    return { status: 200 };
  }

  // First time seeing this event — run the actual handler logic.
  await doTheWork(event);
  return { status: 200 };
}
```

A few notes:

- **Use a database-level UNIQUE constraint** on event.id. Application-level checking (read-then-write) has race conditions under load. The database is the natural place to enforce "process this exactly once."
- **This works for all webhook event types** — event.id is globally unique across all of Stripe's event types.
- **Retention**: event IDs are unique permanently. Realistically, keep `processed_events` rows for at least 30 days (matches Stripe's event retention window for replay scenarios). Longer is fine; row size is small.
- **Pair this with res-2024-10-17** (return 200 only after committing) and you cover the dominant failure modes — both lost events AND double-processed events.

The Stripe docs cover the concept of idempotency but don't show this concrete shape. This is what most well-architected webhook integrations look like in production.
