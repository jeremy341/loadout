import { useId, type ElementType, type ReactNode } from "react";
import { cx } from "./cx";
import "./panel.css";

// Named work areas are plates (styles/platform/plate.css): flat, square, one thin edge. The torn sheet is kept for the one thing a screen is about.
// Give it a title and it is a labelled region; without one it is a plain box. `as` picks the heading level of the title, h2 by default.
export type PanelTone = "default" | "accent" | "warning" | "error" | "success";

export function Panel({
  title,
  action,
  tone = "default",
  as: Heading = "h2",
  className,
  bodyClassName,
  children,
}: Readonly<{ title?: ReactNode; action?: ReactNode; tone?: PanelTone; as?: ElementType; className?: string; bodyClassName?: string; children: ReactNode }>) {
  const titleId = useId();
  return (
    <section className={cx("ui-panel pf-plate", className)} data-tone={tone === "default" ? undefined : tone} aria-labelledby={title ? titleId : undefined}>
      {title || action ? (
        <header className="ui-panel-head">
          {title ? <Heading id={titleId} className="ui-panel-title">{title}</Heading> : <span />}
          {action ? <div className="ui-panel-action">{action}</div> : null}
        </header>
      ) : null}
      <div className={cx("ui-panel-body", bodyClassName)}>{children}</div>
    </section>
  );
}
