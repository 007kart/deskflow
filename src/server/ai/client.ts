import * as z from "zod";
import { EMBEDDING_DIMENSIONS } from "@/lib/constants";
import { SUMMARY_SYSTEM_PROMPT } from "@/lib/ai";

/** Thrown when the AI provider can't be reached or answers with something unusable. */
export class AiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiError";
  }
}

export type AiClient = {
  chatModel: string;
  embeddingModel: string;
  summarize(ticketText: string): Promise<string>;
  embed(text: string): Promise<number[]>;
};

export type OpenAiOptions = {
  apiKey: string;
  baseUrl?: string;
  chatModel?: string;
  embeddingModel?: string;
  timeoutMs?: number;
  /** Replaceable in tests. */
  fetch?: typeof fetch;
};

const chatResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});
const embeddingResponse = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()) })).min(1),
});

export function createOpenAiClient(options: OpenAiOptions): AiClient {
  const baseUrl = (options.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const chatModel = options.chatModel ?? "gpt-4o-mini";
  const embeddingModel = options.embeddingModel ?? "text-embedding-3-small";
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? 20_000;

  async function post<T extends z.ZodType>(path: string, body: unknown, schema: T): Promise<z.infer<T>> {
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${options.apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new AiError("Could not reach the AI service.");
    }
    // The response body is not echoed anywhere: it can contain request details.
    if (!response.ok) throw new AiError(`The AI service returned HTTP ${response.status}.`);

    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new AiError("The AI service returned an unexpected response.");
    return parsed.data;
  }

  return {
    chatModel,
    embeddingModel,

    async summarize(ticketText) {
      const result = await post(
        "/chat/completions",
        {
          model: chatModel,
          temperature: 0.2,
          max_tokens: 250,
          messages: [
            { role: "system", content: SUMMARY_SYSTEM_PROMPT },
            { role: "user", content: ticketText },
          ],
        },
        chatResponse,
      );
      const summary = result.choices[0].message.content?.trim();
      if (!summary) throw new AiError("The AI service returned an empty summary.");
      return summary;
    },

    async embed(text) {
      const result = await post("/embeddings", { model: embeddingModel, input: text }, embeddingResponse);
      const embedding = result.data[0].embedding;
      if (embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new AiError(
          `Expected a ${EMBEDDING_DIMENSIONS}-dimension embedding but got ${embedding.length}. ` +
            "Use text-embedding-3-small or change EMBEDDING_DIMENSIONS and the migration.",
        );
      }
      return embedding;
    },
  };
}

let override: AiClient | null | undefined;
let cached: AiClient | undefined;

/** The configured client, or null when OPENAI_API_KEY is not set (AI features are then off). */
export function getAiClient(): AiClient | null {
  if (override !== undefined) return override;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  cached ??= createOpenAiClient({
    apiKey,
    baseUrl: process.env.OPENAI_BASE_URL || undefined,
    chatModel: process.env.OPENAI_CHAT_MODEL || undefined,
    embeddingModel: process.env.OPENAI_EMBEDDING_MODEL || undefined,
  });
  return cached;
}

/** Test hook: pass a client (or null for "AI off"); pass undefined to go back to the environment. */
export function setAiClientForTests(client: AiClient | null | undefined) {
  override = client;
}
