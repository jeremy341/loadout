import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";

// Opens or closes the native dialog to match `open`.
export function syncModal(el: HTMLDialogElement, open: boolean) {
  if (open === el.open) return;
  if (open) {
    el.showModal();
    return;
  }
  el.close();
}

export function useModalDialog(open: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current) syncModal(dialog.current, open);
  }, [open]);
  return dialog;
}

// A click on the dialog itself, outside its body, is a click on the scrim.
export function onScrimClick(e: ReactMouseEvent<HTMLElement>, dialog: HTMLDialogElement | null, close: () => void) {
  if (e.target === dialog) close();
}

// A link that only changes the query (Fulfillers) does not change the path, so the drawer is closed by the click itself.
export function onLinkClick(e: ReactMouseEvent<HTMLElement>, close: () => void) {
  if ((e.target as HTMLElement).closest("a")) close();
}
