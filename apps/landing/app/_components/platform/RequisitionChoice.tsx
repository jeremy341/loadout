"use client";

import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Field";

// The price choice on an item page. The choice lives in the address (?requisition=1), so the page works without script: the
// form is a plain GET and a Show price button appears when script is off. With script, picking an option changes the address
// at once. Nothing is ordered; the choice only changes the price shown.
// When it cannot be used, the reason shows as plain text under the control (a disabled checkbox cannot take focus, so the words
// carry it) and the checkbox points at them. `unlock` is an optional second line saying how one is earned.
export function RequisitionChoice({ useRequisition, available, reason = null, unlock = null, ordering = false }: Readonly<{ useRequisition: boolean; available: number; reason?: string | null; unlock?: string | null; ordering?: boolean }>) {
  const blocked = reason !== null;
  const router = useRouter();
  const pathname = usePathname();
  const pick = (value: boolean) => router.replace(value ? `${pathname}?requisition=1` : pathname, { scroll: false });
  const hint = blocked ? `${reason}${unlock ? ` ${unlock}` : ""}` : ordering ? "Your choice is used when you order." : "Nothing is ordered yet. Your choice is shown only.";

  return (
    <form method="get" action={pathname} className="pf-shop-choice">
      <Checkbox
        name="requisition"
        value="1"
        label={`Field Requisition (${available})`}
        hint={hint}
        checked={useRequisition && !blocked}
        disabled={blocked}
        onChange={(event) => pick(event.target.checked)}
      />
      <noscript>
        <Button type="submit">Show price</Button>
      </noscript>
    </form>
  );
}
