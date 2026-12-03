"use client";

import { useEffect, useId, useRef } from "react";
import { cx } from "./cx";
import "./form-error-summary.css";

export type FormError = { /** The id of the control the error belongs to (the link jumps to it). */ fieldId: string; message: string };

// Errors are field-level by default (InlineError next to the control). Use this only above a long form, after a failed submit, to
// list what to fix: each line links to its control. It takes focus when it first shows so a keyboard or screen-reader user lands on
// it, and it renders nothing when there are no errors.
export function FormErrorSummary({ errors, title = "Fix these to continue", className, focusOnShow = true }: Readonly<{ errors: readonly FormError[]; title?: string; className?: string; /** Set false when a field already takes focus on the same failed submit. */ focusOnShow?: boolean }>) {
  const headingId = useId();
  const box = useRef<HTMLDivElement>(null);
  const shown = errors.length > 0;
  useEffect(() => {
    if (shown && focusOnShow) box.current?.focus();
  }, [shown, focusOnShow]);
  if (!shown) return null;
  return (
    <div className={cx("ui-error-summary", className)} ref={box} tabIndex={-1} role="alert" aria-labelledby={headingId}>
      <h2 className="ui-error-summary-title" id={headingId}>{title}</h2>
      <ul>
        {errors.map((error) => (
          <li key={error.fieldId}>
            <a href={`#${error.fieldId}`}>{error.message}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
