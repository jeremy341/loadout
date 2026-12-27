import { Prisma } from "@/lib/generated/prisma/client";
import { databaseConfigured, db } from "@/lib/platform/db";
import { handlesById } from "@/lib/platform/builder-label";
import { listDeskRows } from "@/lib/platform/fulfilment-desk-data";
import { parseDeskFilters } from "@/lib/platform/fulfilment-desk";
import { customOrdersEnabled } from "@/lib/platform/custom-orders";
import { checkAsOf, shipChecksForSeq } from "@/lib/platform/fraud/checks";
import { loadPaySettings } from "@/lib/platform/pay-settings-data";
import { listReviewFields } from "@/lib/platform/review-fields-data";
import { listTeamMacros } from "@/lib/platform/team-macros-data";
import * as moderation from "@/lib/platform/moderation-data";
import * as records from "@/lib/platform/records-data";
import { ownerEmails, secondPassEmails } from "@/lib/platform/session";
import { resolvePersonAccess } from "@/lib/reviewer/access";
import {
  countSecondPassProjects,
  firstPassAccess,
  getProject,
  activeBans,
  listProposedBanProjects,
  pageReports,
  listReviewAudits,
  listReviewAuditsForProject,
  listCollaboratorsForProject,
  listStatsAudits,
  listShippedProjects,
} from "../db";
import { loadOverview } from "../deskViews";
import { fetchHackatimeReportsForProject } from "../hackatime";
import { isRealReviewId } from "../reviewerSamples";
import { earningsByReviewer } from "../reviewerRecords";
import { lastApprovalAt, newWorkCheck } from "../sinceApproval";
import type { AdminAccess } from "../roles";
import { store } from "../sample/store";
import { sessionFor } from "../session";
import { newestTickets } from "../tickets";
import { findPlayers } from "../playerList";
import { listActiveTokens } from "./tokenStore";
import type { McpSources } from "./tools";

// The live data behind the MCP tools: the functions the reviewer pages call, so a tool answers from exactly what the dashboard shows at
// that moment (Pixl's tools run their own SQL; LOADOUT's dashboard has its own data layer, and the MCP reads through it). Nothing here
// reads a cookie: the caller is the token's owner, passed in as AdminAccess.

// The confirm-token key. Writes are refused while it is unset or too short to be a real secret.
export function confirmSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env.LOADOUT_MCP_CONFIRM_SECRET?.trim() ?? "";
  return secret.length >= 32 ? secret : null;
}

// A token's owner, resolved the way the dashboard resolves a signed-in person (lib/platform/session.ts toViewer and
// reviewer-dash/lib/guard.ts getAccess): their RoleGrant rows and the owner list from the environment. A banned person, or one with no
// role, gets nothing. The development-only team overlay of the Admins page is not applied: over MCP only saved grants count.
export async function accessForPerson(personId: string): Promise<AdminAccess | null> {
  const person = await db().person.findUnique({ where: { id: personId }, include: { roles: true } });
  if (!person || person.bannedAt) return null;
  const roles = person.roles.map((grant) => grant.role);
  const resolved = resolvePersonAccess({ id: person.id, email: person.email, roles }, ownerEmails(), secondPassEmails());
  if (!resolved) return null;
  const { personId: _id, ...flags } = resolved;
  void _id;
  return {
    session: sessionFor({ id: person.id, email: person.email, displayName: person.displayName, access: resolved }),
    ...flags,
  };
}

const activeBanWhere = (personId: string, now: Date) => ({
  personId,
  liftedAt: null,
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});

export const liveSources: McpSources = {
  now: Date.now,

  handles: async (ids) => (databaseConfigured() ? handlesById(ids) : new Map()),

  async overview() {
    const loaded = await loadOverview({ days: 30, moderation: false, review: false });
    return loaded.source === "unavailable" ? { source: "unavailable" } : { source: loaded.source, stats: loaded.data.stats };
  },

  shippedQueue: (viewer, kind) => listShippedProjects(viewer, kind, { includeClaimed: true }),

  async laterStages(kind) {
    const [secondPass, proposed] = await Promise.all([countSecondPassProjects(kind), listProposedBanProjects(kind)]);
    return { secondPass, proposedBans: proposed.length };
  },

  async project(id) {
    const data = await getProject(id);
    return data ? { project: data.project, journals: data.journals } : null;
  },

  firstPassAccess: (id, viewer) => firstPassAccess(id, viewer, false),

  reviewAudits: (viewer) => listReviewAudits(1000, viewer),

  // The reads of the review page (app/(reviewer)/reviewer/review/[id]/page.tsx) behind its hours and AI share.
  async shipEvidence(p) {
    const id = Number(p.id);
    const real = isRealReviewId(id);
    const collaborators = await listCollaboratorsForProject(id);
    const hackatime = await fetchHackatimeReportsForProject(id, [
      { userId: p.user_id, name: p.users?.display_name ?? p.user_id, sampleIdentity: p.users?.slack_id ?? undefined, sampleProjectNames: p.hackatime_projects ?? [] },
      ...collaborators
        .filter((c) => c.status === "accepted")
        .map((c) => ({ userId: c.user_id, name: c.users?.display_name ?? c.user_id, sampleIdentity: c.users?.slack_id ?? undefined, sampleProjectNames: c.hackatime_projects ?? [] })),
    ]);
    const approvedOn = real && Number(p.prior_approved_hours) > 0 ? lastApprovalAt(await listReviewAuditsForProject(id)) : null;
    const checks = real ? await shipChecksForSeq(id) : { current: [] };
    const now = checks.current.find((row) => row.kind === "fraudy" && row.status !== "error") ?? null;
    const aiCheck = approvedOn ? newWorkCheck(now, await checkAsOf(id, "fraudy", new Date(approvedOn))) : now;
    return { collaborators, hackatime, aiCheck, sinceApproval: approvedOn !== null };
  },

  statsAudits: () => listStatsAudits(),
  reviewerEarnings: () => earningsByReviewer(),
  teamMacros: () => listTeamMacros(),
  reviewFields: async () => (databaseConfigured() ? listReviewFields() : []),
  paySettings: async () => (databaseConfigured() ? loadPaySettings() : null),

  // The query of the Custom requests tab (app/(reviewer)/reviewer/fulfillment/custom/page.tsx), without the builder.
  async customRequests(statuses, limit) {
    if (!databaseConfigured()) return null;
    const where = { status: { in: [...statuses] } };
    const [total, rows] = await Promise.all([
      db().customOrder.count({ where }),
      db().customOrder.findMany({ where, orderBy: { updatedAt: "asc" }, take: limit, select: { id: true, itemName: true, country: true, status: true, createdAt: true, updatedAt: true } }),
    ]);
    return { total, rows, open: customOrdersEnabled() };
  },

  // The same answer as getGuidelinesAck (sample/records.ts), keyed by the token owner's Person id instead of the signed-in cookie.
  async guidelinesVersion(access) {
    const total = databaseConfigured() ? await db().guidelinesAck.count() : 0;
    if (records.sampleFallbackAllowed({ nodeEnv: process.env.NODE_ENV, rowCount: total })) {
      return store.ackedGuidelines.get(access.session.slackId) ?? Number.MAX_SAFE_INTEGER;
    }
    if (!databaseConfigured()) return null;
    return records.highestGuidelinesVersion(await records.guidelinesAcknowledged(access.session.personId));
  },

  tickets: (status, limit) => newestTickets(status, limit),

  async deskOrders(access, stage) {
    if (!databaseConfigured()) return null;
    const filters = parseDeskFilters({ stage }, access.isOwner);
    const { rows, total } = await listDeskRows(filters, { personId: access.session.personId, isOwner: access.isOwner });
    return { rows, total };
  },

  async players(query, limit) {
    const { rows, total } = await findPlayers(query, limit);
    return {
      total,
      rows: rows.map((u) => ({
        id: u.id,
        created_at: u.created_at,
        live: u.live,
        projectCount: u.projectCount,
        violationCount: u.violationCount,
        activeBan: Boolean(u.activeBan),
      })),
    };
  },

  async reports(status, limit) {
    const found = await pageReports(status, "1", limit);
    return { rows: found.rows, total: found.total };
  },
  bans: (limit) => activeBans(limit),

  async auditEvents(filter) {
    if (!databaseConfigured()) return { rows: [], total: 0 };
    const where = {
      createdAt: { gte: filter.since },
      ...(filter.actionPrefix ? { action: { startsWith: filter.actionPrefix } } : {}),
      ...(filter.actorId ? { actorId: filter.actorId } : {}),
    };
    const [total, rows] = await Promise.all([
      db().auditEvent.count({ where }),
      db().auditEvent.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: filter.limit,
        select: { createdAt: true, actorId: true, action: true, targetType: true, targetId: true, reason: true },
      }),
    ]);
    return { total, rows: rows.map(({ createdAt, ...rest }) => ({ at: createdAt, ...rest })) };
  },

  async team() {
    if (!databaseConfigured()) return [];
    const owners = ownerEmails();
    const people = await db().person.findMany({
      where: { OR: [{ roles: { some: {} } }, ...(owners.length > 0 ? [{ email: { in: owners, mode: "insensitive" as const } }] : [])] },
      select: { id: true, email: true, roles: { select: { role: true } } },
      orderBy: [{ handle: "asc" }, { id: "asc" }],
    });
    return people.map((p) => ({
      id: p.id,
      owner: owners.includes(p.email.trim().toLowerCase()),
      roles: p.roles.map((r) => r.role).sort(),
    }));
  },

  activeTokens: () => listActiveTokens(),

  async person(personId) {
    if (!databaseConfigured()) return null;
    const now = new Date();
    const [person, activeBans] = await Promise.all([
      db().person.findUnique({ where: { id: personId }, select: { id: true } }),
      db().ban.count({ where: activeBanWhere(personId, now) }),
    ]);
    return person ? { id: person.id, activeBans } : null;
  },

  confirmSecret: () => confirmSecret(),

  async claimConfirm(entry) {
    try {
      await db().mcpConfirmUse.create({ data: entry });
      return true;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
      throw e;
    }
  },

  async releaseConfirm(tag) {
    await db().mcpConfirmUse.deleteMany({ where: { tag } });
  },

  confirmsSince: (actorId, action, since) => db().mcpConfirmUse.count({ where: { actorId, action, createdAt: { gte: since } } }),

  proposeBan: (input) => moderation.proposeBan({ ...input, ownerEmails: ownerEmails() }),
  liftBans: (input) => moderation.liftBans(input),
};
