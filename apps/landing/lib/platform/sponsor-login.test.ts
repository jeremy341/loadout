import { describe, expect, test } from "bun:test";
import { canWriteAsViewer } from "./session";
import { checkSponsorPassword, isSponsorGuestEmail, isSponsorViewer, SPONSOR_ROLE, SPONSOR_TTL_MS, sponsorExpiry, sponsorGuestEmail, sponsorLoginEnabled } from "./sponsor-login";

const env = { LOADOUT_SPONSOR_PASSWORD: "a-long-sponsor-password" };
// canWriteAsViewer takes the whole process environment; these tests pass only the variables they need.
const vars = (values: Record<string, string> = {}) => values as NodeJS.ProcessEnv;

describe("sponsor login password", () => {
  test("is off when no password is set", () => {
    expect(sponsorLoginEnabled({})).toBe(false);
    expect(checkSponsorPassword("anything", {})).toBe(false);
    expect(checkSponsorPassword("", {})).toBe(false);
  });

  test("is off when the password is shorter than 12 characters", () => {
    const short = { LOADOUT_SPONSOR_PASSWORD: "short-one" };
    expect(sponsorLoginEnabled(short)).toBe(false);
    expect(checkSponsorPassword("short-one", short)).toBe(false);
  });

  test("accepts only the exact password, ignoring surrounding spaces", () => {
    expect(sponsorLoginEnabled(env)).toBe(true);
    expect(checkSponsorPassword("a-long-sponsor-password", env)).toBe(true);
    expect(checkSponsorPassword("  a-long-sponsor-password ", env)).toBe(true);
    expect(checkSponsorPassword("a-long-sponsor-passwor", env)).toBe(false);
    expect(checkSponsorPassword("A-long-sponsor-password", env)).toBe(false);
    expect(checkSponsorPassword(null, env)).toBe(false);
    expect(checkSponsorPassword(["a-long-sponsor-password"], env)).toBe(false);
  });
});

describe("the sponsor guest account", () => {
  test("is recognised by its role", () => {
    expect(isSponsorViewer({ roles: [SPONSOR_ROLE] })).toBe(true);
    expect(isSponsorViewer({ roles: ["fulfiller"] })).toBe(false);
    expect(isSponsorViewer({})).toBe(false);
  });

  test("fails the general write check, even when impersonation writes are on", () => {
    expect(canWriteAsViewer({ roles: [SPONSOR_ROLE] }, vars())).toBe(false);
    expect(canWriteAsViewer({ roles: [SPONSOR_ROLE] }, vars({ LOADOUT_IMPERSONATION_WRITES: "1" }))).toBe(false);
  });

  test("other people keep their usual rules", () => {
    expect(canWriteAsViewer({ roles: [] }, vars())).toBe(true);
    expect(canWriteAsViewer({}, vars())).toBe(true);
    const impersonation = { id: "i", actorId: "a", actorName: "A" };
    expect(canWriteAsViewer({ roles: [], impersonation }, vars())).toBe(false);
    expect(canWriteAsViewer({ roles: [], impersonation }, vars({ LOADOUT_IMPERSONATION_WRITES: "1" }))).toBe(true);
  });

  test("each guest has its own reserved address, and lives for 20 minutes", () => {
    expect(sponsorGuestEmail("abc")).toBe("sponsor-abc@guest.loadout.invalid");
    expect(sponsorGuestEmail("abc")).not.toBe(sponsorGuestEmail("abd"));
    expect(isSponsorGuestEmail("sponsor-abc@guest.loadout.invalid")).toBe(true);
    expect(isSponsorGuestEmail("Sponsor-ABC@Guest.Loadout.Invalid")).toBe(true);
    expect(isSponsorGuestEmail("someone@hackclub.com")).toBe(false);
    expect(isSponsorGuestEmail("guest.loadout.invalid@example.com")).toBe(false);
    expect(SPONSOR_TTL_MS).toBe(20 * 60 * 1000);
    expect(sponsorExpiry(new Date("2026-12-20T10:00:00Z")).toISOString()).toBe("2026-12-20T10:20:00.000Z");
  });
});
