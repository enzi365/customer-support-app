# Resolution res-2024-11-08: stripe listen errors and ngrok alternatives

Date: 2024-11-08
Tags: local-dev, stripe-cli, ngrok, signing-secret

## Customer question
I'm trying to test webhooks locally with the Stripe CLI but `stripe listen --forward-to localhost:3000/webhook` either fails to start or doesn't forward events. Sometimes I see "address already in use".

## Resolution
A handful of common causes:

1. **Port collisions**: another `stripe listen` process is already running. Check with `ps aux | grep stripe` and kill stale instances. The CLI doesn't always clean up on Ctrl-C if the parent shell crashed.

2. **Wrong signing secret**: `stripe listen` prints a new webhook signing secret on every start (looks like `whsec_...`). This is NOT your dashboard webhook secret — it's a CLI-local one, regenerated per session. Update your local env with the printed value each time you restart `stripe listen`. This catches a lot of people because the verification error looks identical to a body-parser bug (see res-2024-09-03).

3. **Firewall on macOS**: if the CLI prompts for permission and you dismiss it, subsequent runs silently fail. Reset by going to System Settings > Privacy & Security and re-allowing the stripe CLI.

4. **Alternative — ngrok**: for longer sessions or sharing a webhook URL with a remote teammate, ngrok still works. Run `ngrok http 3000` and configure a real webhook endpoint in the Stripe dashboard pointing at the ngrok URL. The downside is each event counts against your live/test event volume, and you have to manually delete the endpoint when you're done.

For day-to-day dev, `stripe listen` is much cleaner — just remember to update the signing secret each restart, and don't leave stale CLI processes around.
