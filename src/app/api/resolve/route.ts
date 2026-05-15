import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  createResolution,
  getMessagesByTicket,
  getTicketById,
  getUserById,
  resolveTicketRow,
  type Message,
  type ResolutionOutcome,
} from "@/lib/db";
import { getCollection } from "@/lib/chroma";

const VALID_OUTCOMES: ResolutionOutcome[] = ["solved", "incomplete"];

function compileResolutionDocument(messages: Message[]): string {
  const lines = ["Resolution thread:"];
  for (const m of messages) {
    const who =
      m.author_role === "agent"
        ? "Agent"
        : m.author_role === "customer"
        ? "Customer"
        : "Bot";
    lines.push(`\n${who}:`);
    lines.push(m.content);
  }
  return lines.join("\n");
}

async function embedResolution(
  ticketId: number,
  content: string,
  outcome: ResolutionOutcome
): Promise<void> {
  const collection = await getCollection();
  await collection.add({
    ids: [`resolution-thread-${ticketId}`],
    documents: [content],
    metadatas: [
      {
        tier: "resolution",
        outcome,
        ticket_id: ticketId,
        filename: `resolution-thread-${ticketId}.md`,
      },
    ],
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  if (user.role !== "customer") {
    return NextResponse.json(
      { error: "Only the customer can resolve their ticket." },
      { status: 403 }
    );
  }

  let body: { ticket_id?: number; outcome?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const ticketId = Number(body.ticket_id);
  const outcome = body.outcome as ResolutionOutcome | undefined;
  if (!Number.isInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ error: "ticket_id is required" }, { status: 400 });
  }
  if (!outcome || !VALID_OUTCOMES.includes(outcome)) {
    return NextResponse.json(
      { error: "outcome must be 'solved' or 'incomplete'" },
      { status: 400 }
    );
  }

  const ticket = getTicketById(ticketId);
  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  if (user.role === "customer" && ticket.customer_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role !== "customer" && user.role !== "agent" && user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (ticket.status === "resolved") {
    return NextResponse.json(
      { error: "Ticket is already resolved" },
      { status: 409 }
    );
  }

  const messages = getMessagesByTicket(ticketId);
  const agentMessages = messages.filter((m) => m.author_role === "agent");
  const hasAgentMessages = agentMessages.length > 0;

  let resolutionId: number | null = null;
  let embeddedToChroma = false;
  if (hasAgentMessages) {
    // Closing agent_id is the author of the most recent agent message — the
    // person who effectively owned the resolution from the support side.
    const closingAgentId = agentMessages[agentMessages.length - 1].author_id ?? 0;
    if (!closingAgentId || !getUserById(closingAgentId)) {
      return NextResponse.json(
        { error: "Cannot determine resolving agent" },
        { status: 500 }
      );
    }

    const content = compileResolutionDocument(messages);
    try {
      await embedResolution(ticketId, content, outcome);
      embeddedToChroma = true;
    } catch (e) {
      console.error("embedResolution failed", e);
    }
    resolutionId = createResolution({
      ticket_id: ticketId,
      agent_id: closingAgentId,
      content,
      embedded_to_chroma: embeddedToChroma,
    });
  }

  resolveTicketRow(ticketId, { outcome });

  return NextResponse.json({
    ticket: getTicketById(ticketId),
    resolution_id: resolutionId,
    embed_attempted: hasAgentMessages,
    embedded: embeddedToChroma,
  });
}
