# Resolution res-2024-12-04: How to send a webhook to Stripe from our application

Date: 2024-12-04
Tags: misconception, direction, api-vs-webhooks

## Customer question
We want to notify Stripe when an event happens in our application (e.g., when a user does X). How do we send a webhook to Stripe?

## Resolution
Webhooks in Stripe go in one direction only: **Stripe sends events TO your application** when something happens in your Stripe account (a charge succeeds, a subscription renews, etc.). They are not a way for your application to send data TO Stripe.

If you want your application to tell Stripe about something, you use the Stripe API directly. For example:
- To record a payment: use the Payment Intents API or Charges API
- To update a customer: use the Customers API
- To create an invoice: use the Invoices API
- To create an event your own system needs to react to: just call the relevant API and Stripe will fire the resulting webhook to your own endpoint

The mental model that helps: webhooks are Stripe's way of telling you *"something happened on our side."* If you want to make something happen on Stripe's side, you call their REST API.

This question comes up several times a month. It usually originates from someone reading webhook docs in isolation and assuming bidirectional flow because the word "webhook" sounds neutral. In Stripe's architecture they're always outbound from Stripe.

If the customer's actual underlying goal is something like *"trigger an action in Stripe when something happens in our app"*, point them to the API reference for the relevant resource — not to webhook configuration.
