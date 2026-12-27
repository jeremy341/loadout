import type { SearchShip } from "./people-live";

export type ProjectHit = { id: number; label: string; sub: string; href: string };
export type Maker = { handle: string; name: string };

// The stages that still wait for a verdict: those open on the review page, everything else on the project page.
const WAITING = new Set(["shipped", "second_review", "fraud_review"]);
const STAGES: Record<string, string> = {
  draft: "Draft",
  shipped: "Awaiting review",
  second_review: "Spot check",
  fraud_review: "Fraud review",
  needs_changes: "Needs changes",
  approved: "Approved",
  rejected: "Rejected",
  banned: "Banned",
};

export const stageLabel = (status: string | null | undefined): string => STAGES[status ?? ""] ?? status ?? "";

// The project matches for a search term, from the ships grouped by owner, reviewed ones included. A ship matches by title or number
// ("#100003" means the number only) and, for owners, by its builder's name or handle. Only ships the viewer may read come back: an
// exact number first, then the waiting ones, at most `limit`.
export function projectSearchHits(
  projectsByOwner: ReadonlyMap<string, readonly SearchShip[]>,
  q: string,
  mayRead: (project: SearchShip) => boolean,
  options: { makers?: ReadonlyMap<string, Maker>; byMaker?: boolean; limit?: number } = {},
): ProjectHit[] {
  const { makers, byMaker = false, limit = 8 } = options;
  const numberOnly = q.startsWith("#");
  const term = numberOnly ? q.slice(1) : q;
  if (!term) return [];
  const rank = (project: SearchShip) => (String(project.id) === term ? 0 : WAITING.has(project.status ?? "") ? 1 : 2);
  return [...projectsByOwner]
    .flatMap(([ownerId, projects]) => {
      const maker = makers?.get(ownerId);
      const theirs = byMaker && !numberOnly && !!maker && `${maker.handle} ${maker.name}`.toLowerCase().includes(term);
      return projects
        .filter((project) => (theirs || String(project.id).includes(term) || (!numberOnly && project.name.toLowerCase().includes(term))) && mayRead(project))
        // An account without a handle is keyed by its id, which says nothing: its name is shown instead.
        .map((project) => ({ project, by: maker && (maker.handle === ownerId ? maker.name : maker.handle) }));
    })
    .sort((a, b) => rank(a.project) - rank(b.project))
    .slice(0, limit)
    .map(({ project, by }) => ({
      id: project.id,
      label: project.name,
      sub: [`#${project.id}`, stageLabel(project.status), by ? `by ${by}` : ""].filter(Boolean).join(" · "),
      href: WAITING.has(project.status ?? "") ? `/review/${project.id}` : `/projects/${project.id}`,
    }));
}

// A builder's line under their name: their handle, then how many of their ships wait for review and how many are approved.
export function builderSummary(handle: string, ships: readonly SearchShip[]): string {
  const waiting = ships.filter((ship) => WAITING.has(ship.status ?? "")).length;
  const approved = ships.filter((ship) => ship.status === "approved").length;
  return [handle, waiting ? `${waiting} in review` : "", approved ? `${approved} approved` : ""].filter(Boolean).join(" · ");
}
