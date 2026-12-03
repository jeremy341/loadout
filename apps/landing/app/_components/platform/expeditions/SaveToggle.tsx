"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/InlineError";
import type { FormState } from "@/lib/platform/actions";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// Save or Saved, as a quiet ghost button. A save reserves no stock and locks no price. The result is announced beside it.
export function SaveToggle({ itemId, saved, action }: Readonly<{ itemId: string; saved: boolean; action: Action }>) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, { status: "idle" });
  const isSaved = state.status === "saved" ? state.message.startsWith("Saved") : saved;
  return (
    <form action={run} className="ol-save">
      <input type="hidden" name="itemId" value={itemId} />
      <Button type="submit" variant="ghost" aria-pressed={isSaved} disabled={pending}>
        {isSaved ? "Saved" : "Save"}
      </Button>
      <span className="ol-live" aria-live="polite">
        {state.status === "error" ? <InlineError>{state.message}</InlineError> : state.status === "saved" ? state.message : ""}
      </span>
    </form>
  );
}
