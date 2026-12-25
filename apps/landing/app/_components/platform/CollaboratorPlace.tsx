"use client";

import { useActionState, useState } from "react";
import { leaveAction, respondAction } from "@/app/(platform)/dashboard/(shell)/projects/[id]/collaborator-actions";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import type { FormState } from "@/lib/platform/actions";
import { ConfirmDialog } from "./ConfirmDialog";

const idle: FormState = { status: "idle" };

export function CollaboratorPlace({ projectId, title, status, owner }: Readonly<{ projectId: string; title: string; status: string; owner: string | null }>) {
  const [state, respond, pending] = useActionState(respondAction, idle);
  const [leaving, setLeaving] = useState(false);
  const by = owner ?? "A builder";

  return (
    <>
      {status === "accepted" ? (
        <>
          <p>You collaborate on this project. {by} owns it.</p>
          <Button onClick={() => setLeaving(true)}>Leave project</Button>
        </>
      ) : status === "invited" ? (
        <>
          <p>{by} invites you to collaborate.</p>
          <form action={respond}>
            <input type="hidden" name="projectId" value={projectId} />
            <Button type="submit" variant="primary" name="decision" value="accept" loading={pending}>Accept</Button>{" "}
            <Button type="submit" name="decision" value="decline" disabled={pending}>Decline</Button>
          </form>
        </>
      ) : (
        <p>You declined this invite.</p>
      )}
      {state.status === "error" ? <Callout tone="error" live>{state.message}</Callout> : null}
      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onDone={() => setLeaving(false)}
        title={`Leave ${title}?`}
        body={<p>You stop being a collaborator. Your own hours stay yours. The owner can invite you again.</p>}
        confirmLabel="Leave project"
        action={leaveAction}
        fields={{ projectId }}
      />
    </>
  );
}
