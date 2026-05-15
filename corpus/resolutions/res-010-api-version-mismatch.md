# Resolution res-2025-03-05: Webhook event shape doesn't match current API version

Date: 2025-03-05
Tags: api-version, event-format, dashboard, upgrades

## Customer question
Our application uses Stripe API version `2024-12-18` but the webhook events arriving look like an older format — fields we expect are missing or renamed. We've checked our outgoing API calls and they're correctly versioned.

## Resolution
Webhook endpoints have their **own API version**, separately from the API version used in your application code. When the webhook endpoint was originally created, it was pinned to whatever API version was current at the time — and it stays pinned. Stripe sends events to that endpoint in that version's shape, regardless of what version your application's outbound API calls use.

To check and fix:
1. Go to **Developers > Webhooks > [your endpoint]**.
2. Look at the "API Version" field. If it's older than your application's version, that's the mismatch.
3. You can update the endpoint's version. **Warning**: this changes the event shape for all future deliveries to this endpoint. Test in test mode first.

The reason for this design: if Stripe just used "latest" for all webhooks, every API version upgrade would silently break integrations that depend on event shape. Pinning provides stability — you opt into upgrades explicitly when you're ready.

When upgrading the endpoint version:
- **Read the API changelog** for the version you're moving to (Stripe maintains one at the docs site).
- **Test thoroughly in test mode first** — fire test events with `stripe trigger` and inspect the shape vs. what your handler expects.
- **For high-stakes integrations**, some teams run two webhook endpoints in parallel during transition: one on old version, one on new, with different routes in their app. Cutover happens after the new path is verified to handle the new shapes correctly. Then the old endpoint gets disabled.

We see this most often when a team upgrades their server-side Stripe SDK to a new major version and forgets that webhooks need to be upgraded separately. The SDK upgrade affects outgoing API calls; the webhook endpoint version affects incoming event shapes. Two independent settings.
