-- 0007_hannes_indexes.sql — secondary indexes for the access patterns that
-- actually exist in the code. Kept separate so 0001–0006 stay a faithful
-- transcription of SPEC §7.3.

-- "Which channels have open tickets, most recent first" (the desk list).
create index if not exists hannes_tickets_open_idx on hannes_tickets (created_at desc) where status = 'open';

-- Audit lookups by actor.
create index if not exists hannes_audit_log_actor_idx on hannes_audit_log (actor_id, at desc);

-- Helpers added recently, for /hannes-helpers ordering.
create index if not exists hannes_helpers_created_idx on hannes_helpers (created_at desc);

-- Open ships awaiting a reviewer.
create index if not exists hannes_ships_awaiting_idx on hannes_ships (submitted_at asc) where status = 'submitted';

-- A builder's accepted ships, for the repeat-ship hours warning.
create index if not exists hannes_ships_accepted_idx on hannes_ships (author_slack_id, decided_at desc) where status = 'accepted';

-- Polls that still need closing.
create index if not exists hannes_polls_open_idx on hannes_polls (closes_at) where closed_at is null;

-- Section cache reaping by page.
create index if not exists hannes_docs_sections_fetched_idx on hannes_docs_sections (fetched_at);

-- Doc gaps by recency, for /hannes-gaps.
create index if not exists hannes_doc_gaps_recent_idx on hannes_doc_gaps (last_seen_at desc);
