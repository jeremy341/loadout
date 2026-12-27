"use client";

import type { ReactNode } from "react";

export type FilterOption = { key: string; label: string };

// One filter on the order list: a button on the search row that opens its choices. Only one is open at a time (the shared name).
// Nothing changes until Apply, so several choices are made in one go. It works without JavaScript; Clear and Escape need it.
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
        <div className="fd-menu-actions">
          <button type="submit" className="hc-btn" data-variant="primary" data-size="sm">Apply</button>
          {multiple ? (
            <button
              type="button"
              className="hc-link"
              onClick={(event) => {
                for (const box of event.currentTarget.closest("fieldset")?.querySelectorAll("input") ?? []) box.checked = false;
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
  return options.map((option) => (
    <label key={option.key} className="hc-check fd-menu-option">
      <input type={multiple ? "checkbox" : "radio"} name={name} value={option.key} defaultChecked={selected.includes(option.key)} />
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
