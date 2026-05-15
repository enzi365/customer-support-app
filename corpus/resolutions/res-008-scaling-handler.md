# Resolution res-2025-02-14: Single webhook endpoint overwhelmed under high event volume

Date: 2025-02-14
Tags: scaling, performance, endpoint-design, queueing

## Customer question
We have one webhook endpoint that handles everything (charges, subscriptions, customers, disputes, etc.). During a traffic spike last week it was completely overwhelmed — handler latency climbed, Stripe timeout retries piled on, and we lost some events. How do we structure this for scale?

## Resolution
A few patterns that help, roughly in order of bang-for-buck:

**1. Split endpoints by event type / domain.**

Rather than one `/webhook` handling everything, set up `/webhooks/payments`, `/webhooks/subscriptions`, `/webhooks/disputes` etc. In the Stripe dashboard, configure each endpoint to receive only the relevant event types. This:
- Distributes load across more handlers (especially helpful if you're deployed serverless)
- Lets you scale and deploy them independently
- Makes failure isolation easier — a bug in subscription handling doesn't take down payment processing

**2. Filter event types at Stripe, not in your code.**

Don't subscribe an endpoint to "all events" if you only care about 12 of them. Configure the exact event list in the dashboard. Stripe won't deliver the others, reducing your incoming volume by the unsubscribed events. Surprisingly common to find people doing significant code-level filtering of events they never needed to receive.

**3. Make the handler dumb: accept, queue, return 200 — but durably.**

The handler's job is to write the event to a durable queue (Redis, SQS, your DB) and return 200. The actual business logic runs in workers. Critically, the "write to queue" step must complete before returning 200; otherwise you'll lose events on worker failures (see res-2024-10-17).

**4. Backoff your downstream calls.**

If your handler makes API calls (to Stripe or elsewhere) and those fail under load, don't loop-retry inside the handler — that amplifies the latency. Fail fast and let Stripe's retry mechanism do the spacing.

For most teams, options 1 + 2 alone handle the load. Option 3 (queue-based architecture) is for sustained-high-volume cases where you're processing >100 events/sec.
