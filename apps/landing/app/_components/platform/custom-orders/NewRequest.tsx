"use client";

import { useState } from "react";
import { CustomOrderRequestForm } from "./RequestForm";

// The request form behind one button, so the requests are what the page shows first. `first` (nothing requested yet) is read once:
// the form then stands open with no button, and stays where it is after the first request is sent, with its "saved" message.
export function NewRequest({ first }: Readonly<{ first: boolean }>) {
  const [alone] = useState(first);
  const [open, setOpen] = useState(first);
  return (
    <details className="pf-co-new" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="ui-btn" data-variant={open ? "secondary" : "primary"} data-size="md" hidden={alone}>
        {open ? "Close the form" : "Request an item"}
      </summary>
      <CustomOrderRequestForm />
    </details>
  );
}
