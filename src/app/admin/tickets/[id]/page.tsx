import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AppHeader from "@/app/components/AppHeader";
import { getCurrentUser } from "@/lib/auth";
import {
  getMessagesByTicket,
  getResolutionByTicket,
  getTicketById,
  getUserById,
  type Message,
} from "@/lib/db";
import { relativeTime } from "@/lib/relativeTime";

export const dynamic = "force-dynamic";

type RetrievedMeta = { filename: string; tier: string; distance: number };

const TIER_PILL: Record<string, string> = {
  docs: "bg-slate-100 text-slate-700",
  resolution: "bg-indigo-100 text-indigo-700",
};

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

function tierClass(tier: string) {
  return TIER_PILL[tier] ?? "bg-slate-100 text-slate-700";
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

export default async function AdminTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    redirect("/");
  }

  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) notFound();

  const ticket = getTicketById(ticketId);
  if (!ticket) notFound();

  const customer = getUserById(ticket.customer_id);
  const messages = getMessagesByTicket(ticketId);
  const firstBot = messages.find((m) => m.author_role === "bot");
  const chunks = parseChunks(firstBot?.retrieved_chunks ?? null);
  const resolution = getResolutionByTicket(ticketId);
  const resolutionAgent = resolution ? getUserById(resolution.agent_id) : null;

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
          <Link
            href="/admin"
            className="text-sm text-indigo-600 hover:text-indigo-700"
          >
            ← Back to dashboard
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
            {ticket.agent_flag && (
              <span className="inline-flex items-center rounded-full bg-indigo-50 text-indigo-700 px-2.5 py-0.5 text-xs font-medium">
                {ticket.agent_flag === "knowledge_gap" ? "Knowledge gap" : "Out of scope (agent)"}
              </span>
            )}
            {firstBot?.refusal_kind != null && (
              <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-medium">
                {firstBot.refusal_kind === "out_of_scope"
                  ? "Bot: out of scope"
                  : "Bot refused"}
              </span>
            )}
          </div>
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
            <div className="flex gap-2">
              <dt className="text-slate-500">Customer</dt>
              <dd className="text-slate-700">
                {customer?.name ?? `User ${ticket.customer_id}`}
                {customer?.email && (
                  <span className="text-slate-500"> · {customer.email}</span>
                )}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-slate-500">Asked</dt>
              <dd className="text-slate-700">
                <time dateTime={ticket.created_at} title={ticket.created_at}>
                  {relativeTime(ticket.created_at)}
                </time>
              </dd>
            </div>
            {ticket.resolved_at && (
              <div className="flex gap-2">
                <dt className="text-slate-500">Resolved</dt>
                <dd className="text-slate-700">
                  <time dateTime={ticket.resolved_at} title={ticket.resolved_at}>
                    {relativeTime(ticket.resolved_at)}
                  </time>
                </dd>
              </div>
            )}
            <div className="flex gap-2">
              <dt className="text-slate-500">Messages</dt>
              <dd className="text-slate-700">{messages.length}</dd>
            </div>
          </dl>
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
                          {m.refusal_kind === "out_of_scope" ? "out of scope" : "refused"}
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
            <span className="text-xs text-slate-600 hidden group-open:inline">
              Hide
            </span>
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

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-sm font-medium text-slate-900 mb-3">
            Resolution metadata
          </div>
          {ticket.status !== "resolved" ? (
            <p className="text-sm text-slate-600">
              Ticket is not resolved.{" "}
              {ticket.status === "escalated"
                ? "Currently with an agent."
                : "Customer hasn't closed or escalated it yet."}
            </p>
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <div className="flex gap-2">
                <dt className="text-slate-500">Outcome</dt>
                <dd className="text-slate-700">
                  {ticket.resolution_outcome ?? "—"}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-slate-500">Closed by</dt>
                <dd className="text-slate-700">
                  {resolutionAgent
                    ? `${resolutionAgent.name} (agent)`
                    : "Customer (pre-escalation close)"}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-slate-500">Embedded to Chroma</dt>
                <dd className="text-slate-700">
                  {resolution
                    ? resolution.embedded_to_chroma === 1
                      ? "Yes"
                      : "No (embed failed)"
                    : "No (pre-escalation close)"}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-slate-500">Agent flag</dt>
                <dd className="text-slate-700">
                  {ticket.agent_flag === "knowledge_gap"
                    ? "Knowledge gap"
                    : ticket.agent_flag === "out_of_scope"
                    ? "Out of scope"
                    : "None"}
                </dd>
              </div>
              {ticket.agent_flag && ticket.gap_note && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">
                    {ticket.agent_flag === "knowledge_gap"
                      ? "Gap note"
                      : "Out-of-scope note"}
                  </dt>
                  <dd className="text-slate-700 mt-1 whitespace-pre-wrap">
                    {ticket.gap_note}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </section>
      </main>
    </div>
  );
}