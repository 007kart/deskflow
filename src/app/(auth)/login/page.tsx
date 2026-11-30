import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const DEMO_ACCOUNTS = [
  { role: "Admin", email: "admin@deskflow.dev" },
  { role: "Agent", email: "agent@deskflow.dev" },
  { role: "Customer", email: "customer@deskflow.dev" },
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;

  return (
    <>
      <h1 className="text-lg font-semibold">Sign in</h1>
      <p className="mt-1 text-sm text-slate-500">
        New here?{" "}
        <Link href="/register" className="font-medium text-indigo-600 hover:text-indigo-500">
          Create an account
        </Link>
      </p>
      <LoginForm next={typeof next === "string" ? next : undefined} />
      <div className="mt-6 rounded-md bg-slate-50 p-3 text-xs text-slate-600">
        <p className="font-medium text-slate-700">Demo accounts (password: Demo@1234)</p>
        <ul className="mt-1 space-y-0.5">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              {a.role}: <code>{a.email}</code>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
