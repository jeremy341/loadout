"use client";
// A shop form that keeps what was typed. React clears a form posted through `action`, refusal or not, so this one submits by hand:
// a refusal is shown above the button with the fields untouched, and a success is announced once at the top of the page, which
// outlives a row that was deleted or filtered away.
import { createContext, useContext, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/lib/platform/actions";
import { buttonClass, BUTTON_ICON_SIZE, Callout, Icon, type ButtonSize, type ButtonVariant, type GlyphName } from "@/reviewer-dash/app/_ui/ui";

const Notify = createContext<(message: string) => void>(() => {});

export function ShopNotices({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  return (
    <Notify.Provider value={setMessage}>
      <div className="sp-notice" role="status">
        {message ? <Callout tone="success" icon="checkmark">{message}</Callout> : null}
      </div>
      {children}
    </Notify.Provider>
  );
}

export function KeepForm({
  action,
  submit,
  pending,
  variant = "primary",
  size = "md",
  icon,
  confirm,
  clear = false,
  className = "flex flex-col gap-3",
  children,
}: {
  action: (formData: FormData) => Promise<FormState>;
  submit: ReactNode;
  pending: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: GlyphName;
  /** Ask this first, for a step that cannot be taken back. */
  confirm?: string;
  /** Empty the fields after a success. */
  clear?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const notify = useContext(Notify);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (confirm && !window.confirm(confirm))) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    notify("");
    start(async () => {
      const result = await action(data);
      setError(result.status === "error" ? result.message : "");
      if (result.status !== "saved") return;
      notify(result.message);
      if (clear) form.reset();
    });
  }

  return (
    <form method="post" onSubmit={send} className={className}>
      {children}
      {error ? (
        <div role="alert" className="basis-full">
          <Callout tone="danger" icon="important">{error}</Callout>
        </div>
      ) : null}
      <div>
        <button type="submit" disabled={busy} aria-busy={busy} className={buttonClass(variant, size)}>
          {icon && <Icon glyph={icon} size={BUTTON_ICON_SIZE[size]} />}
          {busy ? pending : submit}
        </button>
      </div>
    </form>
  );
}
