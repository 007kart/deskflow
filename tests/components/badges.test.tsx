// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PriorityBadge, SlaBadge, StatusBadge } from "@/components/badges";

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-03-02T12:00:00Z");

describe("StatusBadge / PriorityBadge", () => {
  it("shows human labels, not enum values", () => {
    render(
      <>
        <StatusBadge status="in_progress" />
        <PriorityBadge priority="urgent" />
      </>,
    );
    expect(screen.getByText("In progress")).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();
  });
});

describe("SlaBadge", () => {
  const base = { status: "open" as const, createdAt: new Date(now.getTime() - 2 * HOUR) };

  it("shows time left for an active ticket", () => {
    render(<SlaBadge {...base} dueAt={new Date(now.getTime() + 6 * HOUR)} resolvedAt={null} now={now} />);
    const badge = screen.getByText("6h 0m left");
    expect(badge).toHaveAttribute("data-sla", "on_track");
  });

  it("flags a breached ticket as overdue", () => {
    render(<SlaBadge {...base} dueAt={new Date(now.getTime() - HOUR)} resolvedAt={null} now={now} />);
    const badge = screen.getByText("1h 0m overdue");
    expect(badge).toHaveAttribute("data-sla", "breached");
  });

  it("says SLA met for a ticket resolved before the deadline", () => {
    render(
      <SlaBadge
        {...base}
        status="resolved"
        dueAt={new Date(now.getTime() + HOUR)}
        resolvedAt={new Date(now.getTime() - HOUR)}
        now={now}
      />,
    );
    expect(screen.getByText("SLA met")).toHaveAttribute("data-sla", "met");
  });

  it("says SLA missed for a ticket resolved late", () => {
    render(
      <SlaBadge
        {...base}
        status="closed"
        dueAt={new Date(now.getTime() - 3 * HOUR)}
        resolvedAt={new Date(now.getTime() - HOUR)}
        now={now}
      />,
    );
    expect(screen.getByText("SLA missed")).toHaveAttribute("data-sla", "missed");
  });
});
