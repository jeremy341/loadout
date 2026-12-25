// Archived and rejected projects (Pixl's archived_at and rejected_at). Both are flags beside status. Archived: gone from every
// queue, count, public place and the builder's own lists. Rejected: gone from queues, counts and public places, but the builder
// still sees it, with the reason, and can ship it again. Every query that reads projects takes one of these.
export const NOT_ARCHIVED = { archivedAt: null } as const;
export const LIVE_PROJECT = { archivedAt: null, rejectedAt: null } as const;

export type Shelved = "archived" | "rejected" | null;

export function shelvedOf(project: { archivedAt?: Date | string | null; rejectedAt?: Date | string | null }): Shelved {
  if (project.archivedAt) return "archived";
  return project.rejectedAt ? "rejected" : null;
}

export const SHELVED_REVIEW_MESSAGE = {
  archived: "This project is archived, so it can't be reviewed.",
  rejected: "This project is rejected, so it can't be reviewed. Restore it first.",
} as const;
