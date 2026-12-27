"use client";

import { useRef, type ReactNode } from "react";

export type FilterOption = { key: string; label: string };

// One filter on the order list: a button on the search row that opens its choices. Only one is open at a time (the shared name).
// A single choice applies as it is picked. Several choices wait for Apply, so they are made in one go. A single choice keeps an Apply
// that shows on keyboard focus: arrow keys move through radios without applying. It works without JavaScript; Clear and Escape need it.
export function FilterMenu({ label, summary, multiple = false, children }: { label: string; summary: string; multiple?: boolean; children: ReactNode }) {
  return (
    <details
      name="fd-filter"
      className="fd-menu"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary>
        <span className="hc-muted">{label}</span> {summary}
      </summary>
      <fieldset className="fd-menu-panel">
        <legend className="sr-only">{label}</legend>
        {children}
        <div className={multiple ? "fd-menu-actions" : "fd-menu-actions fd-apply-focus"}>
          <button type="submit" className="hc-btn" data-variant="primary" data-size="sm">Apply</button>
          {multiple ? (
            <button
              type="button"
              className="hc-link"
              onClick={(event) => {
                for (const box of event.currentTarget.closest("fieldset")?.querySelectorAll("input") ?? []) {
                  if (box.type === "date") box.value = "";
                  else box.checked = false;
                }
              }}
            >
              Clear
            </button>
          ) : null}
        </div>
      </fieldset>
    </details>
  );
}

export function FilterOptions({ name, options, selected, multiple = false }: { name: string; options: readonly FilterOption[]; selected: readonly string[]; multiple?: boolean }) {
  // True while an arrow key is down: it picks the next radio on the way past, which is not yet a choice.
  const arrowing = useRef(false);
  const pick = multiple
    ? {}
    : {
        onKeyDown: (event: { key: string }) => {
          arrowing.current = event.key.startsWith("Arrow");
        },
        onKeyUp: () => {
          arrowing.current = false;
        },
        onChange: (event: { currentTarget: HTMLInputElement }) => {
          if (!arrowing.current) event.currentTarget.form?.requestSubmit();
        },
      };
  return options.map((option) => (
    <label key={option.key} className="hc-check fd-menu-option">
      <input type={multiple ? "checkbox" : "radio"} name={name} value={option.key} defaultChecked={selected.includes(option.key)} {...pick} />
      {option.label}
    </label>
  ));
}

// A fold inside a menu, saying how many of its choices are ticked. It starts open when any of them is.
export function FilterFold({ name, label, options, selected }: { name: string; label: string; options: readonly FilterOption[]; selected: readonly string[] }) {
  const ticked = options.filter((option) => selected.includes(option.key)).length;
  return (
    <details className="fd-fold" open={ticked > 0}>
      <summary>
        {label}
        <span className="hc-muted">{ticked} of {options.length}</span>
      </summary>
      <div className="fd-fold-body">
        <FilterOptions name={name} options={options} selected={selected} multiple />
      </div>
    </details>
  );
}
