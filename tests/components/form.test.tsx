// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field, FormMessage, SubmitButton } from "@/components/form";

describe("Field", () => {
  it("associates the label with its input", () => {
    render(
      <Field label="Email" htmlFor="email">
        <input id="email" />
      </Field>,
    );
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it("shows the first error and hides the hint when there is one", () => {
    render(
      <Field label="Password" htmlFor="pw" hint="Use 8+ characters" errors={["Too short", "Needs a number"]}>
        <input id="pw" />
      </Field>,
    );
    expect(screen.getByText("Too short")).toBeInTheDocument();
    expect(screen.queryByText("Needs a number")).not.toBeInTheDocument();
    expect(screen.queryByText("Use 8+ characters")).not.toBeInTheDocument();
  });

  it("shows the hint when there are no errors", () => {
    render(
      <Field label="Password" htmlFor="pw" hint="Use 8+ characters">
        <input id="pw" />
      </Field>,
    );
    expect(screen.getByText("Use 8+ characters")).toBeInTheDocument();
  });
});

describe("FormMessage", () => {
  it("renders nothing without a message", () => {
    const { container } = render(<FormMessage />);
    expect(container).toBeEmptyDOMElement();
  });

  it("announces errors as alerts and successes as status", () => {
    render(
      <>
        <FormMessage message="Something broke" />
        <FormMessage message="Saved" tone="success" />
      </>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Something broke");
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
});

describe("SubmitButton", () => {
  it("renders its label and is enabled outside a pending form", () => {
    render(
      <form>
        <SubmitButton pendingText="Saving…">Save</SubmitButton>
      </form>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});
