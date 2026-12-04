-- 0005_hannes_docs.sql — retrieval state, section cache, answer cache, gaps.
--
-- `hannes_docs_index` holds one row describing the search-index.json Hannes
-- actually read. The CDN serves it with `s-maxage=31536000`, so conditional
-- requests cannot detect an edit — validity everywhere downstream is tied to
-- this hash, never to wall-clock time.

create table if not exists hannes_docs_index (
  id             int primary key default 1 check (id = 1),
  index_hash     text not null,            -- sha256 of the response body
  document_count int not null,
  page_count     int not null,
  fetched_at     timestamptz not null default now(),
  source_url     text not null
);

-- Doc pages are served `private, no-store`, so HTTP caching is useless and
-- Hannes caches the extracted section text itself. Restart-cheap: the first
-- answer after a boot does not have to re-fetch 25 pages.
create table if not exists hannes_docs_sections (
  page_slug  text not null,
  anchor     text not null default '',     -- '' for the page root
  url        text not null,
  title      text not null,
  heading    text not null default '',
  body       text not null,
  source_hash text not null default '',    -- etag of the page it came from
  fetched_at timestamptz not null default now(),
  primary key (page_slug, anchor)
);

create index if not exists hannes_docs_sections_url_idx on hannes_docs_sections (url);
create index if not exists hannes_docs_sections_page_idx on hannes_docs_sections (page_slug);

-- Answers are only valid for the index they were generated against.
create table if not exists hannes_qa_cache (
  id              bigserial primary key,
  question_norm   text not null,
  question_tokens text[] not null default '{}',
  answer          text not null,
  citations       text[] not null default '{}',
  index_hash      text not null,
  hits            int not null default 0,
  created_at      timestamptz not null default now(),
  last_hit_at     timestamptz
);

create unique index if not exists hannes_qa_cache_norm_idx on hannes_qa_cache (question_norm, index_hash);
create index if not exists hannes_qa_cache_hash_idx on hannes_qa_cache (index_hash);

-- A question the docs could not answer. This is a prompt for a human to update
-- the docs, never permission for the bot to invent an answer.
create table if not exists hannes_doc_gaps (
  id            bigserial primary key,
  question_norm text not null unique,
  occurrences   int not null default 1,
  closest_urls  text[] not null default '{}',
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

-- What each refresh extracted for the calculators, so a fact going `unavailable`
-- is visible in the database rather than only in a log line.
create table if not exists hannes_docs_facts (
  fact_key    text not null,
  index_hash  text not null,
  value       jsonb,                       -- null = unavailable
  source_url  text,
  extracted_at timestamptz not null default now(),
  primary key (fact_key, index_hash)
);
