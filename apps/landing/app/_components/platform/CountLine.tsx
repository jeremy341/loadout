import type { ReactNode } from "react";
import "./projects-list.css";

// The line over a list, as on Projects: its name, a hatched rule and how many there are.
export function CountLine({ id, count, children }: Readonly<{ id: string; count: number; children: ReactNode }>) {
  return (
    <div className="pf-sg-line">
      <h2 id={id}>{children}</h2>
      <span className="pf-sg-hatch" aria-hidden="true" />
      <p className="pf-sg-count">{count}<span className="pf-sr"> in all</span></p>
    </div>
  );
}
