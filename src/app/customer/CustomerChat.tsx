"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { isRefusal } from "@/lib/refusal";
import { relativeTime } from "@/lib/relativeTime";

type TicketStatus = "open" | "escalated" | "resolved";
type ResolutionOutcome = "solved" | "incomplete";
type AuthorRole = "customer" | "bot" | "agent";
type RefusalKind = "in_scope_gap" | "out_of_scope";

export type SidebarTicket = {
  id: number;
  question: string;
  bot_answer: string;
  status: TicketStatus;
  created_at: string;
  resolved_at: string | null;
  resolution_outcome: ResolutionOutcome | null;
  bot_refused: boolean;
};

type ThreadMessage = {
  id: number;
  ticket_id: number;
  author_role: AuthorRole;
  author_id: number | null;
  content: string;
  refusal_kind: RefusalKind | null;
  created_at: string;
};

type ActiveThread = {
  ticketId: number;
  status: TicketStatus;
  resolution_outcome: ResolutionOutcome | null;
  resolved_at: string | null;
  created_at: string;
  messages: ThreadMessage[];
  escalateError?: string;
};

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

const STATUS_PILL: Record<TicketStatus, string> = {
  open: "bg-slate-100 text-slate-700",
  escalated: "bg-indigo-100 text-indigo-700",
  resolved: "bg-emerald-100 text-emerald-700",
};

const OUTCOME_PILL: Record<ResolutionOutcome, string> = {
  solved: "bg-emerald-100 text-emerald-800",
  incomplete: "bg-amber-100 text-amber-800",
};

const AUTHOR_LABEL: Record<AuthorRole, string> = {
  customer: "You",
  bot: "Bot",
  agent: "Support",
};

const AUTHOR_BADGE: Record<AuthorRole, string> = {
  customer: "bg-slate-100 text-slate-700",
  bot: "bg-indigo-100 text-indigo-700",
  agent: "bg-emerald-100 text-emerald-700",
};

function RefusalBlock({
  text,
  onEscalate,
  escalateDisabled,
}: {
  text: string;
  onEscalate: () => void;
  escalateDisabled: boolean;
}) {
  const lines = text.split(/\r?\n/);
  const talkIdx = lines.findIndex((l) => /\(1\)\s*talk to a person/i.test(l));
  const before = talkIdx === -1 ? text : lines.slice(0, talkIdx).join("\n");
  const after = talkIdx === -1 ? "" : lines.slice(talkIdx + 1).join("\n");
  return (
    <div className="text-slate-900">
      {before && <div className="whitespace-pre-wrap">{before}</div>}
      <div className="my-3">
        <button
          type="button"
          onClick={onEscalate}
          disabled={escalateDisabled}
          className="inline-flex items-center rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-50"
        >
          Talk to a person now
        </button>
      </div>
      {after && <div className="whitespace-pre-wrap">{after}</div>}
    </div>
  );
}

export default function CustomerChat({
  initialTickets,
  currentUserId,
}: {
  initialTickets: SidebarTicket[];
  currentUserId: number;
}) {
  const router = useRouter();
  const [tickets, setTickets] = useState<SidebarTicket[]>(initialTickets);
  const [active, setActive] = useState<ActiveThread | null>(null);
  const [loading, setLoading] = useState<"asking" | "replying" | "resolving" | null>(null);
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [pastOpen, setPastOpen] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const split = useMemo(() => {
    const activeOnes: SidebarTicket[] = [];
    const past: SidebarTicket[] = [];
    for (const t of tickets) {
      if (t.status === "resolved") past.push(t);
      else activeOnes.push(t);
    }
    return { active: activeOnes, past };
  }, [tickets]);

  useEffect(() => {
    setPastOpen(split.past.length < 3);
  }, [split.past.length]);

  async function loadThread(ticketId: number) {
    try {
      const res = await fetch(`/api/messages?ticket_id=${ticketId}`);
      const data = await res.json();
      if (!res.ok) return;
      setActive({
        ticketId,
        status: data.ticket.status,
        resolution_outcome: data.ticket.resolution_outcome,
        resolved_at: data.ticket.resolved_at,
        created_at: data.ticket.created_at,
        messages: data.messages,
      });
    } catch (e) {
      console.error(e);
    }
  }

  function patchTicket(ticketId: number, patch: Partial<SidebarTicket>) {
    setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, ...patch } : t)));
  }

  async function ask() {
    if (!query.trim() || loading) return;
    const text = query;
    setQuery("");
    setLoading("asking");
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: text }),
      });
      const data = await res.json();
      if (!res.ok || !data.ticketId) {
        setToast(data.error ?? "Failed to ask");
        return;
      }
      const newSidebar: SidebarTicket = {
        id: data.ticketId,
        question: text,
        bot_answer: data.answer ?? "",
        status: "open",
        created_at: data.ticket?.created_at ?? new Date().toISOString(),
        resolved_at: null,
        resolution_outcome: null,
        bot_refused: data.scope === "in_scope_gap" || data.scope === "out_of_scope",
      };
      setTickets((prev) => [newSidebar, ...prev]);
      setActive({
        ticketId: data.ticketId,
        status: "open",
        resolution_outcome: null,
        resolved_at: null,
        created_at: newSidebar.created_at,
        messages: [data.customerMessage, data.botMessage],
      });
    } catch {
      setToast("Error: failed to reach server");
    } finally {
      setLoading(null);
    }
  }

  async function reply() {
    if (!active || active.status !== "escalated" || !query.trim() || loading) return;
    const text = query;
    const ticketId = active.ticketId;
    setQuery("");
    setLoading("replying");
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket_id: ticketId, content: text }),
      });
      const data = await res.json();
      if (!res.ok || !data.message) {
        setToast(data.error ?? "Failed to send reply");
        return;
      }
      setActive((prev) =>
        prev && prev.ticketId === ticketId
          ? { ...prev, messages: [...prev.messages, data.message] }
          : prev
      );
      // Re-sync from server: pulls in any agent messages posted since the
      // customer last loaded this thread, plus the just-posted reply.
      await loadThread(ticketId);
      router.refresh();
    } catch {
      setToast("Error: failed to reach server");
    } finally {
      setLoading(null);
    }
  }

  async function escalate() {
    if (!active || active.status !== "open") return;
    try {
      const res = await fetch("/api/escalate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket_id: active.ticketId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActive((prev) =>
          prev ? { ...prev, escalateError: data.error ?? "Failed to escalate" } : prev
        );
        return;
      }
      setActive((prev) =>
        prev ? { ...prev, status: "escalated", escalateError: undefined } : prev
      );
      patchTicket(active.ticketId, { status: "escalated" });
      setToast(`Ticket #${active.ticketId} — an agent will follow up.`);
    } catch {
      setToast("Error: failed to escalate");
    }
  }

  async function resolveThread(outcome: ResolutionOutcome) {
    if (!active || active.status === "resolved" || loading) return;
    setLoading("resolving");
    try {
      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket_id: active.ticketId, outcome }),
      });
      const data = await res.json();
      if (!res.ok || !data.ticket) {
        setToast(data.error ?? "Failed to mark resolved");
        return;
      }
      setActive((prev) =>
        prev
          ? {
              ...prev,
              status: "resolved",
              resolution_outcome: outcome,
              resolved_at: data.ticket.resolved_at,
            }
          : prev
      );
      patchTicket(active.ticketId, {
        status: "resolved",
        resolution_outcome: outcome,
        resolved_at: data.ticket.resolved_at,
      });
      setToast(`Marked ${outcome === "solved" ? "Solved" : "Incomplete"}.`);
    } catch {
      setToast("Error: failed to mark resolved");
    } finally {
      setLoading(null);
    }
  }

  const inputDisabled = loading !== null || (active?.status === "resolved");
  const isReplyMode = active?.status === "escalated";
  const placeholder = isReplyMode ? "Reply to support…" : "Ask a question…";

  function onSendKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (isReplyMode) reply();
      else ask();
    }
  }

  function send() {
    if (isReplyMode) reply();
    else ask();
  }

  const lastAssistantIndex = active
    ? (() => {
        for (let i = active.messages.length - 1; i >= 0; i--) {
          const m = active.messages[i];
          if (m.author_role === "bot" || m.author_role === "agent") return i;
        }
        return -1;
      })()
    : -1;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8">
      <main>
        {!active ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
            <h1 className="text-xl font-semibold text-slate-900">
              Ask anything about Stripe webhooks
            </h1>
            <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
              Signatures, retries, idempotency, event payloads. Type a question below
              to start. Past tickets live in the sidebar.
            </p>
          </div>
        ) : (
          <ActiveThreadView
            active={active}
            currentUserId={currentUserId}
            lastAssistantIndex={lastAssistantIndex}
            onEscalate={escalate}
            onResolve={resolveThread}
            loading={loading}
          />
        )}

        <div className="mt-6 flex gap-2 items-end">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSendKey}
            placeholder={
              active?.status === "resolved"
                ? "This ticket is resolved. Ask a new question to start fresh."
                : placeholder
            }
            rows={2}
            className="flex-1 resize-none border border-slate-200 rounded bg-white text-slate-900 placeholder:text-slate-500 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-50 disabled:text-slate-500"
            disabled={inputDisabled}
          />
          <button
            onClick={send}
            disabled={inputDisabled || !query.trim()}
            className="bg-indigo-600 text-white px-4 py-2 rounded disabled:opacity-50 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 h-fit"
          >
            {loading === "asking" || loading === "replying" ? "Sending…" : "Send"}
          </button>
        </div>
        {active?.status === "resolved" && (
          <div className="mt-2 text-xs text-slate-600">
            To start over, clear the active thread by{" "}
            <button
              type="button"
              onClick={() => setActive(null)}
              className="text-indigo-600 hover:text-indigo-700 underline"
            >
              asking a new question
            </button>
            .
          </div>
        )}

        {toast && (
          <div role="status" className="fixed bottom-6 right-6 rounded-md bg-slate-900 text-white text-sm px-4 py-2 shadow-lg">
            {toast}
          </div>
        )}
      </main>

      <aside className="lg:sticky lg:top-6 self-start space-y-4">
        <Sidebar
          title="Active questions"
          tickets={split.active}
          activeId={active?.ticketId ?? null}
          onPick={loadThread}
          emptyText="No active tickets."
        />
        <div className="rounded-lg border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setPastOpen((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between border-b border-slate-200 hover:bg-slate-50 focus:outline-none focus:bg-slate-50"
          >
            <div>
              <div className="text-sm font-semibold text-slate-900 text-left">
                Past questions
              </div>
              <div className="text-xs text-slate-600 mt-0.5 text-left">
                {split.past.length}{" "}
                {split.past.length === 1 ? "resolved ticket" : "resolved tickets"}
              </div>
            </div>
            <span className="text-xs text-slate-600">{pastOpen ? "Hide" : "Show"}</span>
          </button>
          {pastOpen &&
            (split.past.length === 0 ? (
              <div className="px-4 py-4 text-sm text-slate-600">
                Nothing here yet.
              </div>
            ) : (
              <ul>
                {split.past.map((t) => (
                  <SidebarRow
                    key={t.id}
                    t={t}
                    active={active?.ticketId === t.id}
                    onClick={() => loadThread(t.id)}
                  />
                ))}
              </ul>
            ))}
        </div>
      </aside>
    </div>
  );
}

function Sidebar({
  title,
  tickets,
  activeId,
  onPick,
  emptyText,
}: {
  title: string;
  tickets: SidebarTicket[];
  activeId: number | null;
  onPick: (id: number) => void;
  emptyText: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="px-4 py-3 border-b border-slate-200">
        <div className="text-sm font-semibold text-slate-900">{title}</div>
        <div className="text-xs text-slate-600 mt-0.5">
          {tickets.length}{" "}
          {tickets.length === 1 ? "ticket" : "tickets"}
        </div>
      </div>
      {tickets.length === 0 ? (
        <div className="px-4 py-6 text-sm text-slate-600">{emptyText}</div>
      ) : (
        <ul>
          {tickets.map((t) => (
            <SidebarRow
              key={t.id}
              t={t}
              active={activeId === t.id}
              onClick={() => onPick(t.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SidebarRow({
  t,
  active,
  onClick,
}: {
  t: SidebarTicket;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <li className="border-b border-slate-100 last:border-b-0">
      <button
        type="button"
        onClick={onClick}
        className={
          "w-full text-left px-4 py-3 focus:outline-none focus:bg-slate-50 " +
          (active ? "bg-indigo-50" : "hover:bg-slate-50")
        }
      >
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span
            className={
              "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
              STATUS_PILL[t.status]
            }
          >
            {t.status}
          </span>
          {t.status === "resolved" && t.resolution_outcome && (
            <span
              className={
                "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
                OUTCOME_PILL[t.resolution_outcome]
              }
            >
              {t.resolution_outcome}
            </span>
          )}
          <span className="text-xs text-slate-600">
            {relativeTime(t.created_at)}
          </span>
        </div>
        <div className="text-sm text-slate-900">{truncate(t.question, 60)}</div>
      </button>
    </li>
  );
}

function ResolvedBanner({ outcome }: { outcome: ResolutionOutcome }) {
  const icon =
    outcome === "solved" ? (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M20 6 9 17l-5-5" />
      </svg>
    ) : (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 8v4" />
        <path d="M12 16h.01" />
      </svg>
    );
  return (
    <div
      className={
        "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium mb-4 " +
        (outcome === "solved"
          ? "bg-emerald-50 text-emerald-800"
          : "bg-amber-50 text-amber-800")
      }
    >
      {icon}
      <span>
        Resolved — {outcome === "solved" ? "Solved" : "Incomplete"}
      </span>
    </div>
  );
}

function ResolveWidget({
  onResolve,
  disabled,
}: {
  onResolve: (o: ResolutionOutcome) => void;
  disabled: boolean;
}) {
  return (
    <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
      <div className="text-xs text-slate-600 mb-2">
        Did this resolve your question?
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onResolve("solved")}
          disabled={disabled}
          className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-50"
        >
          Mark Solved
        </button>
        <button
          type="button"
          onClick={() => onResolve("incomplete")}
          disabled={disabled}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:opacity-50"
        >
          Mark Incomplete
        </button>
      </div>
    </div>
  );
}

function ActiveThreadView({
  active,
  currentUserId,
  lastAssistantIndex,
  onEscalate,
  onResolve,
  loading,
}: {
  active: ActiveThread;
  currentUserId: number;
  lastAssistantIndex: number;
  onEscalate: () => void;
  onResolve: (o: ResolutionOutcome) => void;
  loading: "asking" | "replying" | "resolving" | null;
}) {
  const isResolved = active.status === "resolved";
  const muted = isResolved ? "text-slate-500" : "text-slate-900";

  return (
    <section
      className={
        "rounded-lg border border-slate-200 p-5 " +
        (isResolved ? "bg-slate-50" : "bg-white")
      }
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs uppercase tracking-wide text-slate-600">
            Ticket #{active.ticketId}
          </span>
          <span
            className={
              "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
              STATUS_PILL[active.status]
            }
          >
            {active.status}
          </span>
          {active.resolution_outcome && (
            <span
              className={
                "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
                OUTCOME_PILL[active.resolution_outcome]
              }
            >
              {active.resolution_outcome}
            </span>
          )}
        </div>
        <span className="text-xs text-slate-600">
          {relativeTime(active.created_at)}
        </span>
      </div>

      {isResolved && active.resolution_outcome && (
        <ResolvedBanner outcome={active.resolution_outcome} />
      )}

      <ol className="space-y-5">
        {active.messages.map((m, idx) => {
          const refused =
            m.author_role === "bot" &&
            (m.refusal_kind != null || isRefusal(m.content));
          const isInScopeGap =
            m.author_role === "bot" && m.refusal_kind === "in_scope_gap";
          const isOutOfScope =
            m.author_role === "bot" && m.refusal_kind === "out_of_scope";
          const showResolve =
            !isResolved && idx === lastAssistantIndex &&
            (m.author_role === "bot" || m.author_role === "agent");
          const isOwn =
            m.author_role === "customer" && m.author_id === currentUserId;
          return (
            <li
              key={m.id}
              className={
                "flex flex-col gap-1 " + (isOwn ? "items-end" : "items-start")
              }
            >
              <div className="flex items-center gap-2">
                <span
                  className={
                    "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase " +
                    AUTHOR_BADGE[m.author_role]
                  }
                >
                  {AUTHOR_LABEL[m.author_role]}
                </span>
                <span className="text-xs text-slate-600" title={m.created_at}>
                  {relativeTime(m.created_at)}
                </span>
              </div>
              <div className={"max-w-prose " + muted}>
                {isInScopeGap && !isResolved && active.status === "open" ? (
                  <RefusalBlock
                    text={m.content}
                    onEscalate={onEscalate}
                    escalateDisabled={false}
                  />
                ) : (
                  <div className="whitespace-pre-wrap">{m.content}</div>
                )}
                {isOutOfScope && !isResolved && (
                  <p className="mt-2 text-xs text-slate-500">
                    Out-of-scope questions don&apos;t go to the support team.
                  </p>
                )}
              </div>

              {!isResolved && (m.author_role === "bot" || m.author_role === "agent") &&
                idx === lastAssistantIndex && (
                  <div className="flex items-center gap-4 mt-2 text-sm">
                    {active.status === "open" && !refused && (
                      <button
                        type="button"
                        onClick={onEscalate}
                        className="text-indigo-600 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 rounded text-sm"
                      >
                        Still need help? Talk to a person →
                      </button>
                    )}
                    {active.status === "escalated" && (
                      <span className="text-slate-600 text-sm">
                        Awaiting reply — refresh if you don&apos;t see one.
                      </span>
                    )}
                    {active.escalateError && (
                      <span className="text-red-600 text-sm">
                        {active.escalateError}
                      </span>
                    )}
                  </div>
                )}

              {showResolve && (
                <ResolveWidget
                  onResolve={onResolve}
                  disabled={loading === "resolving"}
                />
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}