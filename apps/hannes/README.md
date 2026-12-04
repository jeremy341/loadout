# Hannes

The LOADOUT mentor bot in Slack. Named for the miner who taught the work and looked after
someone who had nothing — the character is in `docs/SPEC.md` §4.1, and the tone rules are
enforced in code, not hoped for.

Hannes answers LOADOUT program questions **from the published docs, with the section cited**,
runs the Ore / Track XP / price calculators, reads a project idea against the fit rules, takes
ship submissions, and works the help desk in `#loadout-help`.

- Program site and docs: <https://loadout.dino.icu> — corpus at `/docs/search-index.json`
- Design document and rule-by-rule rationale: [docs/SPEC.md](docs/SPEC.md)
- Decisions taken during the port, with alternatives: [docs/DECISIONS.md](docs/DECISIONS.md)
- Build, verification and operational notes: [docs/BUILD-NOTES.md](docs/BUILD-NOTES.md)

## What makes it different from a generic Slack bot

| | |
|---|---|
| Answers are retrieved, not remembered | Every program number is read from the live docs at request time. No rate, level or price is hardcoded — `npm run check:config` fails the build if one appears in `src/config.ts`. |
| Every answer cites its section | Links resolve against the published index before they are sent. A page or anchor that does not exist cannot be cited (`test/citations.test.ts`). |
| It says when it does not know | A question the docs do not cover gets "that isn't in the docs" plus where the answer would live — never a plausible guess. |
| The deterministic guard is not the prompt | Profanity, money, dates, approval predictions, unpublished numbers and off-site links are removed by `src/ai/outputFilter.ts`, which holds when the model ignores its instructions. |
| Memory cannot be weaponised | Personal identity facts are never stored, and another person's memory is not readable by anyone but them and an admin — with an audit row. |
| It never claims to be the program | "the team", never "we". Orry, Goose Lee and Jerry are third person, always. |

## Requirements

Node 20+ (developed on 22), Postgres 15+, and a Slack app created from `app.manifest.json`.
Bun also runs it (`npm run start:bun`), but the toolchain here is `tsx` — see
[docs/BUILD-NOTES.md](docs/BUILD-NOTES.md#why-tsx-and-not-bun).

## Install

```sh
npm install
cp .env.example .env        # fill in the three REQUIRED vars, then the gates you want
npm run db:migrate
npm run check               # typecheck + config + manifest + 232 tests
npm start
```

`npm run check` is the gate. It is deliberately four commands in one: a change that typechecks
but leaves a command out of the manifest, or a manifest that promises a handler that does not
exist, is a silent runtime failure, and both are checked before tests run.

## Configuration

Everything Hannes reads is in `.env.example`, and every variable is documented in
`docs/SPEC.md` §8. The rule throughout is **fail-closed**:

- A missing required variable (`SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, `DATABASE_URL`) stops startup.
- A missing feature gate **disables the feature**, it never silently enables it:
  no `OPENROUTER_API_KEY` means no AI replies, no `GITHUB_WEBHOOK_SECRET` means the webhook
  returns 503 rather than accepting unsigned pushes, no `HANNES_MAIN_CHANNEL` means the daily
  compact does not post.
- Slack channel targets are IDs from env, never names in code and never auto-discovered.

## Commands

37 slash commands under `/hannes-`, plus the thread-level inline triggers that do not need
Slack's command UI — `hannes:recap`, `hannes:journal <text>`, `hannes:hours <n>`, `hannes:listen`
(and `hannes:listen?` to check), `hannes:train`, and `HANNESSTOP` / `HANNESSTART` to mute or unmute
one thread. `/hannes-help` prints the command list in-channel, grouped and filtered by what the
reader is allowed to use.

| Group | Commands |
|---|---|
| Docs and advice | `ask`, `status`, `sources`, `fit`, `track`, `research`, `toolbelt`, `docs` |
| Calculators | `ore`, `xp`, `level`, `price`, `prize` |
| Ships and review | `ship`, `myships`, `review`, `accept`, `sendback` |
| Help desk | `resolve`, `reopen`, `helpers`, `addhelper`, `removehelper`, `helpstats` |
| Memory | `mymemory`, `remember`, `forget`, `memories` |
| Utility | `ping`, `stats`, `poll`, `remind`, `countdown`, `joke`, `fact`, `coinflip`, `help` |

## Data

Sixteen tables, all `hannes_`-prefixed, in `migrations/0001…0008`. Hannes writes only its own
tables. It reads no other bot's data and never touches another app's tables — the shared
database decision is recorded in `docs/DECISIONS.md`.

## Testing

```sh
npm test                      # 232 tests, no network, no database, no Slack tokens
npm run test:record           # refresh test/fixtures from the live docs
npm run docs:probe            # read the live site and report every fact + robots.txt
```

The suite runs offline against `test/fixtures/search-index.json`, which is the recorded live
index. `npm run test:record` regenerates it and refuses to write a payload the parser rejects,
so a stale fixture is a deliberate act, not an accident.

## Operations

- Socket Mode only: no public hostname, no inbound Slack URL, no signing secret. The Express
  port exists for in-cluster health, GitHub webhook and a DM relay, each guarded (`docs/SPEC.md` §7.3).
- Run **one** instance per workspace. Two instances double-post, double-count and race the
  daily compact.
- The docs fetcher is polite rather than `robots.txt`-driven: it never parses the file at runtime.
  `loadout.dino.icu/robots.txt` now allows `/docs/` and `/docs/search-index.json`
  ([jeremy341/loadout#188](https://github.com/jeremy341/loadout/pull/188), merged 2026-12-04) and
  disallows everything else, which is why page fetches are capped, throttled to one per second and
  cached, and why the landing page is never fetched at answer time. Run `npm run docs:probe` to see
  which state the live file is in, and set `HANNES_DOCS_FETCH_PAGES=false` if it regresses — full
  procedure in [docs/BUILD-NOTES.md](docs/BUILD-NOTES.md#robots-txt).

- Audit rows go to `hannes_logs` when `HANNES_LOGS_CHANNEL_ID` is set, and to the console otherwise.

## Where this sits relative to `apps/bot`

`jeremy341/loadout` already ships a LOADOUT Slack bot at `apps/bot`, and its `BOT_NAME` default is
already `Hannes`. The two are the same product at different depths, and the differences are decisions,
not details:

| | `apps/bot` | this app |
| --- | --- | --- |
| Runtime | Bun 1.3.14, HTTP receiver, `PORT` | Node 20+ under `tsx` (Bun scripts included), Socket Mode only |
| State | none of its own — reads and writes the landing app's Prisma tables over HTTP with `x-loadout-service-key` | direct `postgres`, 16 `hannes_`-prefixed tables and its own migrations |
| Commands | `/loadout-remind`, `/loadout-countdown`, `/loadout-poll` | 37 under `/hannes-*`, declared in `app.manifest.json` |
| Docs answers | QA cache, then Anthropic over the corpus; best-passage fallback | same shape, plus a citation allowlist, a deterministic output filter, a curated supplement for facts the docs do not carry, and a live probe of every published number |
| Extra surfaces | help desk, notices/outbox, the "thx" rule | all of those, plus the track advisor, the Ore/XP/prize calculators and the ship-review flow |

Its `README.md` points at `plans/proposals/slack-bot-spec.md` for behaviour; that file is not in the
repository. `docs/SPEC.md` here is the complete written spec of the same bot, which is why it is the
thing worth reviewing before any code is merged.

Nothing in this directory is wired into the root workspace, `knip.jsonc` or `.github/workflows/ci.yml`
on purpose: those configs enumerate their workspaces explicitly, so an un-registered folder is skipped
rather than failing the checks with a runtime they do not run. Integration is a separate, deliberate
change — register the workspace, add the `Landing quality` sibling job, and settle the namespace and
database questions first.

## License

MIT, matching the Hack Club Pixl project this was ported from. Pixl is pinned as a submodule under
`references/pixl` and its reuse is recorded in `docs/source-audit/ATTRIBUTION.md`; the architecture
this app derives from `pixorpheus` is noted in the header of each file that carries it.
