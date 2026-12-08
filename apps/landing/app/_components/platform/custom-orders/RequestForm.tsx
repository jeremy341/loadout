"use client";

import { useActionState } from "react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input, Textarea } from "@/components/ui/Field";
import type { FormState } from "@/lib/platform/actions";
import { saveCustomOrderRequestAction } from "@/app/(platform)/dashboard/(shell)/custom-orders/actions";

type Values = { itemName?: string | null; supplierUrl?: string | null; specifications?: string | null; technicalUse?: string | null; projectUrl?: string | null; country?: string | null };

export function CustomOrderRequestForm({ orderId, values = {} }: Readonly<{ orderId?: string; values?: Values }>) {
  const [state, action, pending] = useActionState(saveCustomOrderRequestAction, { status: "idle" } as FormState);
  const error = (field: string) => state.status === "error" && state.field === field ? state.message : undefined;
  const resubmitting = Boolean(orderId);

  return (
    <form action={action} className="pf-co-form pf-paper pf-z-sheet" aria-label={resubmitting ? "Update Custom Order request" : "New Custom Order request"}>
      {orderId ? <input type="hidden" name="orderId" value={orderId} /> : null}
      <h2 className="pf-z-heading">{resubmitting ? "Update your request" : "Request an item"}</h2>
      <p className="pf-co-form-note">Include enough detail for the team to check the technical use, supplier, cost, and delivery to your country.</p>
      <Field label="Item name" required error={error("itemName")}>
        <Input name="itemName" required maxLength={160} defaultValue={values.itemName ?? ""} autoComplete="off" />
      </Field>
      <Field label="Supplier link" hint="Use an HTTPS link to the exact supplier listing." required error={error("supplierUrl")}>
        <Input name="supplierUrl" type="url" pattern="https://.+" required maxLength={2000} defaultValue={values.supplierUrl ?? ""} autoComplete="url" />
      </Field>
      <Field label="Key specifications" hint="Include the details that matter for this item." required error={error("specifications")}>
        <Textarea name="specifications" required maxLength={2000} rows={4} defaultValue={values.specifications ?? ""} />
      </Field>
      <Field label="Technical use" hint="Explain what you will build, run, test, or learn with it." required error={error("technicalUse")}>
        <Textarea name="technicalUse" required maxLength={3000} rows={5} defaultValue={values.technicalUse ?? ""} />
      </Field>
      <Field label="Project link" hint="Optional. Link a related reviewed project if you have one." error={error("projectUrl")}>
        <Input name="projectUrl" type="text" inputMode="url" maxLength={2000} defaultValue={values.projectUrl ?? ""} autoComplete="url" />
      </Field>
      <Field label="Country" hint="The team uses this to check delivery." required error={error("country")}>
        <Input name="country" required maxLength={100} defaultValue={values.country ?? ""} autoComplete="country-name" />
      </Field>
      {state.status === "error" && !state.field ? <Callout tone="error" title="Request not saved" live>{state.message}</Callout> : null}
      {state.status === "saved" ? <Callout tone="success" title="Request updated" live>{state.message}</Callout> : null}
      <ActionBar>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Sending…">
          {resubmitting ? "Resubmit request" : "Send for review"}
        </Button>
      </ActionBar>
    </form>
  );
}
