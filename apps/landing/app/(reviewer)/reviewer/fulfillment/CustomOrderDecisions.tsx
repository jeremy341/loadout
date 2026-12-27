"use client";

import { ActionButton, Badge, Callout, Checkbox, Field, Input, Textarea } from "@/reviewer-dash/app/_ui/ui";
import type { FormState } from "@/lib/platform/actions";
import { declineCustomOrderAction, issueCustomOrderQuoteAction, requestCustomOrderChangesAction } from "./actions";
import { useDeskAction } from "./DeskForm";

// What the quote form starts with: the current quote when it is being replaced, otherwise the requested name. All editable.
export type QuoteDefaults = {
  exactItem: string;
  baseOre?: number;
  tracks?: readonly string[];
  discountNote?: string;
  requisitionEligible?: boolean;
  requisitionNote?: string;
  deliveryTerms?: string;
};

function Feedback({ state, flashed }: { state: FormState; flashed: boolean }) {
  if (state.status === "error") return <Callout tone="danger"><strong>Not saved.</strong> {state.message}</Callout>;
  if (state.status === "saved" && !flashed) return <Callout tone="success"><strong>Saved.</strong> {state.message}</Callout>;
  return null;
}

function QuoteForm({ orderId, defaults }: { orderId: string; defaults: QuoteDefaults }) {
  const { state, run, keepInput, flashed } = useDeskAction(issueCustomOrderQuoteAction);
  return (
    <form action={run} onReset={keepInput} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <Field label="Exact item">
        <Input name="exactItem" required maxLength={200} defaultValue={defaults.exactItem} />
      </Field>
      <Field label="Base Ore price" hint="Enter the staff-approved base price. The current working level discount is calculated from approved project hours.">
        <Input name="baseOre" type="number" min="1" step="1" required inputMode="numeric" defaultValue={defaults.baseOre} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="hc-label">Related tracks</legend>
        <p className="hc-caption">Choose the tracks that apply to this item. Leave them blank for a general item.</p>
        {(["Tools", "Systems", "Compute", "Hardware"] as const).map((track) => (
          <Checkbox key={track} name="tracks" value={track} label={track} defaultChecked={defaults.tracks?.includes(track)} />
        ))}
      </fieldset>
      <Field label="Discount note">
        <Textarea name="discountNote" required minLength={10} maxLength={500} rows={3} defaultValue={defaults.discountNote} />
      </Field>
      <Checkbox name="requisitionEligible" label="This quote allows one matching Field Requisition" defaultChecked={defaults.requisitionEligible} />
      <Field label="Requisition eligibility note">
        <Textarea name="requisitionNote" required minLength={10} maxLength={500} rows={2} defaultValue={defaults.requisitionNote} />
      </Field>
      <Field label="Delivery terms">
        <Textarea name="deliveryTerms" required minLength={10} maxLength={1500} rows={4} defaultValue={defaults.deliveryTerms} />
      </Field>
      <Feedback state={state} flashed={flashed} />
      <ActionButton variant="primary" pendingLabel="Saving quote…">{state.status === "idle" ? "Issue quote" : "Issue new quote version"}</ActionButton>
    </form>
  );
}

function ReasonForm({ orderId, mode }: { orderId: string; mode: "changes" | "decline" }) {
  const actionToRun = mode === "changes" ? requestCustomOrderChangesAction : declineCustomOrderAction;
  const { state, run, keepInput, flashed } = useDeskAction(actionToRun);
  const changes = mode === "changes";
  return (
    <form action={run} onReset={keepInput} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <Field label={changes ? "What needs changing?" : "Reason for declining"}>
        <Textarea name="reason" required minLength={10} maxLength={500} rows={4} />
      </Field>
      <Feedback state={state} flashed={flashed} />
      <ActionButton variant={changes ? "outline" : "danger"} pendingLabel="Saving decision…">
        {changes ? "Ask for changes" : "Decline request"}
      </ActionButton>
    </form>
  );
}

export function CustomOrderDecisionForms({ orderId, status, enabled, defaults }: Readonly<{ orderId: string; status: string; enabled: boolean; defaults: QuoteDefaults }>) {
  if (!enabled) return <Callout><strong>Custom Orders are paused.</strong> Turn the feature flag on to make decisions.</Callout>;
  return (
    <div className="space-y-5">
      {status === "submitted" || status === "quoted" ? (
        <section className="fd-sub" aria-labelledby="custom-order-quote-form-heading">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 id="custom-order-quote-form-heading" className="hc-heading">{status === "quoted" ? "Replace quote" : "Approve with a quote"}</h2>
            <Badge tone="warning">Provisional pricing</Badge>
          </div>
          <QuoteForm orderId={orderId} defaults={defaults} />
        </section>
      ) : null}
      {status === "submitted" ? (
        <section className="fd-sub" aria-labelledby="custom-order-changes-heading">
          <h2 id="custom-order-changes-heading" className="hc-heading mb-3">Ask for changes</h2>
          <ReasonForm orderId={orderId} mode="changes" />
        </section>
      ) : null}
      {/* A request still waiting on the builder can be closed too, so it cannot stay open for ever. */}
      {status === "submitted" || status === "changes_requested" || status === "quoted" ? (
        <section className="fd-sub" aria-labelledby="custom-order-decline-heading">
          <h2 id="custom-order-decline-heading" className="hc-heading mb-3">Decline request</h2>
          <ReasonForm orderId={orderId} mode="decline" />
        </section>
      ) : null}
    </div>
  );
}
