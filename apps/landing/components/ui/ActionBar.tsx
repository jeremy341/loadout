import { Children, isValidElement, type ReactNode } from "react";
import { Button } from "./Button";
import { cx } from "./cx";
import "./action-bar.css";

/** How many direct children are primary Buttons. A group may have at most one. */
export function countPrimary(children: ReactNode): number {
  return Children.toArray(children).filter((child) => isValidElement<{ variant?: string }>(child) && child.type === Button && child.props.variant === "primary").length;
}

type Props = {
  // An accessible name for the group when its purpose is not clear from the page ("Project actions").
  label?: string;
  // Pins the bar to the bottom of the screen. Only for the forms in the focus shell (wizard, ship); everywhere else the bar sits in the flow.
  sticky?: boolean;
  className?: string;
  children: ReactNode;
};

// The row of actions that ends a form or a card: one primary Button, the rest secondary or ghost. On a phone it stacks, the last (primary) action on top and
// full width. In development it warns when it holds more than one primary.
export function ActionBar({ label, sticky = false, className, children }: Readonly<Props>) {
  if (process.env.NODE_ENV !== "production" && countPrimary(children) > 1) {
    console.error("ActionBar: more than one primary Button in one group. Keep one primary; make the others secondary or ghost.");
  }
  return (
    <div className={cx("ui-action-bar", className)} role="group" aria-label={label} data-sticky={sticky || undefined}>
      {children}
    </div>
  );
}
