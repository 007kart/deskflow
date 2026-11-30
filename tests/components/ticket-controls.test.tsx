// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/actions/tickets", () => ({ updateTicketAction: vi.fn(async () => ({})) }));

import { TicketControls } from "@/app/(app)/tickets/[id]/ticket-controls";

const base = {
  ticketId: 5,
  status: "open" as const,
  statusOptions: ["in_progress", "closed"] as ("in_progress" | "closed")[],
  priority: "medium" as const,
  canChangePriority: true,
  assigneeId: null,
  assigneeOptions: [{ id: "u1", name: "Priya Nair" }],
  canUnassign: true,
};

describe("TicketControls", () => {
  it("only offers the statuses it was given, plus the current one", () => {
    render(<TicketControls {...base} />);
    const options = within(screen.getByLabelText("Status")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Open (current)", "In progress", "Closed"]);
  });

  it("lists assignable people and an Unassigned option", () => {
    render(<TicketControls {...base} />);
    const options = within(screen.getByLabelText("Assignee")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Unassigned", "Priya Nair"]);
  });

  it("hides priority and assignee controls from people who can't change them", () => {
    render(
      <TicketControls
        {...base}
        status="resolved"
        statusOptions={["closed"]}
        canChangePriority={false}
        assigneeOptions={null}
        canUnassign={false}
      />,
    );
    expect(screen.getByLabelText("Status")).toBeInTheDocument();
    expect(screen.queryByLabelText("Priority")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Assignee")).not.toBeInTheDocument();
  });

  it("renders nothing when there is nothing the viewer can change", () => {
    const { container } = render(
      <TicketControls {...base} statusOptions={[]} canChangePriority={false} assigneeOptions={null} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("selects the current assignee", () => {
    render(<TicketControls {...base} assigneeId="u1" />);
    expect(screen.getByLabelText("Assignee")).toHaveValue("u1");
  });
});
