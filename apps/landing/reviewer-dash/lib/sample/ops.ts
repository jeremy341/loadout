// The operations half of the reviewer site's data adapter (re-exported from ../db.ts). Same names and return shapes as Pixl's
// lib/db.ts for tickets and the staff pages' settings; the rows come from ./ops-data.ts. Changes an action
// makes (a ticket resolved) are kept in the in-memory store below: per server process, empty again after a restart. Nothing is saved
// anywhere, and no service is called. Shop orders are real rows now (lib/platform/fulfilment-desk-data.ts).
import { NOW, isoAgo, seedOperationEntries, seedTickets } from "./ops-data";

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
