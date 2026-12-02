import { startFakeOpenAi } from "./fake-openai";

// Used by the Playwright run: `tsx tests/support/fake-openai-cli.ts <port>`.
const port = Number(process.argv[2] ?? 3199);
startFakeOpenAi(port).then((fake) => console.log(`Fake OpenAI listening on ${fake.url}`));
