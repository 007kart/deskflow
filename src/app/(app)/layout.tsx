import Link from "next/link";
import { initials } from "@/lib/format";
import { isStaff } from "@/lib/permissions";
import { logout } from "@/server/actions/auth";
import { requireUser } from "@/server/auth";

const ROLE_LABEL = { admin: "Admin", agent: "Support agent", customer: "Customer" } as const;

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const staff = isStaff(user.role);

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-6">
            <Link href="/tickets" className="text-lg font-semibold tracking-tight">
              Desk<span className="text-indigo-600">Flow</span>
            </Link>
            <nav className="flex gap-4 text-sm font-medium text-slate-600">
              {staff ? (
                <Link href="/dashboard" className="hover:text-slate-900">
                  Dashboard
                </Link>
              ) : null}
              <Link href="/tickets" className="hover:text-slate-900">
                {staff ? "Tickets" : "My tickets"}
              </Link>
              <Link href="/tickets/new" className="hover:text-slate-900">
                New ticket
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight" data-testid="current-user">
                {user.name}
              </p>
              <p className="text-xs text-slate-500">{ROLE_LABEL[user.role]}</p>
            </div>
            <span
              aria-hidden
              className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700"
            >
              {initials(user.name)}
            </span>
            <form action={logout}>
              <button type="submit" className="text-sm text-slate-500 hover:text-slate-900">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
