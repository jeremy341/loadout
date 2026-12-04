-- 0002_hannes_tickets.sql — the help desk, ported from Pixl's `tickets`.
--
-- `msg_ts` MUST stay text. A numeric column returns Slack timestamps as
-- numbers, which produces `invalid_blocks` on button `value` fields and a float
-- `thread_ts` Slack cannot match back to a message. That is why the ported
-- `tsStr()` coercion exists at every read.
--
-- `claimed_by_slack_id` and `ticket_number` existed in Pixl's schema but were
-- never read or written anywhere in the source, so they are not ported.

create table if not exists hannes_tickets (
  msg_ts             text primary key,
  title_prompt_ts    text,
  description        text,
  title              text,
  status             text not null default 'open' check (status in ('open','closed')),
  opened_by_slack_id text not null,
  closed_by_slack_id text,
  closed_at          timestamptz,
  last_msg_at        timestamptz,
  permalink          text,
  created_at         timestamptz not null default now()
);

create index if not exists hannes_tickets_status_idx on hannes_tickets (status, last_msg_at desc);
create index if not exists hannes_tickets_closed_at_idx on hannes_tickets (closed_at desc);
create index if not exists hannes_tickets_author_idx on hannes_tickets (opened_by_slack_id);
