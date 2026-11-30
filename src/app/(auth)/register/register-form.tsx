"use client";

import { useActionState } from "react";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/form";
import { register, type AuthFormState } from "@/server/actions/auth";

export function RegisterForm() {
  const [state, action] = useActionState<AuthFormState, FormData>(register, {});

  return (
    <form action={action} className="mt-6 space-y-4" noValidate>
      <FormMessage message={state.message} />
      <Field label="Full name" htmlFor="name" errors={state.errors?.name}>
        <input id="name" name="name" autoComplete="name" defaultValue={state.values?.name} className={inputClass} />
      </Field>
      <Field label="Work email" htmlFor="email" errors={state.errors?.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.email}
          className={inputClass}
        />
      </Field>
      <Field
        label="Password"
        htmlFor="password"
        errors={state.errors?.password}
        hint="At least 8 characters, with a letter and a number."
      >
        <input id="password" name="password" type="password" autoComplete="new-password" className={inputClass} />
      </Field>
      <SubmitButton className="w-full" pendingText="Creating account…">
        Create account
      </SubmitButton>
    </form>
  );
}
