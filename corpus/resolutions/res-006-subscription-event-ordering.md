# Resolution res-2025-01-09: invoice.paid arriving before customer.subscription.updated

Date: 2025-01-09
Tags: subscriptions, event-ordering, race-conditions, billing

## Customer question
When a subscription renews, we sometimes see `invoice.paid` arriving before `customer.subscription.updated`. Our code assumes the subscription has the latest period info when `invoice.paid` fires, but sometimes it doesn't. Is this a Stripe bug?

## Resolution
Not a bug. **Webhook event delivery isn't ordered.** Stripe doesn't guarantee that events fire in any particular sequence, even when one logically precedes the other. Multiple events from a single API operation can be delivered in any order, sometimes seconds apart, occasionally even minutes apart under load.

This is especially common with subscription lifecycle events because a single billing cycle generates several events (`customer.subscription.updated`, `invoice.created`, `invoice.paid`, `payment_intent.succeeded`, etc.) and they go out roughly concurrently.

The pattern that works: **don't rely on event ordering**. Each event handler should be idempotent and should fetch the current state of related objects from the API when it needs them. For example, in your `invoice.paid` handler, if you need the subscription's current period, do:

```js
const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
// now subscription.current_period_end is authoritative
```

Don't assume the locally-stored subscription has been updated by your `subscription.updated` handler yet — it might not have arrived.

For especially state-sensitive flows (e.g., dunning, access control on paid features), some teams build a small "reconciler" that polls the Stripe API every N minutes and corrects any drift from webhook-based state. Less elegant but bulletproof against ordering races.

The general principle: webhooks are best treated as triggers ("something changed, go look"), not as a source of truth for state. The API is the source of truth.
