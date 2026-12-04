-- 0003_hannes_memory.sql — ported memory stores.
--
-- `facts` and `traits` are JSONB string arrays, capped in the application layer
-- (max 100 facts per user) and filtered by src/memory/identityFilter.ts on BOTH
-- write and read. Identity and contact details must never be storable, and rows
-- written before the filter existed are cleaned on the way out.

create table if not exists hannes_user_memory (
  slack_user_id text primary key,
  facts         jsonb not null default '[]'::jsonb,
  updated_at    timestamptz not null default now()
);

create table if not exists hannes_user_personality (
  slack_user_id text primary key,
  traits        jsonb not null default '[]'::jsonb,
  updated_at    timestamptz not null default now()
);

-- Server-wide facts taught by a helper. Single row.
create table if not exists hannes_program_memory (
  id         int primary key default 1 check (id = 1),
  facts      jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Style notes learned from the training channel. Single row, capped at 1500
-- characters with control sequences stripped, in the application layer.
create table if not exists hannes_style_memory (
  id         int primary key default 1 check (id = 1),
  notes      text not null default '',
  updated_at timestamptz not null default now()
);
