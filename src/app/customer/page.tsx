import { redirect } from "next/navigation";
import AppHeader from "@/app/components/AppHeader";
import { getCurrentUser } from "@/lib/auth";
import {
  getFirstBotMessage,
  getFirstCustomerMessage,
  getTicketsByCustomer,
} from "@/lib/db";
import CustomerChat, { type SidebarTicket } from "./CustomerChat";

export const dynamic = "force-dynamic";

export default async function CustomerPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "customer") {
    redirect("/");
  }

  const tickets = getTicketsByCustomer(user.id);

  const initialTickets: SidebarTicket[] = tickets.map((t) => {
    const firstCustomer = getFirstCustomerMessage(t.id);
    const firstBot = getFirstBotMessage(t.id);
    return {
      id: t.id,
      question: firstCustomer?.content ?? "(no question recorded)",
      bot_answer: firstBot?.content ?? "",
      status: t.status,
      created_at: t.created_at,
      resolved_at: t.resolved_at,
      resolution_outcome: t.resolution_outcome,
      bot_refused: firstBot?.refusal_kind != null,
    };
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader user={user} />
      <CustomerChat initialTickets={initialTickets} currentUserId={user.id} />
    </div>
  );
}