"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/platform/actions";
import { ActionButton, buttonClass, Callout } from "@/reviewer-dash/app/_ui/ui";
import { claimFoodGrant } from "./actions";

const IDLE: FormState = { status: "idle" };

// The card's buy button: a window says what it costs before anything is spent.
export function FoodGrantBuy({ price, available, requestKey }: Readonly<{ price: number; available: number; requestKey: string }>) {
  const [state, run] = useActionState(claimFoodGrant, IDLE);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  useEffect(() => {
    if (state.status === "saved") setOpen(false);
  }, [state]);

  return (
    <>
      {available > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass()} onClick={() => setOpen(true)}>
            Buy a food grant ({price} Ore)
          </button>
          <span className="hc-caption text-sm">{available} ready to buy.</span>
        </div>
      ) : null}
      {state.status === "saved" ? (
        <div role="status">
          <Callout tone="success" icon="checkmark">{state.message}</Callout>
        </div>
      ) : null}
      <dialog ref={dialog} className="hc-dialog m-auto" aria-labelledby="fg-title" onClose={() => setOpen(false)} onClick={(event) => event.target === dialog.current && setOpen(false)}>
        <form action={run} className="flex flex-col gap-3 p-5">
          <h2 id="fg-title" className="hc-heading text-base">
            Buy a food grant?
          </h2>
          <p className="text-sm">
            1 × $20 food grant for <strong>{price} Ore</strong> from your balance. Nothing is posted.
          </p>
          <input type="hidden" name="requestKey" value={requestKey} />
          <input type="hidden" name="expectedTotal" value={price} />
          {state.status === "error" ? (
            <div role="alert">
              <Callout tone="danger" icon="important">{state.message}</Callout>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" className={buttonClass("outline")} autoFocus onClick={() => setOpen(false)}>
              Cancel
            </button>
            <ActionButton pendingLabel="Buying...">Buy for {price} Ore</ActionButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
