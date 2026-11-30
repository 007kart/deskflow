import type { Metadata } from "next";
import { requireUser } from "@/server/auth";
import { NewTicketForm } from "./new-ticket-form";

export const metadata: Metadata = { title: "New ticket" };

export default async function NewTicketPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">Raise a ticket</h1>
      <p className="mt-1 text-sm text-slate-500">
        Tell us what&apos;s wrong. Urgent tickets get a response within 4 hours, low priority within 3 days.
      </p>
      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <NewTicketForm />
      </div>
    </div>
  );
}
