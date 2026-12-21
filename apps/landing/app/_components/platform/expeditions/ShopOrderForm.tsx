"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Select } from "@/components/ui/Field";
import type { FormState } from "@/lib/platform/actions";

const idle: FormState = { status: "idle" };
const QUANTITIES = Array.from({ length: 10 }, (_, index) => index + 1);

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// The real Order control on a Shop item page (shown only while the shop-ordering flag is on). A quantity from 1 to 10 and the
// one primary button. A refusal from the shop rules is a Callout under it and is announced. The server checks the flag, the
// viewer, the price and the stock again; nothing here is trusted. There is no checkout page: the order is placed from here.
export function ShopOrderForm({ itemId, requisition, action }: Readonly<{ itemId: string; requisition: boolean; action: Action }>) {
  const [state, run, pending] = useActionState(action, idle);
  // Held in state, because React resets an uncontrolled field after every form action, a refused order included.
  const [quantity, setQuantity] = useState("1");
  return (
    <form action={run} className="ol-order">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="requisition" value={requisition ? "1" : "0"} />
      <Field label="Quantity" className="ol-qty">
        <Select name="quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)}>
          {QUANTITIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit" variant="primary" size="lg" className="pf-shop-order" loading={pending} loadingLabel="Ordering">
        Order
      </Button>
      <div aria-live="polite" className="ol-live">
        {state.status === "error" ? (
          <div data-refusal>
            <Callout tone="error" title="Not ordered">
              {state.message}
            </Callout>
          </div>
        ) : null}
      </div>
    </form>
  );
}
