import { NextResponse } from "next/server";
import { retrieve } from "@/lib/retrieve";
import { generate } from "@/lib/generate";
import { getCurrentUser } from "@/lib/auth";
import { createTicket, createMessage, getTicketById, type RefusalKind } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const { query } = await request.json();
    if (!query || typeof query !== "string") {
      return NextResponse.json({ error: "Query is required" }, { status: 400 });
    }

    const user = await getCurrentUser();
    if (!user || user.role !== "customer") {
      return NextResponse.json(
        { error: "Sign in as a customer to ask questions" },
        { status: 401 }
      );
    }

    const [docsChunks, resolutionChunks] = await Promise.all([
      retrieve(query, 3, { tier: "docs" }),
      retrieve(query, 3, { tier: "resolution", outcome: { $ne: "incomplete" } }),
    ]);

    const { scope, source, answer, sources } = await generate(
      query,
      docsChunks,
      resolutionChunks
    );

    const refusalKind: RefusalKind | null =
      scope === "in_scope_gap"
        ? "in_scope_gap"
        : scope === "out_of_scope"
        ? "out_of_scope"
        : null;

    const ticketId = createTicket(user.id);
    const customerMessage = createMessage({
      ticket_id: ticketId,
      author_role: "customer",
      author_id: user.id,
      content: query,
    });
    const botMessage = createMessage({
      ticket_id: ticketId,
      author_role: "bot",
      author_id: null,
      content: answer,
      refusal_kind: refusalKind,
      answer_source: source,
      retrieved_chunks: [...docsChunks, ...resolutionChunks].map((c) => ({
        filename: c.filename,
        tier: c.tier,
        distance: c.distance,
      })),
    });

    return NextResponse.json({
      ticket: getTicketById(ticketId),
      ticketId,
      messageId: botMessage.id,
      customerMessage,
      botMessage,
      answer,
      sources,
      scope,
      source,
      retrieved: docsChunks.length + resolutionChunks.length,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}