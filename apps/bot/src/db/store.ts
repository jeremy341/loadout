// The bot's data access: its own tables through its own Postgres connection, and the platform's views through the site.
// Hannes keeps his tables in the shared database, as Pixl's bot does: tickets and their messages, helpers, jobs (reminders, countdowns,
// polls), the answer cache, community facts, memory and its consent, tone notes and opt-outs, daily summaries and his audit lines. The
// site's Prisma migrations own the schema; the bot never creates or alters a table.
// What the platform works out from its own records stays behind the site's internal routes with the service key: a person's levels,
// approved hours and Ore, their approved ships, the outbox (whose claim rechecks roles, bans and the direct-message limits), and the
// fulfiller order-alert setting.
// API: createDbSite({ db, platform, admins, now? }) -> SiteClient.
import type { SiteClient } from "../types";
import { auditStore } from "./audit";
import type { Db } from "./db";
import { jobStore } from "./jobs";
import { memoryStore } from "./memory";
import { noteStore } from "./notes";
import { qaStore } from "./qa";
import { staffStore } from "./staff";
import { ticketStore } from "./tickets";

export type PlatformViews = Pick<SiteClient,
  "person" | "lastShip" | "approvedShips" | "outbox" | "ackOutbox" | "failOutbox" | "fulfillerAlert" | "setFulfillerAlert">;

export type DbSiteDeps = { db: Db; platform: PlatformViews; admins: readonly string[]; now?: () => Date };

export function createDbSite({ db, platform, admins, now = () => new Date() }: DbSiteDeps): SiteClient {
  return {
    ...ticketStore(db, now),
    ...staffStore(db, admins, now),
    ...jobStore(db, now),
    ...qaStore(db, now),
    ...auditStore(db, now),
    ...memoryStore(db, now),
    ...noteStore(db, admins, now),
    person: (slackId) => platform.person(slackId),
    lastShip: (slackId) => platform.lastShip(slackId),
    approvedShips: (slackId) => platform.approvedShips(slackId),
    outbox: () => platform.outbox(),
    ackOutbox: (id, slackTs) => platform.ackOutbox(id, slackTs),
    failOutbox: (id, code, final) => platform.failOutbox(id, code, final),
    fulfillerAlert: (slackId) => platform.fulfillerAlert(slackId),
    setFulfillerAlert: (slackId, on) => platform.setFulfillerAlert(slackId, on),
  };
}
