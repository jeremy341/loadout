"use client";
// One desk form: posts to a server action that returns FormState, shows the refusal or the result above the fields, and disables
// its button while it runs. Used by every action on the order page and the roster.
//
// React resets a form after its action even when the server refused, so keepInput stops that reset unless the action was saved.
//
// DeskFlash: a step's form leaves the page once the order has moved on (approve, deliver), taking its message with it. Inside a
// DeskFlash the saved message is shown by the wrapper instead, which stays.
import { createContext, useActionState, useContext, useState, type FormEvent, type ReactNode } from "react";
import type { FormState } from "@/lib/platform/actions";
import { ActionButton, Callout, type ButtonVariant } from "@/reviewer-dash/app/_ui/ui";

const IDLE: FormState = { status: "idle" };

type Action = (previous: FormState, formData: FormData) => Promise<FormState>;

const Flash = createContext<((message: string | null) => void) | null>(null);

function Saved({ message }: { message: string }) {
  return (
    <div role="status">
      <Callout tone="success" icon="checkmark">{message}</Callout>
    </div>
  );
}

export function DeskFlash({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Flash.Provider value={setMessage}>
      {message ? <Saved message={message} /> : null}
      {children}
    </Flash.Provider>
  );
}

export function useDeskAction(action: Action) {
  const flash = useContext(Flash);
  const [state, run] = useActionState(async (previous: FormState, formData: FormData) => {
    const result = await action(previous, formData);
    flash?.(result.status === "saved" ? result.message : null);
    return result;
  }, IDLE);
  const keepInput = (event: FormEvent) => {
    if (state.status !== "saved") event.preventDefault();
  };
  return { state, run, keepInput, flashed: flash !== null };
}

export function DeskForm({
  action,
  submit,
  pending,
  variant = "primary",
  confirm,
  children,
  className = "",
}: {
  action: Action;
  submit: string;
  pending: string;
  variant?: ButtonVariant;
  /** Ask this first, for a step that cannot be taken back. */
  confirm?: string;
  children?: ReactNode;
  className?: string;
}) {
  const { state, run, keepInput, flashed } = useDeskAction(action);
  return (
    <form action={run} onReset={keepInput} className={`fd-form ${className}`}>
      {state.status === "error" ? (
        <div role="alert">
          <Callout tone="danger" icon="important">{state.message}</Callout>
        </div>
      ) : null}
      {state.status === "saved" && !flashed ? <Saved message={state.message} /> : null}
      {children}
      <ActionButton variant={variant} pendingLabel={pending} confirm={confirm}>{submit}</ActionButton>
    </form>
  );
}
