import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TeamDataNote } from "../app/_components/TeamDataNote";
import { TEAM_SAMPLE_NOTE } from "./teamNote";

// Structure checks for the people pages: the team notice beside the edit controls, one team log, one Reviewer pay card, and the gates the
// people files keep. They read the sources, like lib/reviewer/route-matrix.test.ts, because a page needs a request to render.
const APP = join(import.meta.dir, "..", "..");
const read = (file: string) => readFileSync(join(APP, file), "utf8");
const DESK = "app/(reviewer)/reviewer";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(name) && !name.endsWith(".test.ts")) out.push(relative(APP, full).replaceAll("\\", "/"));
  }
  return out;
}

describe("the team notice", () => {
  test("opens like the other sample notices and says what the code does", () => {
    const html = renderToStaticMarkup(createElement(TeamDataNote));
    expect(html).toContain("<strong>Sample data.</strong>");
    expect(html).toContain(TEAM_SAMPLE_NOTE);
    expect(TEAM_SAMPLE_NOTE).toContain("reset when the server restarts");
    expect(TEAM_SAMPLE_NOTE).toContain("saved to the account");
  });

  test("it is there beside the edit controls on Team and roles and a reviewer's page", () => {
    for (const file of [`${DESK}/admins/page.tsx`, `${DESK}/reviewers/[id]/page.tsx`]) {
      expect(read(file), file).toContain("<TeamDataNote");
    }
  });
});

describe("one place to add or remove staff", () => {
  // Owner decision, 21 Dec 2026: Team & roles adds and removes helpers, reviewers and fulfillers. The other people pages only list them.
  test("Team & roles has the add and remove actions for helpers, reviewers and fulfillers", () => {
    const admins = read(`${DESK}/admins/page.tsx`);
    for (const action of ["addHelperAction", "removeHelperAction", "addReviewer", "addFulfillerAction", "removeFulfillerAction"]) expect(admins, action).toContain(action);
  });

  test("Tickets, Reviewers and Fulfillers add or remove nobody", () => {
    for (const file of [`${DESK}/tickets/page.tsx`, `${DESK}/reviewers/page.tsx`, `${DESK}/fulfillers/page.tsx`]) {
      const source = read(file);
      for (const word of ["addHelperAction", "removeHelperAction", "addReviewer", "Fulfiller(", "RosterFulfiller", "<form"]) expect(source, `${file}: ${word}`).not.toContain(word);
    }
    expect(read(`${DESK}/fulfillers/page.tsx`)).toContain('href="/admins"');
  });
});

describe("no duplicates", () => {
  test("the team log is shown on one page only, and Reviewers links to it", () => {
    const users = walk(join(APP, DESK)).filter((file) => read(file).includes("<TeamLog"));
    expect(users).toEqual([`${DESK}/admins/page.tsx`]);
    expect(read(`${DESK}/reviewers/page.tsx`)).toContain('href="/admins#team-log"');
    expect(read(`${DESK}/admins/page.tsx`)).toContain('id="team-log"');
  });

  test("Reviewer pay is not a card on Team and roles; it is a link to /review/pay", () => {
    const admins = read(`${DESK}/admins/page.tsx`);
    expect(admins).not.toContain('title="Reviewer pay"');
    expect(admins).not.toContain("Save reviewer pay");
    expect(admins).toContain('href="/review/pay"');
  });
});

describe("the gates the people files keep", () => {
  test("every people page and action still asks for the owner role through requirePage", () => {
    for (const file of [`${DESK}/players/page.tsx`, `${DESK}/players/[id]/page.tsx`, `${DESK}/reviewers/page.tsx`, `${DESK}/reviewers/[id]/page.tsx`, `${DESK}/admins/page.tsx`]) {
      expect(read(file), file).toContain('requirePage("owner")');
    }
  });

  test("a function of a use-server file never takes an access object, so none can be posted with a forged one", () => {
    const files = walk(join(APP, "reviewer-dash/app")).filter((file) => /^"use server"/m.test(read(file).slice(0, 40)));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const exported = read(file).match(/export (?:async )?function \w+\(([^)]*)\)/g) ?? [];
      for (const signature of exported) expect(signature, `${file}: ${signature}`).not.toMatch(/\b(?:Admin|Reviewer)Access\b/);
    }
  });

  test("setTeamPerms lives in a plain module", () => {
    const plain = read("reviewer-dash/lib/teamPerms.ts");
    expect(plain.trimStart().startsWith('"use server"')).toBe(false);
    expect(plain).toContain("export async function setTeamPerms");
    for (const file of ["reviewer-dash/app/actions-people.ts", "reviewer-dash/app/actions-roles.ts"]) {
      expect(read(file), file).not.toMatch(/export (?:async )?function setTeamPerms/);
    }
  });

  test("a real account's name, email and erasure are refused in the action, whatever the page showed", () => {
    const actions = read("reviewer-dash/app/actions-people.ts");
    const info = actions.slice(actions.indexOf("export async function updatePlayerInfo"), actions.indexOf("export async function deletePlayerAccount"));
    const erase = actions.slice(actions.indexOf("export async function deletePlayerAccount"), actions.indexOf("export async function warnPlayer"));
    expect(info).toContain("!playerById(userId)");
    expect(erase).toContain("!playerById(userId)");
    expect(info.indexOf("requirePage")).toBeGreaterThanOrEqual(0);
  });

  test("the impersonation gate difference is explained next to the action (M2)", () => {
    const action = read(`${DESK}/players/[id]/impersonate.ts`);
    expect(action).toContain("audit item M2");
    expect(action).toContain("Neither side changes who may impersonate");
  });

  test("team roles are named the same way on Team and roles and on a reviewer's page", () => {
    const admins = read(`${DESK}/admins/page.tsx`);
    const reviewer = read(`${DESK}/reviewers/[id]/page.tsx`);
    for (const label of ["Final reviewer", "Edits submissions"]) {
      expect(admins, label).toContain(label);
      expect(reviewer, label).toContain(label);
    }
    expect(admins).not.toContain("Edit submission<");
    for (const title of ["Owners", "Reviewers", "Integrity reviewers", "Helpers", "Fulfillers", "Moderators", "Fulfilment leads"]) expect(admins, title).toContain(`label: "${title}"`);
  });

  test("Act as this builder is owner-only on the page and keeps the documented owner-or-admin gate in the action", () => {
    // M2 in the audit: the page is owner-only and the action also lets an admin-marker holder in. That is the owner's access matrix
    // (lib/platform/impersonation.ts), not a gap, and it is kept. Aligning the page to the action would widen who can open the page.
    expect(read(`${DESK}/players/[id]/page.tsx`)).toContain('requirePage("owner")');
    const action = read(`${DESK}/players/[id]/impersonate.ts`);
    expect(action).toContain('requireAccess("reviewer")');
    expect(action).toContain("startImpersonation");
  });
});
