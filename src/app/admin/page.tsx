import Link from "next/link";
import { redirect } from "next/navigation";
import AppHeader from "@/app/components/AppHeader";
import { getCurrentUser } from "@/lib/auth";
import {
  getDashboardCounts,
  listAgentFlaggedGaps,
  listBotDetectedGaps,
  listOutOfScopeTickets,
  listRecentActivity,
} from "@/lib/db";
import { relativeTime } from "@/lib/relativeTime";

export const dynamic = "force-dynamic";

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

function deflectionPct(counts: { decided_total: number; deflected: number }): string {
  if (counts.decided_total === 0) return "—";
  const pct = (counts.deflected / counts.decided_total) * 100;
  return `${pct.toFixed(0)}%`;
}

const STATUS_PILL: Record<string, string> = {
  open: "bg-slate-100 text-slate-700",
  escalated: "bg-indigo-100 text-indigo-700",
  resolved: "bg-emerald-100 text-emerald-700",
};

const OUTCOME_PILL: Record<string, string> = {
  solved: "bg-emerald-100 text-emerald-800",
  incomplete: "bg-amber-100 text-amber-800",
};

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    redirect("/");
  }

  const counts = getDashboardCounts();
  const botGaps = listBotDetectedGaps(20);
  const agentGaps = listAgentFlaggedGaps();
  const outOfScope = listOutOfScopeTickets(20);
  const recent = listRecentActivity(20);

  const solvedPct =
    counts.resolved > 0
      ? Math.round((counts.resolved_solved / counts.resolved) * 100)
      : 0;
  const incompletePct = counts.resolved > 0 ? 100 - solvedPct : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader user={user} />
      <main className="max-w-6xl mx-auto px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-slate-900">
            Admin dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            All-time metrics across every ticket. Read-only.
          </p>
        </div>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <KpiCard
            label="Total tickets"
            value={String(counts.total)}
            sublabel={
              counts.out_of_scope > 0
                ? `tickets ever created · ${counts.out_of_scope} out-of-scope.`
                : "tickets ever created."
            }
          />
          <KpiCard
            label="Deflection rate"
            value={deflectionPct(counts)}
            sublabel={
              counts.decided_total === 0
                ? "no decided tickets yet."
                : "of decided questions resolved without human handoff."
            }
            tooltip={`${counts.deflected} deflected of ${counts.decided_total} decided (open tickets excluded)`}
          />
          <ResolutionOutcomesCard
            resolved={counts.resolved}
            solved={counts.resolved_solved}
            incomplete={counts.resolved_incomplete}
            solvedPct={solvedPct}
            incompletePct={incompletePct}
          />
          <KpiCard
            label="Resolutions embedded"
            value={String(counts.embedded_resolutions)}
            sublabel="resolutions are now retrievable by the bot."
            accent
          />
        </section>

        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden mb-6">
          <header className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Top knowledge gaps
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Agent-flagged first, then bot-detected refusals clustered by exact
                question text.
              </p>
            </div>
            <span className="text-xs text-slate-600">
              {agentGaps.length + botGaps.length}{" "}
              {agentGaps.length + botGaps.length === 1 ? "row" : "rows"}
            </span>
          </header>
          {agentGaps.length === 0 && botGaps.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-600">
              No gaps detected yet.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2 w-28">Source</th>
                  <th className="text-left font-medium px-4 py-2">Question</th>
                  <th className="text-left font-medium px-4 py-2 w-64">
                    Detail
                  </th>
                  <th className="text-left font-medium px-4 py-2 w-32">When</th>
                </tr>
              </thead>
              <tbody>
                {agentGaps.map((g) => (
                  <tr
                    key={`agent-${g.ticket_id}`}
                    className="border-t border-slate-100 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/tickets/${g.ticket_id}`}
                        className="inline-flex items-center rounded-full bg-indigo-100 text-indigo-700 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide"
                      >
                        Agent flagged
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900">
                      <Link
                        href={`/admin/tickets/${g.ticket_id}`}
                        className="block hover:underline"
                      >
                        {truncate(g.question ?? "(missing)", 80)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 text-xs">
                      <Link
                        href={`/admin/tickets/${g.ticket_id}`}
                        className="block"
                      >
                        {g.gap_note ? truncate(g.gap_note, 80) : (
                          <span className="italic text-slate-500">no note</span>
                        )}
                        {g.agent_name && (
                          <div className="text-slate-500 mt-0.5">
                            by {g.agent_name}
                          </div>
                        )}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      <Link href={`/admin/tickets/${g.ticket_id}`}>
                        {g.resolved_at ? relativeTime(g.resolved_at) : "—"}
                      </Link>
                    </td>
                  </tr>
                ))}
                {botGaps.map((g, i) => (
                  <tr
                    key={`bot-${i}`}
                    className="border-t border-slate-100 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                        Bot detected
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-900">
                      {truncate(g.question, 80)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 text-xs">
                      {g.occurrences}{" "}
                      {g.occurrences === 1 ? "occurrence" : "occurrences"}
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      {relativeTime(g.most_recent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden mb-6">
          <header className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Out-of-scope traffic
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Questions the bot or an agent flagged as not-a-webhook-question.
                Routing signal, not a docs gap. Excluded from the deflection rate.
              </p>
            </div>
            <span className="text-xs text-slate-600">
              {outOfScope.length} {outOfScope.length === 1 ? "row" : "rows"}
            </span>
          </header>
          {outOfScope.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-600">
              No out-of-scope tickets yet.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2 w-28">Source</th>
                  <th className="text-left font-medium px-4 py-2">Question</th>
                  <th className="text-left font-medium px-4 py-2 w-64">Note</th>
                  <th className="text-left font-medium px-4 py-2 w-32">When</th>
                </tr>
              </thead>
              <tbody>
                {outOfScope.map((r) => (
                  <tr
                    key={`oos-${r.ticket_id}-${r.source}`}
                    className="border-t border-slate-100 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/tickets/${r.ticket_id}`}
                        className={
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
                          (r.source === "agent"
                            ? "bg-indigo-100 text-indigo-700"
                            : "bg-slate-100 text-slate-700")
                        }
                      >
                        {r.source === "agent" ? "Agent flagged" : "Bot detected"}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900">
                      <Link
                        href={`/admin/tickets/${r.ticket_id}`}
                        className="block hover:underline"
                      >
                        {truncate(r.question ?? "(missing)", 80)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700 text-xs">
                      {r.flag_note ? (
                        truncate(r.flag_note, 80)
                      ) : (
                        <span className="italic text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      {r.when ? relativeTime(r.when) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <header className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Recent activity
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Last 20 tickets across all statuses.
              </p>
            </div>
            <span className="text-xs text-slate-600">
              {recent.length} {recent.length === 1 ? "row" : "rows"}
            </span>
          </header>
          {recent.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-600">No activity yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2 w-16">#</th>
                  <th className="text-left font-medium px-4 py-2">Question</th>
                  <th className="text-left font-medium px-4 py-2 w-28">Status</th>
                  <th className="text-left font-medium px-4 py-2 w-28">Outcome</th>
                  <th className="text-left font-medium px-4 py-2 w-32">Customer</th>
                  <th className="text-left font-medium px-4 py-2 w-32">Created</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr
                    key={r.ticket_id}
                    className="border-t border-slate-100 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 text-slate-600">
                      <Link
                        href={`/admin/tickets/${r.ticket_id}`}
                        className="text-indigo-600 hover:text-indigo-700 font-medium"
                      >
                        #{r.ticket_id}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900">
                      <Link
                        href={`/admin/tickets/${r.ticket_id}`}
                        className="block hover:underline"
                      >
                        {truncate(r.question ?? "(missing)", 60)}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
                          (STATUS_PILL[r.status] ?? "bg-slate-100 text-slate-700")
                        }
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {r.resolution_outcome ? (
                        <span
                          className={
                            "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide " +
                            (OUTCOME_PILL[r.resolution_outcome] ?? "bg-slate-100 text-slate-700")
                          }
                        >
                          {r.resolution_outcome}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 text-xs">
                      {r.customer_name ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-xs">
                      {relativeTime(r.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sublabel,
  tooltip,
  accent = false,
}: {
  label: string;
  value: string;
  sublabel: string;
  tooltip?: string;
  accent?: boolean;
}) {
  return (
    <div
      className={
        "rounded-lg border border-slate-200 bg-white p-5 " +
        (accent ? "border-l-[3px] border-l-indigo-600" : "")
      }
      title={tooltip}
    >
      <div className="text-xs uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className="text-[2.25rem] leading-tight font-semibold text-slate-900 mt-2">
        {value}
      </div>
      <p className="text-xs text-slate-500 mt-2">{sublabel}</p>
    </div>
  );
}

function ResolutionOutcomesCard({
  resolved,
  solved,
  incomplete,
  solvedPct,
  incompletePct,
}: {
  resolved: number;
  solved: number;
  incomplete: number;
  solvedPct: number;
  incompletePct: number;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="text-xs uppercase tracking-wide text-slate-500">
        Resolution outcomes
      </div>
      <div className="text-[2.25rem] leading-tight font-semibold text-slate-900 mt-2">
        {resolved} <span className="text-base font-medium text-slate-600">resolved</span>
      </div>
      <div
        className="mt-3 h-2 w-full overflow-hidden rounded bg-slate-100 flex"
        aria-label={`${solved} solved, ${incomplete} incomplete`}
      >
        {resolved > 0 ? (
          <>
            <div
              className="h-full bg-emerald-300"
              style={{ width: `${solvedPct}%` }}
              title={`${solved} solved`}
            />
            <div
              className="h-full bg-amber-300"
              style={{ width: `${incompletePct}%` }}
              title={`${incomplete} incomplete`}
            />
          </>
        ) : null}
      </div>
      <p className="text-xs text-slate-500 mt-2">
        {solved} solved · {incomplete} incomplete
      </p>
    </div>
  );
}