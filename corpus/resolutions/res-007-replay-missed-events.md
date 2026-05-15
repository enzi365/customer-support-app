# Resolution res-2024-09-30: Replaying webhook events during/after an outage

Date: 2024-09-30
Tags: ops, replay, events-api, outage-recovery, event-destinations

## Customer question
Our webhook endpoint was down for ~6 hours last night. Stripe will have retried events but eventually given up. How do we recover the missed events?

## Resolution
A few options, depending on volume and how recent the outage was:

**1. From the dashboard (small scale).** Go to Developers > Webhooks > your endpoint > scroll to the event log. You can manually click "Resend" on individual events. Practical for tens of events, not thousands.

**2. Via the events list API (larger scale).** Use `stripe.events.list({ created: { gte: <outage_start>, lte: <outage_end> } })` to enumerate everything that happened in the outage window. Then process each one in your application directly — you can bypass the webhook signature verification (you already trust this code path running on your own backend) and run your handlers on the event objects you fetched.

```js
const events = await stripe.events.list({
  created: { gte: 1727712000, lte: 1727733600 }, // unix timestamps
  limit: 100,
});
for await (const event of events.autoPagingEach()) {
  await handleEvent(event); // your existing handler logic
}
```

**3. Event Destinations replay (if migrated).** If you've moved to Stripe's newer Event Destinations system rather than legacy webhooks, there's a built-in replay UI for windows of failed deliveries. Saves you writing the script above.

**Important caveat:** any of these will re-deliver events your application may have already processed (if the outage was partial). Your handlers MUST be idempotent — usually by keying on `event.id` stored in a DB — or you'll double-process. See res-2025-01-22 on idempotency patterns.

Note that event history is retained for **30 days**. Anything older than that is unrecoverable via these methods — you'd have to reconstruct from your own logs or from the resource state on Stripe's side (e.g., re-list charges or subscriptions and reconcile).
