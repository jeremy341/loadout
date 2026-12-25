// The platform's views, read from the site's /api/internal/bot routes with the service key: a person's levels, hours and Ore, their
// approved ships, the outbox and the fulfiller order-alert setting. Everything else the bot keeps in its own tables (db/store.ts).
// The HTTP rules (key, timeout, retries, errors) are in transport.ts.
// API: createPlatformClient({ baseUrl, serviceKey, fetch?, timeoutMs?, retryDelayMs? }) -> PlatformViews.
// A ship lookup that misses (404) resolves to null. Every other failure throws SiteError(code, status).
import type { PlatformViews } from "../db/store";
import { SiteError, type OutboxItem, type PersonView, type ShipView } from "../types";
import { createTransport, type Transport, type TransportOptions } from "./transport";

export type SiteClientOptions = TransportOptions;

const enc = (id: string) => encodeURIComponent(id);

type PeopleCalls = Pick<PlatformViews, "person" | "lastShip" | "approvedShips">;

function peopleCalls({ call, lookup, list }: Transport): PeopleCalls {
  return {
    person: (slackId) => call<PersonView>("GET", "person", { query: { slackId } }),
    lastShip: (slackId) => lookup<ShipView>("ships/last", { slackId }, "ship"),
    approvedShips: (slackId) => list<ShipView>("ships/approved", "ships", { slackId }),
  };
}

type OutboxCalls = Pick<PlatformViews, "outbox" | "ackOutbox" | "failOutbox">;

function outboxCalls({ call, list }: Transport): OutboxCalls {
  return {
    // GET /outbox claims and leases rows, so retrying it after a lost response could claim a second batch.
    outbox: () => list<OutboxItem>("outbox", "items", undefined, { safeToRetry: false }),
    ackOutbox: async (id, slackTs) => {
      await call<unknown>("POST", `outbox/${enc(id)}/ack`, slackTs ? { body: { slackTs } } : undefined);
    },
    failOutbox: async (id, code, final) => {
      await call<unknown>("POST", `outbox/${enc(id)}/fail`, { body: { code, final } });
    },
  };
}

type FulfillerCalls = Pick<PlatformViews, "fulfillerAlert" | "setFulfillerAlert">;

// Both flags must be a boolean, or the whole answer is refused.
function parseFulfiller(value: unknown): { fulfiller: boolean; on: boolean } {
  const v = value as Partial<Record<"fulfiller" | "on", unknown>> | null | undefined;
  if (!v || typeof v.fulfiller !== "boolean" || typeof v.on !== "boolean") throw new SiteError("bad_response", 200);
  return { fulfiller: v.fulfiller, on: v.on };
}

function fulfillerCalls({ call }: Transport): FulfillerCalls {
  return {
    fulfillerAlert: async (slackId) => parseFulfiller(await call<unknown>("GET", "fulfiller-alerts", { query: { slackId } })),
    // The site answers the setting it now holds. A reply that is not a fulfiller, or that is not the setting asked for, is a contract break.
    setFulfillerAlert: async (slackId, on) => {
      const parsed = parseFulfiller(await call<unknown>("PUT", "fulfiller-alerts", { body: { slackId, on } }));
      if (!parsed.fulfiller || parsed.on !== on) throw new SiteError("bad_response", 200);
      return { on: parsed.on };
    },
  };
}

export function createPlatformClient(options: SiteClientOptions): PlatformViews {
  const transport = createTransport(options);
  return {
    ...peopleCalls(transport),
    ...outboxCalls(transport),
    ...fulfillerCalls(transport),
  };
}
