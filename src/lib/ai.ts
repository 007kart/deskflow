// Pure helpers for the AI features: what text is sent to the model, and how much of it.

const MAX_EMBED_CHARS = 6_000;
const MAX_COMMENT_CHARS = 1_000;
const MAX_COMMENTS = 20;
const MAX_SUMMARY_CHARS = 12_000;

export const SUMMARY_SYSTEM_PROMPT = [
  "You summarise IT helpdesk tickets for support agents.",
  "Write 2 to 4 short sentences in plain English: the problem, what has been tried or decided so far, and what is still needed.",
  "Do not invent facts that are not in the ticket. Do not add greetings or headings.",
].join(" ");

/** Text that represents a ticket in similarity search: its title and description. */
export function buildEmbeddingText(ticket: { title: string; description: string }): string {
  return `${ticket.title.trim()}\n\n${ticket.description.trim()}`.slice(0, MAX_EMBED_CHARS);
}

type SummaryComment = { authorName: string; isInternal: boolean; body: string };

/** The prompt body for a summary: the ticket, then as many of the newest comments as fit (oldest first). */
export function buildSummaryInput(
  ticket: { title: string; description: string; status: string; priority: string },
  comments: SummaryComment[],
): string {
  const header = [
    `Title: ${ticket.title}`,
    `Status: ${ticket.status}`,
    `Priority: ${ticket.priority}`,
    `Description: ${ticket.description.trim()}`,
  ].join("\n").slice(0, MAX_EMBED_CHARS);

  // Walk backwards from the newest comment so that, when the budget runs out, the oldest ones are dropped.
  let budget = MAX_SUMMARY_CHARS - header.length;
  const kept: string[] = [];
  for (const c of comments.slice(-MAX_COMMENTS).reverse()) {
    const kind = c.isInternal ? "internal note" : "comment";
    const line = `- ${c.authorName} (${kind}): ${c.body.trim().slice(0, MAX_COMMENT_CHARS)}`;
    if (line.length + 1 > budget) break;
    budget -= line.length + 1;
    kept.unshift(line);
  }

  return kept.length > 0 ? `${header}\n\nComments:\n${kept.join("\n")}` : header;
}
