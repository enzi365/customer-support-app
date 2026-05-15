import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppHeader from "@/app/components/AppHeader";
import { getCurrentUser } from "@/lib/auth";
import {
  getMessagesByTicket,
  getTicketById,
  getUserById,
  type Message,
} from "@/lib/db";
import { retrieve, type RetrievedChunk } from "@/lib/retrieve";
import { relativeTime } from "@/lib/relativeTime";
import AgentActions from "./AgentActions";

export const dynamic = "force-dynamic";

type RetrievedMeta = { filename: string; tier: string; distance: number };

const TIER_PILL: Record<string, string> = {
  docs: "bg-slate-100 text-slate-700",
  resolution: "bg-indigo-100 text-indigo-700",
};

function tierClass(tier: string) {
  return TIER_PILL[tier] ?? "bg-slate-100 text-slate-700";
}

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return t.slice(0, max - 1).trimEnd() + "…";
}

function parseChunks(raw: string | null): RetrievedMeta[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v as RetrievedMeta[];
  } catch {
    return [];
  }
}

type SimilarResult =
  | { ok: true; chunks: RetrievedChunk[] }
  | { ok: false };

async function safeRetrieve(question: string): Promise<SimilarResult> {
  try {
    const chunks = await retrieve(question, 3, { tier: "resolution" });
    return { ok: true, chunks };
  } catch (e) {
    console.error("retrieve(resolution) failed", e);
    return { ok: false };
  }
}

const AUTHOR_LABEL: Record<Message["author_role"], string> = {
  customer: "Customer",
  bot: "Bot",
  agent: "Agent",
};

const AUTHOR_BADGE: Record<Message["author_role"], string> = {
  customer: "bg-slate-100 text-slate-700",
  bot: "bg-indigo-100 text-indigo-700",
  agent: "bg-emerald-100 text-emerald-700",
};

export default async function AgentTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || (user.role !== "agent" && user.role !== "admin")) {
    redirect("/");
  }

  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) notFound();

  const ticket = getTicketById(ticketId);
  if (!ticket) notFound();

  const customer = getUserById(ticket.customer_id);
  const messages = getMessagesByTicket(ticketId);
  const firstCustomer = messages.find((m) => m.author_role === "customer");
  const firstBot = messages.find((m) => m.author_role === "bot");
  const chunks = parseChunks(firstBot?.retrieved_chunks ?? null);
  const similarResult = await safeRetrieve(
    firstCustomer?.content ?? ticket.id.toString()
  );

  const authorIds = Array.from(
    new Set(
      messages
        .filter((m) => m.author_id !== null)
        .map((m) => m.author_id as number)
    )
  );
  const authorNames: Record<string, string> = {};
  for (const aid of authorIds) {
    const u = getUserById(aid);
    if (u) authorNames[String(aid)] = u.name;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader user={user} />
      <main className="max-w-3xl mx-auto px-6 py-8">
        <div className="mb-6">
          <Link href="/agent" className="text-sm text-indigo-600 hover:text-indigo-700">
            ← Back to queue
          </Link>
        </div>

        <div className="mb-6">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-semibold text-slate-900">
              Ticket #{ticket.id}
            </h1>
            <span
              className={
                "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium " +
                (ticket.status === "escalated"
                  ? "bg-indigo-100 text-indigo-700"
                  : ticket.status === "resolved"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-700")
              }
            >
              {ticket.status}
            </span>
            {ticket.resolution_outcome && (
              <span
                className={
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium " +
                  (ticket.resolution_outcome === "solved"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800")
                }
              >
                {ticket.resolution_outcome}
              </span>
            )}
            {firstBot?.refusal_kind != null && (
              <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-medium">
                Bot refused
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600 mt-2">
            From {customer?.name ?? `User ${ticket.customer_id}`}
            {customer?.email && <span className="text-slate-500"> · {customer.email}</span>}{" "}
            · Asked{" "}
            <time dateTime={ticket.created_at} title={ticket.created_at}>
              {relativeTime(ticket.created_at)}
            </time>
          </p>
        </div>

        <section className="rounded-lg border border-slate-200 bg-white p-5 mb-5">
          <div className="text-xs uppercase tracking-wide text-slate-600 mb-3">
            Conversation ({messages.length}{" "}
            {messages.length === 1 ? "message" : "messages"})
          </div>
          {messages.length === 0 ? (
            <p className="text-sm text-slate-600">No messages on this ticket.</p>
          ) : (
            <ol className="space-y-4">
              {messages.map((m) => {
                const name =
                  m.author_id != null
                    ? authorNames[String(m.author_id)] ?? AUTHOR_LABEL[m.author_role]
                    : AUTHOR_LABEL[m.author_role];
                return (
                  <li key={m.id} className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase " +
                          AUTHOR_BADGE[m.author_role]
                        }
                      >
                        {AUTHOR_LABEL[m.author_role]}
                      </span>
                      <span className="text-xs text-slate-700">{name}</span>
                      <span className="text-xs text-slate-500" title={m.created_at}>
                        {relativeTime(m.created_at)}
                      </span>
                      {m.refusal_kind != null && (
                        <span className="text-[10px] font-medium uppercase rounded bg-amber-100 text-amber-800 px-1.5 py-0.5">
                          refused
                        </span>
                      )}
                    </div>
                    <div className="whitespace-pre-wrap text-sm text-slate-900 pl-1">
                      {m.content}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <details className="rounded-lg border border-slate-200 bg-white p-5 mb-5 group">
          <summary className="cursor-pointer list-none flex items-center justify-between">
            <span className="text-sm font-medium text-slate-900">
              Context the bot used ({chunks.length})
            </span>
            <span className="text-xs text-slate-600 group-open:hidden">Show</span>
            <span className="text-xs text-slate-600 hidden group-open:inline">Hide</span>
          </summary>
          <div className="mt-4 space-y-3">
            {chunks.length === 0 ? (
              <p className="text-sm text-slate-600">No chunks recorded.</p>
            ) : (
              chunks.map((c, i) => (
                <div
                  key={i}
                  className="rounded border border-slate-200 bg-slate-50 p-3 text-sm"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={
                        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase " +
                        tierClass(c.tier)
                      }
                    >
                      {c.tier}
                    </span>
                    <span className="text-xs font-medium text-slate-900">
                      {c.filename}
                    </span>
                    <span className="text-xs text-slate-600">
                      distance {c.distance.toFixed(3)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </details>

        <section className="rounded-lg border border-slate-200 bg-white p-5 mb-5">
          <div className="text-sm font-medium text-slate-900 mb-1">
            Similar past resolutions
          </div>
          <p className="text-xs text-slate-600 mb-3">
            Top 3 from the resolution tier, by vector similarity to this question.
            Includes both solved and incomplete past resolutions so you can see prior
            dead ends.
          </p>
          {!similarResult.ok ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md bg-slate-100 px-3 py-2.5 text-sm text-slate-600"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mt-0.5 shrink-0"
                aria-hidden
              >
                <path d="M12 9v4" />
                <path d="M12 17h.01" />
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              </svg>
              <span>
                Knowledge retrieval is offline — similar resolutions temporarily
                unavailable. Refresh to retry.
              </span>
            </div>
          ) : similarResult.chunks.length === 0 ? (
            <p className="text-sm text-slate-600">
              No prior resolutions matched. This may be the first time the team has
              seen this question.
            </p>
          ) : (
            <ul className="space-y-3">
              {similarResult.chunks.map((s, i) => {
                const incomplete = s.outcome === "incomplete";
                return (
                  <li
                    key={i}
                    className={
                      "rounded border p-3 " +
                      (incomplete
                        ? "border-amber-200 bg-slate-100"
                        : "border-slate-200 bg-slate-50")
                    }
                  >
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span
                        className={
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase " +
                          tierClass(s.tier)
                        }
                      >
                        {s.tier}
                      </span>
                      <span
                        className={
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase " +
                          (incomplete
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-800")
                        }
                      >
                        {incomplete ? "Incomplete (past attempt)" : "Solved"}
                      </span>
                      <span className="text-xs font-medium text-slate-900">
                        {s.filename}
                      </span>
                      <span className="text-xs text-slate-600">
                        distance {s.distance.toFixed(3)}
                      </span>
                    </div>
                    <p
                      className={
                        "text-sm " + (incomplete ? "text-slate-600" : "text-slate-700")
                      }
                    >
                      {truncate(s.text, 280)}
                    </p>
                    <div className="mt-2">
                      <Link
                        href={`/agent/resolutions/${encodeURIComponent(s.filename)}`}
                        className="text-xs text-indigo-600 hover:text-indigo-700"
                      >
                        View full resolution →
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <AgentActions
          ticketId={ticket.id}
          status={ticket.status}
          outcome={ticket.resolution_outcome}
          initialAgentFlag={ticket.agent_flag}
          initialGapNote={ticket.gap_note}
        />
      </main>
    </div>
  );
}