import http from "node:http";
import type { AddressInfo } from "node:net";
import { EMBEDDING_DIMENSIONS } from "../../src/lib/constants";

/**
 * A tiny stand-in for the two OpenAI endpoints DeskFlow uses, so tests exercise the real HTTP client
 * and the real pgvector queries without a network or an API key.
 *
 * Embeddings are hashed bags of words: texts that share words end up close in cosine distance, which is
 * enough to test ranking deterministically. They are NOT meaningful semantic embeddings.
 */

export const FAKE_API_KEY = "test-key";

const STOP_WORDS = new Set(["the", "and", "for", "with", "that", "this", "from", "have", "has", "are", "was", "not"]);

export function fakeEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const word of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (word.length < 3 || STOP_WORDS.has(word)) continue;
    let hash = 2166136261;
    for (let i = 0; i < word.length; i++) hash = Math.imul(hash ^ word.charCodeAt(i), 16777619) >>> 0;
    vector[hash % EMBEDDING_DIMENSIONS] += 1;
  }
  const norm = Math.hypot(...vector) || 1;
  return vector.map((v) => v / norm);
}

export type FakeRequestBody = {
  model?: string;
  input?: string;
  messages?: { role: string; content: string }[];
};

export type FakeOpenAi = {
  url: string;
  requests: { path: string; body: FakeRequestBody; authorization?: string }[];
  /** Make every following request fail with this HTTP status (null = work normally). */
  failWith: number | null;
  stop(): Promise<void>;
};

export async function startFakeOpenAi(port = 0): Promise<FakeOpenAi> {
  const fake: FakeOpenAi = { url: "", requests: [], failWith: null, stop: async () => {} };

  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const body: FakeRequestBody = raw ? JSON.parse(raw) : {};
      fake.requests.push({ path: req.url ?? "", body, authorization: req.headers.authorization });

      if (req.headers.authorization !== `Bearer ${FAKE_API_KEY}`) return send(401, { error: { message: "bad key" } });
      if (fake.failWith) return send(fake.failWith, { error: { message: "simulated failure" } });

      if (req.url === "/v1/embeddings") {
        return send(200, { data: [{ embedding: fakeEmbedding(String(body.input)) }], model: body.model });
      }
      if (req.url === "/v1/chat/completions") {
        const prompt: string = body.messages?.at(-1)?.content ?? "";
        const title = /^Title: (.*)$/m.exec(prompt)?.[1] ?? "unknown";
        const comments = prompt.split("\n").filter((l) => l.startsWith("- ")).length;
        const content = `Fake summary of "${title}" with ${comments} comment${comments === 1 ? "" : "s"}.`;
        return send(200, { choices: [{ message: { role: "assistant", content } }] });
      }
      send(404, { error: { message: "not found" } });
    });
  });

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  fake.stop = () => new Promise((resolve) => server.close(() => resolve()));
  return fake;
}
