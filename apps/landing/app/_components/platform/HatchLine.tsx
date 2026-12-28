import type { ReactNode } from "react";
import "./projects-list.css";

// The line over a section, as on Projects: its name, a hatched rule across the page and one short fact at the end (a count).
export function HatchLine({ id, title, end }: Readonly<{ id: string; title: string; end?: ReactNode }>) {
  return (
    <div className="pf-sg-line">
      <h2 id={id}>{title}</h2>
      <span className="pf-sg-hatch" aria-hidden="true" />
      {end !== undefined ? <p className="pf-sg-count">{end}</p> : null}
    </div>
  );
}
