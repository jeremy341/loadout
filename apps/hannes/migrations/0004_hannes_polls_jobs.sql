-- 0004_hannes_polls_jobs.sql — persisted scheduled state.
--
-- Pixl kept reminders, countdowns and poll auto-closes in `setTimeout` calls,
-- so every one of them was lost on a deploy. Hannes persists them in
-- `hannes_jobs` and runs a single in-process ticker.

create table if not exists hannes_polls (
  id          text primary key,
  channel_id  text not null,
  message_ts  text,
  question    text not null,
  options     jsonb not null,          -- [{emoji, label}]
  created_by  text not null,
  closes_at   timestamptz,
  closed_at   timestamptz,
  created_at  timestamptz not null default now()
);

-- No votes table, deliberately. A poll's tally is read live from the message's reactions
-- (`reactions.get`, minus the bot's own seed), because that is the only copy of the truth a
-- voter can change by removing their reaction. Storing votes here would create a second tally that
-- disagrees with the one Slack shows — the classic "the bot says 3, the message says 4" bug.

create table if not exists hannes_jobs (
  id             text primary key,
  kind           text not null check (kind in ('reminder','countdown','poll_close','docs_refresh','compact')),
  owner_slack_id text,
  channel_id     text,
  run_at         timestamptz not null,
  payload        jsonb not null default '{}'::jsonb,
  -- Set when the row is claimed, so a crash mid-run does not wedge the job and
  -- a second instance cannot double-run it.
  claimed_at     timestamptz,
  done_at        timestamptz,
  attempts       int not null default 0,
  last_error     text,
  created_at     timestamptz not null default now()
);

create index if not exists hannes_jobs_due_idx on hannes_jobs (run_at) where done_at is null;
create index if not exists hannes_jobs_owner_idx on hannes_jobs (owner_slack_id, run_at);

create table if not exists hannes_daily_compacts (
  id            bigserial primary key,
  channel_id    text not null,
  compact_date  date not null,
  summary       text not null,
  message_count integer not null default 0,
  created_at    timestamptz not null default now(),
  unique (channel_id, compact_date)
);

-- Per-builder DM throttle for /api/external/dm, so the daily ceiling survives a
-- restart instead of resetting to zero at every deploy.
create table if not exists hannes_dm_spend (
  slack_user_id text not null,
  day           date not null,
  count         int not null default 0,
  primary key (slack_user_id, day)
);
