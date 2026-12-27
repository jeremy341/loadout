// The database side of the evidence flags (evidence-flags.ts): reads what the rules need for one ship and the dismissals kept for it.
// Reading never throws into the desk: with no database, an unknown ship or a failed query the answer is "no flags".
//
// API:
//   flagInputFor(client, projectId)          the rules' input for one ship, or null
//   shipFlags(seq, client?)                  this ship's flags by its desk number, each with its dismissal if there is one
import { shipHourRows } from "../hackatime/freeze";
import type { PrismaClient } from "../../generated/prisma/client";
import { databaseConfigured, db } from "../db";
import { kindOfTrack } from "../review-decisions";
import { evidenceFlags, type EvidenceFlag, type EvidenceFlagInput } from "./evidence-flags";

type Store = Pick<PrismaClient, "project" | "journalEntry" | "hoursDay" | "hackatimeLink" | "person" | "evidenceFlagDismissal">;

export type ShownFlag = EvidenceFlag & { dismissed: { by: string; reason: string; at: Date } | null };

// Journal entries compared for copies, at most this many from the team's other projects.
const OTHER_ENTRIES_MAX = 500;

export async function flagInputFor(client: Store, projectId: string): Promise<{ input: EvidenceFlagInput; projectId: string } | null> {
  const project = await client.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      track: true,
      status: true,
      ownerId: true,
      submittedAt: true,
      hoursFrozenAt: true,
      collaborators: { where: { status: "accepted" }, select: { personId: true } },
      hackatimeProjects: { select: { personId: true, name: true } },
      journal: { where: { tracked: false }, select: { seq: true, authorId: true, hours: true, body: true, createdAt: true, status: true } },
    },
  });
  if (!project) return null;
  const team = [...new Set([project.ownerId, ...project.collaborators.map((c) => c.personId)])];
  // An update ship's entries approved before belong to an earlier ship.
  const journals = project.journal.filter((entry) => project.status === "approved" || entry.status !== "approved");
  const [people, links, others] = await Promise.all([
    client.person.findMany({ where: { id: { in: team } }, select: { id: true, displayName: true } }),
    client.hackatimeLink.findMany({ where: { personId: { in: team } }, select: { personId: true } }),
    client.journalEntry.findMany({
      where: { authorId: { in: team }, projectId: { not: project.id }, tracked: false },
      select: { body: true, project: { select: { title: true, seq: true } } },
      orderBy: { createdAt: "desc" },
      take: OTHER_ENTRIES_MAX,
    }),
  ]);
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  const mapped = project.hackatimeProjects;
  const live = mapped.length
    ? await client.hoursDay.findMany({
        where: { OR: mapped.map((m) => ({ personId: m.personId, hackatimeName: m.name })) },
        select: { personId: true, hackatimeName: true, day: true, seconds: true },
      })
    : [];
  const rows = await shipHourRows(project, live, mapped.map((m) => ({ ...m, projectId: project.id })));
  const perDay = new Map<string, { personId: string; day: string; seconds: number }>();
  for (const row of rows) {
    const day = row.day.toISOString().slice(0, 10);
    const key = `${row.personId}:${day}`;
    const held = perDay.get(key) ?? { personId: row.personId, day, seconds: 0 };
    held.seconds += row.seconds;
    perDay.set(key, held);
  }
  return {
    projectId: project.id,
    input: {
      kind: kindOfTrack(project.track),
      journals: journals.map((entry) => ({ seq: entry.seq, authorId: entry.authorId, authorName: names.get(entry.authorId) ?? "A builder", hours: entry.hours, body: entry.body, createdAt: entry.createdAt })),
      days: [...perDay.values()],
      linked: new Set(links.map((link) => link.personId)),
      otherEntries: others.map((entry) => ({ body: entry.body, projectTitle: entry.project.title, projectSeq: entry.project.seq })),
      names,
    },
  };
}

export type Dismissal = { by: string; reason: string };

// Which of a ship's flagged checks a reviewer has dismissed, by key, with who did it and why.
export async function checkDismissals(seq: number, client?: Store): Promise<Record<string, Dismissal>> {
  if (!client && !databaseConfigured()) return {};
  try {
    const store: Store = client ?? db();
    const rows = await store.evidenceFlagDismissal.findMany({ where: { project: { seq }, key: { startsWith: "check:" } } });
    const people = await store.person.findMany({ where: { id: { in: rows.map((row) => row.dismissedById) } }, select: { id: true, displayName: true } });
    const names = new Map(people.map((person) => [person.id, person.displayName]));
    return Object.fromEntries(rows.map((row) => [row.key, { by: names.get(row.dismissedById) ?? "A reviewer", reason: row.reason }]));
  } catch {
    return {};
  }
}

export async function shipFlags(seq: number, client?: Store): Promise<ShownFlag[]> {
  if (!client && !databaseConfigured()) return [];
  try {
    const store: Store = client ?? db();
    const project = await store.project.findUnique({ where: { seq }, select: { id: true } });
    if (!project) return [];
    const loaded = await flagInputFor(store, project.id);
    if (!loaded) return [];
    const flags = evidenceFlags(loaded.input);
    if (flags.length === 0) return [];
    const dismissals = await store.evidenceFlagDismissal.findMany({ where: { projectId: project.id, key: { in: flags.map((flag) => flag.key) } } });
    const reviewers = await store.person.findMany({ where: { id: { in: dismissals.map((d) => d.dismissedById) } }, select: { id: true, displayName: true } });
    const nameOf = new Map(reviewers.map((person) => [person.id, person.displayName]));
    const byKey = new Map(dismissals.map((d) => [d.key, { by: nameOf.get(d.dismissedById) ?? "A reviewer", reason: d.reason, at: d.createdAt }]));
    return flags.map((flag) => ({ ...flag, dismissed: byKey.get(flag.key) ?? null }));
  } catch {
    return [];
  }
}
