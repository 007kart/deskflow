// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Pagination } from "@/components/pagination";

describe("Pagination", () => {
  it("renders nothing when there are no results", () => {
    const { container } = render(<Pagination page={1} pageCount={1} total={0} pageSize={10} searchParams={{}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the range and only a Next link on the first page", () => {
    render(<Pagination page={1} pageCount={3} total={25} pageSize={10} searchParams={{}} />);
    expect(screen.getByText(/Showing/)).toHaveTextContent("Showing 1–10 of 25");
    expect(screen.queryByRole("link", { name: "Previous" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/tickets?page=2");
  });

  it("clamps the end of the range on the last page and links back", () => {
    render(<Pagination page={3} pageCount={3} total={25} pageSize={10} searchParams={{}} />);
    expect(screen.getByText(/Showing/)).toHaveTextContent("Showing 21–25 of 25");
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/tickets?page=2");
  });

  it("keeps the active filters and drops page=1 from the URL", () => {
    render(
      <Pagination page={2} pageCount={3} total={25} pageSize={10} searchParams={{ status: "open", q: "vpn", page: "2" }} />,
    );
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/tickets?status=open&q=vpn");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/tickets?status=open&q=vpn&page=3");
  });
});
