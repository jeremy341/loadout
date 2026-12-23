"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

type Box = { x: number; y: number; w: number; h: number };

// Where each strip's indicator last sat. A hub draws its strip again on every page, so the new one starts from here and slides.
const last = new Map<string, Box>();
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const same = (a: Box, b: Box | undefined) => Boolean(b) && a.x === b!.x && a.y === b!.y && a.w === b!.w && a.h === b!.h;

type Props = {
  id: string;
  // What can be selected inside the strip, and how the selected one is marked.
  items?: string;
  selected?: string;
  className?: string;
  // "li" where the strip is a list.
  as?: "span" | "li";
};

// The one sliding indicator of a tab strip, segmented control or sidebar. Put it inside the strip, which must be positioned: it sits
// under the selected item and slides when the selection moves. Until it has measured, the selected item keeps its own style, so each
// surface's stylesheet only removes that style under [data-pill="on"].
export default function SlidingPill({ id, items = ".hc-tab, .hc-segmented-item", selected = '[aria-current="page"], [aria-selected="true"], [aria-pressed="true"]', className = "hc-pill", as = "span" }: Readonly<Props>) {
  const ref = useRef<HTMLElement | null>(null);

  useBrowserLayoutEffect(() => {
    const pill = ref.current;
    const strip = pill?.parentElement;
    if (!pill || !strip) return;

    const place = (box: Box, instant = false) => {
      if (instant) pill.style.transition = "none";
      pill.style.width = `${box.w}px`;
      pill.style.height = `${box.h}px`;
      pill.style.transform = `translate(${box.x}px, ${box.y}px)`;
      if (instant) {
        pill.getBoundingClientRect();
        pill.style.transition = "";
      }
    };
    // Not in a closed group, a folded <details> or a hidden list.
    const shown = (item: HTMLElement) => {
      const inert = item.closest("[inert]");
      if (inert && strip.contains(inert)) return false;
      return item.offsetWidth > 0 && (item.checkVisibility?.() ?? true);
    };
    const boxOf = (item: HTMLElement): Box => {
      let x = 0;
      let y = 0;
      for (let el: HTMLElement | null = item; el && el !== strip; el = el.offsetParent as HTMLElement | null) {
        x += el.offsetLeft;
        y += el.offsetTop;
      }
      return { x, y, w: item.offsetWidth, h: item.offsetHeight };
    };
    const moveTo = (item: HTMLElement | null, instant = false) => {
      if (!item || !shown(item)) {
        delete strip.dataset.pill;
        return;
      }
      const box = boxOf(item);
      const hidden = strip.dataset.pill !== "on";
      strip.dataset.pill = "on";
      // A layout change that leaves the box where it is must not cut a slide short.
      if (instant && !hidden && same(box, last.get(id))) return;
      place(box, instant);
      last.set(id, box);
    };
    const sync = (instant = false) => moveTo(strip.querySelector<HTMLElement>(selected), instant);

    const from = last.get(id);
    if (from) {
      place(from);
      pill.getBoundingClientRect(); // commit the start, so the move to the selected item animates
    }
    sync();
    pill.getBoundingClientRect(); // the first position is committed, so only later moves animate
    pill.dataset.ready = "true";
    let stale = false;
    void document.fonts?.ready.then(() => { if (!stale) sync(true); });

    // A link's new page takes a moment to arrive, so the indicator leaves as soon as the link is pressed.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const item = (event.target as Element).closest<HTMLElement>(items);
      if (item && strip.contains(item)) moveTo(item);
    };
    strip.addEventListener("click", onClick);
    const selection = new MutationObserver(() => sync());
    selection.observe(strip, { subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-selected", "aria-pressed", "inert", "open"] });
    // The strip resizing (window, rail width, a group opening) moves the items; the indicator follows without its own delay.
    const size = new ResizeObserver(() => sync(true));
    size.observe(strip);

    return () => {
      stale = true;
      strip.removeEventListener("click", onClick);
      selection.disconnect();
      size.disconnect();
      delete strip.dataset.pill;
    };
  }, [id, items, selected]);

  const Tag = as;
  return <Tag ref={ref as never} className={className} data-ready={last.has(id) ? "true" : undefined} aria-hidden="true" />;
}
