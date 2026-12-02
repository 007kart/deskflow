import "dotenv/config";
import { pool } from "../src/server/db";
import { isAiConfigured, backfillEmbeddings } from "../src/server/services/ai";

// Embeds every ticket that has no embedding yet, so "Similar tickets" covers older tickets too.
async function main() {
  if (!isAiConfigured()) {
    console.error("OPENAI_API_KEY is not set, nothing to do.");
    process.exitCode = 1;
    return;
  }
  const { embedded, failed } = await backfillEmbeddings();
  console.log(`Embedded ${embedded} ticket(s)${failed ? `, ${failed} failed` : ""}.`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
