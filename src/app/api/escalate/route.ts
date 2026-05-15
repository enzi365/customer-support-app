import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getTicketById, setTicketStatus } from "@/lib/db";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: { ticket_id?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const ticketId = Number(body.ticket_id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ error: "ticket_id is required" }, { status: 400 });
  }

  const ticket = getTicketById(ticketId);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }
  if (ticket.customer_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (ticket.status !== "open") {
    return NextResponse.json(
      { error: `Ticket is already ${ticket.status}`, ticket },
      { status: 409 }
    );
  }

  setTicketStatus(ticketId, "escalated");
  const updated = getTicketById(ticketId);
  return NextResponse.json({ ticket: updated });
}
