import { useId, type ComponentPropsWithRef } from "react";
import { cx } from "./cx";
import { optionLines } from "./optionLines";
import "./field.css";
import "./paper-select.css";

export type PaperSelectProps = ComponentPropsWithRef<"select"> & {
  // The visible label beside the box ("Sort"). It is the select's accessible name.
  label: string;
  // Keeps the label for assistive technology only.
  hideLabel?: boolean;
};

// The native <select> in the paper style: a labelled box with a cut-paper arrow. It is not a custom listbox, so the keyboard,
// the phone picker and form submission behave as the browser does them. `className` goes on the wrapper; every other prop goes
// on the select. It carries its own label, so do not put it inside a Field.
export function PaperSelect({ label, hideLabel = false, id, className, children, ...select }: Readonly<PaperSelectProps>) {
  const generated = useId();
  const base = id ?? generated;
  return (
    <div className={cx("ui-paper-select", className)}>
      <label className={hideLabel ? "pf-sr" : "ui-paper-select-label"} htmlFor={base}>{label}</label>
      <span className="ui-paper-select-box">
        <select {...select} id={base} className="ui-input ui-paper-select-input" data-options={optionLines(children)}>
          {children}
        </select>
        <span className="ui-paper-select-arrow" aria-hidden="true" />
      </span>
    </div>
  );
}
