// The title prompt: offered to the author after a new question, open for 3 minutes, saved through the site.
// API: createTitlePrompts(deps) -> { prompt, open, save, skip }. Action ids: desk_title_open, desk_title_skip;
// modal callback desk_title_submit.
import type { SlackModal } from "../../slack/app";
import type { TicketRow } from "../../types";
import { COPY, buttons, section } from "./copy";
import type { DeskDeps } from "./flow";

export const TITLE_WINDOW_MS = 3 * 60_000;
export const TITLE_CALLBACK = "desk_title_submit";
const TITLE_MAX = 100;

const titleModal = (ticketId: string): SlackModal => ({
  type: "modal",
  callback_id: TITLE_CALLBACK,
  private_metadata: ticketId,
  title: { type: "plain_text", text: "Ticket title" },
  submit: { type: "plain_text", text: "Save" },
  close: { type: "plain_text", text: "Cancel" },
  blocks: [
    {
      type: "input",
      block_id: "title",
      label: { type: "plain_text", text: "Short title" },
      element: { type: "plain_text_input", action_id: "value", max_length: TITLE_MAX },
    },
  ],
});

export type TitleClick = { ticketId: string; triggerId: string; channel: string | undefined; user: string };

export function createTitlePrompts(d: DeskDeps) {
  // Ticket id -> time the title prompt stops accepting clicks. Lazily checked, so no timers are needed.
  const pending = new Map<string, number>();
  const nowMs = () => d.now().getTime();

  async function prompt(ticket: TicketRow, channel: string, user: string): Promise<void> {
    pending.set(ticket.id, nowMs() + TITLE_WINDOW_MS);
    if (pending.size > 500) {
      for (const [id, until] of pending) if (until < nowMs()) pending.delete(id);
    }
    await d.web.ephemeral({
      channel,
      user,
      text: COPY.titleAsk,
      blocks: [
        section(COPY.titleAsk),
        buttons([
          { id: "desk_title_open", label: "Set title", value: ticket.id },
          { id: "desk_title_skip", label: "Skip", value: ticket.id },
        ]),
      ],
    });
  }

  // Set title button. The prompt stops working after 3 minutes; a late click gets a short note.
  async function open(click: TitleClick): Promise<void> {
    const until = pending.get(click.ticketId);
    if (until === undefined || nowMs() > until) {
      if (click.channel) {
        await d.web.ephemeral({ channel: click.channel, user: click.user, text: COPY.titleClosed });
      }
      return;
    }
    await d.web.openModal(click.triggerId, titleModal(click.ticketId));
  }

  async function save(ticketId: string, raw: string): Promise<void> {
    const title = raw.trim().slice(0, TITLE_MAX);
    if (!title) return;
    await d.site.updateTicket(ticketId, { title });
    pending.delete(ticketId);
  }

  function skip(ticketId: string): void {
    pending.delete(ticketId);
  }

  return { prompt, open, save, skip };
}
