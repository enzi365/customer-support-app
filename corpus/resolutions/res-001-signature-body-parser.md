# Resolution res-2024-09-03: Webhook signature verification fails intermittently

Date: 2024-09-03
Tags: signatures, body-parser, express, raw-body

## Customer question
We're getting intermittent signature verification failures on our /webhook endpoint. Some events verify fine, others fail with "No signatures found matching the expected signature for payload." We're using `stripe.webhooks.constructEvent()` correctly with the right secret.

## Resolution
The most common cause we see for this: Express's default body-parser (or similar JSON middleware) parses the request body as JSON before the webhook handler runs. `constructEvent()` requires the RAW request body — byte-for-byte what Stripe signed. Once a JSON parser has touched it and re-serialized, the bytes no longer match.

The fix is to capture the raw body before any parsing middleware runs. In Express:

```js
app.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const event = stripe.webhooks.constructEvent(
    req.body,                                   // Buffer of raw bytes
    req.headers['stripe-signature'],
    endpointSecret
  );
  // ...
});
```

The intermittency confuses customers because they assume the verification logic itself is buggy. In reality, some requests bypass the middleware (different Content-Type, route ordering, etc.) which masks the issue for some events but not others.

We see this roughly twice a week from new integrators. The Stripe docs do mention "use raw body" in the verification guide but don't lead with it as the common cause of intermittent failures.
