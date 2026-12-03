"use client";

import type { ReactNode } from "react";
import { PfModal } from "@/app/_components/platform/PfModal";
import { cx } from "./cx";
import "./dialog.css";

export type DialogSize = "confirm" | "form" | "wide";
export type DialogVariant = "default" | "danger";

type Props = {
  open: boolean;
  // Escape, the Close button, a press on the backdrop and the caller setting `open` to false all end here. The caller owns `open`.
  onClose: () => void;
  title: ReactNode;
  // confirm 440px (a yes or no, no Close button: Cancel is the close), form 560px, wide 600px.
  size?: DialogSize;
  // danger colours the top edge in the error tone; use it for a destructive confirm.
  variant?: DialogVariant;
  // A selector inside the body for the control that gets focus first (a confirm focuses Cancel, never the destructive button).
  initialFocus?: string;
  // The id of the text that describes the dialog (a confirm's body).
  describedBy?: string;
  // True while the action the dialog started is running: Escape, the backdrop and Close do nothing until it ends.
  busy?: boolean;
  children: ReactNode;
};

// The one dialog of the participant platform. It wraps PfModal, which is the native <dialog>: the page behind it is inert, Tab is
// trapped, Escape closes, and focus goes back to whatever opened it. Dialog narrows the API to the sizes and variants the
// system allows. Lay the body out with DialogBody and DialogActions.
export function Dialog({ size = "form", variant = "default", ...rest }: Readonly<Props>) {
  return <PfModal {...rest} size={size} variant={variant} closeButton={size !== "confirm"} />;
}

// The scrolling body of a dialog.
export function DialogBody({ className, children }: Readonly<{ className?: string; children: ReactNode }>) {
  return <div className={cx("ui-dialog-body", className)}>{children}</div>;
}

// The pinned footer: Cancel on the left (ghost or secondary), the one confirming action on the right.
export function DialogActions({ className, children }: Readonly<{ className?: string; children: ReactNode }>) {
  return <div className={cx("ui-dialog-actions", className)}>{children}</div>;
}
