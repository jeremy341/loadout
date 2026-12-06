import type { ReactNode } from "react";
import { cx } from "./cx";
import "./inline-error.css";

// A field-level error: one plain sentence under the control it belongs to. It says what is wrong and, where it can, how to fix it.
// Field wires it to the control with aria-describedby; it is announced when it appears (role="alert"). Render nothing when there is
// no error, so the live region is created by the error itself.
// The values React renders as nothing.
const NOTHING: readonly unknown[] = [undefined, null, false, ""];

export function InlineError({ id, children, className }: Readonly<{ id?: string; children?: ReactNode; className?: string }>) {
  if (NOTHING.includes(children)) return null;
  return (
    <p className={cx("ui-inline-error", className)} id={id} role="alert">
      {children}
    </p>
  );
}
