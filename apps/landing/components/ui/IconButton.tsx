import type { ReactNode } from "react";
import { Button, type ButtonAsButton, type ButtonAsLink } from "./Button";
import { cx } from "./cx";

type IconCommon = {
  // The accessible name. Required: an icon alone says nothing to a screen reader.
  label: string;
  // The glyph. It is hidden from assistive technology; the label speaks for it.
  icon: ReactNode;
};

export type IconButtonProps =
  | (IconCommon & Omit<ButtonAsButton, "children" | "aria-label" | "loadingLabel">)
  | (IconCommon & Omit<ButtonAsLink, "children" | "aria-label" | "loadingLabel">);

// A square button that holds one icon. Same variants, loading and disabled behaviour as Button, 44px by 44px at least.
export function IconButton({ label, icon, className, ...rest }: Readonly<IconButtonProps>) {
  return (
    <Button {...(rest as ButtonAsButton)} className={cx("ui-btn-icon", className)} aria-label={label}>
      <span className="ui-btn-glyph" aria-hidden="true">{icon}</span>
    </Button>
  );
}
