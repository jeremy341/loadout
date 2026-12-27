// One page of the desk's Projects list, filtered and cut in the database. The rules are those of listProjects plus
// canReadReviewEvidence: what the list shows is what the viewer may open. Sample ships (development only) are merged over the top.
import type { Prisma } from "@/lib/generated/prisma/client";
import { db } from "@/lib/platform/db";
import { PROJECT_STATUSES } from "@/lib/platform/project-status";
import { DESK_LISTED_WHERE } from "@/lib/platform/review-data";
import type { ProjectWithUser } from "./db";
import { pageSlot, type Paged } from "./paging";
import { reviewStatusOf, sampleShipsOn } from "./real";
import { canReadReviewEvidence } from "./reviewAccess";
import type { ReviewQueueScope } from "./roles";
import { PROJECTS, USERS } from "./sample/index";
import { staffIdFor } from "./sample/role-grants";
import { store } from "./sample/store";

export type ProjectListRow = Pick<
  ProjectWithUser,
  "id" | "user_id" | "name" | "description" | "status" | "track" | "is_peak" | "archived_at" | "repo_url" | "demo_url" | "hackatime_projects" | "created_at" | "users"
>;

type Viewer = { reviewQueues: ReviewQueueScope; canFraudReview: boolean };
type Options = { q?: string; archived: boolean; includeArchived: boolean; status: string; track: string; page?: string; per: number };

export type ProjectPage = Paged<ProjectListRow> & { statuses: string[]; tracks: string[] };

const projectNumber = (query: string): number | null => {
  const match = /^#?(\d{1,9})$/.exec(query.trim());
  return match ? Number(match[1]) : null;
};

// Every stored status the desk shows under this word.
const storedStatuses = (status: string): string[] => [...new Set([...PROJECT_STATUSES, status])].filter((stored) => reviewStatusOf(stored) === status);

// What the viewer may see of the real ships, before the Status and Track menus.
function visibleWhere(viewer: Viewer, options: Options): Prisma.ProjectWhereInput {
  const and: Prisma.ProjectWhereInput[] = [DESK_LISTED_WHERE];
  if (options.archived) and.push({ archivedAt: { not: null } });
  else if (!options.includeArchived) and.push({ archivedAt: null });
  const needle = (options.q ?? "").trim();
  if (needle) {
    const number = projectNumber(needle);
    and.push({ OR: [{ title: { contains: needle.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } }, ...(number !== null ? [{ seq: number }] : [])] });
  }
  if (viewer.reviewQueues === "hardware") and.push({ track: "Hardware" });
  // The desk's software queue is every ship that is not Hardware, a ship with no track included (review-decisions.ts kindOfTrack).
  if (viewer.reviewQueues === "software") and.push({ OR: [{ track: null }, { track: { not: "Hardware" } }] });
  if (!viewer.canFraudReview) and.push({ status: { notIn: [...storedStatuses("fraud_review"), ...storedStatuses("second_review")] } });
  return { AND: and };
}

function sampleRows(viewer: Viewer, options: Options): ProjectListRow[] {
  if (!sampleShipsOn()) return [];
  const needle = (options.q ?? "").trim().toLowerCase();
  const number = projectNumber(options.q ?? "");
  const users = new Map(USERS().map((row) => [row.id, row]));
  return PROJECTS.map((row) => ({ ...row, ...(store.overrides.get(row.id) ?? {}) }))
    .filter((p) => (options.archived ? !!p.archived_at : options.includeArchived || !p.archived_at))
    .filter((p) => !needle || p.name.toLowerCase().includes(needle) || (number !== null && p.id === number))
    .filter((p) => canReadReviewEvidence(viewer, p))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((p) => {
      const u = users.get(p.user_id);
      return { ...p, users: u ? { id: u.id, display_name: u.display_name, real_name: u.real_name, slack_id: u.slack_id, birthday: u.birthday } : null };
    });
}

export async function pageProjects(viewer: Viewer, options: Options): Promise<ProjectPage> {
  const { status, track, per } = options;
  const sample = sampleRows(viewer, options);
  const base = visibleWhere(viewer, options);
  const where: Prisma.ProjectWhereInput = { AND: [base, status ? { status: { in: storedStatuses(status) } } : {}, track ? { track } : {}] };
  const [held, count] = await Promise.all([db().project.groupBy({ by: ["status", "track"], where: base }), db().project.count({ where })]);
  // The menus offer only what the list holds.
  const statuses = [...new Set([...sample.map((p) => p.status), ...held.map((row) => reviewStatusOf(row.status))])].sort();
  const tracks = [...new Set([...sample, ...held].flatMap((row) => (row.track ? [row.track] : [])))].sort();

  const matching = sample.filter((p) => (!status || p.status === status) && (!track || p.track === track));
  const slot = pageSlot(options.page, count + matching.length, per);
  // Sample rows can sit anywhere among the real ones, so with them every real row up to the end of the page is read.
  const merge = matching.length > 0;
  const found = await db().project.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { firstShippedAt: "asc" }, { submittedAt: "asc" }, { seq: "asc" }],
    skip: merge ? 0 : slot.skip,
    take: merge ? slot.skip + per : per,
    select: {
      seq: true,
      title: true,
      description: true,
      status: true,
      track: true,
      flagshipAt: true,
      archivedAt: true,
      repoUrl: true,
      demoUrl: true,
      createdAt: true,
      owner: { select: { id: true, displayName: true, email: true } },
    },
  });
  const real: ProjectListRow[] = found.map((row) => ({
    id: row.seq,
    user_id: row.owner.id,
    name: row.title,
    description: row.description,
    status: reviewStatusOf(row.status),
    track: row.track,
    is_peak: !!row.flagshipAt,
    archived_at: row.archivedAt?.toISOString() ?? null,
    repo_url: row.repoUrl,
    demo_url: row.demoUrl,
    hackatime_projects: [],
    created_at: row.createdAt.toISOString(),
    users: { id: row.owner.id, display_name: row.owner.displayName, real_name: "", slack_id: staffIdFor(row.owner.id, row.owner.email), birthday: null },
  }));
  const rows = merge ? [...matching, ...real].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(slot.skip, slot.skip + per) : real;
  return { ...slot, rows, statuses, tracks };
}
