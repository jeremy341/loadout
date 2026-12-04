import { tsStr } from "../db/client.js";
import type { TicketRow } from "./types.js";

/**
 * Coerce the timestamp columns to strings on every read (SPEC §1.5, KEEP).
 *
 * `msg_ts` is text in the schema, and it has to stay that way: if Postgres ever hands
 * one back as a number, a button's `value` becomes a float and Slack rejects the block
 * set with `invalid_blocks`, while `thread_ts` stops matching the parent message. Same
 * for `title_prompt_ts`, which is used to delete a message.
 */
export function normalizeTicket(t: Record<string, unknown> | null | undefined): TicketRow | null {
  if (!t) return null;
  return {
    ...t,
    msg_ts: tsStr(t.msg_ts) ?? "",
    title_prompt_ts: tsStr(t.title_prompt_ts),
  } as TicketRow;
}
