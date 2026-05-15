// One-off cleanup: remove every chunk tagged tier='resolution' from Chroma.
// Run before re-running `npm run seed-resolutions` so the re-seed populates
// chunks with the new outcome='solved' metadata. Test-artifact resolution
// threads from earlier phases are also wiped — that's intentional, they were
// for verification only.

import { getCollection } from "../src/lib/chroma";

async function main() {
  const collection = await getCollection();
  const matching = await collection.get({ where: { tier: "resolution" } });
  const ids = matching.ids ?? [];
  console.log(`Found ${ids.length} chunks tagged tier='resolution'`);
  if (ids.length === 0) {
    console.log("Nothing to delete.");
    return;
  }
  await collection.delete({ ids });
  console.log(`Deleted ${ids.length} chunks.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});