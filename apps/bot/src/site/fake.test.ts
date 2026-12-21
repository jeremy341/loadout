import { describe, expect, test } from "bun:test";
import { SiteError } from "../types";
import { createFakeSite } from "./fake";

const ADMIN = "U0000000002";
const OTHER = "U0000000009";
const PERSON = "U0000000004";

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof SiteError) return `${err.code}/${err.status}`;
    throw err;
  }
  return "no-error";
}

// The fake follows the platform's gate for its admin-only routes: an empty list is a setup error, and an id that is not on it is refused.
describe("the fake site's platform admin gate", () => {
  test("with no platform admin list, the admin-only routes answer 503 admin_list_not_configured", async () => {
    const site = createFakeSite();
    expect(await codeOf(site.addServerFact(ADMIN, "A fact."))).toBe("admin_list_not_configured/503");
    expect(await codeOf(site.clearStyle(ADMIN))).toBe("admin_list_not_configured/503");
    expect(await codeOf(site.deleteSummaries(ADMIN, "C1"))).toBe("admin_list_not_configured/503");
  });

  test("an id that is not on the platform's list is refused 403, and nothing changes", async () => {
    const site = createFakeSite({ admins: [ADMIN] });
    expect(await codeOf(site.addServerFact(OTHER, "A fact."))).toBe("forbidden/403");
    expect(await site.listServerFacts()).toEqual([]);
    const { id } = await site.addServerFact(ADMIN, "A fact.");
    expect(await codeOf(site.removeServerFact(OTHER, id))).toBe("forbidden/403");
    expect((await site.listServerFacts()).map((f) => f.id)).toEqual([id]);
  });

  test("the bot's admin list does not matter here: only the platform's list is checked", async () => {
    const site = createFakeSite({ helpers: [OTHER], admins: [ADMIN] });
    expect(await codeOf(site.addServerFact(OTHER, "A fact."))).toBe("forbidden/403");
  });

  test("helper changes keep the fake's existing admin check", async () => {
    const site = createFakeSite({ admins: [ADMIN] });
    expect(await codeOf(site.addHelper(OTHER, PERSON))).toBe("forbidden/403");
    await site.addHelper(ADMIN, PERSON);
    expect(await site.listHelpers()).toEqual([PERSON]);
  });
});

describe("the fake site's community facts", () => {
  test("a fact is kept with its id, the list is capped at 50, and a removed id is not found", async () => {
    const site = createFakeSite({ admins: [ADMIN] });
    for (let i = 0; i < 50; i += 1) await site.addServerFact(ADMIN, `Fact ${i}.`);
    expect(await codeOf(site.addServerFact(ADMIN, "One too many."))).toBe("facts_full/409");
    const first = (await site.listServerFacts())[0];
    await site.removeServerFact(ADMIN, first?.id ?? "");
    expect(await codeOf(site.removeServerFact(ADMIN, first?.id ?? ""))).toBe("not_found/404");
    expect(await site.listServerFacts()).toHaveLength(49);
  });

  test("text over 300 characters is refused as invalid_request", async () => {
    const site = createFakeSite({ admins: [ADMIN] });
    expect(await codeOf(site.addServerFact(ADMIN, "a".repeat(301)))).toBe("invalid_request/400");
  });
});

describe("the fake site's memory", () => {
  test("learning is on until the person turns it off, and opting out removes the stored facts", async () => {
    const site = createFakeSite();
    expect((await site.memory(PERSON, PERSON)).optedIn).toBe(true);
    site.state.memory.set(PERSON, [{ id: "m1", text: "Builds synths.", sourceTs: "1700000000.000100", createdAt: "2026-12-01", updatedAt: "2026-12-01" }]);
    expect((await site.memory(PERSON, PERSON)).facts).toHaveLength(1);
    await site.setMemoryConsent(PERSON, false);
    expect(await site.memory(PERSON, PERSON)).toEqual({ optedIn: false, facts: [] });
    expect(await site.rememberFacts(PERSON, [{ text: "Plays chess.", sourceTs: "1700000000.000200" }])).toEqual({ stored: 0 });
    await site.setMemoryConsent(PERSON, true);
    expect(await site.rememberFacts(PERSON, [{ text: "Plays chess.", sourceTs: "1700000000.000200" }])).toEqual({ stored: 1 });
    expect((await site.memory(PERSON, PERSON)).facts.map((f) => f.text)).toEqual(["Plays chess."]);
  });

  test("someone else's read needs a reason, and forgetting without an id removes every fact", async () => {
    const site = createFakeSite();
    site.state.memory.set(PERSON, ["a", "b"].map((text) => ({ id: text, text, sourceTs: "1700000000.000100", createdAt: "2026-12-01", updatedAt: "2026-12-01" })));
    expect(await codeOf(site.memory(PERSON, OTHER))).toBe("invalid_request/400");
    expect((await site.memory(PERSON, OTHER, "review")).facts).toHaveLength(2);
    expect(await site.forgetMemory(PERSON)).toEqual({ removed: 2 });
  });
});

describe("the fake site's tone notes and summaries", () => {
  test("notes are saved, read back, and cleared by an admin", async () => {
    const site = createFakeSite({ admins: [ADMIN] });
    expect(await site.style()).toEqual({ notes: null, updatedAt: null });
    await site.setStyle("Short and friendly.");
    expect((await site.style()).notes).toBe("Short and friendly.");
    expect(await codeOf(site.clearStyle(OTHER))).toBe("forbidden/403");
    await site.clearStyle(ADMIN);
    expect(await site.style()).toEqual({ notes: null, updatedAt: null });
  });

  test("a summary is kept per channel and day, a missing one is null, and a delete takes one day or the channel", async () => {
    const site = createFakeSite({ admins: [ADMIN] });
    await site.putSummary("C1", "2026-12-07", ["One."]);
    await site.putSummary("C1", "2026-12-08", ["Two."]);
    expect(await site.summary("C1", "2026-12-07")).toMatchObject({ bullets: ["One."] });
    expect(await site.summary("C1", "2026-12-09")).toBeNull();
    expect(await codeOf(site.deleteSummaries(OTHER, "C1"))).toBe("forbidden/403");
    expect(await site.deleteSummaries(ADMIN, "C1", "2026-12-07")).toEqual({ removed: 1 });
    expect(await site.deleteSummaries(ADMIN, "C1")).toEqual({ removed: 1 });
  });
});
