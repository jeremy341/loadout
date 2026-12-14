// The operations half of the reviewer site's data adapter (re-exported from ../db.ts). Same names and return shapes as Pixl's
// lib/db.ts for tickets, the public stats page and the staff pages' settings; the rows come from ./ops-data.ts. Changes an action
// makes (a ticket resolved) are kept in the in-memory store below: per server process, empty again after a restart. Nothing is saved
// anywhere, and no service is called. Shop orders are real rows now (lib/platform/fulfilment-desk-data.ts).
import { ORE_PER_HOUR } from "@/lib/platform/review";
import { AUDITS, PROJECTS, USERS } from "./index";
import { NOW, isoAgo, seedOperationEntries, seedTickets } from "./ops-data";

export interface PublicStats {
  builders: number;
  approvedProjects: number;
  inReview: number;
  totalHours: number;
  /** Ore earned by approved hours across the sample builders (10 per approved hour). */
  oreEarned: number;
  reviews: number;
  shipsSeries: { date: string; total: number; added: number }[];
}

export interface GalleryProject {
  id: number;
  name: string;
  description: string;
  image_url: string;
  demo_url: string;
  approved_hours: number | null;
  owner: string;
}

export interface PixlTicket {
  msg_ts: string;
  description: string;
  title: string;
  status: string;
  opened_by_slack_id: string;
  claimed_by_slack_id: string | null;
  closed_by_slack_id: string | null;
  closed_at: string | null;
  permalink: string | null;
  ticket_number: number | null;
}

export interface PixlThreadMessage {
  ts: string;
  text: string;
  name: string;
  avatar: string | null;
  isFirst: boolean;
  isBot: boolean;
}

export interface OperationEntrySeed {
  id: number;
  projectId: number;
  projectName: string;
  ownerName: string;
  status: "entered" | "shipped" | "eligible" | "ineligible" | "approved" | "needs_changes";
  joinedAt: string;
  firstQualifiedShipAt: string | null;
  eligibleHours: number;
  approvedHours: number;
  paidHours: number;
  upliftPx: number;
  evidenceIncomplete: boolean;
  trialHoldSkipped: boolean;
}

export interface OperationState {
  id: number;
  slug: string;
  name: string;
  startsAt: string;
  endsAt: string;
  status: "upcoming" | "active" | "ended" | "paused";
  rateUsd: number;
  rateMode: "floor" | "additive";
  gracePeriodHours: number;
}

type OpsStore = {
  tickets: Map<string, PixlTicket>;
  threads: Map<string, PixlThreadMessage[]>;
  entries: OperationEntrySeed[];
  operation: OperationState | null;
};

// One store per server process, kept on globalThis so a hot reload in development does not drop it halfway through a session.
const KEY = "__loadoutOpsSampleStoreV2";
const root = globalThis as unknown as Record<string, OpsStore | undefined>;

function build(): OpsStore {
  const { tickets, threads } = seedTickets();
  return {
    tickets: new Map(tickets.map((ticket) => [ticket.msg_ts, ticket])),
    threads,
    entries: seedOperationEntries(),
    operation: {
      id: 1,
      slug: "operation-blackout",
      name: "Sample operation: double Ore weekend",
      startsAt: isoAgo(24 * 21),
      endsAt: new Date(NOW + 24 * 9 * 3_600_000).toISOString(),
      status: "active",
      rateUsd: 1,
      rateMode: "additive",
      gracePeriodHours: 72,
    },
  };
}

export const opsStore: OpsStore = (root[KEY] ??= build());

const handleOf = (userId: string): string => userId.replace(/^u-/, "");

// ---- The public stats page ----

export async function publicStats(days = 30): Promise<PublicStats> {
  const approved = PROJECTS.filter((project) => project.status === "approved");
  const inReview = PROJECTS.filter((project) => ["shipped", "fraud_review", "second_review"].includes(project.status));
  const totalHours =
    Math.round(
      approved.reduce((sum, project) => sum + (project.approved_hours ?? project.hackatime_seconds / 3600), 0) * 10,
    ) / 10;
  // One ship per sample project, spread over the window so the chart has a shape.
  const added = new Map<string, number>();
  const start = new Date(NOW);
  start.setUTCHours(0, 0, 0, 0);
  PROJECTS.forEach((project, index) => {
    const day = new Date(start.getTime() - (index % days) * 86_400_000).toISOString().slice(0, 10);
    added.set(day, (added.get(day) ?? 0) + 1 + (index % 3 === 0 ? 1 : 0));
  });
  let total = 0;
  const shipsSeries = Array.from({ length: days }, (_, i) => {
    const date = new Date(start.getTime() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    const day = added.get(date) ?? 0;
    total += day;
    return { date, total, added: day };
  });
  return {
    builders: USERS().length,
    approvedProjects: approved.length,
    inReview: inReview.length,
    totalHours,
    oreEarned: Math.round(totalHours * ORE_PER_HOUR),
    reviews: AUDITS.length,
    shipsSeries,
  };
}

export async function publicGallery(limit = 12): Promise<GalleryProject[]> {
  return PROJECTS.filter((project) => project.status === "approved")
    .slice(0, limit)
    .map((project) => ({
      id: project.id,
      name: project.name,
      description: project.description ?? "",
      image_url: project.image_url ?? "",
      demo_url: "",
      approved_hours: project.approved_hours,
      owner: handleOf(project.user_id),
    }));
}
