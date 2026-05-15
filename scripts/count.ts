// scripts/count.ts
import { getCollection } from "../src/lib/chroma";

async function main() {
  const collection = await getCollection();
  const count = await collection.count();
  console.log(`Collection "${collection.name}" has ${count} chunks.`);
}

main().catch(console.error);