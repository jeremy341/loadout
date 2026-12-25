import { Prisma } from "@/lib/generated/prisma/client";
import { databaseConfigured, db } from "@/lib/platform/db";
import { listDeskRows } from "@/lib/platform/fulfilment-desk-data";
import { parseDeskFilters } from "@/lib/platform/fulfilment-desk";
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
  listShippedProjects,
} from "../db";
import { loadOverview } from "../deskViews";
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
        display_name: u.display_name,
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
      select: { displayName: true, email: true, roles: { select: { role: true } } },
      orderBy: { displayName: "asc" },
    });
    return people.map((p) => ({
      name: p.displayName,
      owner: owners.includes(p.email.trim().toLowerCase()),
      roles: p.roles.map((r) => r.role).sort(),
    }));
  },

  activeTokens: () => listActiveTokens(),

  async person(personId) {
    if (!databaseConfigured()) return null;
    const now = new Date();
    const [person, activeBans] = await Promise.all([
      db().person.findUnique({ where: { id: personId }, select: { id: true, displayName: true } }),
      db().ban.count({ where: activeBanWhere(personId, now) }),
    ]);
    return person ? { id: person.id, displayName: person.displayName, activeBans } : null;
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
