"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { cx } from "./cx";
import { nextIndex } from "./roving";
import SlidingPill from "./SlidingPill";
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

type List = RefObject<HTMLUListElement | null>;

// On a phone the open tab must show on load. It runs when the open key changes, not on every render, so a person's own scrolling is
// not undone, and once more when fonts load (they change widths).
function useRevealOpenTab(kind: Kind, list: List, open: string | undefined) {
  useStripLayoutEffect(() => {
    if (kind !== "tabs") return;
    const reveal = () => {
      const strip = list.current;
      const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]');
      if (!strip) return;
      if (tab) revealInStrip(strip, tab);
    };
    reveal();
    let stale = false;
    void document.fonts?.ready.then(() => { if (!stale) reveal(); });
    return () => { stale = true; };
  }, [kind, open, list]);
}

// A tab that takes focus (Tab, arrows, a click) is brought fully into the strip, so a keyboard user never lands on a cut-off tab.
function revealFocused(kind: Kind, strip: HTMLElement | null, target: HTMLElement) {
  if (kind !== "tabs") return;
  if (!strip) return;
  if (target.hasAttribute("data-ui-item")) revealInStrip(strip, target);
}

// Arrow keys, Home and End move focus along the strip. Returns the index moved to, or null when the key is not one of those.
function moveFocus(event: KeyboardEvent<HTMLUListElement>, list: HTMLUListElement | null): number | null {
  const controls = Array.from(list?.querySelectorAll<HTMLElement>("[data-ui-item]") ?? []);
  const current = controls.indexOf(document.activeElement as HTMLElement);
  if (current < 0) return null;
  const next = nextIndex(event.key, current, controls.length);
  if (next === null) return null;
  event.preventDefault();
  controls[next]?.focus();
  return next;
}

// A row of links needs no list role (its nav carries the name); a state strip is a tablist or a radio group.
function listRole(kind: Kind, linkMode: boolean, label: string) {
  if (linkMode) return {};
  return { role: kind === "tabs" ? "tablist" : "radiogroup", "aria-label": label };
}

type ControlProps = Readonly<{
  item: TabItem;
  kind: Kind;
  linkMode: boolean;
  selected: boolean;
  // The one control Tab reaches in state mode.
  tabStop: boolean;
  base: string;
  onChange?: (key: string) => void;
}>;

function TabControl({ item, kind, linkMode, selected, tabStop, base, onChange }: ControlProps) {
  const common = { "data-ui-item": "", className: "ui-tab" };
  const body = (
    <>
      {item.label}
      {/* The space is for the text and the accessible name ("Saved 3"); the visible gap is the count's margin, since a flex tab drops it. */}
      {item.count !== undefined ? <> <span className="ui-tab-count">{item.count}</span></> : null}
    </>
  );
  if (linkMode) {
    return (
      <Link {...common} href={item.href!} aria-current={selected ? "page" : undefined}>
        {body}
      </Link>
    );
  }
  // Attributes are written out in this order so the markup stays exactly as the tests read it.
  const tabIndex = tabStop ? 0 : -1;
  const choose = () => onChange?.(item.key);
  if (kind === "tabs") {
    const ids = tabIds(base, item.key);
    return (
      <button {...common} type="button" role="tab" id={ids.tab} aria-selected={selected} aria-controls={ids.panel} tabIndex={tabIndex} onClick={choose}>
        {body}
      </button>
    );
  }
  return (
    <button {...common} type="button" role="radio" aria-checked={selected} tabIndex={tabIndex} onClick={choose}>
      {body}
    </button>
  );
}

function Strip({ kind, label, items, value, onChange, idBase, className }: Readonly<StripProps & { kind: Kind }>) {
  const generated = useId();
  const base = idBase ?? generated;
  const list = useRef<HTMLUListElement>(null);
  const linkMode = [items.length > 0, items.every((item) => item.href !== undefined)].every(Boolean);
  // With nothing open, the first item is the one Tab reaches in state mode.
  const open = items.some((item) => item.key === value) ? value : items[0]?.key;
  useRevealOpenTab(kind, list, open);

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const next = moveFocus(event, list.current);
    if (next === null) return;
    if (!linkMode) onChange?.(items[next]!.key);
  };
  const onFocus = (event: FocusEvent<HTMLUListElement>) => revealFocused(kind, list.current, event.target as HTMLElement);

  const Wrapper = linkMode ? "nav" : "div";
  return (
    <Wrapper className={cx("ui-tabs", className)} data-kind={kind} aria-label={linkMode ? label : undefined}>
      <ul {...listRole(kind, linkMode, label)} ref={list} className="ui-tabs-list" onKeyDown={onKeyDown} onFocus={onFocus}>
        {/* Section tabs only: a filter or sort choice switches at once. */}
        {kind === "tabs" ? <SlidingPill id={`ui-tabs-${idBase ?? label}`} as="li" items=".ui-tab" className="ui-tab-slide" /> : null}
        {items.map((item) => (
          <li key={item.key} role={linkMode ? undefined : "presentation"}>
            <TabControl item={item} kind={kind} linkMode={linkMode} selected={item.key === value} tabStop={item.key === open} base={base} onChange={onChange} />
          </li>
        ))}
      </ul>
    </Wrapper>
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
