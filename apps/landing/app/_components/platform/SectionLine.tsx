import type { ReactNode } from "react";
import "./projects-list.css";

// The line over a list or section, as on Projects: its name, a hatched rule across the page, then `count` (a figure or one short
// fact) when there is one. `children` is for anything else that belongs at the end of the line.
export function SectionLine({ id, title, count, children }: Readonly<{ id: string; title: ReactNode; count?: ReactNode; children?: ReactNode }>) {
  return (
    <div className="pf-sg-line">
      <h2 id={id}>{title}</h2>
      <span className="pf-sg-hatch" aria-hidden="true" />
      {count !== undefined ? <p className="pf-sg-count">{count}</p> : null}
      {children}
    </div>
  );
}
