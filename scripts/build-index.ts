import { loadCorpus } from "../src/lib/ingest";
import { chunk } from "../src/lib/chunker";
import { getCollection } from "../src/lib/chroma";

const CORPUS_DIR = "./corpus";
const CHUNK_SIZE = 400;
const CHUNK_OVERLAP = 50;
const BATCH_SIZE = 50;

async function main() {
  console.log("Loading corpus...");
  const docs = loadCorpus(CORPUS_DIR);
  console.log(`  ${docs.length} documents`);

  console.log("Chunking...");
  const records = docs.flatMap((doc) =>
    chunk(doc.content, CHUNK_SIZE, CHUNK_OVERLAP).map((text, idx) => ({
      id: `${doc.filename}-${idx}`,
      text,
      filename: doc.filename,
      chunk_index: idx,
    }))
  );
  console.log(`  ${records.length} chunks`);

  console.log("Embedding + storing...");
  const collection = await getCollection();

  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE);
    await collection.add({
      ids: batch.map((r) => r.id),
      documents: batch.map((r) => r.text),
      metadatas: batch.map((r) => ({
        filename: r.filename,
        chunk_index: r.chunk_index,
        tier: "docs",
      })),
    });
    console.log(`  ${i + batch.length} / ${records.length}`);
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
