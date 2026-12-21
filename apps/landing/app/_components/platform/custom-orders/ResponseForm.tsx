"use client";

import { useActionState, useState } from "react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Checkbox } from "@/components/ui/Field";
import type { FormState } from "@/lib/platform/actions";
import { acceptCustomOrderAction, declineCustomOrderQuoteAction } from "@/app/(platform)/dashboard/(shell)/custom-orders/actions";

export function CustomOrderResponseForm({
  orderId,
  quoteId,
  priceWithoutRequisitionOre,
  priceWithRequisitionOre,
  requisitionAvailable,
}: Readonly<{ orderId: string; quoteId: string; priceWithoutRequisitionOre: number; priceWithRequisitionOre: number; requisitionAvailable: boolean }>) {
  const [acceptState, accept, accepting] = useActionState(acceptCustomOrderAction, { status: "idle" } as FormState);
  const [declineState, decline, declining] = useActionState(declineCustomOrderQuoteAction, { status: "idle" } as FormState);
  // Held in state: React resets an uncontrolled form after every action, so a refused accept would otherwise untick the
  // Requisition and the retry would debit the full price.
  const [useRequisition, setUseRequisition] = useState(false);

  return (
    <div className="pf-co-response">
      <form action={accept} className="pf-co-response-form">
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="quoteId" value={quoteId} />
        <p>
          Without a Requisition: <strong>{priceWithoutRequisitionOre.toLocaleString("en-GB")} Ore</strong>
          {requisitionAvailable ? <>. With one: <strong>{priceWithRequisitionOre.toLocaleString("en-GB")} Ore</strong></> : null}.
        </p>
        {requisitionAvailable ? (
          <Checkbox
            name="useRequisition"
            checked={useRequisition}
            onChange={(event) => setUseRequisition(event.target.checked)}
            label="Use one matching Field Requisition"
            hint="One Requisition maximum per order. The available ticket is checked again when you accept."
          />
        ) : null}
        {acceptState.status === "error" ? <Callout tone="error" title="Quote not accepted" live>{acceptState.message}</Callout> : null}
        {acceptState.status === "saved" ? <Callout tone="success" title="Quote response recorded" live>{acceptState.message}</Callout> : null}
        <ActionBar>
          <Button type="submit" variant="primary" loading={accepting} loadingLabel="Checking Ore…">Accept quote and debit Ore</Button>
        </ActionBar>
      </form>
      <form action={decline} className="pf-co-response-form">
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="quoteId" value={quoteId} />
        {declineState.status === "error" ? <Callout tone="error" title="Quote not declined" live>{declineState.message}</Callout> : null}
        {declineState.status === "saved" ? <Callout tone="success" title="Quote declined" live>{declineState.message}</Callout> : null}
        <ActionBar>
          <Button type="submit" variant="secondary" loading={declining} loadingLabel="Recording…">Decline quote</Button>
        </ActionBar>
      </form>
    </div>
  );
}
