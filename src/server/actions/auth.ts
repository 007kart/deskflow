"use server";

import * as z from "zod";
import { redirect } from "next/navigation";
import { loginSchema, registerSchema } from "@/lib/validation";
import { endSession, startSession } from "../auth";
import { ServiceError } from "../errors";
import { DEMO_ACCOUNTS, isDemoMode, type DemoRole } from "@/lib/demo";
import { formatWait } from "@/lib/rate-limit";
import {
  clearFailedLogins,
  findUserByEmail,
  loginLockoutMs,
  recordFailedLogin,
  registerCustomer,
  verifyCredentials,
} from "../services/users";

export type AuthFormState = {
  errors?: Record<string, string[] | undefined>;
  message?: string;
  values?: Record<string, string>;
};

function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  // Only allow same-site relative paths.
  return next.startsWith("/") && !next.startsWith("//") ? next : "/tickets";
}

export async function login(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const raw = { email: String(formData.get("email") ?? ""), password: String(formData.get("password") ?? "") };
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values: { email: raw.email } };
  }

  // Applies to every email, registered or not, so the lockout doesn't reveal which accounts exist.
  const lockedFor = await loginLockoutMs(parsed.data.email);
  if (lockedFor > 0) {
    return {
      message: `Too many failed attempts. Try again in ${formatWait(lockedFor)}.`,
      values: { email: raw.email },
    };
  }

  const user = await verifyCredentials(parsed.data.email, parsed.data.password);
  if (!user) {
    await recordFailedLogin(parsed.data.email);
    return { message: "Email or password is incorrect.", values: { email: raw.email } };
  }

  await clearFailedLogins(parsed.data.email);
  await startSession(user);
  redirect(safeNext(formData.get("next")));
}

/** One-click sign-in for the public demo. Does nothing unless DEMO_MODE=true. */
export async function demoLogin(role: DemoRole): Promise<AuthFormState> {
  if (!isDemoMode() || !(role in DEMO_ACCOUNTS)) return { message: "Demo sign-in is not enabled." };

  const user = await findUserByEmail(DEMO_ACCOUNTS[role].email);
  if (!user) return { message: "Demo data is missing. Run npm run db:seed." };

  await startSession(user);
  redirect(role === "customer" ? "/tickets" : "/dashboard");
}

export async function register(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const raw = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };
  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values: { name: raw.name, email: raw.email } };
  }

  try {
    const user = await registerCustomer(parsed.data);
    await startSession(user);
  } catch (err) {
    if (err instanceof ServiceError) return { message: err.message, values: { name: raw.name, email: raw.email } };
    throw err;
  }
  redirect("/tickets");
}

export async function logout() {
  await endSession();
  redirect("/login");
}
