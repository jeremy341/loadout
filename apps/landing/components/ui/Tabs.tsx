"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";
import { nextIndex } from "./roving";
import "./tabs.css";

export type TabItem = {
  key: string;
  label: ReactNode;
  // With an address the strip is a row of links (the page changes); without one it is state (the panel below changes).
  href?: string;
  // An optional count, shown as a small figure after the label (.ui-tab-count). Leave it off when there is nothing to count.
  count?: number;
};

// Before paint on the client, so the open tab is in view on the first frame; a plain effect while the server renders.
const useStripLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Scroll a section strip (never the page) so the tab is wholly inside it. The tab's start is lined up with the visible start, which
// is a scroll-snap point, so snapping does not pull it back. Browsers only scroll for focus when a tab is completely hidden, so a tab
// cut off at the edge needs this too.
function revealInStrip(strip: HTMLElement, tab: HTMLElement) {
  const inset = Number.parseFloat(getComputedStyle(strip).scrollPaddingLeft) || 0;
  const edges = strip.getBoundingClientRect();
  const box = tab.getBoundingClientRect();
  const visibleLeft = edges.left + inset;
  const visibleRight = edges.right - inset;
  if (box.left < visibleLeft || box.right > visibleRight) strip.scrollLeft += box.left - visibleLeft;
}

type StripProps = {
  // The accessible name of the strip ("Shop sections", "Show").
  label: string;
  items: readonly TabItem[];
  // The key of the open item.
  value: string;
  // State mode only: called with the key the person chose. Arrow keys call it too.
  onChange?: (key: string) => void;
  // Tabs only: the prefix that links each tab to its panel (see TabPanel). Defaults to a generated one.
  idBase?: string;
  className?: string;
};

type Kind = "tabs" | "segmented";

/** The ids a tab and its panel share, so aria-controls and aria-labelledby point at each other. */
export function tabIds(idBase: string, key: string): { tab: string; panel: string } {
  return { tab: `${idBase}-tab-${key}`, panel: `${idBase}-panel-${key}` };
}

function Strip({ kind, label, items, value, onChange, idBase, className }: Readonly<StripProps & { kind: Kind }>) {
  const generated = useId();
  const base = idBase ?? generated;
  const list = useRef<HTMLUListElement>(null);
  const linkMode = items.length > 0 && items.every((item) => item.href !== undefined);

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const controls = Array.from(list.current?.querySelectorAll<HTMLElement>("[data-ui-item]") ?? []);
    const current = controls.indexOf(document.activeElement as HTMLElement);
    if (current < 0) return;
    const next = nextIndex(event.key, current, controls.length);
    if (next === null) return;
    event.preventDefault();
    controls[next]?.focus();
    if (!linkMode) onChange?.(items[next]!.key);
  };

  // With nothing open, the first item is the one Tab reaches in state mode.
  const open = items.some((item) => item.key === value) ? value : items[0]?.key;

  // On a phone the open tab must show on load. It runs when the open key changes, not on every render, so a person's own scrolling is
  // not undone, and once more when fonts load (they change widths).
  useStripLayoutEffect(() => {
    if (kind !== "tabs") return;
    const reveal = () => {
      const strip = list.current;
      const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]');
      if (strip && tab) revealInStrip(strip, tab);
    };
    reveal();
    let stale = false;
    void document.fonts?.ready.then(() => { if (!stale) reveal(); });
    return () => { stale = true; };
  }, [kind, open]);

  // A tab that takes focus (Tab, arrows, a click) is brought fully into the strip, so a keyboard user never lands on a cut-off tab.
  const onFocus = (event: FocusEvent<HTMLUListElement>) => {
    const tab = event.target as HTMLElement;
    if (kind === "tabs" && list.current && tab.hasAttribute("data-ui-item")) revealInStrip(list.current, tab);
  };

  const listProps = linkMode
    ? {}
    : kind === "tabs"
      ? { role: "tablist", "aria-label": label }
      : { role: "radiogroup", "aria-label": label };

  const strip = (
    <ul {...listProps} ref={list} className="ui-tabs-list" onKeyDown={onKeyDown} onFocus={onFocus}>
      {items.map((item) => {
        const selected = item.key === value;
        const common = { "data-ui-item": "", className: "ui-tab" };
        const body = (
          <>
            {item.label}
            {item.count !== undefined ? <span className="ui-tab-count">{item.count}</span> : null}
          </>
        );
        return (
          <li key={item.key} role={linkMode ? undefined : "presentation"}>
            {linkMode ? (
              <Link {...common} href={item.href!} aria-current={selected ? "page" : undefined}>
                {body}
              </Link>
            ) : kind === "tabs" ? (
              <button
                {...common}
                type="button"
                role="tab"
                id={tabIds(base, item.key).tab}
                aria-selected={selected}
                aria-controls={tabIds(base, item.key).panel}
                tabIndex={item.key === open ? 0 : -1}
                onClick={() => onChange?.(item.key)}
              >
                {body}
              </button>
            ) : (
              <button {...common} type="button" role="radio" aria-checked={selected} tabIndex={item.key === open ? 0 : -1} onClick={() => onChange?.(item.key)}>
                {body}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );

  return linkMode ? (
    <nav className={cx("ui-tabs", className)} data-kind={kind} aria-label={label}>
      {strip}
    </nav>
  ) : (
    <div className={cx("ui-tabs", className)} data-kind={kind}>
      {strip}
    </div>
  );
}

// The row of sections inside one page (Projects: All, Draft, In review; Shop: Items, Expeditions, Orders). On the platform these are
// paper index tabs on a rail: the open one is a cream tab with a rust top edge, and on phones the row scrolls sideways on one line.
// Pass `href` on every item for links (the page owns which is open, aria-current="page"),
// or leave it off for state with `value` and `onChange` (a tablist; pair each tab with a TabPanel). Left and Right move between the
// tabs, Home and End jump to the ends.
export function Tabs(props: Readonly<StripProps>) {
  return <Strip kind="tabs" {...props} />;
}

// One choice among a few (a filter, a view, a sort order), laid out like Tabs but with no panels and no rail: small text links, with
// the chosen one underlined. State mode is a radio group; link mode is a row of links. Same keys as Tabs.
export function SegmentedControl(props: Readonly<StripProps>) {
  return <Strip kind="segmented" {...props} />;
}

// The content of one tab. Hidden (not removed) when another tab is open, so it keeps its state.
export function TabPanel({ idBase, tabKey, active, children, className }: Readonly<{ idBase: string; tabKey: string; active: boolean; children: ReactNode; className?: string }>) {
  const ids = tabIds(idBase, tabKey);
  return (
    <div className={className} role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} hidden={!active}>
      {children}
    </div>
  );
}
