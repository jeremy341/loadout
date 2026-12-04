// Ticket row shape (SPEC §1.5). Ported from Pixl's `types.ts` with two columns
// dropped: `claimed_by_slack_id` and `ticket_number` were declared in Pixl and never
// read or written anywhere, so porting them would advertise a claim workflow that
// does not exist.
export interface TicketRow {
  msg_ts: string;
  title_prompt_ts: string | null;
  description: string | null;
  title: string | null;
  opened_by_slack_id: string;
  status: "open" | "closed";
  closed_by_slack_id: string | null;
  closed_at: string | null;
  permalink: string | null;
  last_msg_at: string | null;
  created_at?: string;
  [key: string]: unknown;
}

/** What the message event contributes; kept structural so tests can fake it. */
export interface PendingTicketEvent {
  ts: string;
  channel: string;
  user: string;
  text?: string;
  thread_ts?: string;
  subtype?: string;
  [key: string]: unknown;
}
