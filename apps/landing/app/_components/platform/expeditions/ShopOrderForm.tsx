"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Select, Textarea } from "@/components/ui/Field";
import type { FormState } from "@/lib/platform/actions";

const idle: FormState = { status: "idle" };
const NOTE_MAX = 300;

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

type Props = {
  itemId: string;
  // One key per rendered form, so a repeated submit returns the first order instead of charging twice.
  requestKey: string;
  name: string;
  requisition: boolean;
  action: Action;
  // The price of one unit, and what the requisition takes off one unit of the order.
  unit: number;
  saving: number;
  maxQuantity: number;
  // Sent as a link or code: nothing is posted, so no address is asked about.
  noParcel: boolean;
  // The buyer's own address lines from this sign-in, or null when there is none.
  address: readonly string[] | null;
};

// The Order control on a Shop item page (shown only while the shop-ordering flag is on). Two steps on the same page: a quantity and
// an optional note to the fulfiller, then a summary that says what it costs and where it goes before anything is spent. A refusal from
// the shop rules is a Callout under it and is announced. The server checks the flag, the viewer, the price and the stock again;
// nothing here is trusted.
export function ShopOrderForm({ itemId, requestKey, name, requisition, action, unit, saving, maxQuantity, noParcel, address }: Readonly<Props>) {
  const [state, run, pending] = useActionState(action, idle);
  // Held in state, because React resets an uncontrolled field after every form action, a refused order included.
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    if (confirming) heading.current?.focus();
    else review.current?.querySelector("button")?.focus();
  }, [confirming]);

  const go = (next: boolean) => {
    moved.current = true;
    setConfirming(next);
  };
  const count = Number(quantity);
  const total = unit * count - saving;

  return (
    <form action={run} className="ol-order">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="requisition" value={requisition ? "1" : "0"} />
      <input type="hidden" name="expectedTotal" value={total} />
      <div className="ol-order" hidden={confirming}>
        <Field label="Quantity" className="ol-qty">
          <Select name="quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)}>
            {Array.from({ length: maxQuantity }, (_, index) => index + 1).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note for the fulfiller" hint="Optional: a size, a colour, or anything they need to know.">
          <Textarea name="note" rows={2} maxLength={NOTE_MAX} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <div ref={review} className="ol-order">
          <Button type="button" variant="primary" size="lg" className="pf-shop-order" onClick={() => go(true)}>
            Review order
          </Button>
        </div>
      </div>

      {confirming ? (
        <div className="ol-order ol-confirm">
          <h3 ref={heading} tabIndex={-1} className="pf-z-heading">
            Check your order
          </h3>
          <p>
            {count} × {name} for <strong>{total.toLocaleString("en-GB")} Ore</strong>.
          </p>
          {noParcel ? (
            <p>Nothing is posted. You get a link or code on your order page.</p>
          ) : address ? (
            <>
              <p>It goes to the address from your Hack Club account:</p>
              <address className="ol-address">
                {address.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </address>
            </>
          ) : (
            <p>There is no address on this sign-in. You can still order, and the team will ask you for one in Slack before posting.</p>
          )}
          {note.trim() ? <p>Your note: {note.trim()}</p> : null}
          <Button type="submit" variant="primary" size="lg" className="pf-shop-order" loading={pending} loadingLabel="Ordering">
            Place order
          </Button>
          <Button type="button" variant="ghost" onClick={() => go(false)} disabled={pending}>
            Back
          </Button>
        </div>
      ) : null}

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
