"use client";

import { useActionState, useState } from "react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input, Textarea } from "@/components/ui/Field";
import type { FormState } from "@/lib/platform/actions";
import { saveCustomOrderRequestAction } from "@/app/(platform)/dashboard/(shell)/custom-orders/actions";

type Values = { itemName?: string | null; supplierUrl?: string | null; specifications?: string | null; technicalUse?: string | null; projectUrl?: string | null; country?: string | null };

export function CustomOrderRequestForm({ orderId, values = {} }: Readonly<{ orderId?: string; values?: Values }>) {
  // Controlled, because React resets uncontrolled fields after every form action, even one that returned an error. A new request
  // empties the form once it is sent, as before; a resubmitted one keeps what was saved.
  const initial = {
    itemName: values.itemName ?? "",
    supplierUrl: values.supplierUrl ?? "",
    specifications: values.specifications ?? "",
    technicalUse: values.technicalUse ?? "",
    projectUrl: values.projectUrl ?? "",
    country: values.country ?? "",
  };
  const [fields, setFields] = useState(initial);
  const [state, action, pending] = useActionState(async (prev: FormState, formData: FormData): Promise<FormState> => {
    const result = await saveCustomOrderRequestAction(prev, formData);
    if (result.status === "saved" && !orderId) setFields(initial);
    return result;
  }, { status: "idle" } as FormState);
  const error = (field: string) => state.status === "error" && state.field === field ? state.message : undefined;
  const resubmitting = Boolean(orderId);
  const bind = (name: keyof typeof fields) => ({
    name,
    value: fields[name],
    onChange: (event: { target: { value: string } }) => setFields((current) => ({ ...current, [name]: event.target.value })),
  });

  return (
    <form action={action} className="pf-co-form pf-rec-plate pf-plate" aria-label={resubmitting ? "Update Custom Order request" : "New Custom Order request"}>
      {orderId ? <input type="hidden" name="orderId" value={orderId} /> : null}
      <h2 className="pf-z-heading">{resubmitting ? "Update your request" : "Request an item"}</h2>
      <p className="pf-co-muted">Include enough detail for the team to check the technical use, supplier, cost, and delivery to your country.</p>
      <div className="pf-co-fields">
        <Field label="Item name" hint="Use the name the supplier uses." required error={error("itemName")}>
          <Input {...bind("itemName")} required maxLength={160} autoComplete="off" />
        </Field>
        <Field label="Country" hint="The team uses this to check delivery." required error={error("country")}>
          <Input {...bind("country")} required maxLength={100} autoComplete="country-name" />
        </Field>
        <Field label="Supplier link" hint="Use an HTTPS link to the exact supplier listing." required error={error("supplierUrl")}>
          <Input {...bind("supplierUrl")} type="url" pattern="https://.+" required maxLength={2000} autoComplete="url" />
        </Field>
        <Field label="Project link" hint="Optional. Link a related reviewed project if you have one." error={error("projectUrl")}>
          <Input {...bind("projectUrl")} type="text" inputMode="url" maxLength={2000} autoComplete="url" />
        </Field>
        <Field label="Key specifications" hint="Include the details that matter for this item." required error={error("specifications")}>
          <Textarea {...bind("specifications")} required maxLength={2000} rows={5} />
        </Field>
        <Field label="Technical use" hint="Explain what you will build, run, test, or learn with it." required error={error("technicalUse")}>
          <Textarea {...bind("technicalUse")} required maxLength={3000} rows={5} />
        </Field>
      </div>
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
