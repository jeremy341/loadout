import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "@/lib/platform/db";
import * as realGate from "@/lib/platform/eligibility-gate";
import * as realRateLimit from "@/lib/platform/rate-limit-db";
import * as realSession from "@/lib/platform/session";

// The upload route's refusals, with uploads switched on. CI runs the browser suite with uploads off, where every same-origin
// request answers 404 before the checks below, so they are proven here.
let viewer: { id: string } | null = { id: "builder" };
type Row = { id: string; ownerId: string; status: string };
let projects: Row[] = [];
// Answers by the filter the route sends, so a lookup that stops naming the owner finds someone else's project.
const findProject = async ({ where }: { where: { id?: string; ownerId?: string } }) =>
  projects.find((row) => (where.id === undefined || row.id === where.id) && (where.ownerId === undefined || row.ownerId === where.ownerId)) ?? null;
mock.module("@/lib/platform/session", () => ({ ...realSession, readViewer: async () => viewer, canWriteAsViewer: () => true }));
mock.module("@/lib/platform/eligibility-gate", () => ({ ...realGate, admissionRefusal: async () => null }));
mock.module("@/lib/platform/rate-limit-db", () => ({ ...realRateLimit, checkLimit: async () => ({ ok: true }) }));
mock.module("@/lib/platform/db", () => ({ ...realDb, db: () => ({ project: { findFirst: findProject } }) }));

const { POST } = await import("./route");

const before = process.env.LOADOUT_UPLOADS;
afterAll(() => {
  if (before === undefined) delete process.env.LOADOUT_UPLOADS;
  else process.env.LOADOUT_UPLOADS = before;
  mock.module("@/lib/platform/session", () => realSession);
  mock.module("@/lib/platform/eligibility-gate", () => realGate);
  mock.module("@/lib/platform/rate-limit-db", () => realRateLimit);
  mock.module("@/lib/platform/db", () => realDb);
  mock.restore();
});

function upload(fields: { kind?: string; projectId?: string; origin?: string } = {}): Request {
  const form = new FormData();
  form.set("projectId", fields.projectId ?? "project");
  form.set("kind", fields.kind ?? "photo");
  form.set("file", new File([new Uint8Array([0xff, 0xd8, 0xff])], "x.jpg", { type: "image/jpeg" }));
  return new Request("https://loadout.example/api/journal-media", {
    method: "POST",
    headers: { origin: fields.origin ?? "https://loadout.example" },
    body: form,
  });
}

const answer = async (request: Request) => {
  const response = await POST(request);
  return { status: response.status, ...((await response.json()) as { error?: string }) };
};

describe("journal media upload refusals", () => {
  beforeEach(() => {
    process.env.LOADOUT_UPLOADS = "true";
    viewer = { id: "builder" };
    projects = [{ id: "someone-elses", ownerId: "another", status: "draft" }];
  });

  test("another origin is refused first", async () => {
    expect(await answer(upload({ origin: "https://attacker.example" }))).toEqual({ status: 403, error: "That request did not come from this site." });
  });

  test("with uploads off nothing is accepted", async () => {
    delete process.env.LOADOUT_UPLOADS;
    expect(await answer(upload())).toEqual({ status: 404, error: "Uploads are turned off." });
  });

  test("a visitor with no session is asked to sign in", async () => {
    viewer = null;
    expect(await answer(upload())).toEqual({ status: 401, error: "Sign in first." });
  });

  test("a kind that is neither photo nor cover is refused", async () => {
    expect(await answer(upload({ kind: "video" }))).toEqual({ status: 400, error: "Say whether this is a photo or a cover." });
  });

  test("a project the viewer does not own is not found", async () => {
    expect(await answer(upload({ projectId: "someone-elses" }))).toEqual({ status: 404, error: "That project was not found." });
  });

  test("a locked project takes no upload", async () => {
    projects = [{ id: "project", ownerId: "builder", status: "in-review" }];
    expect((await answer(upload())).status).toBe(409);
  });
});
