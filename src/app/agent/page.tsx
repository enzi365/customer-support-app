import Link from "next/link";
import { redirect } from "next/navigation";
import AppHeader from "@/app/components/AppHeader";
import { getCurrentUser } from "@/lib/auth";
import {
  getFirstBotMessage,
  getFirstCustomerMessage,
  getTicketsByStatus,
  getUserById,
} from "@/lib/db";
import { relativeTime } from "@/lib/relativeTime";

export const dynamic = "force-dynamic";

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

export default async function AgentPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "agent") {
    redirect("/");
  }

  const tickets = getTicketsByStatus("escalated");

  const rows = tickets.map((t) => {
    const customer = getUserById(t.customer_id);
    const firstCustomer = getFirstCustomerMessage(t.id);
    const firstBot = getFirstBotMessage(t.id);
    return {
      id: t.id,
      created_at: t.created_at,
      customer_name: customer?.name ?? `User ${t.customer_id}`,
      question: firstCustomer?.content ?? "(no question)",
      bot_refused: firstBot?.refusal_kind != null,
    };
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader user={user} />
      <main className="max-w-5xl mx-auto px-6 py-8">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-slate-900">Queue</h1>
          <p className="text-sm text-slate-600 mt-1">
            Escalated tickets, oldest first. {rows.length}{" "}
            {rows.length === 1 ? "ticket" : "tickets"} waiting.
          </p>
        </div>

        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-white px-6 py-16 text-center">
            <div className="text-base font-medium text-slate-900">Inbox zero.</div>
            <p className="text-sm text-slate-600 mt-1">
              No escalated tickets right now. Refresh to check again.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5 w-20">Ticket</th>
                  <th className="text-left font-medium px-4 py-2.5 w-40">Customer</th>
                  <th className="text-left font-medium px-4 py-2.5">Question</th>
                  <th className="text-left font-medium px-4 py-2.5 w-24">Refused</th>
                  <th className="text-left font-medium px-4 py-2.5 w-28">Created</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr
                    key={t.id}
                    className="border-t border-slate-100 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3 text-slate-600">
                      <Link
                        href={`/agent/${t.id}`}
                        className="text-indigo-600 hover:text-indigo-700 font-medium"
                      >
                        #{t.id}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-900">{t.customer_name}</td>
                    <td className="px-4 py-3 text-slate-900">
                      <Link href={`/agent/${t.id}`} className="hover:underline">
                        {truncate(t.question, 80)}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {t.bot_refused ? "Yes" : ""}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {relativeTime(t.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}