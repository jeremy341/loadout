"use client";

import { Button, NativeSelect } from "@/reviewer-dash/app/_ui/ui";
import { PAGE_SIZES } from "./queue-view";

// Picking a size sends the form around it. Without JavaScript the button does.
export function PageSizeSelect({ size }: { size: number }) {
  return (
    <>
      <label className="hc-caption flex items-center gap-2 text-sm">
        Rows per page
        <NativeSelect name="size" defaultValue={String(size)} onChange={(event) => event.currentTarget.form?.requestSubmit()}>
          {PAGE_SIZES.map((option) => <option key={option}>{option}</option>)}
        </NativeSelect>
      </label>
      <noscript>
        <Button type="submit" variant="outline" size="sm">Set size</Button>
      </noscript>
    </>
  );
}
