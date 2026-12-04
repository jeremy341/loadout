# Contributing to Hannes

Start with [docs/SPEC.md](docs/SPEC.md). It is not marketing copy — it is the rule-by-rule
contract this bot is tested against, including the parts that look like over-engineering. Every
one of those parts exists because a bot in this workspace got it wrong, and the tests are written
so the mistake cannot come back quietly.

## The four rules that survive everything else

1. **No program number in `src/config.ts`.** Rates, level thresholds, discounts, prices and
   Requisition levels are read from the live docs at request time (`src/loadout/facts.ts`).
   `npm run check:config` fails otherwise. The one permitted place is `src/ai/supplement.ts`, and
   only for the facts the docs do not publish — which is why those entries carry a `provisional`
   flag and a label that says so.
2. **Never emit a link that does not resolve.** Docs pages and anchors are checked against
   `test/fixtures/search-index.json` in `test/citations.test.ts`. A page renamed upstream fails
   the suite, which is the point.
3. **Say "I don't know" instead of guessing.** `NO_ANSWER` in `src/docs/text.ts` is a sentinel,
   and the paths that reach it are tested. A confident wrong answer about Ore costs a
   14-year-old weeks of work.
4. **`hannes_` prefix on every table, and never another app's tables.** No read or write of
   `Ticket`, `TicketMessage`, `BotQaCache`, `BotJob`, `BotOutbox`, or any other bot's rows.

English only, in code, comments and user-facing text.

## Layout

```
src/ai/         persona, deterministic output filter, model client, rate limit, supplement
src/chat/       message handling, threads, memory-injected replies, daily compact
src/commands/   one file per capability group + registry.ts (the single command reference)
src/db/         client, migrations runner, pg/Supabase compatibility shim
src/docs/       fetch, cache, store, BM25 retrieval, answer assembly, HTML parsing
src/external/   the DM relay and input validation for the HTTP surface
src/http/       Express app, auth guards, health, GitHub webhook
src/loadout/    program facts, calculators, tracks, advisor
src/memory/     user memory, style training, identity filter
src/ships/      submission flow, review, journal, store, validation
src/slack/      Bolt app, access control, escaping, logs, identity
src/scripts/    checkConfig, checkManifest, probeDocs, recordFixtures
test/           16 offline suites + fixtures/recorded from the live docs
```

The split that matters: **transport lives in `src/slack/app.ts` and `src/runtime.ts`, logic does
not import it.** Anything a test needs to reach without a Slack token — a predicate, a constant, a
renderer — belongs in the pure module (`src/ships/types.ts` is the pattern). When a test needs a
token-free import, move the pure thing out; do not mock the transport.

## Adding a command

1. Add the entry to `src/commands/registry.ts` — `name`, `args`, `purpose`, `access`, `group`.
   This one list is the source for `/hannes-help`, the manifest generator and the manifest check.
2. Register the handler with `app.command(cmdName("…"), …)` in the group's file, and import that
   file from `src/commands/index.ts`. An unimported file is a command that is advertised and does
   nothing; `check:manifest` catches both directions.
3. If it uses buttons or modals, add the action id to `REGISTERED_ACTION_IDS` or the
   `callback_id` to `REGISTERED_CALLBACK_IDS` in `src/config.ts`. A button whose id is not in the
   manifest silently does nothing forever.
4. Add the command to `app.manifest.json` by hand (it is hand-maintained; there is no generator),
   then run `npm run check:manifest` — it greps the source for registered handlers and reports
   disagreement in both directions. Then add a test. `npm run check` must be green.

Anything over 25 commands is a known risk in Slack's app-settings UI — see
[docs/BUILD-NOTES.md](docs/BUILD-NOTES.md#the-37-command-problem).

## Tests

`npm test` runs `node --import tsx --test test/*.test.ts` with no network, no database and no
tokens. Keep it that way:

- New logic gets a test in the suite that owns it, and the test asserts the *reason* — write the
  message as if a stranger will try to delete the assertion.
- Do not mock a module to reach a helper. Export the helper.
- Structural guards (the "no launch date exists in this file" and "no id hardcoded" kinds) strip
  comments before scanning, so a comment can never satisfy one.
- If you add a file with doc links, `test/citations.test.ts` will require they resolve. If you
  add a docs page to the corpus, update `KNOWN_DOC_PAGES` in `src/config.ts` **and** SPEC §0.2 in
  the same commit; the suite fails if the two disagree.

Fixtures are the recorded live index:

```sh
npm run test:record    # refetch and rewrite test/fixtures/search-index.json
```

It refuses to write a payload `parseIndex` rejects, so a truncated fetch cannot masquerade as a
refresh. After re-recording, run the whole suite: the citation and retrieval tests are the ones
that notice when the site moves.

## Verifying against the real site

```sh
npm run docs:probe
```

Reads `robots.txt`, the search index and every page in `KNOWN_DOC_PAGES`, then prints each fact in
`FACT_SPECS` with the value it read and the value SPEC wrote. Drift is a warning (the docs are the
authority); a fact that cannot be read is a failure. Run it before and after a docs-site change,
and again after a `test:record`.

## Pull request checklist

- [ ] `npm run check` green (typecheck, config, manifest, tests)
- [ ] `npm run docs:probe` run if anything touches docs retrieval, facts or citations
- [ ] New user-visible strings checked for Slack markup (`*`, `<`, `@`) and English-only
- [ ] SPEC updated in the same PR when a rule changed — a code change that contradicts SPEC is a
      bug in whichever one moved
- [ ] No secret, token, connection string, email or Slack id added to `src/`, `test/` or `.env.example`,
      including fixtures. `.env` is gitignored; `.env.example` carries empty placeholders only. The
      Pixl ids listed in SPEC §1.11 are the exception in writing: they are quoted there solely as a
      ban list, and `test/architecture.test.ts` fails if one reaches `src/`
- [ ] Nothing copied out of `references/pixl` beyond what §1 records as KEEP, and no `_pixl-src/`
      directory in the commit — that is a local read-only copy of the port reference
