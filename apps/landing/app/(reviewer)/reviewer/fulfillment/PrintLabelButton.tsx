"use client";
// Prints the order page, whose print stylesheet shows only the A6 label (desk.css).
import { buttonClass, Icon } from "@/reviewer-dash/app/_ui/ui";

export function PrintLabelButton() {
  return (
    <button type="button" className={buttonClass("outline", "sm")} onClick={() => window.print()}>
      <Icon glyph="docs" size={16} />
      Print label (A6)
    </button>
  );
}
