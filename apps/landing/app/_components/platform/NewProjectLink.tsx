import Link from "next/link";
import { Orbit } from "@/components/ui/Orbit";

export const NEW_PROJECT_HREF = "/dashboard/projects/new";

// The dashed empty slot that ends the grid. Under 640px the list leaves it out and the button beside the title does the same.
export function NewProjectCard() {
  return (
    <Link className="pf-new-card pf-slot" href={NEW_PROJECT_HREF} data-testid="new-project">
      <Orbit />
      <svg className="pf-new-plus" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <rect x="5" y="1" width="2" height="10" />
        <rect x="1" y="5" width="10" height="2" />
      </svg>
      <span className="pf-new-label">New project</span>
    </Link>
  );
}
