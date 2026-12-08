import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

const denial = "Not admitted yet. Participant changes are unavailable.";
const viewer = { id: "person-1", email: "builder@example.test", displayName: "Builder" };
const requireViewer = mock(async () => viewer);
// Modules loaded under these mocks stay loaded for later test files, so the denial is switched off when this file is done.
let denying = true;
const rejectAdmission = mock(async () => (denying ? denial : null));
const failDatabaseAccess = mock(() => { throw new Error("A denied write reached the database."); });

const realDb = await import("./db");
const realSession = await import("./session");
const realGate = await import("./eligibility-gate");
const realOrdering = await import("./shop-ordering");
const realCache = await import("next/cache");
const realNavigation = await import("next/navigation");

mock.module("./db", () => ({ ...realDb, db: failDatabaseAccess }));
mock.module("@/lib/platform/db", () => ({ ...realDb, db: failDatabaseAccess }));
mock.module("./session", () => ({ ...realSession, requireViewer }));
mock.module("@/lib/platform/session", () => ({ ...realSession, requireViewer, readViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realGate, admissionRefusal: rejectAdmission, eligibilityRefusal: async () => null }));
mock.module("@/lib/platform/eligibility-gate", () => ({ ...realGate, admissionRefusal: rejectAdmission, eligibilityRefusal: async () => null }));
mock.module("next/cache", () => ({ revalidatePath: mock(() => {}) }));
mock.module("next/navigation", () => ({ redirect: mock((path: string) => { throw new Error("unexpected redirect to " + path); }) }));
mock.module("@/lib/platform/shop-ordering", () => ({ shopOrderingOn: async () => true }));

afterAll(() => {
  denying = false;
  mock.restore();
  // mock.restore() leaves module mocks in place, which would reach later test files, so put the real modules back.
  mock.module("./db", () => realDb);
  mock.module("@/lib/platform/db", () => realDb);
  mock.module("./session", () => realSession);
  mock.module("@/lib/platform/session", () => realSession);
  mock.module("./eligibility-gate", () => realGate);
  mock.module("@/lib/platform/eligibility-gate", () => realGate);
  mock.module("next/cache", () => realCache);
  mock.module("next/navigation", () => realNavigation);
  mock.module("@/lib/platform/shop-ordering", () => realOrdering);
});
beforeEach(() => {
  requireViewer.mockClear();
  rejectAdmission.mockClear();
  failDatabaseAccess.mockClear();
});

const projectActions = await import("./actions");
const collaboratorActions = await import("../../app/(platform)/dashboard/(shell)/projects/[id]/collaborator-actions");
const journalActions = await import("./journal-actions");
const shipActions = await import("./ship-actions");
const profileActions = await import("./profile-actions");
const bookmarkActions = await import("./bookmark-actions");
const commentActions = await import("./comment-actions");
const expeditionActions = await import("./expedition-actions");
const kudosActions = await import("./kudos-actions");
const rsvpActions = await import("./rsvp-actions");
const ideaActions = await import("../../app/(platform)/dashboard/(shell)/ideas/actions");
const builderActions = await import("../../app/(platform)/dashboard/(shell)/builders/[handle]/actions");
const orderActions = await import("../../app/(platform)/dashboard/(shell)/orders/actions");
const shopActions = await import("../../app/(platform)/dashboard/(shell)/shop/[id]/actions");
const mediaDeleteRoute = await import("../../app/api/journal-media/[id]/route");
const mediaPostRoute = await import("../../app/api/journal-media/route");
const IDLE = { status: "idle" } as const;
const form = () => new FormData();

describe("participant write admission guards", () => {
  test("project actions return the admission state before validating or writing", async () => {
    const result = await projectActions.createProject(IDLE, form());
    const invite = await collaboratorActions.inviteAction(IDLE, form());
    expect(result).toEqual({ status: "error", message: denial });
    expect(invite).toEqual({ status: "error", message: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });

  test("journal actions return the admission state before validating or writing", async () => {
    const result = await journalActions.addJournalEntry(IDLE, form());
    expect(result).toEqual({ status: "error", message: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });

  test("ship actions return the admission state before loading or changing a project", async () => {
    const result = await shipActions.submitShip(IDLE, form());
    expect(result).toEqual({ status: "error", message: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });

  test("profile edits return the admission state before validation or writes", async () => {
    const result = await profileActions.saveProfile(IDLE, form());
    expect(result).toEqual({ status: "error", message: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });

  test("community writes return the admission state before saving participant activity", async () => {
    const results = [
      await bookmarkActions.toggleBookmark(IDLE, form()),
      await commentActions.addCommentAction(IDLE, form()),
      await expeditionActions.equipExpedition(IDLE, form()),
      await kudosActions.toggleKudos(IDLE, form()),
      await rsvpActions.toggleRsvpAction(IDLE, form()),
      await ideaActions.createIdeaAction(IDLE, form()),
      await builderActions.followAction(IDLE, form()),
    ];
    for (const result of results) expect(result).toEqual({ status: "error", message: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });

  test("journal media upload returns the admission state before reading or storing a file", async () => {
    const previous = process.env.LOADOUT_UPLOADS;
    process.env.LOADOUT_UPLOADS = "true";
    try {
      const request = new Request("https://loadout.test/api/journal-media", { method: "POST", headers: { origin: "https://loadout.test" } });
      const response = await mediaPostRoute.POST(request);
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: denial });
      expect(failDatabaseAccess).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.LOADOUT_UPLOADS;
      else process.env.LOADOUT_UPLOADS = previous;
    }
  });

  test("journal media deletion returns the admission state before deleting a file", async () => {
    const request = new Request("https://loadout.test/api/journal-media/photo", { method: "DELETE", headers: { origin: "https://loadout.test" } });
    const response = await mediaDeleteRoute.DELETE(request, { params: Promise.resolve({ id: "photo" }) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });

  test("shop and order actions return the admission state before placing or changing an order", async () => {
    const place = await shopActions.placeOrderAction(IDLE, form());
    const cancel = await orderActions.cancelOrderAction(IDLE, form());
    expect(place).toEqual({ status: "error", message: denial });
    expect(cancel).toEqual({ status: "error", message: denial });
    expect(failDatabaseAccess).not.toHaveBeenCalled();
  });
});
