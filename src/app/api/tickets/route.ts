import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getAllTickets,
  getFirstBotMessage,
  getFirstCustomerMessage,
  getTicketsByCustomer,
  getTicketsByStatus,
  type Message,
  type Ticket,
  type TicketStatus,
} from "@/lib/db";

const STATUSES: TicketStatus[] = ["open", "escalated", "resolved"];

type TicketWithPreview = Ticket & {
  first_customer_message: Message | null;
  first_bot_message: Message | null;
};

function enrich(tickets: Ticket[]): TicketWithPreview[] {
  return tickets.map((t) => ({
    ...t,
    first_customer_message: getFirstCustomerMessage(t.id),
    first_bot_message: getFirstBotMessage(t.id),
  }));
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const url = new URL(request.url);
  const customerParam = url.searchParams.get("customer_id");
  const statusParam = url.searchParams.get("status");
  const limitParam = url.searchParams.get("limit");
  const limit =
    limitParam !== null && Number.isInteger(Number(limitParam)) && Number(limitParam) > 0
      ? Number(limitParam)
      : undefined;

  let tickets: Ticket[] = [];

  if (customerParam !== null) {
    const customerId = customerParam === "current" ? user.id : Number(customerParam);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return NextResponse.json({ error: "Invalid customer_id" }, { status: 400 });
    }
    if (user.role === "customer" && customerId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    tickets = getTicketsByCustomer(customerId, limit);
  } else if (statusParam !== null) {
    if (!STATUSES.includes(statusParam as TicketStatus)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    if (user.role === "customer") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    tickets = getTicketsByStatus(statusParam as TicketStatus);
  } else {
    if (user.role === "customer") {
      tickets = getTicketsByCustomer(user.id, limit);
    } else {
      tickets = getAllTickets();
    }
  }

  return NextResponse.json({ tickets: enrich(tickets) });
}