import { escapeMrkdwn, preview, truncate } from "../slack/escape.js";
import { DIMENSION_OPTIONS, REHEARSAL_LABEL, SHIP_FIELDS, SITE, SEND_BACK_QUICK_PICK, TRACK_OPTIONS, type ShipRow } from "./types.js";

// Ship card and modal blocks (SPEC §6.5).
//
// The rehearsal label is appended by the renderer, not passed in by the caller, so a new
// notification type cannot forget it. `test/ships.test.ts` asserts every card and DM body
// contains it.

type Block = Record<string, unknown>;

function section(text: string): Block {
  return { type: "section", text: { type: "mrkdwn", text } };
}
function divider(): Block {
  return { type: "divider" };
}
function context(text: string): Block {
  return { type: "context", elements: [{ type: "mrkdwn", text }] };
}

/** Long free text becomes a block-safe, length-bounded line. */
function field(label: string, value: string | null | undefined, max = 900): string {
  const text = (value ?? "").trim();
  if (!text) return `*${label}* — not filled in`;
  return `*${label}*\n${truncate(escapeMrkdwn(text.replace(/\r?\n/g, "\n")), max)}`;
}

export interface CardOptions {
  journalCount?: number;
  /** The Ore/XP illustration from §6.5, or empty when the facts aren't readable. */
  illustration?: string;
  /** Shown to helpers only; false hides the review buttons. */
  canReview?: boolean;
  warnings?: string[];
}

/**
 * The card posted to `HANNES_SHIPS_CHANNEL`.
 *
 * Claimed hours are labelled *self-reported* on the card itself, because the reviewer
 * decision is made from this message and the distinction between tracked, journaled and
 * approved work is the whole point of the review.
 */
export function shipCardBlocks(ship: ShipRow, opts: CardOptions = {}): Block[] {
  const blocks: Block[] = [
    section(`:package: *${preview(ship.project_name, 120)}* · ${preview(ship.version_label, 40)} · ${cap(escapeMrkdwn(ship.track))}`),
    context(`${shipRef(ship)} · by <@${ship.author_slack_id}> · ${REHEARSAL_LABEL}`),
    divider(),
    section(field("What it is", ship.summary)),
    section(field("How it works", ship.how_it_works, 1200)),
    section(field("Your part", ship.your_part)),
    section(field("AI and sources", ship.ai_and_sources)),
    section(field("Known limits", ship.known_limits)),
  ];

  const hours = Number(ship.claimed_hours ?? 0);
  const meta = [
    `*Claimed hours:* ${trim(hours)} _self-reported, not tracker-verified_`,
    opts.journalCount !== undefined ? `*Journal entries:* ${opts.journalCount}` : "",
    ship.era_project ? "*Era project:* yes" : "*Era project:* no",
    `*Source:* <${ship.repo_url}|repository>`,
    ship.demo_url ? `*Demo:* <${ship.demo_url}|evidence>` : "",
  ].filter(Boolean);
  blocks.push(section(meta.join("\n")));

  if (opts.illustration) blocks.push(section(opts.illustration));
  for (const w of opts.warnings ?? []) blocks.push(context(`:warning: ${escapeMrkdwn(w)}`));

  if (opts.canReview) {
    blocks.push(divider());
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: "ship_accept",
          style: "primary",
          text: { type: "plain_text", text: "Accept" },
          value: ship.id,
        },
        {
          type: "button",
          action_id: "ship_sendback",
          style: "danger",
          text: { type: "plain_text", text: "Send back" },
          value: ship.id,
        },
        {
          type: "button",
          action_id: "ship_evidence_add",
          text: { type: "plain_text", text: "Add evidence" },
          value: ship.id,
        },
      ],
    });
  }
  blocks.push(context(`Track is one choice per project; XP from this ship goes to ${cap(ship.track)} only. <${SITE}/docs/shipping#checklist|Checklist>`));
  return blocks;
}

/** Plain-text fallback Slack shows in notifications and search. */
export function shipCardText(ship: ShipRow): string {
  return `${ship.id} · ${ship.project_name} (${ship.version_label}) · ${ship.track} · ${trim(Number(ship.claimed_hours ?? 0))} claimed hours. ${REHEARSAL_LABEL}`;
}

export function shipRef(ship: ShipRow): string {
  return `\`${ship.id}\``;
}

/**
 * The accept modal. One field, pre-filled with the claimed hours, and deliberately not a
 * one-click accept: an accepted ship with no approved-hours figure is meaningless (§6.5).
 */
export function shipAcceptModal(ship: ShipRow): Record<string, unknown> {
  return {
    type: "modal",
    callback_id: "ship_accept_modal",
    private_metadata: JSON.stringify({ shipId: ship.id }),
    title: { type: "plain_text", text: "Accept ship" },
    submit: { type: "plain_text", text: "Record approval" },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `${shipRef(ship)} · ${preview(ship.project_name, 80)} · claimed ${trim(Number(ship.claimed_hours ?? 0))} hours. ${REHEARSAL_LABEL}`,
          },
        ],
      },
      {
        type: "input",
        block_id: "ship_approved_block",
        required: true,
        dispatch_action: true,
        hint: { type: "plain_text", text: "You can approve part of a ship. This is an illustration, not a payout: payout timing is still being set." },
        label: { type: "plain_text", text: "Approved hours" },
        element: {
          type: "plain_text_input",
          action_id: "ship_approved_hours",
          initial_value: String(trim(Number(ship.claimed_hours ?? 0))),
        },
      },
      {
        type: "input",
        block_id: "ship_dimensions_block",
        optional: true,
        hint: { type: "plain_text", text: "Optional. What stood out either way." },
        label: { type: "plain_text", text: "Notes" },
        element: {
          type: "plain_text_input",
          action_id: "ship_accept_notes",
          multiline: true,
          max_length: 1000,
        },
      },
    ],
  };
}

/** The send-back modal, with the one reviewer reason the docs name as a quick-pick. */
export function shipSendBackModal(ship: ShipRow): Record<string, unknown> {
  return {
    type: "modal",
    callback_id: "ship_sendback_modal",
    private_metadata: JSON.stringify({ shipId: ship.id }),
    title: { type: "plain_text", text: "Send ship back" },
    submit: { type: "plain_text", text: "Send back with reason" },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: `${shipRef(ship)} · ${preview(ship.project_name, 80)} · ${cap(ship.track)}. ${REHEARSAL_LABEL}` }],
      },
      {
        type: "input",
        block_id: "ship_quickpick_block",
        optional: true,
        hint: { type: "plain_text", text: `"${SEND_BACK_QUICK_PICK}" is the one reason the docs name. Adding a dimension here does not replace the written reason.` },
        label: { type: "plain_text", text: "Quick pick" },
        element: {
          type: "static_select",
          action_id: "ship_quickpick",
          placeholder: { type: "plain_text", text: "Pick a named reason (optional)" },
          options: [
            { text: { type: "plain_text", text: SEND_BACK_QUICK_PICK }, value: SEND_BACK_QUICK_PICK },
            ...DIMENSION_OPTIONS.map((d) => ({ text: { type: "plain_text", text: `Weak on ${d.text.text}` }, value: `Weak on ${d.text.text}: ` })),
          ],
        },
      },
      {
        type: "input",
        block_id: "ship_reason_block",
        required: true,
        hint: { type: "plain_text", text: "Minimum 20 characters. Say which of Originality, Technical Depth, Execution or Documentation mattered, and what to change." },
        label: { type: "plain_text", text: "Written reason" },
        element: {
          type: "plain_text_input",
          action_id: "ship_sendback_reason",
          multiline: true,
          max_length: 1500,
          placeholder: { type: "plain_text", text: "e.g. Documentation: the README runs the demo but the tradeoff section is empty, and there's no evidence the offline sync recovers from a conflict." },
        },
      },
      {
        type: "input",
        block_id: "ship_dimensions_select_block",
        optional: true,
        label: { type: "plain_text", text: "Dimensions" },
        element: {
          type: "multi_static_select",
          action_id: "ship_dimensions",
          options: DIMENSION_OPTIONS,
          placeholder: { type: "plain_text", text: "Which of the four mattered" },
        },
      },
    ],
  };
}

/**
 * The submission modal. Prefilled when `ship` is an existing draft or sent_back ship, so
 * `/hannes-ship` reopens where the builder left off (§6.5).
 */
export function shipSubmitModal(ship: ShipRow | null, errors: Record<string, string> = {}): Record<string, unknown> {
  const blocks: Block[] = [
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `${REHEARSAL_LABEL}\nThis is the outline from <${SITE}/docs/submitting#outline|/docs/submitting#outline>. A reviewer reads it, so "your part" and "known limits" are the two that matter most.`,
        },
      ],
    },
  ];
  const push = (b: Block) => blocks.push(b);

  for (const f of SHIP_FIELDS) {
    const current = ship ? ((ship as unknown as Record<string, unknown>)[f.key] ?? "") : "";
    const errorNote = errors[f.key] ? `:warning: ${escapeMrkdwn(errors[f.key])}` : "";
    if (f.kind === "select") {
      push({
        type: "input",
        block_id: f.block_id,
        required: true,
        hint: { type: "plain_text", text: `${f.hint}${errorNote ? " — " + plain(errors[f.key]) : ""}` },
        label: { type: "plain_text", text: f.label },
        element: {
          type: "static_select",
          action_id: f.action_id,
          placeholder: { type: "plain_text", text: "One track" },
          options: TRACK_OPTIONS,
          ...(current ? { initial_option: TRACK_OPTIONS.find((o) => o.value === String(current)) } : {}),
        },
      });
      continue;
    }
    if (f.kind === "checkbox") {
      push({
        type: "input",
        block_id: f.block_id,
        optional: true,
        hint: { type: "plain_text", text: f.hint },
        label: { type: "plain_text", text: f.label },
        element: {
          type: "checkboxes",
          action_id: f.action_id,
          options: [{ label: { type: "plain_text", text: "This is an Era project" }, value: "yes" }],
          ...(current ? { initial_options: [{ label: { type: "plain_text", text: "This is an Era project" }, value: "yes" }] } : {}),
        },
      });
      continue;
    }
    push({
      type: "input",
      block_id: f.block_id,
      required: f.required,
      hint: { type: "plain_text", text: `${f.hint}${errorNote ? " — " + plain(errors[f.key]) : ""}` },
      label: { type: "plain_text", text: f.label },
      element: {
        type: "plain_text_input",
        action_id: f.action_id,
        ...(f.kind === "longtext" ? { multiline: true } : {}),
        ...(f.max_length ? { max_length: f.max_length } : {}),
        ...(current ? { initial_value: String(current) } : {}),
        ...(f.kind === "number" ? { placeholder: { type: "plain_text", text: "e.g. 24" } } : {}),
        ...(f.kind === "url" ? { placeholder: { type: "plain_text", text: "https://" } } : {}),
      },
    });
  }

  return {
    type: "modal",
    callback_id: "ship_submit_modal",
    ...(ship ? { private_metadata: JSON.stringify({ shipId: ship.id }) } : {}),
    title: { type: "plain_text", text: ship ? "Edit ship" : "New ship" },
    submit: { type: "plain_text", text: ship ? "Save" : "Create draft" },
    close: { type: "plain_text", text: "Cancel" },
    blocks,
  };
}

/** Block ids keyed for reading `view.state.values` back out. */
export const SHIP_BLOCK_IDS = SHIP_FIELDS.map((f) => f.block_id);

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function trim(n: number): string {
  return Number(n.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
function plain(s: string): string {
  return s.replace(/[:*_`]/g, "");
}

/**
 * The evidence modal (SPEC §6.5 C4: links, screenshots, a demo, a technical note).
 * Any member of the ships channel may attach one; the row records who did.
 */
export function shipEvidenceModal(ship: ShipRow): Record<string, unknown> {
  return {
    type: "modal",
    callback_id: "ship_evidence_modal",
    private_metadata: JSON.stringify({ shipId: ship.id }),
    title: { type: "plain_text", text: "Add evidence" },
    submit: { type: "plain_text", text: "Attach" },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      {
        type: "context",
        elements: [
          { type: "mrkdwn", text: `${shipRef(ship)} · ${preview(ship.project_name, 80)}. ${REHEARSAL_LABEL}` },
        ],
      },
      {
        type: "input",
        block_id: "ship_evidence_url_block",
        required: true,
        hint: { type: "plain_text", text: "A link a reviewer can open. Repo and demo links already on the ship do not need repeating." },
        label: { type: "plain_text", text: "Link" },
        element: {
          type: "plain_text_input",
          action_id: "ship_evidence_url",
          placeholder: { type: "plain_text", text: "https://" },
          max_length: 500,
        },
      },
      {
        type: "input",
        block_id: "ship_evidence_label_block",
        optional: true,
        hint: { type: "plain_text", text: 'What it shows, e.g. "benchmark run against the baseline".' },
        label: { type: "plain_text", text: "What this is" },
        element: {
          type: "plain_text_input",
          action_id: "ship_evidence_label",
          max_length: 120,
        },
      },
    ],
  };
}

/**
 * Open a view built by this module. `trigger_id` goes to `views.open`, never inside the
 * view object, and a stale trigger (the ~3 s Slack window) says so in words a builder can
 * act on instead of leaving a form that silently never appeared.
 */
export async function openView(client: { views: { open(a: unknown): Promise<unknown> } }, triggerId: string, view: Record<string, unknown>): Promise<string | null> {
  try {
    await client.views.open({ trigger_id: triggerId, view });
    return null;
  } catch (e) {
    const msg = (e as Error)?.message ?? String(e);
    console.error("[ships] views.open failed:", msg);
    return msg.includes("expired")
      ? "That click took too long for Slack to open the form — run the command again."
      : "Couldn't open that form right now. Try again in a moment.";
  }
}
