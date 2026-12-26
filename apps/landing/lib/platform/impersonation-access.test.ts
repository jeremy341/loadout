import { beforeEach, describe, expect, mock, test } from "bun:test";
import * as realImpersonation from "./impersonation";

// Impersonation is for seeing a builder's dashboard. A subject who holds staff roles must not lend them to the person acting:
// server actions for the desk can be posted on the participant host, where the impersonated account is the viewer.
let roles: string[] = [];

mock.module("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "impersonation-token" }) }),
  headers: async () => new Headers({ host: "localhost:3011" }),
}));
mock.module("./impersonation", () => ({
  ...realImpersonation,
  readImpersonation: async () => ({
    id: "imp-1",
    expiresAt: new Date(Date.now() + 60_000),
    actor: { id: "staff-1", displayName: "Staff" },
    subject: { id: "subject-1", email: "subject@example.test", displayName: "Subject", bannedAt: null, roles: roles.map((role) => ({ role })) },
  }),
}));

const { readViewer } = await import("./session");
const { getAccess } = await import("@/reviewer-dash/lib/guard");
const { loadExpeditionPanel } = await import("./expedition-actions");

beforeEach(() => {
  roles = ["reviewer", "fulfiller", "second_pass"];
});

describe("acting as a member of staff", () => {
  test("the viewer is the subject, without the subject's staff access", async () => {
    const viewer = await readViewer();

    expect(viewer?.id).toBe("subject-1");
    expect(viewer?.impersonation?.actorId).toBe("staff-1");
    expect(viewer?.roles).toEqual(roles);
    expect(viewer?.access).toBeNull();
  });

  test("the desk guard does not rebuild that access from the subject's roles", async () => {
    expect(await getAccess()).toBeNull();
  });
});

// The project page mounts this panel on every visit, hidden tabs included, so a view that may not write still has to be able to read it.
describe("a read-only view of a builder's project", () => {
  test("loads the Expedition panel", async () => {
    roles = [];
    const env: Record<string, string | undefined> = process.env;
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      expect(await loadExpeditionPanel("project-1")).toEqual({ availability: "closed" });
    } finally {
      env.NODE_ENV = previous;
    }
  });
});
