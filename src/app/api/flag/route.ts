import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getTicketById, setAgentFlag, type AgentFlag } from "@/lib/db";

const VALID_FLAGS: AgentFlag[] = ["knowledge_gap", "out_of_scope"];

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "agent") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: {
    ticket_id?: number;
    agent_flag?: string | null;
    gap_note?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const ticketId = Number(body.ticket_id);
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ error: "ticket_id is required" }, { status: 400 });
  }

  const rawFlag = body.agent_flag ?? null;
  const flag: AgentFlag | null =
    rawFlag === null ? null : VALID_FLAGS.includes(rawFlag as AgentFlag) ? (rawFlag as AgentFlag) : null;
  if (rawFlag !== null && flag === null) {
    return NextResponse.json(
      { error: "agent_flag must be null, 'knowledge_gap', or 'out_of_scope'" },
      { status: 400 }
    );
  }

  const ticket = getTicketById(ticketId);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }
  if (ticket.status !== "escalated") {
    return NextResponse.json(
      { error: `Can only flag tickets while escalated (current: ${ticket.status})` },
      { status: 409 }
    );
  }

  const note =
    flag && typeof body.gap_note === "string" && body.gap_note.trim().length > 0
      ? body.gap_note.trim().slice(0, 500)
      : null;

  setAgentFlag(ticketId, flag, note);
  return NextResponse.json({ ticket: getTicketById(ticketId) });
}