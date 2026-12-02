import { describe, expect, it } from "vitest";
import { buildEmbeddingText, buildSummaryInput } from "@/lib/ai";
import { canUseAiAssist } from "@/lib/permissions";

describe("buildEmbeddingText", () => {
  it("joins the title and description", () => {
    expect(buildEmbeddingText({ title: " VPN drops ", description: " Every 5 minutes. " })).toBe(
      "VPN drops\n\nEvery 5 minutes.",
    );
  });

  it("caps very long descriptions", () => {
    const text = buildEmbeddingText({ title: "t", description: "x".repeat(50_000) });
    expect(text.length).toBeLessThanOrEqual(6_000);
  });
});

describe("buildSummaryInput", () => {
  const ticket = { title: "Printer jam", description: "Paper stuck.", status: "open", priority: "low" };

  it("lists the ticket fields and marks internal notes", () => {
    const input = buildSummaryInput(ticket, [
      { authorName: "Priya", isInternal: false, body: "Checking the tray." },
      { authorName: "Rahul", isInternal: true, body: "Needs a new roller." },
    ]);
    expect(input).toContain("Title: Printer jam");
    expect(input).toContain("Status: open");
    expect(input).toContain("- Priya (comment): Checking the tray.");
    expect(input).toContain("- Rahul (internal note): Needs a new roller.");
  });

  it("omits the comments block when there are none", () => {
    expect(buildSummaryInput(ticket, [])).not.toContain("Comments:");
  });

  it("keeps the newest comments when the prompt is too long, and trims long ones", () => {
    const comments = Array.from({ length: 30 }, (_, i) => ({
      authorName: "A",
      isInternal: false,
      body: `comment-${i} ${"y".repeat(3_000)}`,
    }));
    const input = buildSummaryInput(ticket, comments);
    expect(input.length).toBeLessThanOrEqual(12_000);
    expect(input).toContain("comment-29 ");
    expect(input).not.toContain("comment-9 ");
    expect(input).not.toContain("y".repeat(1_001));
  });
});

describe("canUseAiAssist", () => {
  it("allows staff and blocks customers", () => {
    expect(canUseAiAssist({ id: "1", role: "admin" })).toBe(true);
    expect(canUseAiAssist({ id: "2", role: "agent" })).toBe(true);
    expect(canUseAiAssist({ id: "3", role: "customer" })).toBe(false);
  });
});
