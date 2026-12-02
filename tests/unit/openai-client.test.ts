import { describe, expect, it, vi } from "vitest";
import { EMBEDDING_DIMENSIONS } from "@/lib/constants";
import { AiError, createOpenAiClient } from "@/server/ai/client";

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const make = (fetchImpl: typeof fetch) =>
  createOpenAiClient({ apiKey: "sk-test", baseUrl: "https://example.test/v1/", fetch: fetchImpl });

describe("createOpenAiClient", () => {
  it("sends the summary request with the key, model and system prompt", async () => {
    const fetchMock = vi.fn(async () => ok({ choices: [{ message: { content: "  Short summary.  " } }] }));
    const summary = await make(fetchMock as unknown as typeof fetch).summarize("Title: x");

    expect(summary).toBe("Short summary.");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("gpt-4o-mini");
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[1]).toEqual({ role: "user", content: "Title: x" });
  });

  it("returns the embedding from /embeddings", async () => {
    const embedding = new Array(EMBEDDING_DIMENSIONS).fill(0.5);
    const fetchMock = vi.fn(async () => ok({ data: [{ embedding }] }));
    const result = await make(fetchMock as unknown as typeof fetch).embed("hello");

    expect(result).toHaveLength(EMBEDDING_DIMENSIONS);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.test/v1/embeddings");
    expect(JSON.parse(init.body as string)).toEqual({ model: "text-embedding-3-small", input: "hello" });
  });

  it("rejects an embedding of the wrong size", async () => {
    const client = make((async () => ok({ data: [{ embedding: [1, 2, 3] }] })) as unknown as typeof fetch);
    await expect(client.embed("hello")).rejects.toThrow(/1536-dimension/);
  });

  it("turns HTTP errors, network errors and bad payloads into AiError without leaking the body", async () => {
    const http = make((async () => new Response("secret details", { status: 429 })) as unknown as typeof fetch);
    await expect(http.summarize("x")).rejects.toThrow(AiError);
    await expect(http.summarize("x")).rejects.toThrow(/HTTP 429/);
    await expect(http.summarize("x")).rejects.not.toThrow(/secret/);

    const network = make((async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch);
    await expect(network.summarize("x")).rejects.toThrow(/Could not reach/);

    const bad = make((async () => ok({ nope: true })) as unknown as typeof fetch);
    await expect(bad.summarize("x")).rejects.toThrow(/unexpected response/);

    const empty = make((async () => ok({ choices: [{ message: { content: "  " } }] })) as unknown as typeof fetch);
    await expect(empty.summarize("x")).rejects.toThrow(/empty summary/);
  });
});
