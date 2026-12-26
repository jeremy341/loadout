"use client";

import Link from "next/link";
import type { ReactNode } from "react";

// One filter on the order list: a closed row that opens into ticks. Opening one closes the others (the shared name), and
// nothing changes until Apply, so several choices are made in one go. It works without JavaScript; Clear and Escape need it.
export function FilterMenu({
  name,
  label,
  summary,
  selected,
  options,
  multiple = false,
  children,
}: {
  name: string;
  label: string;
  summary: string;
  selected: readonly string[];
  options: readonly { key: string; label: string }[];
  multiple?: boolean;
  // Shortcut links shown above the ticks.
  children?: ReactNode;
}) {
  return (
    <details
      // Remounts after a navigation, so the menu closes and its ticks follow the address.
      key={selected.join()}
      name="fd-filter"
      className="fd-menu"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary className="hc-input">
        <span className="hc-caption">{label}</span> {summary}
      </summary>
      <fieldset className="fd-menu-panel">
        <legend className="sr-only">{label}</legend>
        {children ? <div className="fd-menu-links">{children}</div> : null}
        {options.map((option) => (
          <label key={option.key} className="fd-menu-option">
            <input type={multiple ? "checkbox" : "radio"} name={name} value={option.key} defaultChecked={selected.includes(option.key)} />
            {option.label}
          </label>
        ))}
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

export function FilterShortcut({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="hc-link">{children}</Link>;
}
