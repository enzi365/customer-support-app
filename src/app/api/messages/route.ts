import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  createMessage,
  getMessagesByTicket,
  getTicketById,
  type AuthorRole,
} from "@/lib/db";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const url = new URL(request.url);
  const ticketId = Number(url.searchParams.get("ticket_id"));
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ error: "ticket_id is required" }, { status: 400 });
  }

  const ticket = getTicketById(ticketId);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }
  if (user.role === "customer" && ticket.customer_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    ticket,
    messages: getMessagesByTicket(ticketId),
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let body: { ticket_id?: number; content?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const ticketId = Number(body.ticket_id);
  const content = typeof body.content === "string" ? body.content.trim() : "";
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ error: "ticket_id is required" }, { status: 400 });
  }
  if (!content) {
    return NextResponse.json({ error: "content is required" }, { status: 400 });
  }

  const ticket = getTicketById(ticketId);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }
  if (ticket.status !== "escalated") {
    return NextResponse.json(
      { error: `Cannot post to a ${ticket.status} ticket` },
      { status: 409 }
    );
  }

  let authorRole: AuthorRole;
  if (user.role === "customer") {
    if (ticket.customer_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    authorRole = "customer";
  } else if (user.role === "agent") {
    authorRole = "agent";
  } else {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const message = createMessage({
    ticket_id: ticketId,
    author_role: authorRole,
    author_id: user.id,
    content,
  });

  return NextResponse.json({ message });
}