# Resolution res-2024-08-22: Webhook endpoint not receiving events in one mode

Date: 2024-08-22
Tags: test-mode, live-mode, dashboard-configuration, signing-secret

## Customer question
I set up a webhook endpoint and tested it with `stripe trigger` in the CLI — works fine. But our test mode integration in the actual product isn't hitting the endpoint at all. We've checked the URL is correct.

## Resolution
Test mode and live mode have completely separate webhook endpoint configurations in the Stripe dashboard. When you add an endpoint via the dashboard, you're adding it to whichever mode the dashboard toggle is set to. It's easy to miss.

To check: go to **Developers > Webhooks**, look at the toggle in the top-left of the dashboard. The list of endpoints shown is ONLY for that mode. The same URL needs to be added separately to test mode and live mode if you want both to deliver to it.

The signing secrets are also different per mode — test mode and live mode endpoints have different `whsec_` values even when configured at the same URL. So your verification code needs to use whichever secret matches the mode of the request that arrived.

Common patterns we've seen people use to handle this:
- Maintain two env vars (`STRIPE_WEBHOOK_SECRET_LIVE` and `STRIPE_WEBHOOK_SECRET_TEST`) and pick based on a heuristic (e.g., the API key prefix `sk_test_` vs `sk_live_`).
- Or: maintain a single env var per environment, and configure only one endpoint per environment (test mode endpoint in staging, live mode endpoint in prod).

We see this confusion most often when a customer has been testing successfully in live mode (with small real charges) and then tries to debug a flow in test mode and assumes the webhook will "just work" — it won't, the endpoint doesn't exist in test mode until you add it.
