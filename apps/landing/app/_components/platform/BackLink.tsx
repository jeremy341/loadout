import Link from "next/link";
import type { ReactNode } from "react";

// The way back above a page's title: a pixel arrow and where it goes.
export function BackLink({ href, children }: Readonly<{ href: string; children: ReactNode }>) {
  return (
    <Link className="pf-back" href={href}>
      <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
      </svg>
      {children}
    </Link>
  );
}
