"use client";

import { useAccessibilityDialog } from "../Accessibility";
import { Button } from "@/components/ui/Button";

// The one button of the Display tab. It opens the same Accessibility dialog as the Display button in the top bar, and focus comes back
// here when the dialog closes. Without the dialog provider (it should always be there) the button is disabled.
export function DisplayEntry() {
  const open = useAccessibilityDialog();
  return (
    <Button variant="primary" aria-haspopup="dialog" disabled={!open} onClick={(event) => open?.(event.currentTarget)}>
      Open display settings
    </Button>
  );
}
