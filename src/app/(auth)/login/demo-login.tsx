"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/form";
import { DEMO_ACCOUNTS, type DemoRole } from "@/lib/demo";
import { demoLogin, type AuthFormState } from "@/server/actions/auth";

function DemoButton({ role }: { role: DemoRole }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(() => demoLogin(role), {});
  const account = DEMO_ACCOUNTS[role];

  return (
    <form action={action}>
      <FormMessage message={state.message} />
      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-sm shadow-sm hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
      >
        <span>
          <span className="block font-medium text-slate-900">{pending ? "Signing in…" : `Continue as ${account.label}`}</span>
          <span className="block text-xs text-slate-500">{account.blurb}</span>
        </span>
        <span aria-hidden className="text-slate-400">
          →
        </span>
      </button>
    </form>
  );
}

export function DemoLogin() {
  return (
    <section aria-labelledby="demo-heading" className="mt-6 border-t border-slate-100 pt-6">
      <h2 id="demo-heading" className="text-sm font-semibold text-slate-700">
        Try the demo
      </h2>
      <p className="mt-1 text-xs text-slate-500">No sign-up needed. Pick a role to explore with sample data.</p>
      <div className="mt-3 space-y-2">
        {(Object.keys(DEMO_ACCOUNTS) as DemoRole[]).map((role) => (
          <DemoButton key={role} role={role} />
        ))}
      </div>
    </section>
  );
}
