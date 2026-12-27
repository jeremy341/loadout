"use client";
// Claims the orders ticked on the list. The tick boxes sit in the rows and belong to this form by its id, as each row already holds
// its own Claim form. It stays mounted when nothing is left to tick, so the result can still be read.
import { useActionState } from "react";
import type { FormState } from "@/lib/platform/actions";
import { ActionButton, Callout } from "@/reviewer-dash/app/_ui/ui";
import { claimDeskOrders } from "./actions";

export function ClaimMany({ id, offer }: { id: string; offer: boolean }) {
  const [state, run] = useActionState<FormState, FormData>(claimDeskOrders, { status: "idle" });
  return (
    <form id={id} action={run} className="fd-claim-many" hidden={!offer && state.status === "idle"}>
      {state.status === "error" ? (
        <div role="alert">
          <Callout tone="danger" icon="important">{state.message}</Callout>
        </div>
      ) : null}
      {state.status === "saved" ? (
        <div role="status">
          <Callout tone="success" icon="checkmark">{state.message}</Callout>
        </div>
      ) : null}
      {offer ? <ActionButton variant="outline" size="sm" pendingLabel="Claiming…">Claim ticked orders</ActionButton> : null}
    </form>
  );
}
