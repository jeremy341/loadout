-- 0008_hannes_members.sql — who Hannes has welcomed.
--
-- The welcome DM is worth sending once per person per workspace, not once per
-- channel join: a builder who leaves #loadout and rejoins a month later should not
-- get the same speech again. `welcomed_at` is the dedupe key, and keeping the row
-- rather than only a boolean means `/hannes-status` can report join volume
-- without a Slack API call.
--
-- No name, no profile data, no message content. This is a join counter.

create table if not exists hannes_member_joins (
  slack_user_id text primary key,
  channel_id    text not null,
  joined_at     timestamptz not null default now(),
  welcomed_at   timestamptz
);

create index if not exists hannes_member_joins_joined_idx on hannes_member_joins (joined_at desc);
