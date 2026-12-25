import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

const denial = "Not admitted yet. Participant changes are unavailable.";
const viewer = { id: "person-1", email: "builder@example.test", displayName: "Builder" };
// Modules loaded under these doubles stay loaded for later test files, and re-mocking them does not reach the copies already
// linked. So each double answers for this file only while `active`, and hands over to the real module once the file is done.
let active = true;
const requireViewer = mock(async () => viewer);
const rejectAdmission = mock(async () => denial);
const failDatabaseAccess = mock(() => { throw new Error("A denied write reached the database."); });

const realDb = await import("./db");
const realSession = await import("./session");
const realGate = await import("./eligibility-gate");
const realOrdering = await import("./shop-ordering");
const realCache = await import("next/cache");
const realNavigation = await import("next/navigation");

const doubleDb = { ...realDb, db: ((...args: Parameters<typeof realDb.db>) => (active ? failDatabaseAccess() : realDb.db(...args))) as typeof realDb.db };
const doubleSession = {
  ...realSession,
  requireViewer: ((...args: Parameters<typeof realSession.requireViewer>) => (active ? requireViewer() : realSession.requireViewer(...args))) as typeof realSession.requireViewer,
};
const doubleGate = {
  ...realGate,
  admissionRefusal: ((...args: Parameters<typeof realGate.admissionRefusal>) => (active ? rejectAdmission() : realGate.admissionRefusal(...args))) as typeof realGate.admissionRefusal,
  eligibilityRefusal: ((...args: Parameters<typeof realGate.eligibilityRefusal>) => (active ? Promise.resolve(null) : realGate.eligibilityRefusal(...args))) as typeof realGate.eligibilityRefusal,
};

mock.module("./db", () => doubleDb);
mock.module("@/lib/platform/db", () => doubleDb);
mock.module("./session", () => doubleSession);
mock.module("@/lib/platform/session", () => ({ ...doubleSession, readViewer: async () => (active ? viewer : realSession.readViewer()) }));
mock.module("./eligibility-gate", () => doubleGate);
mock.module("@/lib/platform/eligibility-gate", () => doubleGate);
mock.module("next/cache", () => ({ ...realCache, revalidatePath: (...args: Parameters<typeof realCache.revalidatePath>) => (active ? undefined : realCache.revalidatePath(...args)) }));
mock.module("next/navigation", () => ({
  ...realNavigation,
  redirect: ((path: string) => {
    if (active) throw new Error("unexpected redirect to " + path);
    return realNavigation.redirect(path);
  }) as typeof realNavigation.redirect,
}));
mock.module("@/lib/platform/shop-ordering", () => ({ ...realOrdering, shopOrderingOn: async () => (active ? true : realOrdering.shopOrderingOn()) }));

afterAll(() => {
  active = false;
  mock.restore();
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
const formActions = await import("../../app/form/[key]/actions");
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

  test("participant forms return the admission state before reading answers or saving", async () => {
    const answers = form();
    answers.set("formKey", "waitlist");
    answers.set("formRevision", "1");
    const result = await formActions.submitFormAction({ status: "idle" }, answers);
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
