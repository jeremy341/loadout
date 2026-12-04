# Build notes

What was decided while building, what was verified against the live site, and what a deployer has
to do by hand. Written so the next person does not re-derive any of it.

Design rationale and the rule-by-rule contract live in [SPEC.md](SPEC.md); the choice-of-option
record is in [DECISIONS.md](DECISIONS.md). This file is the operational residue.

## Why tsx and not bun

The upstream Pixl bot runs on Bun, and `package.json` keeps `start:bun`, `dev:bun` and
`test:bun` so a Bun deployment works unchanged. The **default toolchain here is Node 20+ with
`tsx`**, for one reason: bun is not installed on this machine, and a project whose `npm test`
cannot run is a project whose tests are aspirational.

- `tsx` runs the ESM TypeScript directly (`"type": "module"` in `package.json`), so no build step
  is needed for `npm start`, the migration runner or the four check scripts.
- Tests use `node:test` + `node:assert/strict`, which is in the runtime, not a dependency.
- `tsc --noEmit` is the type gate, and it is also what makes the `bun` path trustworthy: the code
  is typechecked against Node's own types (`@types/node`), not Bun's shim.
- Nothing imports a Bun-only API. `Bun.*` appears nowhere in `src/`; `fetch`, `AbortSignal.timeout`
  and `node:crypto` are all standard.

If you move a deployment to Bun, run `npm run test:bun` once: the suites assume each file is a
separate process, which matters because several tests mutate the module-level `runtime` object.

## robots.txt

**Closed 2026-12-04.** The file used to be `User-Agent: *` / `Disallow: /`, which read as a ban on
the fetch this product is made of. It was an indexing switch, not a reading policy: the site already
stamps `noindex, nofollow` on every page and serves an empty sitemap while `LOADOUT_ALLOW_INDEXING`
is off, so the `Disallow` was only blocking fetches that were never going to cause indexing.
[jeremy341/loadout#188](https://github.com/jeremy341/loadout/pull/188) changed
`apps/landing/app/robots.ts` and merged into `main` on 2026-12-04:

```
User-Agent: *
Allow: /docs/
Allow: /docs/search-index.json
Disallow: /
```

Production serves the old file until Vercel deploys the merge; `npm run docs:probe` reads the live
file and prints which state is current, so run it before the first deploy and again after. If the
file ever goes back to a bare `Disallow: /`, the answer is the same one `src/docs/fetch.ts` records:
re-open the ask, and set `HANNES_DOCS_FETCH_PAGES=false` in the meantime.

**Hannes still does not parse robots.txt at runtime.** That remains a deliberate gap, not an
oversight: the file's `Disallow: /` and its `Allow: /docs/` have to be read together to mean
anything, and a bot that silently switched itself off on a reworded line would be worse than one
whose maintainer checks. The control is the human one — the probe prints the state, the header of
`src/docs/fetch.ts` records it in a sentence — plus posture that holds either way:

- Every request sends `User-Agent: HannesBot/1.0 (+https://github.com/jeremy341/loadout; docs-sync)`,
  derived from `PROGRAM.repo` so the URL a crawler is handed actually opens. It used to name a
  `loadout/hannes` repository that does not exist.
- The index is refreshed on a slow timer (`HANNES_DOCS_REFRESH_MINUTES`, default 360).
- Page fetches are per-answer, capped (`HANNES_DOCS_MAX_PAGE_FETCHES`, default 3), throttled to at
  most one per second globally (`MIN_PAGE_GAP_MS` in `src/docs/fetch.ts`), and cached with a TTL
  (`HANNES_DOCS_PAGE_TTL_MINUTES`, default 360).
- `HANNES_DOCS_FETCH_PAGES=false` reduces the corpus to the search index alone — the answers still
  cite sections, they just quote the index snippet instead of the page body.
- The landing page is still disallowed, so `fetchLanding()` runs only by hand, for the curated
  supplement's drift check, never at answer time.


## Probe results

`npm run docs:probe`, 2026-12-04, from a residential connection:

```
robots.txt      disallows / for every agent
search-index    156 retrievable entries over 25 pages · 164.1 kB
prize catalog   8 rows · 25–4230 Ore · ESP32 starter kit first
probe OK — all 20 facts read.
```

All 20 entries in `FACT_SPECS` read from the live docs matched the value SPEC recorded — no
`~` drift lines, which means the site has not been reworded since the spec was written. The probe
exits non-zero if a fact cannot be read at all, and prints `~` (informational) when the value
differs from SPEC, because the docs are the authority and SPEC is the copy.

Run it:

- after any change to `src/loadout/facts.ts`, `src/docs/*` or `src/loadout/calculators.ts`;
- after the site is edited (a reworded sentence can change which section a fact lands in);
- before a release.

## The 37-command problem

`app.manifest.json` declares 37 slash commands. Slack's reference limit is 50, so the manifest is
valid, but the app-settings **import UI has historically refused payloads with more than 25
commands**. `npm run check:manifest` prints this warning rather than hiding it:

```
! manifest declares 37 commands. Slack's reference allows 50, but the app-settings UI has
  historically refused above 25. If the import fails, the Utility group is the first thing to
  move to inline `hannes:…` triggers.
```

If the import fails, in order:

1. Create the app with a manifest trimmed to the first four groups (Docs and advice, Calculators,
   Ships and review, Help desk = 24 commands), import, then add the rest from the Slack UI.
2. Or delete the Utility group from the manifest except `help` (`ping`, `stats`, `poll`, `remind`,
   `countdown`, `joke`, `fact`, `coinflip`) — `src/commands/utilityCommands.ts` registers them, and
   `check:manifest` will report the disagreement until the handlers are gated off too. Nothing in
   the help desk or ship flow depends on them.
3. Or keep them as inline triggers only: `hannes:recap`, `hannes:journal`, `hannes:hours`,
   `hannes:listen`, `hannes:train`, `HANNESSTOP`, `HANNESSTART` already work without any manifest
   entry, because they arrive as ordinary messages.

`/hannes-help` reads the registry, not the manifest, so a command that exists in Slack and not in
the registry (or the reverse) is exactly what step 4 of the check catches.

## Refreshing fixtures

```sh
npm run test:record
```

Fetches the live `docs/search-index.json`, runs it through `parseIndex`, and writes
`test/fixtures/search-index.json` only if the parse succeeds. The refusal matters: a truncated or
error-page fetch would otherwise land as a fixture whose page set no longer matches
`KNOWN_DOC_PAGES`, and the failure would show up as thirty unrelated test errors a week later.

`test/fixtures/recorded-sections.json` is hand-trimmed section bodies for the retrieval tests and
does not need re-recording on every docs edit — re-record it when the section text a test quotes
actually changes.

After a refresh, run the full suite. `test/citations.test.ts` and `test/retrieval.test.ts` are the
two that notice when the site moves, and they are the reason the fixtures exist.

## Defects found while testing, and what stopped them coming back

These were real bugs in code that typechecked and looked reasonable. Each now has a named test.

| Defect | Effect if shipped | Guard |
|---|---|---|
| A sentence-final URL swallowed its full stop: `https://…/docs/requisitions.` was judged as a path, failed the resolve check, and was defanged to `loadout[.]dino[.]icu` — or blocked the whole reply as `url_not_allowed` | Every citation at the end of a sentence was destroyed, on both the docs answer and the ticket path | `splitTrailingPunct` + `test/outputFilter.test.ts` ("a citation ending a sentence stays a citation") |
| `stripSlackSyntax` neutralised `<!channel>` by rewriting it to `@channel`, which Slack parses as a workspace-wide ping | The bot's own safety fix manufactured the ping; a model copying one out of chat did too | `BARE_MASS_PING` code-span rule + `test/docs.test.ts` |
| Three doc anchors pointed at sections that do not exist (`/docs/project-types#web-apps`, `#mobile-apps`, a pricing anchor) | Links that land at the top of a long page read as the bot not knowing where its own answer is | `test/citations.test.ts` resolves every literal against the recorded index |
| `parseShipId` accepted `S-0` | A zero id reached the store and updated the wrong row | `test/ships.test.ts` |
| `resubmitWarning` compared against nothing, so a repeat ship claiming the same hours as last time looked fine | Double-claiming hours is the exact fraud vector §6.5 exists for | `test/ships.test.ts` ("a resubmission says how much new work the docs ask for") |
| `num()` clamped an out-of-range env value silently | A mistyped `HANNES_COMPACT_HOUR` ran the digest at the default time and the deployment looked healthy | `env.ts` warns on every clamp, asserted in `test/env.test.ts` |
| `isAllowedUrl` accepted `http://` on the program's own host | A citable link a builder is guaranteed to click, over cleartext | https-only check + `test/outputFilter.test.ts` |
| The daily-compact summary could carry `<!channel>` or a `<@U…>` mention into a channel-wide post | A digest that pings the workspace, or singles out one person | `safeCompactSummary` refuses and logs (`test/memory.test.ts`) |
| The supplement label said "Not in the Docs yet" for entries whose own `verifyUrl` is a Docs page | The reply contradicted itself, and taught builders to distrust the half that was correct | `test/supplement.test.ts` branches the label on the path |

## Known gaps

- **Hours are claimed, not proven.** Hackatime and Lapse are not connected, so every journal and
  ship figure is labelled *claimed* with the standing disclaimer (`HOURS_DISCLAIMER`,
  `src/ships/types.ts`). Wiring those APIs is the largest remaining improvement.
- **Orry's `program.json` contradicts the docs** (currency name, level cap, Requisition levels).
  Hannes reads the docs instead of a config file by design; the fix for the shared-confusion
  problem is upstream with Netic, not here.
- **One instance per workspace.** Nothing coordinates two running copies; a second one double-posts
  answers, double-counts activity and races the daily compact. There is no leader election.
- **In-memory dedupe windows are restart-lossy** (`DEDUPE_WINDOW_MS`), so a restart inside ten
  minutes can repeat a chime. Accepted: the alternative is a table write per candidate reply.
- **DST edge on the daily compact.** `nextAt` computes the offset at check time, so the digest can
  fire an hour early or late on the two shift days a year. It stays within the same local day,
  which is the only property anything depends on. Default zone is `Europe/Berlin` (SPEC Q12).
- **The GitHub webhook is inert without `GITHUB_WEBHOOK_SECRET`** by design: 503, no work done.
  Same for the API key on `/ask` and `/dm`. Unconfigured means unavailable, never open.

## Verifying a build

```sh
npm run check          # typecheck + config + manifest + 232 tests, all offline
npm run docs:probe     # the only network call in the workflow
```

Current state at the time of writing: `tsc --noEmit` clean, `check:config` OK (16 tables, all
`hannes_`-prefixed, no unused migrations), `check:manifest` OK with the 37-command warning,
232/232 tests passing, probe OK with no drift.
