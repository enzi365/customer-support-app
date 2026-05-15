import { retrieve } from "../src/lib/retrieve";

const QUERIES = [
  'How do I verify a webhook signature?',
  'What happens if my endpoint returns a 500?',
  'How do I test webhooks locally?',
  'How do I implement idempotency for webhooks?',
  'Webhook signature verification keeps failing intermittently',
  'What is the cryptocurrency holdings policy?', // negative test — distances should be visibly larger
];

async function main() {
  for (const q of QUERIES) {
    const chunks = await retrieve(q, 3);
    console.log(`\nQ: ${q}`);
    chunks.forEach((c) =>
      console.log(`  - ${c.filename} (dist=${c.distance.toFixed(3)}, tier=${c.tier})`)
    );
  }
}

main().catch(console.error);