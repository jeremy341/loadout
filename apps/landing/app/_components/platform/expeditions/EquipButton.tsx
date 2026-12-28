"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/InlineError";
import type { FormState } from "@/lib/platform/actions";
import { equipExpedition, unequipExpedition } from "@/lib/platform/expedition-actions";

const idle: FormState = { status: "idle" };

// One press that puts an expedition on a project, or takes it off. The server checks the rules again, and a refusal is written
// under the button. `onDone` is for a caller that keeps its own copy of the state (the project's Toolbelt tab).
export function EquipButton({
  projectId,
  expeditionId,
  label,
  take = false,
  primary = false,
  onDone,
}: Readonly<{ projectId: string; expeditionId: string; label: string; take?: boolean; primary?: boolean; onDone?: () => void }>) {
  const [state, action, pending] = useActionState(take ? unequipExpedition : equipExpedition, idle);
  useEffect(() => {
    if (state.status === "saved") onDone?.();
    // onDone is read once, when the action finishes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return (
    <form action={action} className="ex-equip">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="expeditionId" value={expeditionId} />
      <Button type="submit" variant={primary ? "primary" : undefined} loading={pending} loadingLabel={take ? "Removing" : "Equipping"} aria-label={label}>
        {take ? "Take off" : "Equip"}
      </Button>
      {state.status === "error" ? <InlineError>{state.message}</InlineError> : null}
    </form>
  );
}
