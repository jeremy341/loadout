// Where each reviewer page's data lives, so a page can say so beside its own data. The layout used to carry one line claiming that only
// ship reviews are saved, which was wrong for the pages that write to the database (Operations, bans and reports, events and forms,
// feature flags). A page is "saved" when its writes reach the database, "mixed" when some of them do, and "sample" when changes are
// kept in memory and are gone when the server restarts. A page with its own notice, or one that only reads, returns null.
//
// The sources: lib/real.ts (ships), lib/platform/moderation-data.ts (bans, proposals, reports), lib/platform/content-data.ts (events,
// forms, news), lib/platform/flags.ts (flags), lib/tickets.ts (tickets), operations/actions.ts and superadmin/actions.ts. Several of
// those fall back to sample rows only in development with an empty table, which is why the text says "shown only in development".
// The remaining fixture pages under /review (pay, erasure, macros) have no live write path.


export type DataScopeKind = "saved" | "mixed" | "sample";
export type DataScope = { kind: DataScopeKind; label: string; text: string };

const SAMPLE_TEXT = "Changes on this page are kept in memory and are gone when the server restarts.";

const SAVED: DataScope = { kind: "saved", label: "Saved", text: "Changes are saved to the database." };

const SHIPS: DataScope = {
  kind: "mixed",
  label: "Saved and sample",
  text: "Ship reviews, verdicts and notes are saved to the database. Sample ships, shown only in development, are kept in memory.",
};

const MODERATION: DataScope = {
  kind: "mixed",
  label: "Saved and sample",
  text: "Ban proposals, reports and decisions are saved to the database. Sample rows, shown only in development, are kept in memory.",
};

const SAMPLE: DataScope = { kind: "sample", label: "Sample data", text: SAMPLE_TEXT };

const READ_ONLY_SAMPLE: DataScope = { kind: "sample", label: "Sample data", text: "Read only. The rows on this page are sample records and nothing here is a live record." };

// Most specific first. Each pattern is tested against the address as the visitor sees it (no /reviewer prefix).
const SCOPES: readonly (readonly [RegExp, DataScope | null])[] = [
  [/^\/operations(\/|$)/, { ...SAVED, text: "Operations are saved to the database. Every change is recorded in the audit history." }],
  [/^\/superadmin(\/|$)/, { ...SAVED, text: "The grant is saved to the database and every attempt is recorded." }],
  // The fulfilment desk reads and writes real orders and claims (lib/platform/fulfilment-desk-data.ts). The roster reads real role
  // grants; they are changed on Team & roles.
  [/^\/fulfil{1,2}ment(\/|$)/, { ...SAVED, text: "Orders, claims and fulfiller changes are saved to the database. Every change is recorded in the audit history." }],
  [/^\/fulfillers(\/|$)/, { ...SAVED, text: "Fulfillers are read from the database. They are added and removed on Team & roles, where every change is in the team log." }],
  [/^\/notify(\/|$)/, null],
  [/^\/mcp(\/|$)/, { ...SAVED, text: "Tokens are saved to the database. Only a hash of each token is kept, and every MCP call is recorded in the audit history." }],
  // Team and roles, Reviewers and a reviewer's page carry the team notice beside their own edit controls (TeamDataNote), so the layout adds none.
  [/^\/(admins|reviewers)(\/|$)/, null],
  [/^\/settings(\/|$)/, { ...SAVED, text: "Feature flags and your display and review preferences are saved to the database." }],
  [/^\/review\/age-exceptions(\/|$)/, { ...SAVED, text: "Exception grants are saved to the database and audited." }],
  [/^\/review\/fields(\/|$)/, { ...SAVED, text: "Review fields are saved to the database and every change is audited." }],
  [/^\/review\/(pay|macros|erasure)(\/|$)/, READ_ONLY_SAMPLE],
  [/^\/tickets(\/|$)/, { kind: "mixed", label: "Saved and sample", text: "Replies and resolutions are saved to the database. Sample tickets, shown only in development, are kept in memory." }],
  [/^\/news(\/|$)/, { ...SAVED, text: "Published notes are saved to the database." }],
  [/^\/community-goals(\/|$)/, { ...SAVED, text: "Community Goals are saved to the database and shown on the participant Community page." }],
  [/^\/review\/guidelines(\/|$)/, null],
  [/^\/review(\/|$)/, SHIPS],
  [/^\/(bans|reports|violations)(\/|$)/, MODERATION],
  [/^\/(events|forms)(\/|$)/, { kind: "mixed", label: "Saved and sample", text: "Events, form settings and submission decisions are saved to the database. Sample rows, shown only in development, are kept in memory." }],
  // The real catalogue (lib/platform/shop-admin-data.ts): shown or hidden, units left and the price, each audited.
  [/^\/shop(-detail)?(\/|$)/, { ...SAVED, text: "Whether an item is shown, its units left and its price are saved to the database. Every change is recorded in the audit history." }],
  // Budget is preview data only (production shows "not available yet"): one note, in the page head, instead of three.
  [/^\/budget(\/|$)/, { kind: "mixed", label: "Read only", text: "Figures are read from the database each time the page loads. A preview with no database shows invented builders and orders." }],
  [/^\/players(\/|$)/, { kind: "mixed", label: "Saved and sample", text: "Bans, lifts and warnings for real builders are saved to the database. Team, project and profile changes are kept in memory and are gone when the server restarts." }],
];

/** The notice for a page address, or null when the page carries its own or has nothing to say. */
export function dataScopeFor(path: string): DataScope | null {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  // The Overview only reads. In production its figures are database counts; fixture figures appear only in a local or preview run, under their own label.
  if (clean === "/") return { kind: "mixed", label: "Read only", text: "Figures are counted from the database. Fixture records appear only in a local or preview run, and are labelled when they do." };
  for (const [pattern, scope] of SCOPES) if (pattern.test(clean)) return scope;
  return SAMPLE;
}
