// The desk's project pages for real ships, against a real database, with accounts no seed knows. Only the session and the router are
// stood in.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { db } from "@/lib/platform/db";
import * as realNavigation from "next/navigation";
import * as realGuard from "@/reviewer-dash/lib/guard";

let viewerId = "";
mock.module("next/navigation", () => ({ ...realNavigation, usePathname: () => "/reviewer/projects", useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }) }));
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  requirePage: async () => ({
    session: { personId: viewerId, slackId: viewerId, name: "Desk viewer" },
    isOwner: false,
    isReviewer: true,
    canSecondPass: false,
    canFraudReview: false,
    reviewQueues: "both",
  }),
}));

const RUN = `desk-project-${Date.now().toString(36)}`;
const NOTE = "The parser and the flash layout are both yours, well documented.";
const INTERNAL = "Commit history matches the journal entries.";
const ids = { reviewer: "", owner: "", joined: "", invited: "" };
const projects: string[] = [];
let approved = 0;
let waiting = 0;

// The pages hold async components behind Suspense, so the whole stream is awaited. React's comment separators are dropped.
async function render(page: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

async function detail(seq: number): Promise<string> {
  const Page = (await import("./[id]/page")).default;
  return render(await Page({ params: Promise.resolve({ id: String(seq) }), searchParams: Promise.resolve({}) }));
}

async function list(): Promise<string> {
  const Page = (await import("./page")).default;
  return render(await Page({ searchParams: Promise.resolve({ q: RUN }) }));
}

const section = (html: string, title: string): string => html.slice(html.indexOf(title));

describe.skipIf(!process.env.DATABASE_URL)("a real ship's project pages", () => {
  beforeAll(async () => {
    const names = { reviewer: "Ines Caetano", owner: "Rui Sampaio", joined: "Noor Haddad", invited: "Tomas Vrba" };
    for (const key of Object.keys(names) as (keyof typeof names)[])
      ids[key] = (await db().person.create({ data: { email: `${RUN}-${key}@example.test`, displayName: names[key] }, select: { id: true } })).id;
    const ship = async (title: string, status: string) => {
      const row = await db().project.create({
        data: { ownerId: ids.owner, title, track: "Tools", status, submittedAt: new Date(), firstShippedAt: new Date() },
        select: { id: true, seq: true },
      });
      projects.push(row.id);
      return row;
    };
    const done = await ship(`${RUN} approved`, "approved");
    approved = done.seq;
    waiting = (await ship(`${RUN} waiting`, "submitted")).seq;
    for (const [personId, status] of [[ids.joined, "accepted"], [ids.invited, "invited"]] as const)
      await db().projectCollaborator.create({ data: { projectId: done.id, personId, status, invitedById: ids.owner } });
    await db().auditEvent.create({
      data: {
        actorId: ids.reviewer,
        action: "review.verdict",
        targetType: "project",
        targetId: done.id,
        reason: NOTE,
        after: { verdict: "approved", claimedMinutes: 600, approvedMinutes: 540, auditNote: INTERNAL },
      },
    });
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: Object.values(ids) } } });
  });

  test("an approved ship shows its justification and its history", async () => {
    viewerId = ids.reviewer;
    const html = await detail(approved);
    const justifications = section(html, "Review justifications");
    for (const text of ["Ines Caetano", NOTE, INTERNAL, "10h claimed", "9h credited"]) expect(justifications).toContain(text);
    const history = section(html, "Review history");
    expect(history).toContain("Approved");
    expect(history).toContain("Ines Caetano");
    expect(html).not.toContain("Not reviewed yet");
  });

  test("a ship nobody has decided says so", async () => {
    viewerId = ids.reviewer;
    const html = await detail(waiting);
    expect(html).toContain("No review justifications recorded yet");
    expect(html).toContain("Not reviewed yet");
  });

  test("a member of the team sees who decided, not what was written for staff", async () => {
    viewerId = ids.joined;
    const html = await detail(approved);
    expect(section(html, "Review history")).toContain("Ines Caetano");
    expect(html).not.toContain("Review justifications");
    expect(html).not.toContain(NOTE);
    expect(html).not.toContain(INTERNAL);
  });

  test("the list counts the accepted teammates", async () => {
    viewerId = ids.reviewer;
    const html = await list();
    expect(html).toContain(`${RUN} approved`);
    expect(html.match(/\+1 teammate/g)).toHaveLength(1);
    expect(html).not.toContain("teammates");
  });
});
