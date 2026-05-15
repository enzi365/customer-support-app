import fs from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppHeader from "@/app/components/AppHeader";
import { getCurrentUser } from "@/lib/auth";
import { getResolutionByTicket, getTicketById, getUserById } from "@/lib/db";
import { relativeTime } from "@/lib/relativeTime";

export const dynamic = "force-dynamic";

type Loaded =
  | {
      kind: "seed";
      filename: string;
      content: string;
    }
  | {
      kind: "thread";
      filename: string;
      content: string;
      ticket_id: number;
      outcome: "solved" | "incomplete" | null;
      created_at: string;
      embedded_to_chroma: boolean;
      agent_name: string | null;
    };

const SEED_FILENAME = /^res-[a-z0-9-]+\.md$/i;
const THREAD_FILENAME = /^resolution-thread-(\d+)\.md$/;

async function loadResolution(filename: string): Promise<Loaded | null> {
  const threadMatch = filename.match(THREAD_FILENAME);
  if (threadMatch) {
    const ticketId = Number(threadMatch[1]);
    const resolution = getResolutionByTicket(ticketId);
    if (!resolution) return null;
    const ticket = getTicketById(ticketId);
    const agent = getUserById(resolution.agent_id);
    return {
      kind: "thread",
      filename,
      content: resolution.content,
      ticket_id: ticketId,
      outcome: ticket?.resolution_outcome ?? null,
      created_at: resolution.created_at,
      embedded_to_chroma: resolution.embedded_to_chroma === 1,
      agent_name: agent?.name ?? null,
    };
  }

  if (SEED_FILENAME.test(filename)) {
    const filePath = path.join(process.cwd(), "corpus", "resolutions", filename);
    try {
      const content = await fs.readFile(filePath, "utf-8");
      return { kind: "seed", filename, content };
    } catch {
      return null;
    }
  }

  return null;
}

export default async function ResolutionFilePage({
  params,
}: {
  params: Promise<{ filename: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "agent" && user.role !== "admin")) {
    redirect("/");
  }

  const { filename } = await params;
  const decoded = decodeURIComponent(filename);
  const loaded = await loadResolution(decoded);
  if (!loaded) notFound();

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader user={user} />
      <main className="max-w-3xl mx-auto px-6 py-8">
        <div className="mb-6 text-sm">
          <Link
            href="javascript:history.back()"
            className="text-indigo-600 hover:text-indigo-700"
          >
            ← Back
          </Link>
        </div>

        <div className="mb-6">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-semibold text-slate-900 break-all">
              {loaded.filename}
            </h1>
            <span
              className={
                "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium " +
                (loaded.kind === "seed"
                  ? "bg-slate-100 text-slate-700"
                  : "bg-indigo-100 text-indigo-700")
              }
            >
              {loaded.kind === "seed" ? "Seeded resolution" : "Closed-loop resolution"}
            </span>
            {loaded.kind === "thread" && loaded.outcome && (
              <span
                className={
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium " +
                  (loaded.outcome === "solved"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800")
                }
              >
                {loaded.outcome}
              </span>
            )}
          </div>
          {loaded.kind === "thread" && (
            <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <div className="flex gap-2">
                <dt className="text-slate-500">From ticket</dt>
                <dd className="text-slate-700">
                  <Link
                    href={`/agent/${loaded.ticket_id}`}
                    className="text-indigo-600 hover:text-indigo-700"
                  >
                    #{loaded.ticket_id}
                  </Link>
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-slate-500">Closed by</dt>
                <dd className="text-slate-700">{loaded.agent_name ?? "—"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-slate-500">Resolved</dt>
                <dd className="text-slate-700">
                  <time
                    dateTime={loaded.created_at}
                    title={loaded.created_at}
                  >
                    {relativeTime(loaded.created_at)}
                  </time>
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-slate-500">In Chroma</dt>
                <dd className="text-slate-700">
                  {loaded.embedded_to_chroma ? "Yes" : "No"}
                </dd>
              </div>
            </dl>
          )}
        </div>

        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <pre className="whitespace-pre-wrap font-sans text-sm text-slate-900 leading-relaxed">
            {loaded.content}
          </pre>
        </section>
      </main>
    </div>
  );
}