import Link from "next/link";
import { useId, type ChangeEvent, type ComponentPropsWithRef, type InputHTMLAttributes, type ReactNode } from "react";
import { Button } from "./Button";
import { cx } from "./cx";
import { Input } from "./Field";
import "./find-line.css";

export type FindSaved = {
  // Where the link goes: the saved view, or back to everything when the saved view is open.
  href: string;
  count: number;
  // True while the saved view is the one shown; the link is then marked as the current page.
  active?: boolean;
};

export type FindLineProps = Omit<ComponentPropsWithRef<"form">, "children" | "role" | "name" | "defaultValue" | "onChange"> & {
  // The label of the search input, shown before the box ("Find"). It is the input's accessible name.
  label: string;
  // Keeps the label for assistive technology only.
  hideLabel?: boolean;
  // The query parameter.
  name?: string;
  // Controlled (value with onValueChange) or uncontrolled (defaultValue).
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  // What can be searched for, shown under the line and read with the box. Use it instead of a placeholder when the words would
  // not fit inside the box at the larger reading sizes.
  hint?: ReactNode;
  maxLength?: number;
  inputId?: string;
  // Anything else for the input (aria-describedby, autoFocus, a ref is not included).
  inputProps?: Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "name" | "type" | "value" | "defaultValue" | "placeholder" | "maxLength">;
  submitLabel?: string;
  // The result count, announced when it changes. Leave it out on a surface without one. Where there is one, pass "" rather than
  // leaving it out while there is nothing to say, so the live region stays on the page.
  count?: ReactNode;
  saved?: FindSaved;
  // Extra controls on the same line (a PaperSelect, a filter link) and hidden inputs. They are inside the form.
  children?: ReactNode;
};

// A 12 by 12 pixel star, the same drawing as the save button on a card.
const STAR = "M5 0h2v2H5zM4 2h4v1H4zM0 3h12v1H0zM1 4h10v1H1zM2 5h8v1H2zM3 6h6v1H3zM2 7h8v2H2zM1 9h4v1H1zM7 9h4v1H7zM1 10h3v1H1zM8 10h3v1H8zM1 11h2v1H1zM9 11h2v1H9z";

// The Saved link: a star and the word with its count, marked as the current page while the saved view is open. Nothing without it.
function SavedLink({ saved }: Readonly<{ saved: FindSaved | undefined }>) {
  if (!saved) return null;
  return (
    <Link className="ui-find-saved" href={saved.href} aria-current={saved.active ? "page" : undefined} scroll={false}>
      <svg className="ui-find-star" viewBox="0 0 12 12" width="12" height="12" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <path d={STAR} fill="currentColor" />
      </svg>
      {/* One span, so the underline runs through the space between the word and the number. */}
      <span className="ui-find-saved-text">Saved <span className="ui-find-saved-count">{saved.count}</span></span>
    </Link>
  );
}

// One change handler for the input that calls the page's own onChange and onValueChange; none when the page gave neither.
function changeHandler(onChange: InputHTMLAttributes<HTMLInputElement>["onChange"], onValueChange: ((value: string) => void) | undefined) {
  if (!onChange && !onValueChange) return undefined;
  return (event: ChangeEvent<HTMLInputElement>) => {
    onChange?.(event);
    onValueChange?.(event.target.value);
  };
}

// The one find line of the participant platform: a labelled search box, a quiet Search button and, where a page has them, extra
// controls, a Saved link and a result count. It is a plain GET form with role="search", so Enter and the button work without
// script. A page that searches as you type owns that itself, through onValueChange or the form's onChange handlers.
export function FindLine({
  label,
  hideLabel = false,
  name = "q",
  value,
  defaultValue,
  onValueChange,
  placeholder,
  hint,
  maxLength,
  inputId,
  inputProps,
  submitLabel = "Search",
  count,
  saved,
  children,
  className,
  method,
  action,
  ...form
}: Readonly<FindLineProps>) {
  const generated = useId();
  const id = inputId ?? generated;
  const hintId = `${id}-hint`;
  const { className: inputClass, onChange, ...input } = inputProps ?? {};
  // A function action (a server or client action) sets its own method.
  const sends = typeof action === "function" ? method : (method ?? "get");

  return (
    <form {...form} action={action} method={sends} className={cx("ui-find", className)} role="search">
      <div className="ui-find-row">
        <div className="ui-find-field">
          <label className={hideLabel ? "pf-sr" : "ui-find-label"} htmlFor={id}>{label}</label>
          <Input
            autoComplete="off"
            enterKeyHint="search"
            {...input}
            aria-describedby={[input["aria-describedby"], hint ? hintId : undefined].filter(Boolean).join(" ") || undefined}
            id={id}
            className={cx("ui-find-input", inputClass)}
            type="search"
            name={name}
            value={value}
            defaultValue={defaultValue}
            placeholder={placeholder}
            maxLength={maxLength}
            onChange={changeHandler(onChange, onValueChange)}
          />
          <Button type="submit" className="ui-find-submit">{submitLabel}</Button>
          {hint ? <p className="ui-find-hint" id={hintId}>{hint}</p> : null}
        </div>
        {children}
        <SavedLink saved={saved} />
      </div>
      {count === undefined ? null : <p className="ui-find-count" role="status">{count}</p>}
    </form>
  );
}
