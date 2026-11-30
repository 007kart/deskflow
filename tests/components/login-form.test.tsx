// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const login = vi.fn();
vi.mock("@/server/actions/auth", () => ({ login: (...args: unknown[]) => login(...args) }));

import { LoginForm } from "@/app/(auth)/login/login-form";

describe("LoginForm", () => {
  it("submits the entered credentials to the login action", async () => {
    login.mockResolvedValue({});
    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText("Email"), "agent@deskflow.dev");
    await userEvent.type(screen.getByLabelText("Password"), "Demo@1234");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(login).toHaveBeenCalledTimes(1);
    const formData = login.mock.calls[0]![1] as FormData;
    expect(formData.get("email")).toBe("agent@deskflow.dev");
    expect(formData.get("password")).toBe("Demo@1234");
  });

  it("shows the error returned by the action and keeps the email", async () => {
    login.mockResolvedValue({ message: "Email or password is incorrect.", values: { email: "agent@deskflow.dev" } });
    render(<LoginForm />);

    await userEvent.type(screen.getByLabelText("Email"), "agent@deskflow.dev");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.getByLabelText("Email")).toHaveValue("agent@deskflow.dev");
  });

  it("shows field errors", async () => {
    login.mockResolvedValue({ errors: { email: ["Enter a valid email address."] } });
    render(<LoginForm />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
  });

  it("passes the redirect target through as a hidden field", async () => {
    login.mockResolvedValue({});
    render(<LoginForm next="/tickets/4" />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((login.mock.calls.at(-1)![1] as FormData).get("next")).toBe("/tickets/4");
  });
});
