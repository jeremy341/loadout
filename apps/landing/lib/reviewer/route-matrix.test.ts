import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { landingFor, resolveAccess, satisfies, type ReviewerAccess } from "./access";
import { ROUTES, mayOpen, type GuardArg, type RouteEntry } from "./route-matrix";
import { buildNav } from "../../reviewer-dash/app/_ui/nav";
import type { AdminAccess } from "../../reviewer-dash/lib/roles";

const APP = join(import.meta.dir, "..", "..");
const rel = (file: string) => relative(APP, file).split(sep).join("/");

function walk(dir: string, names: string[]): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : walk(path, names);
    return names.includes(name) ? [path] : [];
  });
}

// The catch-all only answers with the desk's own 404, so it has no role to state. A test below holds it to that.
const NOT_FOUND_PAGE = "app/(reviewer)/reviewer/[...missing]/page.tsx";
const pageFiles = walk(join(APP, "app", "(reviewer)", "reviewer"), ["page.tsx"])
  .map(rel)
  .filter((file) => file !== NOT_FOUND_PAGE);
// API routes without a reviewer-role guard. Each one is named with its handler-level access rule; new routes must be classified intentionally.
const NON_REVIEWER_API_ROUTES = new Set([
  "app/api/health/route.ts", // liveness check; it returns no user or staff data
  // The staff MCP endpoint takes a personal MCP token, not the session, and re-checks the role per tool (reviewer-dash/lib/mcp).
  "app/api/mcp/route.ts",
  "app/api/health/ready/route.ts", // readiness status and missing config names only
  "app/api/review/queue/route.ts", // public participant queue
  "app/api/auth/hackclub/start/route.ts", // starts the Hack Club Auth sign-in (no session yet)
  "app/api/auth/hackclub/callback/route.ts", // finishes it (it creates the session)
  "app/api/auth/hackatime/start/route.ts", // starts a consented participant link from an existing session
  "app/api/auth/hackatime/callback/route.ts", // completes a participant link and requires the initiating session
  "app/api/auth/signout/route.ts", // ends the session; same-origin POST, no role guard needed
  "app/api/auth/platform-gate/route.ts", // checks the shared platform password before Hack Club Auth starts (no session yet)
  "app/api/auth/sponsor/route.ts", // checks the shared sponsor password and opens a sponsor guest session (no session yet)
  // Participant routes, not reviewer routes: each checks the signed in builder and the project owner itself (journal photos and covers).
  "app/api/journal-media/route.ts", // POST: the owner uploads a photo or cover
  "app/api/journal-media/[id]/route.ts", // GET: a signed in builder reads an image; DELETE: the owner removes it
  // One photo of a publicly shared journal: the link's secret token is the permission (lib/platform/journal-share-data.ts).
  "app/api/journals/[projectId]/[token]/media/[mediaId]/route.ts",
  // Cron jobs, not reviewer routes: each one answers only a Bearer CRON_SECRET request and 403s while the env is unset
  // (lib/platform/jobs and lib/platform/fraud own the guard; lib/platform/public-routes.ts lists them for the /api classifier).
  "app/api/cron/[job]/route.ts", // the job runner for every scheduled job (lib/platform/jobs/registry.ts)
  "app/api/fraud-outcome/route.ts", // signed webhook: verifies an HMAC shared secret, no role guard, 503 while unconfigured
  "app/api/code-host/route.ts", // signed code host webhook: verifies an HMAC over the raw body, no role guard, 503 while unconfigured
]);
// The public read-only API (/api/v1) is guarded by personal API keys, not roles; lib/platform/api-v1/routes.test.ts checks every one of its routes.
// The Slack bot's internal routes (app/api/internal/bot) take the bot's service key, not a role; lib/platform/public-routes.ts lists them.
const apiFiles = walk(join(APP, "app", "api"), ["route.ts"])
  .map(rel)
  .filter((file) => !NON_REVIEWER_API_ROUTES.has(file) && !file.startsWith("app/api/v1/") && !file.startsWith("app/api/internal/bot/"));

// What a file's own guard call asks for, read from the source. Pages call requirePage (Pixl's copies) or requireAccess (older ones); routes
// call reviewApi or guardedRoute.
function guardIn(file: string, kind: "page" | "api"): GuardArg | null {
  const source = readFileSync(join(APP, file), "utf8");
  const match =
    kind === "page"
      ? source.match(/require(?:Access|Page)\(\s*((?:"[a-z_]*")|(?:\{[^}]*\}))?\s*\)/)
      : source.match(/(?:reviewApi|guardedRoute)(?:<[\s\S]*?>)?\(\s*"[^"]+"\s*,\s*("[a-z_]+"|\{[^}]*\})/);
  if (!match) {
    // The tickets routes guard with helperOnly() (helpers and owners).
    if (kind === "api" && /helperOnly()/.test(source)) return "helper";
    return null;
  }
  const arg = (match[1] ?? "").trim();
  if (arg === "") return "staff";
  if (arg.startsWith("{")) {
    if (arg.includes("second_pass")) return { review: "second_pass" };
    if (arg.includes("fraud")) return { review: "fraud" };
    throw new Error(`unknown requirement ${arg} in ${file}`);
  }
  return arg.replace(/"/g, "") as GuardArg;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

describe("the matrix covers every route, and only real ones", () => {
  test("every page.tsx under the reviewer tree has an entry", () => {
    const listed = new Set(ROUTES.map((route) => route.file));
    const missing = pageFiles.filter((file) => !listed.has(file));
    expect(missing, `pages with no matrix entry (add them to lib/reviewer/route-matrix.ts): ${missing.join(", ")}`).toEqual([]);
  });

  test("the unlisted catch-all reads nothing and only answers 404", () => {
    const source = readFileSync(join(APP, NOT_FOUND_PAGE), "utf8");
    expect(source.match(/^import .*$/gm)?.map((line) => line.trim())).toEqual(['import { notFound } from "next/navigation";']);
    expect(source).toMatch(/export default function \w+\(\) \{\s*notFound\(\);\s*\}/);
  });

  test("every api route has an entry", () => {
    const listed = new Set(ROUTES.map((route) => route.file));
    const missing = apiFiles.filter((file) => !listed.has(file));
    expect(missing, `api routes with no matrix entry: ${missing.join(", ")}`).toEqual([]);
  });

  test("every entry names a file that exists, and an address no other entry uses", () => {
    const files = new Set([...pageFiles, ...apiFiles]);
    for (const route of ROUTES) expect(files.has(route.file), `${route.path} -> ${route.file}`).toBe(true);
    expect(new Set(ROUTES.map((route) => route.path)).size).toBe(ROUTES.length);
    expect(new Set(ROUTES.map((route) => route.file)).size).toBe(ROUTES.length);
  });

  test("the fulfilment desk is for fulfillers and owners, and only owners manage the roster", () => {
    const desk = ["/fulfillment", "/fulfillment/[ref]", "/fulfillment/label/[ref]", "/fulfillment/airbridge-preview"].map((path) => ROUTES.find((route) => route.path === path));
    const roster = ROUTES.find((route) => route.path === "/fulfillers");
    expect(desk.every(Boolean) && Boolean(roster)).toBe(true);
    const reviewer = resolveAccess({ id: "reviewer", email: "reviewer@example.test" }, { ownerEmails: [], roles: ["reviewer"], secondPassEmails: [] });
    const owner = resolveAccess({ id: "owner", email: "owner@example.test" }, { ownerEmails: ["owner@example.test"], roles: [], secondPassEmails: [] });
    const fulfiller = resolveAccess({ id: "fulfiller", email: "fulfiller@example.test" }, { ownerEmails: [], roles: ["fulfiller"], secondPassEmails: [] });
    const helper = resolveAccess({ id: "helper", email: "helper@example.test" }, { ownerEmails: [], roles: ["helper"], secondPassEmails: [] });
    for (const route of desk) {
      expect(mayOpen(fulfiller, route!)).toBe(true);
      expect(mayOpen(owner, route!)).toBe(true);
      expect(mayOpen(reviewer, route!)).toBe(false);
      expect(mayOpen(helper, route!)).toBe(false);
      expect(mayOpen(null, route!)).toBe(false);
    }
    expect(mayOpen(owner, roster!)).toBe(true);
    expect(mayOpen(fulfiller, roster!)).toBe(false);
  });

  test("the retired desk addresses are not routes any more", () => {
    for (const path of ["/custom-orders", "/custom-orders/[id]", "/fulfillment/label/[id]"]) {
      expect(ROUTES.some((route) => route.path === path)).toBe(false);
    }
  });
});

describe("every route is guarded, and the matrix says what the guard says", () => {
  for (const route of ROUTES) {
    test(`${route.kind} ${route.path}`, () => {
      const found = guardIn(route.file, route.kind);
      expect(found, `${route.file} has no guard call`).not.toBeNull();
      expect(same(found, route.guard), `${route.file} asks for ${JSON.stringify(found)}, the matrix says ${JSON.stringify(route.guard)}`).toBe(true);
    });
  }

  test("no page imports data without a guard", () => {
    for (const file of pageFiles) {
      const source = readFileSync(join(APP, file), "utf8");
      const readsData = /from "@\/reviewer-dash\/lib\/(db|sample|tickets|operations)/.test(source);
      if (readsData) expect(guardIn(file, "page"), `${file} reads data and has no guard`).not.toBeNull();
    }
  });

  test("the guard is never stricter than the access: nobody is stopped by the guard who the page would let in", () => {
    const levels = everyLevel();
    for (const route of ROUTES) {
      for (const level of levels) {
        if (!level.access) continue;
        if (satisfies(level.access, route.access)) expect(satisfies(level.access, route.guard), `${level.name} on ${route.path}`).toBe(true);
      }
    }
  });

  test("a page whose access is stricter than its guard says how the page enforces it", () => {
    for (const route of ROUTES) if (!same(route.access, route.guard)) expect(route.inPage, route.path).toBeTruthy();
  });

  test("no page is open to every role except the settings, MCP access and the search", () => {
    for (const route of ROUTES) {
      if (route.access === "staff") expect(["/settings", "/mcp", "/api/search"], route.path).toContain(route.path);
    }
  });

  test("owner-only tools stay owner-only", () => {
    const ownerOnly = ["/admins", "/reviewers", "/reviewers/[id]", "/players", "/budget", "/shop", "/fulfillers", "/review/macros", "/review/fields", "/review/pay", "/review/erasure", "/review/age-exceptions", "/notify"];
    for (const path of ownerOnly) expect(ROUTES.find((route) => route.path === path)?.access, path).toBe("owner");
  });

  test("the Moderation pages are for moderators (and owners), nobody else", () => {
    for (const path of ["/reports", "/reports/[id]", "/violations", "/bans"]) expect(ROUTES.find((route) => route.path === path)?.access, path).toBe("moderator");
  });
});

// ---- the levels ----
type Level = { name: string; roles: string[]; email: string; access: ReviewerAccess | null };
const OWNERS = ["owner@loadout.test"];
function everyLevel(): Level[] {
  const defs: [string, string[], string][] = [
    ["owner", [], "owner@loadout.test"],
    ["owner with no_review", ["no_review"], "owner@loadout.test"],
    ["reviewer", ["reviewer"], "r@loadout.test"],
    ["final reviewer", ["reviewer", "second_pass"], "f@loadout.test"],
    ["hardware-only reviewer", ["reviewer", "reviewer_hardware_only"], "h@loadout.test"],
    ["software-only reviewer", ["reviewer", "reviewer_software_only"], "s@loadout.test"],
    ["integrity reviewer", ["fraud_review"], "i@loadout.test"],
    ["helper", ["helper"], "he@loadout.test"],
    ["fulfiller", ["fulfiller"], "fu@loadout.test"],
    ["moderator", ["moderator"], "m@loadout.test"],
    ["fulfilment lead", ["fulfilment_lead"], "fl@loadout.test"],
    ["builder", [], "b@loadout.test"],
  ];
  return defs.map(([name, roles, email]) => ({ name, roles, email, access: resolveAccess({ id: email, email }, { ownerEmails: OWNERS, roles }) }));
}
const toAdmin = (access: ReviewerAccess): AdminAccess => ({ ...access, session: { slackId: "x", personId: "p1", name: "X" } });

// What each level may open, by address. A route is in the set when the matrix says the level gets it.
const opens = (level: Level) => ROUTES.filter((route) => route.kind === "page" && mayOpen(level.access, route)).map((route) => route.path);

describe("what each level may open (from the matrix)", () => {
  const by = (name: string) => everyLevel().find((level) => level.name === name) as Level;

  test("an owner may open every page", () => {
    expect(opens(by("owner")).length).toBe(ROUTES.filter((route) => route.kind === "page").length);
    expect(opens(by("owner with no_review")).length).toBe(opens(by("owner")).length);
  });

  test("a reviewer opens the review area and projects, and no owner page", () => {
    const paths = opens(by("reviewer"));
    for (const path of ["/review", "/review/reviewed", "/review/stats", "/review/guidelines", "/review/[id]", "/projects", "/projects/[id]", "/settings", "/mcp"]) expect(paths).toContain(path);
    for (const path of ["/", "/players", "/admins", "/review/spot-check", "/review/proposed-bans", "/review/log", "/review/audit", "/review/fraud-reviews", "/tickets", "/fulfillment", "/budget"]) expect(paths).not.toContain(path);
  });

  test("a final reviewer adds Spot check and the fraud tab, nothing else", () => {
    const reviewer = new Set(opens(by("reviewer")));
    const extra = opens(by("final reviewer")).filter((path) => !reviewer.has(path));
    expect(extra.sort()).toEqual(["/review/fraud-reviews", "/review/spot-check"]);
  });

  test("queue-limited reviewers open the same pages as a reviewer (the queue is narrowed inside the pages and actions)", () => {
    expect(opens(by("hardware-only reviewer")).sort()).toEqual(opens(by("reviewer")).sort());
    expect(opens(by("software-only reviewer")).sort()).toEqual(opens(by("reviewer")).sort());
  });

  test("the integrity reviewer opens the integrity tab, the settings and MCP access, nothing else", () => {
    expect(opens(by("integrity reviewer")).sort()).toEqual(["/mcp", "/review/fraud-reviews", "/settings"].sort());
  });

  test("a helper opens Tickets and a fulfiller opens the order pages, nothing else", () => {
    expect(opens(by("helper")).sort()).toEqual(["/mcp", "/settings", "/tickets"].sort());
    expect(opens(by("fulfiller")).sort()).toEqual(["/fulfillment", "/fulfillment/[ref]", "/fulfillment/label/[ref]", "/fulfillment/airbridge-preview", "/mcp", "/settings"].sort());
  });

  test("a moderator opens the Moderation pages, the settings and MCP access, nothing else", () => {
    expect(opens(by("moderator")).sort()).toEqual(["/bans", "/mcp", "/reports", "/reports/[id]", "/settings", "/violations"].sort());
  });

  test("a fulfilment lead opens what a fulfiller opens: the lead steps are actions on the desk, not pages", () => {
    expect(opens(by("fulfilment lead")).sort()).toEqual(opens(by("fulfiller")).sort());
  });

  test("a builder and nobody open nothing: the matrix has no access for them", () => {
    expect(by("builder").access).toBeNull();
    expect(opens(by("builder"))).toEqual([]);
  });

  test("a person with a role who is turned away lands on their own page; the landing pages exist in the matrix", () => {
    for (const level of everyLevel()) {
      if (!level.access) continue;
      const landing = landingFor(level.access);
      const route = ROUTES.find((entry) => entry.path === landing);
      expect(route, `${level.name} lands on ${landing}`).toBeDefined();
      expect(mayOpen(level.access, route as RouteEntry), `${level.name} may open their own landing page ${landing}`).toBe(true);
    }
  });
});

// ---- the nav the site really draws (Pixl's, edited for LOADOUT) ----
describe("the nav offers each level only pages it may open", () => {
  const links = (access: ReviewerAccess) => {
    const nav = buildNav(toAdmin(access));
    return [...nav.primary, ...nav.groups.flatMap((group) => group.items)];
  };

  for (const level of everyLevel()) {
    if (!level.access) continue;
    const access = level.access;
    test(level.name, () => {
      for (const item of links(access)) {
        const route = ROUTES.find((entry) => entry.path === item.href.split("?")[0]);
        expect(route, `${level.name}: nav link ${item.href} has no page in the matrix`).toBeDefined();
        expect(mayOpen(access, route as RouteEntry), `${level.name} is offered ${item.href} but may not open it`).toBe(true);
      }
      const hrefs = links(access).map((item) => item.href);
      expect(new Set(hrefs).size, `${level.name}: a link appears twice`).toBe(hrefs.length);
    });
  }

  test("what the bar shows per level", () => {
    const labels = (name: string) => buildNav(toAdmin(everyLevel().find((level) => level.name === name)?.access as ReviewerAccess)).primary.map((item) => item.label);
    expect(labels("owner")).toEqual(["Overview", "Review", "Projects", "Tickets", "Fulfilment", "Shop", "Grants", "Fulfillers"]);
    expect(labels("reviewer")).toEqual(["Review", "Projects"]);
    expect(labels("final reviewer")).toEqual(["Review", "Projects"]);
    expect(labels("hardware-only reviewer")).toEqual(["Review", "Projects"]);
    expect(labels("integrity reviewer")).toEqual(["Fraud reviews"]);
    expect(labels("helper")).toEqual(["Tickets"]);
    expect(labels("fulfiller")).toEqual(["Fulfilment"]);
    expect(labels("moderator")).toEqual(["Moderation"]);
    expect(labels("fulfilment lead")).toEqual(["Fulfilment"]);
  });

  test("only an owner has the rail groups", () => {
    for (const level of everyLevel()) {
      if (!level.access) continue;
      const groups = buildNav(toAdmin(level.access)).groups;
      if (level.access.isOwner) expect(groups.length).toBeGreaterThan(0);
      else expect(groups, level.name).toEqual([]);
    }
  });

  test("the owner's rail offers every owner page that has a place in it, and no page that does not exist", () => {
    const owner = everyLevel()[0].access as ReviewerAccess;
    const paths = new Set(ROUTES.filter((route) => route.kind === "page").map((route) => route.path));
    for (const item of links(owner)) expect(paths.has(item.href.split("?")[0]), item.href).toBe(true);
  });
});
