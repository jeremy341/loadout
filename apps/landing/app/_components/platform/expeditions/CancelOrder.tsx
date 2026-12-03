"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@/app/_components/platform/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import type { FormState } from "@/lib/platform/actions";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// "Cancel order" as a quiet text-style button that opens a confirmation. Shown only while the order is placed and ordering is on. The
// server checks both again and refunds the stored total.
export function CancelOrder({ number, action }: Readonly<{ number: string; action: Action }>) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const triggerId = `cancel-${number}`;
  const close = () => {
    setOpen(false);
    document.getElementById(triggerId)?.focus();
  };
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)} id={triggerId}>
        Cancel order
      </Button>
      <ConfirmDialog
        open={open}
        onClose={close}
        onDone={() => {
          setOpen(false);
          router.refresh();
        }}
        title="Cancel this order?"
        body={<p>Order {number} goes back on the shelf and the Ore you paid returns to your balance. You can order it again later if it is still in stock.</p>}
        confirmLabel="Cancel order"
        action={action}
        fields={{ number }}
      />
    </>
  );
}
