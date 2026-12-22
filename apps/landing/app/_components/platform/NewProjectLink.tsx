import Link from "next/link";

export const NEW_PROJECT_HREF = "/dashboard/projects/new";

// The dashed tile that ends the grid: the one way to start another project from the list.
export function NewProjectCard() {
  return (
    <Link className="pf-new-card pf-paper pf-boil" href={NEW_PROJECT_HREF} data-testid="new-project">
      <svg className="pf-new-plus" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <rect x="5" y="1" width="2" height="10" />
        <rect x="1" y="5" width="10" height="2" />
      </svg>
      <span className="pf-new-label">New project</span>
    </Link>
  );
}
