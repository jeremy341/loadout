"use client";

import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type RefObject } from "react";
import { cx } from "./cx";
import { IconButton } from "./IconButton";
import "./drawer.css";

// "responsive" is a bottom sheet under 700px and a right panel from 700px, for a task that should feel native on both.
export type DrawerSide = "right" | "left" | "bottom" | "responsive";

type Props = {
  open: boolean;
  // Escape, the Close button, a press on the backdrop and the caller setting `open` to false all end here. The caller owns `open`.
  onClose: () => void;
  title: ReactNode;
  // Which edge it comes from. A phone-width layout can pass "bottom" (that is what Sheet does).
  side?: DrawerSide;
  className?: string;
  children: ReactNode;
};

type Opener = RefObject<HTMLElement | null>;

// Brings the native dialog in line with `open`. Opening remembers what had focus and moves it to the first control in the body.
function syncDialog(element: HTMLDialogElement, open: boolean, opener: Opener) {
  if (open === element.open) return;
  if (!open) {
    element.close();
    return;
  }
  opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  element.showModal();
  element.querySelector<HTMLElement>(".ui-drawer-body :is(a[href], button, input:not([type=hidden]), select, textarea)")?.focus();
}

function restoreFocus(opener: Opener) {
  const back = opener.current;
  opener.current = null;
  if (back?.isConnected) back.focus();
}

// A press on the dialog element itself, outside its box, is a press on the backdrop.
function onBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return;
  const box = event.currentTarget.getBoundingClientRect();
  const withinX = Math.min(Math.max(event.clientX, box.left), box.right) === event.clientX;
  const withinY = Math.min(Math.max(event.clientY, box.top), box.bottom) === event.clientY;
  if (!withinX) event.currentTarget.close();
  else if (!withinY) event.currentTarget.close();
}

// A panel that slides in from an edge for navigation or a long task that needs context beside it (equipping an expedition). Native
// <dialog>, so the page behind is inert, Tab is trapped and Escape closes. Focus goes to the panel's first control and returns to
// whatever opened it. The 180ms slide uses transform and opacity only and is off under reduced motion.
export function Drawer({ open, onClose, title, side = "right", className, children }: Readonly<Props>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const headingId = useId();

  useEffect(() => {
    if (dialog.current) syncDialog(dialog.current, open, opener);
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={cx("ui-drawer", className)}
      data-side={side}
      aria-labelledby={headingId}
      onClick={onBackdrop}
      onClose={() => {
        restoreFocus(opener);
        onClose();
      }}
    >
      <div className="ui-drawer-head">
        <h2 className="ui-drawer-title" id={headingId}>{title}</h2>
        <IconButton variant="ghost" label="Close" icon={<span>&times;</span>} onClick={() => dialog.current?.close()} />
      </div>
      <div className="ui-drawer-body">{children}</div>
    </dialog>
  );
}

// A Drawer that comes up from the bottom edge, for phone-width layouts and short tasks.
export function Sheet(props: Readonly<Omit<Props, "side">>) {
  return <Drawer {...props} side="bottom" />;
}
