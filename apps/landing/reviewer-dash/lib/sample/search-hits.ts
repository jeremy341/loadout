import type { SearchShip } from "./people-live";

export type ProjectHit = { id: number; label: string; sub: string };

// The project matches for a search term, from the ships grouped by owner. A ship matches when its title or its number contains the
// term (case ignored), and the viewer may read its evidence. At most six come back, in the owners' order.
export function projectSearchHits(projectsByOwner: ReadonlyMap<string, readonly SearchShip[]>, q: string, mayRead: (project: SearchShip) => boolean): ProjectHit[] {
  return [...projectsByOwner.values()]
    .flat()
    .filter((project) => (project.name.toLowerCase().includes(q) || String(project.id).includes(q)) && mayRead(project))
    .slice(0, 6)
    .map((project) => ({ id: project.id, label: project.name, sub: `#${project.id}` }));
}
