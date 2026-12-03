"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { inviteAction, removeAction } from "@/app/(platform)/dashboard/(shell)/projects/[id]/collaborator-actions";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import type { FormState } from "@/lib/platform/actions";
import { MAX_COLLABORATORS } from "@/lib/platform/collaborators";
import { ConfirmDialog } from "./ConfirmDialog";
import "./project-settings.css";

const idle: FormState = { status: "idle" };

// The Settings tab block for the owner: who is on the project, invite by handle, remove. Invited and accepted count toward the
// limit. Hours stay with each person, so the block says that once and nothing here moves any.
export function CollaboratorsBlock({ projectId, collaborators }: Readonly<{ projectId: string; collaborators: { handle: string; status: string }[] }>) {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  // Clear the field and refresh the list once the invite is in; a refused invite keeps what was typed.
  const [state, action, pending] = useActionState(async (prev: FormState, formData: FormData): Promise<FormState> => {
    const result = await inviteAction(prev, formData);
    if (result.status === "saved") {
      setHandle("");
      router.refresh();
    }
    return result;
  }, idle);
  const [removing, setRemoving] = useState<string | null>(null);
  const full = collaborators.length >= MAX_COLLABORATORS;
  const refused = state.status === "error" ? state.message : undefined;

  return (
    <div className="pf-project-collaborators">
      <p className="pf-op-note">Up to {MAX_COLLABORATORS}. Each person keeps their own hours.</p>
      {collaborators.length === 0 ? (
        <p>No collaborators yet.</p>
      ) : (
        <ul className="pf-op-rows">
          {collaborators.map((person) => (
            <li key={person.handle}>
              <span>
                {person.handle} <span className="pf-op-muted">{person.status === "invited" ? "Invited" : "On the project"}</span>
              </span>
              <Button variant="ghost" onClick={() => setRemoving(person.handle)}>
                {person.status === "invited" ? "Cancel invite" : "Remove"}<span className="pf-sr"> {person.handle}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form action={action} className="pf-op-invite">
        <input type="hidden" name="projectId" value={projectId} />
        <Field label="Builder handle to invite" error={refused}>
          <Input name="handle" value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="Handle of the builder to invite" autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={full} required />
        </Field>
        <Button type="submit" loading={pending} loadingLabel="Inviting" disabled={full}>Invite</Button>
      </form>
      <p className="pf-op-note" role="status">
        {full ? `You have ${MAX_COLLABORATORS} collaborators or invites. Remove one to invite another.` : state.status === "saved" ? state.message : ""}
      </p>
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onDone={() => {
          setRemoving(null);
          router.refresh();
        }}
        title={`Remove ${removing ?? ""}?`}
        body={<p>They leave this project. Their own hours stay theirs. You can invite them again later.</p>}
        confirmLabel="Remove"
        action={removeAction}
        fields={{ projectId, handle: removing ?? "" }}
      />
    </div>
  );
}
