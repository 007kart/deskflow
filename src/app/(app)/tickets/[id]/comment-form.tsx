"use client";

import { useActionState, useEffect, useRef } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import { addCommentAction, type FormState } from "@/server/actions/tickets";

export function CommentForm({ ticketId, canAddInternal }: { ticketId: number; canAddInternal: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(addCommentAction.bind(null, ticketId), {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="space-y-3" aria-label="Add comment" noValidate>
      <FormMessage message={state.message} />
      <Field label="Add a comment" htmlFor="body" errors={state.errors?.body}>
        <textarea id="body" name="body" rows={3} className={inputClass} aria-invalid={Boolean(state.errors?.body)} />
      </Field>
      <div className="flex items-center justify-between gap-4">
        {canAddInternal ? (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" name="isInternal" className="h-4 w-4 rounded border-slate-300" />
            Internal note (hidden from the requester)
          </label>
        ) : (
          <span />
        )}
        <SubmitButton pendingText="Posting…">Post comment</SubmitButton>
      </div>
    </form>
  );
}
