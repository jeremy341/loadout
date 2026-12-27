// Where each reviewer page's data lives. Only what a reader has to know is drawn (visibleNote): nothing where changes are saved, and a
// short line where invented rows can be listed. The layout used to carry one line claiming that only
// ship reviews are saved, which was wrong for the pages that write to the database (Operations, bans and reports, events and forms,
// feature flags). A page is "saved" when its writes reach the database, "mixed" when some of them do, and "sample" when changes are
// kept in memory and are gone when the server restarts. A page that draws its own notice (DataNote), or has nothing to say about its
// data, returns null: each page says it once.
//
// The sources: lib/real.ts (ships), lib/platform/moderation-data.ts (bans, proposals, reports), lib/platform/content-data.ts (events,
// forms, news), lib/platform/flags.ts (flags), lib/tickets.ts (tickets), operations/actions.ts and superadmin/actions.ts. Several of
// those fall back to sample rows only in development with an empty table, so their line says rows "may" be invented.
// Pay and erasure draw their own preview note. Macros lists the built-in macros from code, so it has no sample rows to own up to.

export type DataScopeKind = "saved" | "mixed" | "sample";
// always: a warning that stands whether or not this server lists sample rows.
export type DataScope = { kind: DataScopeKind; label: string; text: string; always?: boolean };

const SAMPLE_TEXT = "Changes on this page are kept in memory and are gone when the server restarts.";

const SAVED: DataScope = { kind: "saved", label: "Saved", text: "Changes are saved to the database." };

const SHIPS: DataScope = { kind: "mixed", label: "Sample data", text: "Invented sample ships may be listed here." };

const MODERATION: DataScope = { kind: "mixed", label: "Sample data", text: "Invented sample rows may be listed here." };

const SAMPLE: DataScope = { kind: "sample", label: "Sample data", text: SAMPLE_TEXT };

// Most specific first. Each pattern is tested against the address as the visitor sees it (no /reviewer prefix).
const SCOPES: readonly (readonly [RegExp, DataScope | null])[] = [
  [/^\/operations(\/|$)/, { ...SAVED, text: "Operations are saved to the database. Every change is recorded in the audit history." }],
  [/^\/superadmin(\/|$)/, { ...SAVED, text: "The grant is saved to the database and every attempt is recorded." }],
  // The Airbridge preview only reads, and says on the page that nothing is connected.
  [/^\/fulfillment\/airbridge-preview(\/|$)/, null],
  // The fulfilment desk reads and writes real orders and claims (lib/platform/fulfilment-desk-data.ts). The roster reads real role
  // grants; they are changed on Team & roles.
  [/^\/fulfil{1,2}ment(\/|$)/, { ...SAVED, text: "Orders, claims and fulfiller changes are saved to the database. Every change is recorded in the audit history." }],
  [/^\/fulfillers(\/|$)/, { ...SAVED, text: "Fulfillers are read from the database. They are added and removed on Team & roles, where every change is in the team log." }],
  // The Overview only reads, and labels its own figures when they are fixtures.
  [/^\/$/, null],
  [/^\/notify(\/|$)/, null],
  // The Ore log only reads real ledger rows, and shows nothing without a database.
  [/^\/ore(\/|$)/, null],
  // Program stats only reads real counts, and shows nothing without a database.
  [/^\/program-stats(\/|$)/, null],
  // The ideas list draws its own note when its posts are samples; the real ones need none.
  [/^\/ideas(\/|$)/, null],
  [/^\/mcp(\/|$)/, { ...SAVED, text: "Tokens are saved to the database. Only a hash of each token is kept, and every MCP call is recorded in the audit history." }],
  // Team and roles, Reviewers and a reviewer's page carry the team notice beside their own edit controls (TeamDataNote), so the layout adds none.
  [/^\/(admins|reviewers)(\/|$)/, null],
  [/^\/settings(\/|$)/, { ...SAVED, text: "Feature flags and your display and review preferences are saved to the database." }],
  [/^\/review\/age-exceptions(\/|$)/, { ...SAVED, text: "Exception grants are saved to the database and audited." }],
  [/^\/review\/fields(\/|$)/, { ...SAVED, text: "Review fields are saved to the database and every change is audited." }],
  [/^\/review\/(pay|macros|erasure)(\/|$)/, null],
  [/^\/tickets(\/|$)/, { kind: "mixed", label: "Sample data", text: "Invented sample tickets may be listed here." }],
  [/^\/news(\/|$)/, { ...SAVED, text: "Published notes are saved to the database." }],
  [/^\/community-goals(\/|$)/, { ...SAVED, text: "Community Goals are saved to the database and shown on the participant Community page." }],
  [/^\/review\/guidelines(\/|$)/, null],
  [/^\/review(\/|$)/, SHIPS],
  [/^\/projects(\/|$)/, SHIPS],
  [/^\/(bans|reports|violations)(\/|$)/, MODERATION],
  [/^\/(events|forms)(\/|$)/, MODERATION],
  // The real catalogue (lib/platform/shop-admin-data.ts): shown or hidden, units left and the price, each audited.
  [/^\/shop(-detail)?(\/|$)/, { ...SAVED, text: "Whether an item is shown, its units left and its price are saved to the database. Every change is recorded in the audit history." }],
  // Budget is preview data only (production shows "not available yet"): one note, in the page head, instead of three.
  [/^\/budget(\/|$)/, { kind: "mixed", label: "Read only", always: true, text: "Figures are read from the database each time the page loads. A preview with no database shows invented builders and orders." }],
  [/^\/players(\/|$)/, { kind: "mixed", label: "Sample data", text: "Invented sample rows may be listed, and team, project and profile edits are not saved." }],
];

/** The notice for a page address, or null when the page carries its own or has nothing to say. */
export function dataScopeFor(path: string): DataScope | null {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  for (const [pattern, scope] of SCOPES) if (pattern.test(clean)) return scope;
  return SAMPLE;
}

/** What the page actually draws. samples: whether this server can list invented rows (reviewerSamplesOn). */
export function visibleNote(path: string, samples: boolean): DataScope | null {
  const scope = dataScopeFor(path);
  if (!scope || scope.kind === "saved") return null;
  return samples || scope.always ? scope : null;
}
