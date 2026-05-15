"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type AgentFlag = "knowledge_gap" | "out_of_scope";

const GAP_NOTE_MAX = 500;

const FLAG_NOTE_LABEL: Record<AgentFlag, string> = {
  knowledge_gap: "What's missing from the docs?",
  out_of_scope: "Why is this out of scope?",
};

const FLAG_NOTE_PLACEHOLDER: Record<AgentFlag, string> = {
  knowledge_gap: "Optional — describe the docs hole this ticket revealed.",
  out_of_scope: "Optional — note why this question isn't in our scope.",
};

const FLAG_BADGE_TEXT: Record<AgentFlag, string> = {
  knowledge_gap: "Flagged as knowledge gap",
  out_of_scope: "Flagged as out of scope",
};

export default function AgentActions({
  ticketId,
  status,
  outcome,
  initialAgentFlag,
  initialGapNote,
}: {
  ticketId: number;
  status: "open" | "escalated" | "resolved";
  outcome: "solved" | "incomplete" | null;
  initialAgentFlag: AgentFlag | null;
  initialGapNote: string | null;
}) {
  const router = useRouter();
  const [reply, setReply] = useState("");
  const [agentFlag, setAgentFlag] = useState<AgentFlag | null>(initialAgentFlag);
  const [gapNote, setGapNote] = useState(initialGapNote ?? "");
  const [busy, setBusy] = useState<"reply" | "flag" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [flagToast, setFlagToast] = useState<string | null>(null);

  useEffect(() => {
    if (!err) return;
    const t = setTimeout(() => setErr(null), 4000);
    return () => clearTimeout(t);
  }, [err]);

  useEffect(() => {
    if (!flagToast) return;
    const t = setTimeout(() => setFlagToast(null), 4000);
    return () => clearTimeout(t);
  }, [flagToast]);

  async function send() {
    if (!reply.trim() || busy || status !== "escalated") return;
    setBusy("reply");
    setErr(null);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket_id: ticketId, content: reply }),
      });
      const data = await res.json();
      if (!res.ok || !data.message) {
        setErr(data.error ?? "Failed to send reply");
        return;
      }
      setReply("");
      router.refresh();
    } catch {
      setErr("Failed to reach server");
    } finally {
      setBusy(null);
    }
  }

  async function saveFlag() {
    if (busy || status !== "escalated") return;
    setBusy("flag");
    setErr(null);
    try {
      const res = await fetch("/api/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticket_id: ticketId,
          agent_flag: agentFlag,
          gap_note: agentFlag ? gapNote.trim() || null : null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ticket) {
        setErr(data.error ?? "Failed to save flag");
        return;
      }
      setFlagToast(
        agentFlag
          ? `Flagged as ${
              agentFlag === "knowledge_gap" ? "knowledge gap" : "out of scope"
            }.`
          : "Flag cleared."
      );
      router.refresh();
    } catch {
      setErr("Failed to reach server");
    } finally {
      setBusy(null);
    }
  }

  const isResolved = status === "resolved";

  if (isResolved) {
    return (
      <section className="rounded-lg border border-slate-200 p-5 bg-slate-50">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={
              "inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium " +
              (outcome === "solved"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-amber-50 text-amber-800")
            }
          >
            Resolved — {outcome === "solved" ? "Solved" : "Incomplete"}
          </span>
          {initialAgentFlag && (
            <span className="inline-flex items-center rounded-md bg-indigo-50 text-indigo-700 px-2.5 py-1 text-xs font-medium">
              {FLAG_BADGE_TEXT[initialAgentFlag]}
            </span>
          )}
          <span className="text-xs text-slate-600">
            The customer closed this ticket. The thread is locked.
          </span>
        </div>
        {initialAgentFlag && initialGapNote && (
          <div className="mt-3 text-sm text-slate-700">
            <span className="text-xs uppercase tracking-wide text-slate-500">
              {FLAG_NOTE_LABEL[initialAgentFlag]}
            </span>
            <p className="mt-1 whitespace-pre-wrap">{initialGapNote}</p>
          </div>
        )}
      </section>
    );
  }

  return (
    <>
      <section className="rounded-lg border border-slate-200 p-5 bg-white">
        <div className="text-sm font-medium text-slate-900 mb-1">
          Reply to customer
        </div>
        <p className="text-xs text-slate-600 mb-3">
          Replies are visible to the customer. Only the customer can mark this
          ticket resolved — your reply is what they&apos;ll act on.
        </p>
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={4}
          placeholder="Type a reply…"
          className="w-full rounded border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-50"
          disabled={busy !== null || status !== "escalated"}
        />
        <div className="mt-3 flex items-center justify-end">
          <button
            type="button"
            onClick={send}
            disabled={busy !== null || !reply.trim() || status !== "escalated"}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-50"
          >
            {busy === "reply" ? "Sending…" : "Send reply"}
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 p-5 bg-white mt-5">
        <div className="text-sm font-medium text-slate-900 mb-1">
          Flag this ticket
        </div>
        <p className="text-xs text-slate-600 mb-3">
          Helps admins see knowledge gaps in the docs and out-of-scope traffic.
          You can save flags while the ticket is escalated; the customer still
          owns closure.
        </p>

        <div role="radiogroup" aria-label="Agent flag" className="flex flex-col gap-2 mb-3">
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-slate-900">
            <input
              type="radio"
              name="agent_flag"
              value=""
              checked={agentFlag === null}
              onChange={() => setAgentFlag(null)}
              disabled={busy !== null}
              className="h-4 w-4 accent-slate-500"
            />
            <span>
              <span className="font-medium">No flag</span>
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-slate-900">
            <input
              type="radio"
              name="agent_flag"
              value="knowledge_gap"
              checked={agentFlag === "knowledge_gap"}
              onChange={() => setAgentFlag("knowledge_gap")}
              disabled={busy !== null}
              className="h-4 w-4 accent-indigo-600"
            />
            <span>
              <span className="font-medium">Knowledge gap</span>
              <span className="text-slate-600">
                {" "}
                — webhook question the docs should cover
              </span>
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-slate-900">
            <input
              type="radio"
              name="agent_flag"
              value="out_of_scope"
              checked={agentFlag === "out_of_scope"}
              onChange={() => setAgentFlag("out_of_scope")}
              disabled={busy !== null}
              className="h-4 w-4 accent-indigo-600"
            />
            <span>
              <span className="font-medium">Out of scope</span>
              <span className="text-slate-600">
                {" "}
                — not a webhook question; routing problem
              </span>
            </span>
          </label>
        </div>

        {agentFlag && (
          <div className="mb-4">
            <label
              htmlFor="gap-note"
              className="block text-xs font-medium uppercase tracking-wide text-slate-600 mb-1"
            >
              {FLAG_NOTE_LABEL[agentFlag]}
            </label>
            <textarea
              id="gap-note"
              value={gapNote}
              onChange={(e) => setGapNote(e.target.value.slice(0, GAP_NOTE_MAX))}
              rows={4}
              maxLength={GAP_NOTE_MAX}
              placeholder={FLAG_NOTE_PLACEHOLDER[agentFlag]}
              className="w-full rounded border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              disabled={busy !== null}
            />
            <div className="mt-1 text-xs text-slate-500 text-right">
              {gapNote.length} / {GAP_NOTE_MAX}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={saveFlag}
            disabled={busy !== null}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-50"
          >
            {busy === "flag" ? "Saving…" : "Save flag"}
          </button>
        </div>
        {err && (
          <div role="alert" className="mt-3 text-sm text-red-600">
            {err}
          </div>
        )}
        {flagToast && (
          <div role="status" className="mt-3 text-sm text-slate-600">
            {flagToast}
          </div>
        )}
      </section>
    </>
  );
}