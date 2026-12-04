-- 0006_hannes_ships.sql — ship intake and helper review.
--
-- This is a REHEARSAL record, not the program's system of record. The docs are
-- explicit that LOADOUT does not yet have participant accounts, submissions,
-- reviews or orders, and the Hackatime/Lapse connections are not live. Every
-- ship card and notification must carry that label (enforced in code, not SQL).

create table if not exists hannes_ships (
  id               text primary key,             -- 'S-0001'
  author_slack_id  text not null,
  project_name     text not null,
  version_label    text not null,
  track            text not null check (track in ('tools','systems','compute','hardware')),
  era_project      boolean not null default false,
  summary          text not null,
  how_it_works     text not null,
  your_part        text not null,
  ai_and_sources   text not null,
  known_limits     text not null,
  repo_url         text not null,
  demo_url         text,
  claimed_hours    numeric(8,2) not null check (claimed_hours >= 0 and claimed_hours <= 2000),
  -- Helper input. The database, not the application, guarantees a reviewer can
  -- never approve more hours than were claimed.
  approved_hours   numeric(8,2) check (approved_hours is null or (approved_hours >= 0 and approved_hours <= claimed_hours)),
  -- Computed illustrations, never a payout promise.
  base_ore         numeric(12,2),
  era_bonus_ore    numeric(12,2),
  total_ore        numeric(12,2),
  track_xp         integer,
  era_points       integer,
  -- Stops the Era bonus being paid twice to one project (SPEC §3.9 C5).
  era_bonus_paid   boolean not null default false,
  status           text not null default 'draft'
                   check (status in ('draft','submitted','sent_back','accepted','withdrawn')),
  previous_ship_id text references hannes_ships(id),
  channel_id       text,
  card_ts          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  submitted_at     timestamptz,
  decided_at       timestamptz
);

create index if not exists hannes_ships_author_idx on hannes_ships (author_slack_id, created_at desc);
create index if not exists hannes_ships_status_idx on hannes_ships (status, submitted_at desc);

-- One open draft per builder.
create unique index if not exists hannes_ships_one_open_draft_idx
  on hannes_ships (author_slack_id) where status = 'draft';

create table if not exists hannes_ship_journal (
  id              bigserial primary key,
  ship_id         text not null references hannes_ships(id) on delete cascade,
  author_slack_id text not null,
  body            text not null,
  hours_claimed   numeric(6,2),
  created_at      timestamptz not null default now()
);

create index if not exists hannes_ship_journal_ship_idx on hannes_ship_journal (ship_id, created_at);

-- Links and files a builder attaches as evidence. Never downloaded by default:
-- the manifest deliberately omits `files:read`.
create table if not exists hannes_ship_evidence (
  id              bigserial primary key,
  ship_id         text not null references hannes_ships(id) on delete cascade,
  author_slack_id text not null,
  url             text not null,
  label           text not null default '',
  created_at      timestamptz not null default now()
);

create index if not exists hannes_ship_evidence_ship_idx on hannes_ship_evidence (ship_id, id);

-- Append-only decision log. A row is never updated or deleted.
create table if not exists hannes_ship_decisions (
  id               bigserial primary key,
  ship_id          text not null references hannes_ships(id) on delete cascade,
  actor_slack_id   text not null,
  decision         text not null check (decision in ('accept','send_back','withdraw','resubmit')),
  reason           text,
  approved_hours   numeric(8,2),
  dimensions       text[] not null default '{}',   -- subset of originality,technical_depth,execution,documentation
  created_at       timestamptz not null default now(),
  -- The docs are unambiguous: a ship comes back "with a short written reason".
  -- An empty or one-word reason is rejected here as well as in code.
  constraint hannes_ship_decisions_reason_chk
    check (decision <> 'send_back' or (reason is not null and length(btrim(reason)) >= 20)),
  constraint hannes_ship_decisions_hours_chk
    check (decision <> 'accept' or approved_hours is not null)
);

create index if not exists hannes_ship_decisions_ship_idx on hannes_ship_decisions (ship_id, created_at);
