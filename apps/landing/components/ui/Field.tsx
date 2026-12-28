"use client";

import { createContext, useContext, useId, type ComponentPropsWithRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { cx } from "./cx";
import { optionLines } from "./optionLines";
import { InlineError } from "./InlineError";
import "./field.css";

type FieldContextValue = { id: string; describedBy: string | undefined; invalid: boolean; required: boolean };
const FieldContext = createContext<FieldContextValue | null>(null);

/** Joins the ids a control is described by: the hint first, then the error. Empty parts are dropped; none gives undefined. */
export function describedByIds(...ids: ReadonlyArray<string | false | null | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}

const has = (node: ReactNode) => node !== undefined && node !== null && node !== false && node !== "";

type FieldProps = {
  label: ReactNode;
  // One short line of help, under the label. The control is described by it.
  hint?: ReactNode;
  // The error for this field. When present the control is invalid and described by it.
  error?: ReactNode;
  required?: boolean;
  // Overrides the generated id (the control and the label share it).
  id?: string;
  className?: string;
  children: ReactNode;
};

// The label, the hint, the control and the error of one form field, wired once: the label points at the control, and the control is
// described by the hint and the error (aria-describedby) and marked invalid (aria-invalid). Put an Input, Select or Textarea inside.
export function Field({ label, hint, error, required = false, id, className, children }: Readonly<FieldProps>) {
  const generated = useId();
  const base = id ?? generated;
  const hintId = `${base}-hint`;
  const errorId = `${base}-error`;
  const invalid = has(error);
  const value: FieldContextValue = {
    id: base,
    describedBy: describedByIds(has(hint) && hintId, invalid && errorId),
    invalid,
    required,
  };
  return (
    <div className={cx("ui-field", className)} data-invalid={invalid || undefined}>
      <label className="ui-field-label" htmlFor={base}>
        {label}
        {required ? <span className="ui-field-req"> (required)</span> : null}
      </label>
      {has(hint) ? <p className="ui-field-hint" id={hintId}>{hint}</p> : null}
      <FieldContext.Provider value={value}>{children}</FieldContext.Provider>
      <InlineError id={errorId}>{error}</InlineError>
    </div>
  );
}

function useControl<T extends { id?: string; required?: boolean; "aria-describedby"?: string; "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling" }>(props: T) {
  const field = useContext(FieldContext);
  return {
    id: props.id ?? field?.id,
    required: props.required ?? (field?.required || undefined),
    "aria-describedby": describedByIds(props["aria-describedby"], field?.describedBy),
    "aria-invalid": field?.invalid ? true : props["aria-invalid"],
  };
}

export function Input({ className, ...props }: Readonly<InputHTMLAttributes<HTMLInputElement>>) {
  return <input {...props} {...useControl(props)} className={cx("ui-input", className)} />;
}

// Takes a ref (React 19 passes it as a prop), for the one place that moves focus into the field.
export function Textarea({ className, ...props }: Readonly<ComponentPropsWithRef<"textarea">>) {
  return <textarea {...props} {...useControl(props)} className={cx("ui-input ui-textarea", className)} />;
}

export function Select({ className, children, ...props }: Readonly<SelectHTMLAttributes<HTMLSelectElement>>) {
  return (
    <select {...props} {...useControl(props)} className={cx("ui-input ui-select", className)} data-options={optionLines(children)}>
      {children}
    </select>
  );
}

type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children"> & {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
};

function Choice({ kind, label, hint, error, className, id, ...props }: Readonly<ChoiceProps & { kind: "checkbox" | "switch" }>) {
  const generated = useId();
  const base = id ?? generated;
  const hintId = `${base}-hint`;
  const errorId = `${base}-error`;
  const invalid = has(error);
  return (
    <div className={cx("ui-choice", className)} data-invalid={invalid || undefined}>
      <label className="ui-choice-row" htmlFor={base}>
        <input
          {...props}
          id={base}
          type="checkbox"
          role={kind === "switch" ? "switch" : undefined}
          className={kind === "switch" ? "ui-switch" : "ui-checkbox"}
          aria-describedby={describedByIds(props["aria-describedby"], has(hint) && hintId, invalid && errorId)}
          aria-invalid={invalid ? true : props["aria-invalid"]}
        />
        <span className="ui-choice-label">{label}</span>
      </label>
      {has(hint) ? <p className="ui-field-hint ui-choice-hint" id={hintId}>{hint}</p> : null}
      <InlineError id={errorId} className="ui-choice-error">{error}</InlineError>
    </div>
  );
}

// A single yes or no with its label beside it. The whole row is the 44px target.
export function Checkbox(props: Readonly<ChoiceProps>) {
  return <Choice kind="checkbox" {...props} />;
}

// An on or off setting that applies at once. It is a checkbox with role="switch", so it announces "on" and "off".
export function Switch(props: Readonly<ChoiceProps>) {
  return <Choice kind="switch" {...props} />;
}
