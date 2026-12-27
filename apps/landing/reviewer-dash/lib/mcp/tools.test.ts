import { describe, expect, test } from "bun:test";
import type { McpServer } from "@modelcontextprotocol/server";
import type { BanRow, JournalRow, ProjectRow, ShippedProject } from "../db";
import type { AdminAccess } from "../roles";
import { DEFAULT_PAY } from "@/lib/platform/pay-settings";
import { testAccess } from "./testAccess";
import { TOOLS, registerMcpTools, toolsFor, type McpCallEvent, type McpSources } from "./tools";

// Ported from Pixl's lib/mcp/tools.test.ts: visibility per role, a dirty-row test per tool that returns builder data, the review scope
// rules and the confirm step. The tools run against stub sources, and registerMcpTools against a stub server that keeps the handlers,
// so the role and guideline checks of the real wrapper are what is tested.

const NOW = Date.parse("2026-12-21T12:00:00Z");
const SECRET = "s".repeat(40);

const owner = () => testAccess("p-owner", [], { owner: true });
const reviewer = (roles: string[] = []) => testAccess("p-rev", ["reviewer", ...roles]);
const helper = () => testAccess("p-help", ["helper"]);
const fulfiller = () => testAccess("p-ful", ["fulfiller"]);
const integrity = () => testAccess("p-int", ["fraud_review"]);

// Everything a row may carry that no tool may return, for any role.
const SECRETS = {
  real_name: "Jane Legal Doe",
  first_name: "Jane",
  last_name: "Doe",
  email: "jane@example.com",
  birthday: "2010-05-01",
  address_line1: "1 Secret Lane",
  address_city: "Burlington",
  address_postal: "05401",
  slack_id: "U01234567AB",
  hackatime_token: "secret-token",
  review_note: "staff-only note",
  ai_review_summary: "AI says something",
  reject_reason: "reject reason",
  hold_reason: "hold reason",
};
const SECRET_VALUES = Object.values(SECRETS);

function expectClean(out: unknown) {
  const text = JSON.stringify(out);
  for (const value of SECRET_VALUES) expect(text).not.toContain(value);
}

function project(over: Partial<ProjectRow> = {}): ProjectRow & { users: Record<string, unknown> } {
  return {
    ...(SECRETS as unknown as ProjectRow),
    id: 100001,
    user_id: "p-builder",
    name: "  Weather clock\u001b[31m\u202e  ",
    description: "A tiny weather clock",
    repo_url: "https://github.com/example/clock",
    demo_url: "javascript:alert(1)",
    hackatime_projects: [],
    hackatime_seconds: 7200,
    status: "shipped",
    approved_hours: 2,
    kind: "software",
    track: "Tools",
    project_type: "web",
    is_update: false,
    shipped_at: "2026-12-20T10:00:00Z",
    created_at: "2026-12-01T10:00:00Z",
    archived_at: null,
    rejected_at: null,
    banned_at: null,
    ai_review_status: "done",
    ...over,
    users: { ...SECRETS, display_name: "kestrel" },
  } as ProjectRow & { users: Record<string, unknown> };
}

const journal: JournalRow = {
  id: 1,
  project_id: 100001,
  user_id: "p-builder",
  title: "Day one",
  content: "Wired the display",
  hours: 2,
  approved_hours: null,
  deflation_reason: "deflated for a reason",
  created_at: "2026-12-10T10:00:00Z",
  edited_at: null,
};

function queueRow(over: Partial<ShippedProject> = {}): ShippedProject {
  return {
    ...(project() as unknown as ShippedProject),
    hours: 2,
    hackatimeHours: 2,
    journalHours: 2,
    entries: 1,
    users: { id: "p-builder", display_name: "kestrel", slack_id: "U01234567AB" },
    ...over,
  };
}

type Calls = { propose: unknown[]; lift: unknown[]; claimed: Set<string> };

const found = <T,>(rows: T[], total = rows.length) => ({ rows, total });

const HANDLES: Record<string, string> = { "p-builder": "kestrel", "p-banned": "heron", "p-a": "otter", "p-rev": "otter", "p-other": "heron", "p-team": "Tamsin" };

function sources(over: Partial<McpSources> = {}, calls: Calls = { propose: [], lift: [], claimed: new Set() }): McpSources {
  return {
    now: () => NOW,
    handles: async (ids) => new Map(ids.flatMap((id) => (HANDLES[id] ? [[id, HANDLES[id]!] as const] : []))),
    overview: async () => ({ source: "live", stats: { players: 3, projects: 2 } }),
    shippedQueue: async () => [queueRow(), queueRow({ id: 100002, name: "Other", claimedBy: "someone" })],
    laterStages: async () => ({ secondPass: 4, proposedBans: 1 }),
    project: async (id) => (id === 100001 ? { project: project(), journals: [journal] } : null),
    firstPassAccess: async () => ({ ok: true }),
    shipEvidence: async () => ({
      collaborators: [],
      hackatime: [{ userId: "p-builder", name: SECRETS.real_name, report: { totalSeconds: 5400 } as never }],
      aiCheck: { detail: { humanSeconds: 2700, aiSeconds: 900, summary: SECRETS.ai_review_summary } },
      sinceApproval: false,
    }),
    statsAudits: async () => [
      { ...(SECRETS as object), reviewer: "otter (p-rev)", actor_id: "p-rev", project_id: 1, verdict: "approved", approved_hours: 3, total_seconds: 100, created_at: "2026-12-20T00:00:00Z", audit_note: SECRETS.review_note },
      { reviewer: "heron (p-other)", project_id: 2, verdict: "needs_changes", approved_hours: null, total_seconds: 0, created_at: "2026-11-01T00:00:00Z" },
    ] as never,
    reviewerEarnings: async () => new Map([["otter (p-rev)", 6]]),
    teamMacros: async () => [{ id: "m1", trigger: "/demo", label: "Demo link", text: "Please add a demo link.", createdById: SECRETS.email } as never],
    reviewFields: async () => [
      { id: "f1", label: "Ran it?", help: "", kind: "checkbox", options: [], required: true, tracks: [], position: 0, archived: false },
      { id: "f2", label: "Old question", help: "", kind: "text", options: [], required: false, tracks: [], position: 1, archived: true },
    ],
    paySettings: async () => ({ ...DEFAULT_PAY, bonusPercent: 200, bonusEndsAt: "2027-01-01T00:00:00Z" }),
    customRequests: async (statuses) => ({
      open: true,
      total: 1,
      rows: [{ ...(SECRETS as object), id: `${statuses[0]}abcdef`, personId: "p-builder", handle: "kestrel", itemName: "Scope\u202e probe", country: "DE", status: statuses[0]!, createdAt: new Date("2026-12-01T00:00:00Z"), updatedAt: new Date("2026-12-19T00:00:00Z") } as never],
    }),
    reviewAudits: async () => [
      { verdict: "approved", created_at: "2026-12-20T00:00:00Z" },
      { verdict: "approved", created_at: "2026-12-01T00:00:00Z" },
      { verdict: "needs_changes", created_at: "2026-10-01T00:00:00Z" },
    ] as never,
    guidelinesVersion: async () => 1,
    tickets: async () => found([
      { msg_ts: "1794759095.100006", description: "Help please", title: "Stuck", status: "open", opened_by_slack_id: "U01234567AB", claimed_by_slack_id: null, closed_by_slack_id: null, closed_at: null, permalink: null, ticket_number: 7 },
    ]),
    deskOrders: async () => found([
      { ref: "lo-1101", kind: "shop", label: "lo-1101", item: "Soldering iron", stage: null, stageLabel: "Waiting", country: "DE", totalOre: 120, budgetCents: 2500, claimerName: null, claimerId: null, claimedByViewer: false, flagged: false, placedAt: new Date("2026-12-19T00:00:00Z"), lastAt: new Date("2026-12-19T00:00:00Z") },
    ]),
    players: async () => found([
      { ...(SECRETS as object), id: "p-builder", display_name: "kestrel", created_at: "2026-11-01T00:00:00Z", live: true, projectCount: 1, violationCount: 0, activeBan: false } as never,
    ]),
    reports: async (status) => found([
      { id: 312, reporter_id: "p-a", target_id: "p-builder", reason: "Copied project", rule: "Originality" as never, subject: "Project: Weather clock", status: "open", handled_by: "", handled_at: null, created_at: "2026-12-18T00:00:00Z", anonymous: false, reporter_name: "otter", target_name: "kestrel" },
      { id: 313, reporter_id: "p-a", target_id: "p-builder", reason: "Old", rule: "Other" as never, subject: "Project: x", status: "resolved", handled_by: "", handled_at: null, created_at: "2026-12-01T00:00:00Z", anonymous: false, reporter_name: "otter", target_name: "kestrel" },
    ].filter((report) => report.status === status)),
    bans: async () => found([
      { id: 1, user_id: "p-builder", reason: "Spam", banned_by: "p-owner", expires_at: null, lifted_at: null, created_at: "2026-12-01T00:00:00Z", users: { id: "p-builder", display_name: "kestrel", real_name: SECRETS.real_name } } as BanRow,
    ]),
    auditEvents: async () => found([
      { at: new Date(NOW), actorId: "p-owner", action: "guard.mcp.loadout_whoami", targetType: "Guard", targetId: "", reason: "result=ok" },
      { at: new Date(NOW), actorId: "p-owner", action: "moderation.ban", targetType: "person", targetId: "p-builder", reason: "free text with jane@example.com" },
    ]),
    team: async () => [{ id: "p-team", owner: false, roles: ["reviewer"] }],
    activeTokens: async () => [],
    person: async (id) => (id === "p-builder" ? { id, activeBans: 0 } : id === "p-banned" ? { id, activeBans: 1 } : null),
    confirmSecret: () => SECRET,
    claimConfirm: async ({ tag }) => {
      if (calls.claimed.has(tag)) return false;
      calls.claimed.add(tag);
      return true;
    },
    releaseConfirm: async (tag) => void calls.claimed.delete(tag),
    confirmsSince: async () => calls.claimed.size,
    proposeBan: async (input) => (calls.propose.push(input), { ok: true, id: 9 }),
    liftBans: async (input) => (calls.lift.push(input), { ok: true, lifted: 1 }),
    ...over,
  };
}

const tool = (name: string) => {
  const found = TOOLS.find((t) => t.name === name);
  if (!found) throw new Error(`no tool ${name}`);
  return found;
};
const run = (name: string, access: AdminAccess, args: Record<string, unknown> = {}, src: McpSources = sources()) =>
  tool(name).run(access, tool(name).input.parse(args) as never, src) as Promise<Record<string, unknown>>;

// A stand-in for the SDK server: keeps each handler so a call goes through the real wrapper (role re-check, guidelines, errors).
function serverFor(access: AdminAccess, src: McpSources, events: McpCallEvent[] = []) {
  const handlers = new Map<string, (args: unknown) => Promise<{ content: { text: string }[]; isError?: boolean }>>();
  const server = { registerTool: (name: string, _meta: unknown, handler: never) => void handlers.set(name, handler) };
  registerMcpTools(server as unknown as McpServer, access, { sources: src, onCall: (e) => void events.push(e) });
  return { handlers, events, call: (name: string, args: Record<string, unknown> = {}) => handlers.get(name)!(args) };
}

describe("visibility per role", () => {
  const names = (access: AdminAccess) => toolsFor(access).map((t) => t.name);

  // Events and community goals are what every builder sees, so any staff role gets them.
  const ANY_STAFF = ["community_goal_progress", "events_active", "events_upcoming", "loadout_whoami"];
  const FULFILMENT = [
    "flagged_orders", "order_claim", "order_cost_check", "order_release", "order_detail", "order_unfulfillments", "orders_open_by_country", "orders_queue",
    "shop_catalog", "shop_discounts", "shop_item_sources", "shop_stock", "stuck_orders", "supplier_link_check",
  ];
  const all = (...more: string[]) => [...ANY_STAFF, ...more].sort();

  test("a helper sees the ticket tools and nothing about projects or builders", () => {
    expect(names(helper()).sort()).toEqual(all("help_desk_health", "ticket_close", "ticket_reply", "ticket_search", "ticket_stats", "tickets_open"));
  });

  test("a reviewer sees the review tools and nothing owner-only", () => {
    const list = names(reviewer());
    expect(list).toContain("review_queue_list");
    expect(list).toContain("review_project_evidence");
    expect(list).not.toContain("tickets_open");
    expect(list).not.toContain("owner_audit_log");
    expect(list).not.toContain("ban_propose");
  });

  test("a fulfiller sees the fulfilment tools only", () => {
    expect(names(fulfiller()).sort()).toEqual(all(...FULFILMENT));
  });

  test("an integrity reviewer with no reviewer grant gets no review tools", () => {
    expect(names(integrity()).sort()).toEqual(all());
  });

  test("an owner sees every tool", () => {
    expect(names(owner()).sort()).toEqual(TOOLS.map((t) => t.name).sort());
  });

  test("a moderator sees the moderation tools only, and may propose a ban but not lift one", () => {
    expect(names(testAccess("p-mod", ["moderator"])).sort()).toEqual(all("ban_propose", "bans_active", "reports_open"));
  });

  test("a fulfilment lead sees what a fulfiller sees", () => {
    expect(names(testAccess("p-lead", ["fulfilment_lead"])).sort()).toEqual(names(fulfiller()).sort());
  });

  test("every write tool is owner-only, except the steps the same role takes on the site, and says it changes data", () => {
    const onSite: Record<string, string> = { ban_propose: "moderator", order_claim: "fulfiller", order_release: "fulfiller", ticket_reply: "helper", ticket_close: "helper" };
    for (const t of TOOLS.filter((t) => t.write)) {
      expect(t.requirement).toBe((onSite[t.name] ?? "owner") as typeof t.requirement);
      expect(t.description.startsWith("CHANGES DATA.")).toBe(true);
    }
  });

  test("the registered list is exactly the role's list", () => {
    const { handlers } = serverFor(reviewer(), sources());
    expect([...handlers.keys()].sort()).toEqual(names(reviewer()).sort());
  });
});

describe("read tools return only allowlisted fields", () => {
  test("review_queue_list leaves out reserved ships and personal fields", async () => {
    const out = await run("review_queue_list", reviewer(), {}, sources({ shippedQueue: async () => [queueRow(), queueRow({ id: 100003, assigned_reviewer_slack_id: "someone-else", assigned_at: new Date(NOW - 3_600_000).toISOString(), status: "shipped" } as never)] }));
    const rows = out.projects as Record<string, unknown>[];
    expect(rows.map((r) => r.id)).toEqual([100001]);
    expect(rows[0]!.name).toBe("Weather clock");
    expect(rows[0]!.author).toBe("kestrel");
    expectClean(out);
  });

  test("a one-queue reviewer always gets their own queue", async () => {
    let asked: string | undefined;
    const out = await run("review_queue_list", reviewer(["reviewer_hardware_only"]), { kind: "software" }, sources({ shippedQueue: async (_v, kind) => ((asked = kind), []) }));
    expect(asked).toBe("hardware");
    expect(out.kind).toBe("hardware");
  });

  test("review_project_evidence drops unsafe links and personal fields", async () => {
    const out = await run("review_project_evidence", reviewer(), { id: 100001 });
    const p = out.project as Record<string, unknown>;
    expect(p.demo_url).toBeNull();
    expect(p.repo_url).toBe("https://github.com/example/clock");
    expect(p.approved_hours).toBeNull();
    expect(JSON.stringify(out)).not.toContain("deflated for a reason");
    expectClean(out);
  });

  test("review_project_evidence hides a ship outside the reviewer's scope, a reserved one, and a missing one alike", async () => {
    const hidden = "No project with that id is visible to your review scope.";
    await expect(run("review_project_evidence", reviewer(["reviewer_hardware_only"]), { id: 100001 })).rejects.toThrow(hidden);
    await expect(run("review_project_evidence", reviewer(), { id: 100001 }, sources({ firstPassAccess: async () => ({ ok: false }) }))).rejects.toThrow(hidden);
    await expect(run("review_project_evidence", reviewer(), { id: 5 })).rejects.toThrow(hidden);
    await expect(
      run("review_project_evidence", reviewer(), { id: 100001 }, sources({ project: async () => ({ project: project({ status: "second_review" }), journals: [] }) })),
    ).rejects.toThrow(hidden);
  });

  test("review_my_activity counts only the last 30 days", async () => {
    const out = await run("review_my_activity", reviewer());
    expect(out.verdicts).toEqual([{ verdict: "approved", last_7d: 1, last_30d: 2 }]);
  });

  test("review_queue_summary shows later stages only to final reviewers, and proposed bans only to owners", async () => {
    expect((await run("review_queue_summary", reviewer())).later_stages).toBeUndefined();
    expect((await run("review_queue_summary", reviewer(["second_pass"]))).later_stages).toEqual({ second_pass: 4 });
    expect((await run("review_queue_summary", owner())).later_stages).toEqual({ second_pass: 4, proposed_bans: 1 });
  });

  test("tickets_open has no Slack ids", async () => {
    const out = await run("tickets_open", helper());
    expect(JSON.stringify(out)).not.toContain("U01234567AB");
    expect((out.tickets as Record<string, unknown>[])[0]!.number).toBe(7);
  });

  test("orders_queue says so when there is no database", async () => {
    await expect(run("orders_queue", fulfiller(), {}, sources({ deskOrders: async () => null }))).rejects.toThrow("no database");
    const out = await run("orders_queue", fulfiller());
    expect((out.orders as Record<string, unknown>[])[0]!.budget_usd).toBe(25);
  });

  test("a cut list says so and how many there are", async () => {
    const asked: unknown[] = [];
    const cut = sources({
      reports: async (status, limit) => {
        asked.push(status, limit);
        return { rows: [], total: 812 };
      },
      tickets: async () => ({ rows: [], total: 0 }),
    });
    const reports = await serverFor(owner(), cut).call("reports_open", { limit: 5 });
    expect(JSON.parse(reports.content[0].text)).toMatchObject({ total: 812, truncated: true });
    // The status and the limit go to the source, so the cut is made after the status filter.
    expect(asked).toEqual(["open", 5]);
    const tickets = await serverFor(owner(), cut).call("tickets_open");
    expect(JSON.parse(tickets.content[0].text)).toMatchObject({ total: 0, truncated: false });
  });

  test("player_find, reports_open and bans_active carry no personal fields", async () => {
    expectClean(await run("player_find", owner(), { query: "kes" }));
    const reports = await run("reports_open", owner());
    expect((reports.reports as unknown[]).length).toBe(1);
    const bans = await run("bans_active", owner());
    expect((bans.bans as unknown[]).length).toBe(1);
    expectClean(bans);
  });

  test("owner_audit_log keeps the guard result and drops free-text reasons", async () => {
    const out = await run("owner_audit_log", owner());
    const events = out.events as Record<string, unknown>[];
    expect(events[0]!.result).toBe("ok");
    expect(events[1]!.result).toBeNull();
    expectClean(out);
  });

  test("loadout_stats says where its figures came from", async () => {
    expect(await run("loadout_stats", owner())).toEqual({ data_source: "live", stats: { players: 3, projects: 2 } });
    expect((await run("loadout_stats", owner(), {}, sources({ overview: async () => ({ source: "unavailable" }) }))).data_source).toBe("unavailable");
  });
});

describe("review settings, stats and custom requests", () => {
  const roles = (name: string) => [helper(), reviewer(), fulfiller(), testAccess("p-mod", ["moderator"]), owner()].map((a) => toolsFor(a).some((t) => t.name === name));

  test("macros, fields and stats are a reviewer's; pay settings and custom requests are an owner's", () => {
    for (const name of ["review_macros", "review_fields", "review_stats"]) expect(roles(name)).toEqual([false, true, false, false, true]);
    for (const name of ["review_pay_settings", "custom_requests"]) expect(roles(name)).toEqual([false, false, false, false, true]);
  });

  test("the review page tools need the guidelines acknowledged", () => {
    for (const name of ["review_macros", "review_fields", "review_stats"]) expect(tool(name).guidelines).toBe(true);
  });

  test("review_pay_settings reports the rates and a running bonus, and needs a database", async () => {
    const out = await run("review_pay_settings", owner());
    expect(out).toMatchObject({ rates_ore: { t1Approve: 2, t2Ban: 2 }, bonus_percent: 100, bonus_active: true });
    await expect(run("review_pay_settings", owner(), {}, sources({ paySettings: async () => null }))).rejects.toThrow("database");
  });

  test("review_macros lists built-in and team macros only by their allowlisted fields", async () => {
    const out = await run("review_macros", reviewer());
    const macros = out.macros as { from: string; trigger: string }[];
    expect(macros.filter((m) => m.from === "team")).toEqual([expect.objectContaining({ trigger: "/demo" })]);
    expect(macros.some((m) => m.from === "built_in" && m.trigger === "/ai")).toBe(true);
    // Not expectClean: the built-in texts hold the word "Does", which contains the surname in SECRETS.
    expect(JSON.stringify(out)).not.toContain(SECRETS.email);
  });

  test("review_fields leaves out archived fields", async () => {
    const out = await run("review_fields", reviewer());
    expect((out.fields as { id: string }[]).map((f) => f.id)).toEqual(["f1"]);
  });

  test("review_stats hides earnings and average time from non-owners", async () => {
    const out = await run("review_stats", reviewer());
    const rows = out.reviewers as Record<string, unknown>[];
    expect(rows.map((r) => r.name)).toEqual(["otter", "heron"]);
    expect(out.your_week).toEqual({ reviews: 1, minimum: 15 });
    for (const row of rows) {
      expect(row).not.toHaveProperty("earned_ore");
      expect(row).not.toHaveProperty("avg_seconds");
    }
    expectClean(out);
    const forOwner = await run("review_stats", owner());
    expect((forOwner.reviewers as Record<string, unknown>[])[0]).toMatchObject({ earned_ore: 6, avg_seconds: 100, hours_approved: 3 });
    expectClean(forOwner);
  });

  test("custom_requests carries no buyer identity and strips unsafe text", async () => {
    const out = await run("custom_requests", owner());
    const text = JSON.stringify(out);
    for (const leak of ["p-builder", "kestrel", "\u202e"]) expect(text).not.toContain(leak);
    expect((out.to_quote as { requests: unknown[] }).requests).toEqual([expect.objectContaining({ ref: "CO-ABCDEF", item: "Scope probe", idle_days: 2 })]);
    expectClean(out);
    await expect(run("custom_requests", owner(), {}, sources({ customRequests: async () => null }))).rejects.toThrow("not connected");
  });

  test("review_project_evidence shows stored hours and the AI share, but no share on your own project", async () => {
    const real = sources({ project: async () => ({ project: project({ id: 100001 }), journals: [journal] }) });
    const out = await run("review_project_evidence", reviewer(), { id: 100001 }, real);
    expect(out.hours).toMatchObject({ hackatime: 1.5, journals: 2 });
    expect(out.ai_share).toMatchObject({ ai_percent: 25, tracked_ai_hours: 0.3 });
    expectClean(out);
    const mine = sources({ project: async () => ({ project: project(), journals: [{ ...journal, user_id: "p-rev" }] }) });
    expect((await run("review_project_evidence", reviewer(), { id: 100001 }, mine)).ai_share).toBeNull();
  });
});

describe("the wrapper", () => {
  test("a reviewer without the guidelines acknowledged is refused review tools", async () => {
    const { call, events } = serverFor(reviewer(), sources({ guidelinesVersion: async () => null }));
    const res = await call("review_queue_list");
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain("guidelines");
    expect(events[0]).toMatchObject({ tool: "review_queue_list", result: "denied" });
  });

  test("a tool error is returned as text and audited as ok; anything else hides the message", async () => {
    const { call, events } = serverFor(owner(), sources({ deskOrders: async () => null, bans: async () => { throw Object.assign(new Error("select * from secret"), { code: "P2021" }); } }));
    const a = await call("orders_queue");
    expect(a.isError).toBe(true);
    const b = await call("bans_active");
    expect(b.content[0]!.text).toContain("database error P2021");
    expect(b.content[0]!.text).not.toContain("select");
    expect(events.map((e) => e.result)).toEqual(["ok", "error"]);
  });
});

describe("write tools need the confirm step", () => {
  const args = { builderId: "p-builder", days: 7, reason: "Copied a project wholesale" };

  test("the first call only previews", async () => {
    const calls: Calls = { propose: [], lift: [], claimed: new Set() };
    const out = await run("ban_propose", owner(), args, sources({}, calls));
    expect(out.applied).toBe(false);
    expect(out.confirm_token).toBeString();
    expect(calls.propose).toEqual([]);
  });

  test("the token applies the exact change once", async () => {
    const calls: Calls = { propose: [], lift: [], claimed: new Set() };
    const src = sources({}, calls);
    const preview = await run("ban_propose", owner(), args, src);
    const applied = await run("ban_propose", owner(), { ...args, confirmToken: preview.confirm_token }, src);
    expect(applied).toEqual({ applied: true, id: 9 });
    expect(calls.propose).toEqual([{ access: expect.objectContaining({ personId: "p-owner", isOwner: true }), actorId: "p-owner", subjectId: "p-builder", reason: args.reason, days: 7 }]);
    await expect(run("ban_propose", owner(), { ...args, confirmToken: preview.confirm_token }, src)).rejects.toThrow("already used");
    expect(calls.propose.length).toBe(1);
  });

  test("a token for another change, another owner or another write is refused", async () => {
    const src = sources();
    const preview = await run("ban_propose", owner(), args, src);
    const token = preview.confirm_token;
    await expect(run("ban_propose", owner(), { ...args, days: 30, confirmToken: token }, src)).rejects.toThrow("invalid");
    await expect(run("ban_propose", owner(), { ...args, reason: "Another reason here", confirmToken: token }, src)).rejects.toThrow("invalid");
    await expect(run("ban_propose", testAccess("p-owner2", [], { owner: true }), { ...args, confirmToken: token }, src)).rejects.toThrow("invalid");
    await expect(run("ban_lift", owner(), { builderId: "p-builder", reason: args.reason, confirmToken: token }, src)).rejects.toThrow("invalid");
  });

  test("an expired token is refused", async () => {
    let now = NOW;
    const src = sources({ now: () => now });
    const preview = await run("ban_propose", owner(), args, src);
    now += 6 * 60_000;
    await expect(run("ban_propose", owner(), { ...args, confirmToken: preview.confirm_token }, src)).rejects.toThrow("expired");
  });

  test("writes are off without the confirm key", async () => {
    await expect(run("ban_propose", owner(), args, sources({ confirmSecret: () => null }))).rejects.toThrow("switched off");
  });

  test("the daily cap is checked after the claim and frees the claim", async () => {
    const calls: Calls = { propose: [], lift: [], claimed: new Set() };
    const src = sources({ confirmsSince: async () => 11 }, calls);
    const preview = await run("ban_propose", owner(), args, src);
    await expect(run("ban_propose", owner(), { ...args, confirmToken: preview.confirm_token }, src)).rejects.toThrow("Daily MCP cap");
    expect(calls.propose).toEqual([]);
    expect(calls.claimed.size).toBe(0);
  });

  test("a refusal from the data layer comes back as the tool's answer", async () => {
    const src = sources({ proposeBan: async () => ({ ok: false, message: "An owner can't be proposed for a ban." }) });
    const preview = await run("ban_propose", owner(), args, src);
    await expect(run("ban_propose", owner(), { ...args, confirmToken: preview.confirm_token }, src)).rejects.toThrow("An owner can't be proposed");
  });

  test("the preview refuses a builder who is already banned, or a lift with nothing to lift", async () => {
    await expect(run("ban_propose", owner(), { ...args, builderId: "p-banned" })).rejects.toThrow("already has an active ban");
    await expect(run("ban_lift", owner(), { builderId: "p-builder", reason: args.reason })).rejects.toThrow("no active ban");
    await expect(run("ban_propose", owner(), { ...args, builderId: "u-sample1" })).rejects.toThrow("No builder with an account");
  });

  test("ban_lift lifts after the confirm step", async () => {
    const calls: Calls = { propose: [], lift: [], claimed: new Set() };
    const src = sources({}, calls);
    const lift = { builderId: "p-banned", reason: "Appeal accepted after review" };
    const preview = await run("ban_lift", owner(), lift, src);
    expect(preview.preview).toEqual({ builder: "heron", active_bans: 1, reason: lift.reason });
    expect(await run("ban_lift", owner(), { ...lift, confirmToken: preview.confirm_token }, src)).toEqual({ applied: true, lifted: 1 });
    expect(calls.lift.length).toBe(1);
  });

  test("a non-owner cannot reach a write tool even through the wrapper", async () => {
    const { handlers } = serverFor(reviewer(), sources());
    expect(handlers.has("ban_propose")).toBe(false);
  });
});

describe("legal names", () => {
  // A display name starts as the legal name (lib/platform/hca.ts), so every row here carries one wherever a tool could pick it up.
  const LEGAL = "Zelda Legalname";
  const named = () =>
    sources({
      handles: async () => new Map(),
      shippedQueue: async () => [queueRow({ users: { id: "p-builder", display_name: LEGAL, slack_id: null } })],
      project: async () => ({ project: { ...project(), users: { display_name: LEGAL } }, journals: [journal] }),
      statsAudits: async () => [{ reviewer: `${LEGAL} (p-rev)`, project_id: 1, verdict: "approved", approved_hours: 1, total_seconds: 1, created_at: "2026-12-20T00:00:00Z" }] as never,
      deskOrders: async () => found([{ ref: "lo-1", kind: "shop", label: "lo-1", item: "Iron", stageLabel: "Sourcing", totalOre: 1, budgetCents: 1, claimerName: LEGAL, claimerId: "p-team", claimedByViewer: false, flagged: false, placedAt: new Date(NOW) } as never]),
      players: async () => found([{ id: "p-builder", display_name: LEGAL, created_at: "2026-11-01T00:00:00Z", live: true, projectCount: 1, violationCount: 0, activeBan: false } as never]),
      reports: async () => found([{ id: 1, reporter_id: "p-a", target_id: "p-builder", reason: "x", rule: "Other", subject: "Project: x", status: "open", created_at: "2026-12-18T00:00:00Z", reporter_name: LEGAL, target_name: LEGAL } as never]),
      bans: async () => found([{ id: 1, user_id: "p-builder", reason: "Spam", users: { id: "p-builder", display_name: LEGAL, real_name: LEGAL } } as never]),
    });

  test("no tool result carries a display name, and a builder with no handle is named by id", async () => {
    const access = testAccess("p-owner", ["reviewer"], { owner: true });
    const session = { ...access, session: { ...access.session, name: LEGAL } };
    const calls: [string, Record<string, unknown>][] = [
      ["loadout_whoami", {}],
      ["review_queue_list", {}],
      ["review_project_evidence", { id: 100001 }],
      ["review_stats", {}],
      ["orders_queue", {}],
      ["player_find", { query: "zel" }],
      ["reports_open", {}],
      ["bans_active", {}],
      ["owner_team", {}],
      ["ban_propose", { builderId: "p-builder", reason: "Copied work" }],
      ["ban_lift", { builderId: "p-banned", reason: "Appeal accepted" }],
    ];
    for (const [name, args] of calls) expect(JSON.stringify(await run(name, session, args, named()))).not.toContain("Legalname");
    const bans = await run("bans_active", session, {}, named());
    expect((bans.bans as { builder: string }[])[0]!.builder).toBe("a builder (p-builder)");
  });
});
