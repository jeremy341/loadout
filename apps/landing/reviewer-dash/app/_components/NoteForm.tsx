"use client";

import { useState, useTransition, type FormEvent } from "react";
import { addProjectNote } from "@/reviewer-dash/app/actions";
import { actionErrorMessage } from "@/reviewer-dash/app/_ui/actionError";
import { Button, Callout, Field, Textarea } from "@/reviewer-dash/app/_ui/ui";
import NoteImageInput from "./NoteImageInput";

// The box that adds a note. It saves in place, so the open tab stays open, and keeps what was typed when the save is refused.
export default function NoteForm({ projectId, imageMaxBytes }: { projectId: number; imageMaxBytes: number | null }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError("");
    startTransition(async () => {
      try {
        const answer = await addProjectNote(fields);
        if (answer.error) setError(answer.error);
        else form.reset();
      } catch (err) {
        setError(actionErrorMessage(err, "add this note"));
      }
    });
  };

  return (
    <form method="post" onSubmit={onSubmit} className="mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-4">
      <input type="hidden" name="projectId" value={projectId} />
      <Textarea aria-label="Project note" name="body" required maxLength={2000} rows={2} placeholder="Leave a note for whoever looks at this project next..." />
      {error && (
        <div role="alert">
          <Callout tone="danger" icon="important">
            {error}
          </Callout>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        {imageMaxBytes === null ? (
          <span />
        ) : (
          <Field label="Screenshot" hint="Optional. PNG, JPEG or WebP, up to 3 MB.">
            <NoteImageInput maxBytes={imageMaxBytes} />
          </Field>
        )}
        <Button type="submit" size="sm" icon="send" disabled={pending}>
          {pending ? "Adding…" : "Add note"}
        </Button>
      </div>
    </form>
  );
}
