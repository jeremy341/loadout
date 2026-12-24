"use client";
// One desk form: posts to a server action that returns FormState, shows the refusal or the result above the fields, and disables
// its button while it runs. Used by every action on the order page and the roster.
import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/lib/platform/actions";
import { ActionButton, Callout, type ButtonVariant } from "@/reviewer-dash/app/_ui/ui";

const IDLE: FormState = { status: "idle" };

export function DeskForm({
  action,
  submit,
  pending,
  variant = "primary",
  confirm,
  children,
  className = "",
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  submit: string;
  pending: string;
  variant?: ButtonVariant;
  /** Ask this first, for a step that cannot be taken back. */
  confirm?: string;
  children?: ReactNode;
  className?: string;
}) {
  const [state, run] = useActionState(action, IDLE);
  return (
    <form action={run} className={`fd-form ${className}`}>
      {state.status === "error" ? (
        <div role="alert">
          <Callout tone="danger" icon="important">{state.message}</Callout>
        </div>
      ) : null}
      {state.status === "saved" ? (
        <div role="status">
          <Callout tone="success" icon="checkmark">{state.message}</Callout>
        </div>
      ) : null}
      {children}
      <ActionButton variant={variant} pendingLabel={pending} confirm={confirm}>{submit}</ActionButton>
    </form>
  );
}
