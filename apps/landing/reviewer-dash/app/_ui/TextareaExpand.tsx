"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// The expand button in the corner of a text box. It opens the same text in a large modal for longer writing, and every keystroke
// there is written back to the box on the page, so its own handlers (autosave, counters, the live credit line) run as if typed in it.
// It finds its box through the shared wrapper, so it works for any textarea, controlled or not, with or without a ref.

interface EditorState {
  title: string;
  text: string;
  maxLength?: number;
  readOnly: boolean;
  placeholder: string;
  // The modal goes in the staff shell, where the colours and type are set; it is outside any form, so it submits nothing.
  host: Element;
}

const valueSetter = typeof window === "undefined" ? undefined : Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;

/** Writes the text into the box the way typing would, so React's onChange and plain input listeners both see it. */
function writeBack(box: HTMLTextAreaElement, text: string) {
  valueSetter?.call(box, text);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Focuses a text box with the caret after its last character. */
function focusAtEnd(field: HTMLTextAreaElement | null) {
  if (!field || field.disabled) return;
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

/** A label's words without the hint under it, the box or this button. */
function labelText(label: HTMLLabelElement | undefined): string {
  if (!label) return "";
  const copy = label.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("textarea, button, .hc-label-hint").forEach((el) => el.remove());
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** The box's own label: the modal's title. */
function labelFor(box: HTMLTextAreaElement): string {
  return labelText(box.labels?.[0]) || box.getAttribute("aria-label") || "Write";
}

function limitOf(box: HTMLTextAreaElement): number | undefined {
  return box.maxLength > 0 ? box.maxLength : undefined;
}

function hostOf(box: HTMLTextAreaElement): Element {
  return box.closest(".admin-shell") ?? document.body;
}

function editorFor(box: HTMLTextAreaElement): EditorState {
  return {
    title: labelFor(box),
    text: box.value,
    maxLength: limitOf(box),
    readOnly: box.disabled || box.readOnly,
    placeholder: box.placeholder,
    host: hostOf(box),
  };
}

function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" />
    </svg>
  );
}

function Editor({ state, onType, onClosed }: { state: EditorState; onType: (text: string) => void; onClosed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    focusAtEnd(field.current);
  }, []);

  const close = () => dialog.current?.close();
  const limit = state.maxLength ? ` At most ${state.maxLength.toLocaleString()} characters.` : "";

  return createPortal(
    <dialog ref={dialog} className="hc-dialog hc-expand-dialog" aria-labelledby="hc-expand-title" data-lenis-prevent onClose={onClosed} onClick={(e) => e.target === dialog.current && close()}>
      <div className="hc-expand-head">
        <h2 id="hc-expand-title" className="hc-heading text-base">
          {state.title}
        </h2>
        <button type="button" className="hc-btn hc-btn-primary hc-btn-sm" onClick={close}>
          Done
        </button>
      </div>
      <textarea
        ref={field}
        className="hc-textarea hc-expand-field"
        aria-labelledby="hc-expand-title"
        defaultValue={state.text}
        maxLength={state.maxLength}
        readOnly={state.readOnly}
        placeholder={state.placeholder}
        // Kept to this modal: the box on the page gets its own input event from writeBack.
        onInput={(e) => {
          e.stopPropagation();
          onType(e.currentTarget.value);
        }}
        onChange={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <p className="hc-expand-foot hc-caption">Saved into the box as you type. Esc or Done closes this.{limit}</p>
    </dialog>,
    state.host,
  );
}

export function TextareaExpand() {
  const button = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<(EditorState & { turn: number }) | null>(null);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const box = () => button.current?.closest(".hc-textarea-wrap")?.querySelector<HTMLTextAreaElement>("textarea") ?? null;

  const open = () => {
    const b = box();
    clearTimeout(leaving.current);
    if (b) setEditor({ ...editorFor(b), turn: (turn.current += 1) });
  };

  const type = (text: string) => {
    const b = box();
    if (b) writeBack(b, text);
  };

  const closed = () => {
    focusAtEnd(box());
    // Left in place while the dialog fades out.
    leaving.current = setTimeout(() => setEditor(null), 150);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="hc-textarea-expand"
        aria-label="Open in a larger editor"
        title="Open in a larger editor"
        onClick={(e) => {
          e.preventDefault();
          open();
        }}
      >
        <ExpandIcon />
      </button>
      {editor && <Editor key={editor.turn} state={editor} onType={type} onClosed={closed} />}
    </>
  );
}
