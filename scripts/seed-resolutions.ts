// scripts/seed-resolutions.ts
// Ingests seeded support resolutions from corpus/resolutions/ into Chroma
// with tier:"resolution" metadata. These are fake-but-realistic past resolutions
// used to populate the second knowledge tier before any real agent resolutions
// exist via the closed-loop flow in Phase 3.

import { loadCorpus } from "../src/lib/ingest";
import { chunk } from "../src/lib/chunker";
import { getCollection } from "../src/lib/chroma";

const RESOLUTIONS_DIR = "./corpus/resolutions";
const CHUNK_SIZE = 400;
const CHUNK_OVERLAP = 50;
const BATCH_SIZE = 50;

async function main() {
  console.log("Loading seeded resolutions...");
  const docs = loadCorpus(RESOLUTIONS_DIR);
  console.log(`  ${docs.length} resolutions`);

  if (docs.length === 0) {
    console.error(
      "No resolutions found. Make sure corpus/resolutions/ exists and contains .md files."
    );
    process.exit(1);
  }

  console.log("Chunking...");
  const records = docs.flatMap((doc) =>
    chunk(doc.content, CHUNK_SIZE, CHUNK_OVERLAP).map((text, idx) => ({
      id: `resolution-${doc.filename.replace(/\.md$/, "")}-${idx}`,
      text,
      filename: doc.filename,
      chunk_index: idx,
    }))
  );
  console.log(`  ${records.length} chunks`);

  console.log("Embedding + storing as tier:resolution...");
  const collection = await getCollection();

  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE);
    await collection.add({
      ids: batch.map((r) => r.id),
      documents: batch.map((r) => r.text),
      metadatas: batch.map((r) => ({
        filename: r.filename,
        chunk_index: r.chunk_index,
        tier: "resolution",
        outcome: "solved",
      })),
    });
    console.log(`  ${i + batch.length} / ${records.length}`);
  }

  console.log("Done.");
  console.log(
    `Run \`npm run count\` to verify total chunk count (docs + resolutions).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});