"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TabPanel, Tabs, tabIds } from "@/components/ui/Tabs";
import "./filter-rows.css";

export type ProjectTabItem<K extends string = string> = { key: K; label: string; panel: ReactNode };

// The event a link inside one tab fires to open another tab without a page load ("3 ship checks left" opens Ship). It has the same name
// as the one the profile tabs use, so a link from either family opens a tab here.
const OPEN_TAB_EVENT = "pf-open-tab";

// The tab row of the owner's project page, built on the shared Tabs (state mode). Every panel is rendered on the server, so the open
// tab is right on first paint and a reload keeps it: the address carries ?tab= and the default tab has no query. Choosing a tab only
// changes the address in place; nothing is fetched.
export function ProjectTabs<K extends string>({
  items,
  initial,
  base,
  defaultKey,
  label = "Project sections",
  idPrefix = "pf-project",
}: Readonly<{ items: ProjectTabItem<K>[]; initial: K; base: string; defaultKey: K; label?: string; idPrefix?: string }>) {
  const [active, setActive] = useState<K>(initial);

  const select = useCallback(
    (key: K) => {
      setActive(key);
      try {
        window.history.replaceState(window.history.state, "", key === defaultKey ? base : `${base}?tab=${key}`);
      } catch {
        // The address is a convenience; the tab still works without it.
      }
    },
    [base, defaultKey],
  );

  useEffect(() => {
    const onOpen = (event: Event) => {
      const key = (event as CustomEvent<string>).detail;
      const item = items.find((entry) => entry.key === key);
      if (!item) return;
      select(item.key);
      // The links that open a tab sit above and below the tabs. Focus goes to the tab, and the page moves only if the tab row is not
      // already in view, so a person is never left looking at a link whose result is off screen.
      const control = document.getElementById(tabIds(idPrefix, item.key).tab);
      if (!control) return;
      control.focus({ preventScroll: true });
      const top = control.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.75) control.scrollIntoView({ block: "start" });
    };
    window.addEventListener(OPEN_TAB_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TAB_EVENT, onOpen);
  }, [items, select, idPrefix]);

  return (
    <div className="pf-op-tabs">
      <div className="pf-op-tabs-head">
        <h2 className="pf-sr">{label}</h2>
        <Tabs className="pf-section-tabs" label={label} idBase={idPrefix} items={items.map(({ key, label: text }) => ({ key, label: text }))} value={active} onChange={(key) => select(key as K)} />
      </div>
      <div className="pf-op-tab-panels">
        {items.map((item) => (
          <TabPanel key={item.key} idBase={idPrefix} tabKey={item.key} active={active === item.key} className="pf-op-panel">
            {item.panel}
          </TabPanel>
        ))}
      </div>
    </div>
  );
}

// A link that opens another tab on the same page. With no script it is a plain link to ?tab=, which the server renders open.
// variant="primary" draws it as the shared filled button when it is the page's one next step.
export function ProjectTabLink({ tab, href, variant, className, children }: Readonly<{ tab: string; href: string; variant?: "primary"; className?: string; children: ReactNode }>) {
  return (
    <a
      href={href}
      className={variant ? "ui-btn" : className}
      data-variant={variant}
      data-size={variant ? "md" : undefined}
      onClick={(event) => {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: tab }));
      }}
    >
      {children}
    </a>
  );
}
