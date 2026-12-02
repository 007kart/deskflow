import { after } from "next/server";
import { and, cosineDistance, eq, isNull, lt, ne, sql } from "drizzle-orm";
import { buildEmbeddingText, buildSummaryInput } from "@/lib/ai";
import { MIN_SIMILARITY, SIMILAR_TICKET_LIMIT } from "@/lib/constants";
import { canUseAiAssist, type Viewer } from "@/lib/permissions";
import { AiError, getAiClient } from "../ai/client";
import { db } from "../db";
import { ticketAi, tickets } from "../db/schema";
import { ServiceError } from "../errors";
import { getTicket, listComments } from "./tickets";

export function isAiConfigured(): boolean {
  return getAiClient() !== null;
}

function requireAssist(viewer: Viewer) {
  if (!canUseAiAssist(viewer)) throw new ServiceError("FORBIDDEN", "AI assist is only available to support staff.");
}

/** Computes and stores the embedding for one ticket. Returns false when AI is off or the ticket is gone. */
export async function embedTicket(ticketId: number): Promise<boolean> {
  const client = getAiClient();
  if (!client) return false;

  const [ticket] = await db
    .select({ title: tickets.title, description: tickets.description })
    .from(tickets)
    .where(eq(tickets.id, ticketId))
    .limit(1);
  if (!ticket) return false;

  const embedding = await client.embed(buildEmbeddingText(ticket));
  const now = new Date();
  await db
    .insert(ticketAi)
    .values({ ticketId, embedding, embeddingModel: client.embeddingModel, embeddedAt: now })
    .onConflictDoUpdate({
      target: ticketAi.ticketId,
      set: { embedding, embeddingModel: client.embeddingModel, embeddedAt: now },
    });
  return true;
}

/** Like embedTicket, but never throws: a ticket must still be created when the AI service is down. */
export async function embedTicketQuietly(ticketId: number): Promise<void> {
  try {
    await embedTicket(ticketId);
  } catch (err) {
    console.error(`Could not embed ticket ${ticketId}:`, err instanceof Error ? err.message : err);
  }
}

/** Embeds a new ticket after the response has been sent, so creating a ticket never waits on OpenAI. */
export function embedInBackground(ticketId: number): void {
  if (!isAiConfigured()) return;
  const job = () => embedTicketQuietly(ticketId);
  try {
    after(job);
  } catch {
    // Not inside a request (scripts, tests): there is no response to wait for, so just run it.
    void job();
  }
}

/** Embeds every ticket that has no embedding yet. Used by `npm run ai:embed`. */
export async function backfillEmbeddings(): Promise<{ embedded: number; failed: number }> {
  const pending = await db
    .select({ id: tickets.id })
    .from(tickets)
    .leftJoin(ticketAi, eq(ticketAi.ticketId, tickets.id))
    .where(isNull(ticketAi.embedding))
    .orderBy(tickets.id);

  let embedded = 0;
  let failed = 0;
  for (const { id } of pending) {
    try {
      if (await embedTicket(id)) embedded++;
    } catch (err) {
      failed++;
      console.error(`Ticket ${id}:`, err instanceof Error ? err.message : err);
    }
  }
  return { embedded, failed };
}

/** Generates (or refreshes) the stored summary of a ticket and its conversation. Staff only. */
export async function summarizeTicket(viewer: Viewer, ticketId: number, now = new Date()) {
  requireAssist(viewer);
  const client = getAiClient();
  if (!client) {
    throw new ServiceError("UNAVAILABLE", "AI summaries are not set up. Add OPENAI_API_KEY to enable them.");
  }

  const ticket = await getTicket(viewer, ticketId);
  const comments = await listComments(viewer, ticketId);

  let summary: string;
  try {
    summary = await client.summarize(buildSummaryInput(ticket, comments));
  } catch (err) {
    if (err instanceof AiError) {
      console.error(`Summary for ticket ${ticketId} failed:`, err.message);
      throw new ServiceError("UNAVAILABLE", "The AI service didn't respond. Try again in a moment.");
    }
    throw err;
  }

  await db
    .insert(ticketAi)
    .values({ ticketId, summary, summaryModel: client.chatModel, summarizedAt: now })
    .onConflictDoUpdate({
      target: ticketAi.ticketId,
      set: { summary, summaryModel: client.chatModel, summarizedAt: now },
    });
  return { summary, summarizedAt: now };
}

/** The stored summary, if any. Staff only. */
export async function getSummary(viewer: Viewer, ticketId: number) {
  requireAssist(viewer);
  await getTicket(viewer, ticketId);
  const [row] = await db
    .select({ summary: ticketAi.summary, summarizedAt: ticketAi.summarizedAt })
    .from(ticketAi)
    .where(eq(ticketAi.ticketId, ticketId))
    .limit(1);
  return row?.summary && row.summarizedAt ? { summary: row.summary, summarizedAt: row.summarizedAt } : null;
}

/**
 * Tickets whose title and description are closest in meaning to this one (cosine similarity on the
 * stored embeddings), best match first. Staff only. Reads stored vectors, so it works without an API key.
 */
export async function findSimilarTickets(
  viewer: Viewer,
  ticketId: number,
  { limit = SIMILAR_TICKET_LIMIT, minSimilarity = MIN_SIMILARITY } = {},
) {
  requireAssist(viewer);
  await getTicket(viewer, ticketId);

  const [own] = await db
    .select({ embedding: ticketAi.embedding })
    .from(ticketAi)
    .where(eq(ticketAi.ticketId, ticketId))
    .limit(1);
  if (!own?.embedding) return { indexed: false, items: [] };

  const distance = cosineDistance(ticketAi.embedding, own.embedding);
  const items = await db
    .select({
      id: tickets.id,
      title: tickets.title,
      status: tickets.status,
      priority: tickets.priority,
      similarity: sql<number>`1 - (${distance})`.mapWith(Number),
    })
    .from(ticketAi)
    .innerJoin(tickets, eq(tickets.id, ticketAi.ticketId))
    .where(and(ne(ticketAi.ticketId, ticketId), lt(distance, 1 - minSimilarity)))
    .orderBy(distance)
    .limit(limit);

  return { indexed: true, items };
}
