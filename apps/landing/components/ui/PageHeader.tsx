import type { ReactNode } from "react";
import { ART } from "@/app/_components/home/art";
import { cx } from "./cx";
import "./page-header.css";

type Props = {
  // The visible h1. One per page.
  title: string;
  // An optional second phrase of the title, set in rust. It is part of the h1 and of its accessible name.
  accent?: string;
  // One line that says what the page is for, at most about 90 characters. Longer explanations go behind a "How this works"
  // disclosure or in the Docs, not in the opening.
  lead?: ReactNode;
  // An optional strip of Metric facts (a MetricStrip) under the lead.
  stats?: ReactNode;
  // The page's one primary action, for example a Button variant="primary". At most one.
  action?: ReactNode;
  className?: string;
  // A drawing from the homepage's ASCII set, shown faintly beside the title on wide screens. Decoration only.
  art?: keyof typeof ART;
};

// Titles past this many characters (usually ones a builder wrote) step down one size.
const LONG_TITLE = 40;

// The opening of a participant page: the zine title, one lead line, an optional stats strip and one primary action. The same
// size and spacing everywhere, so no page starts with a bare tab strip or grid. It replaces PageHead (same classes).
export function PageHeader({ title, accent, lead, stats, action, className, art }: Readonly<Props>) {
  const long = title.length + (accent ? accent.length + 1 : 0) > LONG_TITLE;
  return (
    <header className={cx("pf-head", "ui-page-header", className)}>
      {/* The drawings are fixed strings in this repository, written with HTML entities. */}
      {art ? <pre className="pf-title-art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ART[art] }} /> : null}
      <div className="ui-page-header-row">
        <h1 className="pf-z-title" data-long={long ? "true" : undefined}>
          {title}
          {accent ? <> <span className="pf-z-accent">{accent}</span></> : null}
        </h1>
        {action ? <div className="ui-page-header-action">{action}</div> : null}
      </div>
      {lead ? <p className="pf-lead">{lead}</p> : null}
      {stats ? <div className="ui-page-header-stats">{stats}</div> : null}
    </header>
  );
}
