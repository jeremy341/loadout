"use client";

import Link from "next/link";
import type { ReactNode } from "react";

type Options = readonly { key: string; label: string }[];

// The order list's filters, folded into one accordion that opens under the search row and pushes the list down, so it never
// covers it. Nothing changes until Apply, so several choices are made in one go. It works without JavaScript; Escape needs it.
export function FilterPanel({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details
      className="hc-details fd-filters"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary>
        Filters <span className="hc-muted">{summary}</span>
      </summary>
      <div className="hc-details-body fd-filters-panel">
        {children}
        <div className="fd-filters-actions">
          <button type="submit" className="hc-btn" data-variant="primary" data-size="sm">Apply</button>
          <Link href="/fulfillment" className="hc-link">Reset</Link>
        </div>
      </div>
    </details>
  );
}

export function FilterGroup({
  name,
  label,
  selected,
  options,
  multiple = false,
  children,
}: {
  name: string;
  label: string;
  selected: readonly string[];
  options: Options;
  multiple?: boolean;
  // Shortcuts shown under the ticks.
  children?: ReactNode;
}) {
  return (
    <fieldset className="fd-filter-group">
      <legend className="hc-caption">{label}</legend>
      {options.map((option) => (
        <label key={option.key} className="hc-check">
          <input type={multiple ? "checkbox" : "radio"} name={name} value={option.key} defaultChecked={selected.includes(option.key)} />
          {option.label}
        </label>
      ))}
      {children ? <div className="fd-filter-links">{children}</div> : null}
    </fieldset>
  );
}

// Unticks the group, so picking one or two stages does not mean unticking the rest by hand.
export function ClearTicks({ name }: { name: string }) {
  return (
    <button
      type="button"
      className="hc-link fd-clear"
      onClick={(event) => {
        for (const box of event.currentTarget.form?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`) ?? []) box.checked = false;
      }}
    >
      Clear
    </button>
  );
}
