// The closed set of statuses the platform shows as a Status badge. A badge means a state and nothing else: categories, tags and
// other metadata are plain text. Extend the set deliberately, with a real state from the data layer, and add a test.
//
// The first seven are the plan's set. The rest are real states found in the data layer: the project stages (lib/platform/profile,
// project-stage), the review outcomes (lib/platform/review), the order steps (lib/platform/orders), the shop availability flags (limited, locked) and the expedition states and the Toolbelt use states (lib/platform/toolbelt: pending, confirmed, blocked).
export type StatusTone = "neutral" | "info" | "warning" | "success" | "danger";

export const STATUSES = {
  draft: { label: "Draft", tone: "neutral" },
  logging: { label: "Logging", tone: "neutral" },
  ready: { label: "Ready", tone: "info" },
  submitted: { label: "Submitted", tone: "info" },
  "in-review": { label: "In review", tone: "info" },
  "second-pass": { label: "Second pass", tone: "info" },
  "changes-requested": { label: "Changes requested", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  banned: { label: "Banned", tone: "danger" },
  ordered: { label: "Ordered", tone: "info" },
  placed: { label: "Placed", tone: "neutral" },
  packed: { label: "Packed", tone: "info" },
  shipped: { label: "Shipped", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  // Availability of a shop item and the state of an expedition, both read from the data layer (lib/platform/shop, lib/platform/expeditions).
  limited: { label: "Limited", tone: "warning" },
  locked: { label: "Locked", tone: "neutral" },
  "sold-out": { label: "Sold out", tone: "neutral" },
  "in-progress": { label: "In progress", tone: "info" },
  equipped: { label: "Equipped", tone: "info" },
  done: { label: "Done", tone: "success" },
  // Idea states (the builder idea board and the community idea page).
  open: { label: "Open", tone: "info" },
  taken: { label: "Taken", tone: "info" },
  closed: { label: "Closed", tone: "neutral" },
  planned: { label: "Planned", tone: "info" },
  built: { label: "Built", tone: "success" },
  declined: { label: "Declined", tone: "neutral" },
  pending: { label: "Pending", tone: "info" },
  confirmed: { label: "Confirmed", tone: "success" },
  blocked: { label: "Blocked", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: StatusTone }>;

export type StatusKey = keyof typeof STATUSES;

// The data layer calls "changes requested" `needs-changes` (project status, review outcome), and a ship parked for its final checks
// `fraud-review`, which a builder sees as "In review". Anything else must already be a key.
const ALIASES: Readonly<Record<string, StatusKey>> = { "needs-changes": "changes-requested", needs_changes: "changes-requested", in_review: "in-review", "fraud-review": "in-review" };

/** Maps a status string from the data layer to a key, or null when it is not one of the set (show plain text then). */
export function statusKeyFor(raw: string): StatusKey | null {
  const value = raw.trim().toLowerCase();
  if (value in STATUSES) return value as StatusKey;
  return ALIASES[value] ?? null;
}
