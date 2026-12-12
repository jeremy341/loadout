import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { canReadReviewEvidence } from "@/reviewer-dash/lib/reviewAccess";
import { liveProjectsByOwner, searchShipsByOwner, type SearchShip } from "./people-live";
import { projectSearchHits } from "./search-hits";

// The search reads four columns per desk ship (searchShipsByOwner) instead of the full snapshot (liveProjectsByOwner). Both must
// list the same ships in the same order, so the search answers exactly as it did before.

const RUN = `search-${Date.now().toString(36)}`;
const DESK = ["submitted", "in-review", "second-pass", "needs-changes", "approved", "banned"];
// Titles with the characters a LIKE pattern would treat specially, case, accents and digits. Owners interleave, so the owner
// grouping (first appearance across the whole desk) decides the order.
const SHIPS: { owner: number; title: string; track: string | null; status: string; shipped: number }[] = [
  { owner: 0, title: "Kestrel Tracker", track: "Tools", status: "submitted", shipped: 4 },
  { owner: 1, title: "Café Kestrel 100% done", track: "Hardware", status: "in-review", shipped: 1 },
  { owner: 0, title: "snake_case_tool", track: "Systems", status: "second-pass", shipped: 2 },
  { owner: 2, title: "KESTREL upper", track: null, status: "needs-changes", shipped: 3 },
  { owner: 1, title: "orbit 12", track: "Compute", status: "approved", shipped: 5 },
  { owner: 2, title: "Hydra", track: "Hardware", status: "banned", shipped: 6 },
  { owner: 0, title: "kes 1 and kes 2 and kes 3", track: "Tools", status: "submitted", shipped: 7 },
  { owner: 1, title: "Drafted kestrel", track: "Tools", status: "draft", shipped: 8 },
  { owner: 3, title: "Nimbus kestrel", track: "Hardware", status: "second-pass", shipped: 0 },
  { owner: 2, title: "Quill", track: "Systems", status: "submitted", shipped: 9 },
];

const people: string[] = [];
const projectIds: string[] = [];

beforeAll(async () => {
  if (!process.env.DATABASE_URL) return;
  for (let i = 0; i < 4; i += 1) {
    const person = await db().person.create({ data: { email: `${RUN}-${i}@example.test`, displayName: `Search Owner ${i}` } });
    people.push(person.id);
  }
  for (const ship of SHIPS) {
    const shippedAt = ship.shipped === 0 ? null : new Date(Date.UTC(2026, 10, 1) + ship.shipped * 60_000);
    const project = await db().project.create({
      data: {
        ownerId: people[ship.owner],
        title: ship.title,
        track: ship.track,
        status: ship.status,
        submittedAt: DESK.includes(ship.status) ? shippedAt : null,
        firstShippedAt: DESK.includes(ship.status) ? shippedAt : null,
      },
      select: { id: true },
    });
    projectIds.push(project.id);
  }
});

afterAll(async () => {
  if (!process.env.DATABASE_URL) return;
  await db().project.deleteMany({ where: { id: { in: projectIds } } });
  await db().person.deleteMany({ where: { id: { in: people } } });
});

const pick = (list: readonly SearchShip[]) => list.map((ship) => ({ id: ship.id, name: ship.name, kind: ship.kind, status: ship.status }));
const flatten = (byOwner: Map<string, readonly SearchShip[]>) => [...byOwner.entries()].map(([owner, list]) => [owner, pick(list)]);

const viewers = [
  { label: "both queues", access: { reviewQueues: "both" as const, canFraudReview: true } },
  { label: "software only", access: { reviewQueues: "software" as const, canFraudReview: false } },
  { label: "hardware only", access: { reviewQueues: "hardware" as const, canFraudReview: false } },
];
const TERMS = ["kes", "kestrel", "kestrel tracker", "café", "100%", "_case", "snake_case", "orbit", "12", "1", "9", "hydra", "quill", "zz", "%", "_", "é", "nimbus"];

describe.skipIf(!process.env.DATABASE_URL)("reviewer search reads the same ships as the full snapshot", () => {
  test("the light loader lists the same owners, ships, order, kind and status", async () => {
    const full = await liveProjectsByOwner();
    const light = await searchShipsByOwner();
    expect(flatten(light)).toEqual(flatten(full));
    // The fixture's own ships are in the result, so the comparison is not vacuous.
    expect(pick([...light.values()].flat()).filter((ship) => SHIPS.some((s) => s.title === ship.name)).length).toBe(
      SHIPS.filter((s) => DESK.includes(s.status)).length,
    );
  });

  test("every search term and viewer gets identical hits", async () => {
    const full = await liveProjectsByOwner();
    const light = await searchShipsByOwner();
    for (const { access } of viewers) {
      const mayRead = (project: SearchShip) => canReadReviewEvidence(access, project);
      for (const term of TERMS) {
        const q = term.trim().toLowerCase();
        expect({ term, hits: projectSearchHits(light, q, mayRead) }).toEqual({ term, hits: projectSearchHits(full, q, mayRead) });
      }
    }
  });
});
