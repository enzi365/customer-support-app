import type { Where } from "chromadb";
import { getCollection } from "./chroma";

export type RetrievedChunk = {
  text: string;
  filename: string;
  distance: number;
  tier: string;
  outcome?: string;
};

type OutcomeFilter = string | { $ne: string };

export type RetrievalFilters = {
  tier?: string;
  outcome?: OutcomeFilter;
};

type WhereClause = Record<string, string | { $ne: string }>;

function buildWhere(filters?: RetrievalFilters): WhereClause | { $and: WhereClause[] } | undefined {
  if (!filters) return undefined;
  const clauses: WhereClause[] = [];
  if (typeof filters.tier === "string" && filters.tier.length > 0) {
    clauses.push({ tier: filters.tier });
  }
  if (filters.outcome !== undefined) {
    clauses.push({ outcome: filters.outcome });
  }
  if (clauses.length === 0) return undefined;
  if (clauses.length === 1) return clauses[0];
  return { $and: clauses };
}

export async function retrieve(
  query: string,
  k = 3,
  filters?: RetrievalFilters
): Promise<RetrievedChunk[]> {
  const collection = await getCollection();
  const where = buildWhere(filters);
  const results = await collection.query({
    queryTexts: [query],
    nResults: k,
    ...(where ? { where: where as Where } : {}),
  });

  const docs = results.documents[0] ?? [];
  const metas = results.metadatas[0] ?? [];
  const dists = results.distances?.[0] ?? [];

  return docs.map((text, i) => {
    const meta = metas[i] as
      | { filename?: string; tier?: string; outcome?: string }
      | null;
    return {
      text: text ?? "",
      filename: meta?.filename ?? "unknown",
      distance: dists[i] ?? 0,
      tier: meta?.tier ?? "unknown",
      outcome: meta?.outcome,
    };
  });
}