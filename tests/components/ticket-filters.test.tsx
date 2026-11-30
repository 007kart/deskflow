// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
let search = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/tickets",
  useSearchParams: () => new URLSearchParams(search),
}));

import { TicketFilters } from "@/components/ticket-filters";

beforeEach(() => {
  push.mockClear();
  search = "";
});
afterEach(() => vi.useRealTimers());

describe("TicketFilters", () => {
  it("pushes the chosen status and resets the page", async () => {
    search = "page=3";
    render(<TicketFilters showAssignee={false} />);
    await userEvent.selectOptions(screen.getByLabelText("Filter by status"), "resolved");
    expect(push).toHaveBeenCalledWith("/tickets?status=resolved");
  });

  it("removes a filter when set back to All", async () => {
    search = "status=open&priority=high";
    render(<TicketFilters showAssignee={false} />);
    await userEvent.selectOptions(screen.getByLabelText("Filter by status"), "");
    expect(push).toHaveBeenCalledWith("/tickets?priority=high");
  });

  it("only shows the assignee filter to staff", () => {
    const { rerender } = render(<TicketFilters showAssignee={false} />);
    expect(screen.queryByLabelText("Filter by assignee")).not.toBeInTheDocument();
    rerender(<TicketFilters showAssignee />);
    expect(screen.getByLabelText("Filter by assignee")).toBeInTheDocument();
  });

  it("omits the sort param for the default order", async () => {
    search = "sort=due";
    render(<TicketFilters showAssignee={false} />);
    await userEvent.selectOptions(screen.getByLabelText("Sort tickets"), "newest");
    expect(push).toHaveBeenCalledWith("/tickets");
  });

  it("debounces the search box instead of navigating on every keystroke", async () => {
    vi.useFakeTimers();
    render(<TicketFilters showAssignee={false} />);
    const box = screen.getByLabelText("Search tickets");

    fireEvent.change(box, { target: { value: "v" } });
    fireEvent.change(box, { target: { value: "vp" } });
    fireEvent.change(box, { target: { value: "vpn" } });
    expect(push).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/tickets?q=vpn");
  });
});
