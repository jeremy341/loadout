import type { ReactNode } from "react";
import "./projects-list.css";

// The line over a list, as on Projects: the list's name, a hatched rule, then what belongs at the end (usually how many there are).
export function SectionLine({ id, title, children }: Readonly<{ id: string; title: ReactNode; children?: ReactNode }>) {
  return (
    <div className="pf-sg-line">
      <h2 id={id}>{title}</h2>
      <span className="pf-sg-hatch" aria-hidden="true" />
      {children}
    </div>
  );
}
