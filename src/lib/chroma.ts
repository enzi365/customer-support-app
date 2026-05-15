import { OpenAIEmbeddingFunction } from "@chroma-core/openai";
import { ChromaClient } from "chromadb";

const url = new URL(process.env.CHROMA_HOST || "http://localhost:8000");
const COLLECTION_NAME = "stripe-webhooks";

export const embeddingFunction = new OpenAIEmbeddingFunction({
  apiKey: process.env.OPENAI_API_KEY!,
  modelName: "text-embedding-3-small",
});

export function getClient() {
  return new ChromaClient({
    ssl: url.protocol === "https:",
    host: url.hostname,
    port: parseInt(url.port) || (url.protocol === "https:" ? 443 : 80)
  });
}

export async function getCollection() {
  const client = getClient();
  return client.getOrCreateCollection({
    name: COLLECTION_NAME,
    embeddingFunction,
  });
}
