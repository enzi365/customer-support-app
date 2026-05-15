// One-shot maintenance: re-push any resolutions whose Chroma embed previously
// failed back into the resolution tier. Run after a Chroma outage or before a
// demo so the closed-loop isn't silently broken.
//
//   npm run reembed-pending
//
// Reads resolutions where embedded_to_chroma=0, joins the owning ticket for
// the outcome metadata, pushes each to Chroma with id `resolution-thread-<id>`,
// and flips the flag on success.

import path from "node:path";
import Database from "better-sqlite3";
import { getCollection } from "../src/lib/chroma";

type PendingRow = {
  id: number;
  ticket_id: number;
  content: string;
  outcome: string | null;
};

async function main() {
  const dbPath = path.join(process.cwd(), "data", "app.db");
  const db = new Database(dbPath);

  const pending = db
    .prepare(
      `SELECT r.id, r.ticket_id, r.content, t.resolution_outcome AS outcome
       FROM resolutions r
       JOIN tickets t ON t.id = r.ticket_id
       WHERE r.embedded_to_chroma = 0`
    )
    .all() as PendingRow[];

  if (pending.length === 0) {
    console.log("Nothing to re-embed. All resolutions are already in Chroma.");
    return;
  }

  console.log(`Found ${pending.length} pending resolution(s).`);
  const collection = await getCollection();
  const markEmbedded = db.prepare(
    `UPDATE resolutions SET embedded_to_chroma = 1 WHERE id = ?`
  );

  let succeeded = 0;
  let failed = 0;
  for (const row of pending) {
    const outcome = row.outcome ?? "solved";
    try {
      await collection.upsert({
        ids: [`resolution-thread-${row.ticket_id}`],
        documents: [row.content],
        metadatas: [
          {
            tier: "resolution",
            outcome,
            ticket_id: row.ticket_id,
            filename: `resolution-thread-${row.ticket_id}.md`,
          },
        ],
      });
      markEmbedded.run(row.id);
      console.log(
        `  resolution ${row.id} (ticket ${row.ticket_id}, outcome=${outcome}) embedded`
      );
      succeeded++;
    } catch (e) {
      console.error(
        `  resolution ${row.id} (ticket ${row.ticket_id}) failed:`,
        e instanceof Error ? e.message : e
      );
      failed++;
    }
  }

  console.log(`\nDone. Succeeded: ${succeeded}. Failed: ${failed}.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});