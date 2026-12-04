-- 0001_hannes_core.sql — audit log, helper roster, migration bookkeeping.
-- Ported from Pixl's `audit_log` and `helpers`, namespaced per SPEC §7.1.
-- Hannes may be pointed at a database that already holds LOADOUT's own tables;
-- it must never read or write a table it did not create.

create table if not exists hannes_schema_migrations (
  filename   text primary key,
  applied_at timestamptz not null default now()
);

-- `app` is fixed to 'hannes' by the writer. `meta` must never contain tokens,
-- secrets, message bodies or PII — only ids and short reason strings.
create table if not exists hannes_audit_log (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  app         text        not null default 'hannes',
  actor_type  text        not null check (actor_type in ('staff','player','system')),
  actor_id    text,
  slack_id    text,
  action      text        not null,
  target      text,
  result      text        not null check (result in ('ok','denied','error')),
  meta        jsonb       not null default '{}'::jsonb
);

create index if not exists hannes_audit_log_at_idx    on hannes_audit_log (at desc);
create index if not exists hannes_audit_log_action_idx on hannes_audit_log (action, at desc);
create index if not exists hannes_audit_log_slack_idx  on hannes_audit_log (slack_id, at desc);

-- Helpers are staff-adjacent builders who can resolve tickets and review ships.
-- Admins are a separate, env-only tier (SPEC §8.1); every helper is treated as
-- an admin for AI rate-limit purposes only.
create table if not exists hannes_helpers (
  slack_user_id text primary key,
  created_at    timestamptz not null default now(),
  added_by      text
);
