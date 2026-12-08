"use client";

import { useActionState } from "react";
import { ActionButton, Badge, Callout, Checkbox, Field, Input, Textarea } from "@/reviewer-dash/app/_ui/ui";
import type { FormState } from "@/lib/platform/actions";
import { declineCustomOrderAction, issueCustomOrderQuoteAction, requestCustomOrderChangesAction } from "./actions";

const IDLE: FormState = { status: "idle" };

function Feedback({ state }: { state: FormState }) {
  if (state.status === "error") return <Callout tone="danger"><strong>Not saved.</strong> {state.message}</Callout>;
  if (state.status === "saved") return <Callout tone="success"><strong>Saved.</strong> {state.message}</Callout>;
  return null;
}

function QuoteForm({ orderId }: { orderId: string }) {
  const [state, action] = useActionState(issueCustomOrderQuoteAction, IDLE);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <p className="hc-caption">The base Ore price must come from the reviewer. Nothing is prefilled.</p>
      <Field label="Exact item">
        <Input name="exactItem" required maxLength={200} />
      </Field>
      <Field label="Base Ore price" hint="Enter the staff-approved base price. The current working level discount is calculated from approved project hours.">
        <Input name="baseOre" type="number" min="1" step="1" required inputMode="numeric" />
      </Field>
      <fieldset className="space-y-2">
        <legend className="hc-label">Related tracks</legend>
        <p className="hc-caption">Choose the tracks that apply to this item. Leave them blank for a general item.</p>
        {(["Tools", "Systems", "Compute", "Hardware"] as const).map((track) => (
          <Checkbox key={track} name="tracks" value={track} label={track} />
        ))}
      </fieldset>
      <Field label="Discount note">
        <Textarea name="discountNote" required minLength={10} maxLength={500} rows={3} />
      </Field>
      <Checkbox name="requisitionEligible" label="This quote allows one matching Field Requisition" />
      <Field label="Requisition eligibility note">
        <Textarea name="requisitionNote" required minLength={10} maxLength={500} rows={2} />
      </Field>
      <Field label="Delivery terms">
        <Textarea name="deliveryTerms" required minLength={10} maxLength={1500} rows={4} />
      </Field>
      <Feedback state={state} />
      <ActionButton variant="primary" pendingLabel="Saving quote…">{state.status === "idle" ? "Issue quote" : "Issue new quote version"}</ActionButton>
    </form>
  );
}

function ReasonForm({ orderId, mode }: { orderId: string; mode: "changes" | "decline" }) {
  const actionToRun = mode === "changes" ? requestCustomOrderChangesAction : declineCustomOrderAction;
  const [state, action] = useActionState(actionToRun, IDLE);
  const changes = mode === "changes";
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <Field label={changes ? "What needs changing?" : "Reason for declining"}>
        <Textarea name="reason" required minLength={10} maxLength={500} rows={4} />
      </Field>
      <Feedback state={state} />
      <ActionButton variant={changes ? "outline" : "danger"} pendingLabel="Saving decision…">
        {changes ? "Ask for changes" : "Decline request"}
      </ActionButton>
    </form>
  );
}

export function CustomOrderDecisionForms({ orderId, status, enabled }: Readonly<{ orderId: string; status: string; enabled: boolean }>) {
  if (!enabled) return <Callout><strong>Custom Orders are paused.</strong> Turn the feature flag on to make reviewer decisions.</Callout>;
  return (
    <div className="space-y-5">
      {status === "submitted" || status === "quoted" ? (
        <section className="hc-card p-4" aria-labelledby="custom-order-quote-form-heading">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 id="custom-order-quote-form-heading" className="hc-heading">{status === "quoted" ? "Replace quote" : "Approve with a quote"}</h2>
            <Badge tone="warning">Provisional pricing</Badge>
          </div>
          <QuoteForm orderId={orderId} />
        </section>
      ) : null}
      {status === "submitted" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="hc-card p-4" aria-labelledby="custom-order-changes-heading">
            <h2 id="custom-order-changes-heading" className="hc-heading mb-3">Ask for changes</h2>
            <ReasonForm orderId={orderId} mode="changes" />
          </section>
          <section className="hc-card p-4" aria-labelledby="custom-order-decline-heading">
            <h2 id="custom-order-decline-heading" className="hc-heading mb-3">Decline request</h2>
            <ReasonForm orderId={orderId} mode="decline" />
          </section>
        </div>
      ) : null}
    </div>
  );
}
