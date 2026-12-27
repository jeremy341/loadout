"use client";

import { useState, useTransition, type FormEvent } from "react";
import { editProjectNote } from "@/reviewer-dash/app/actions";
import { actionErrorMessage } from "@/reviewer-dash/app/_ui/actionError";
import { Button, Callout, Textarea } from "@/reviewer-dash/app/_ui/ui";

// A note's text. Its writer can change it in place; what was typed stays when the save is refused.
export default function NoteBody({ projectId, noteKey, body, editable }: { projectId: number; noteKey?: string; body: string; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  if (!editing)
    return (
      <>
        <p className="whitespace-pre-wrap break-words">{body}</p>
        {editable && (
          <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </>
    );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    startTransition(async () => {
      try {
        const answer = await editProjectNote(fields);
        if (answer.error) setError(answer.error);
        else setEditing(false);
      } catch (err) {
        setError(actionErrorMessage(err, "save this note"));
      }
    });
  };

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="note" value={noteKey} />
      <Textarea aria-label="Edit note" name="body" required maxLength={2000} rows={3} defaultValue={body} />
      {error && (
        <div role="alert">
          <Callout tone="danger" icon="important">
            {error}
          </Callout>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
