# Hannes — user decisions log

Owner record of settled decisions, taken from the person commissioning the port. These
**override** the recommendations in `SPEC.md` §10: where the two disagree, this file wins and the
code follows it.
Decided by Fazin on 2026-12-04.

| # | Question | Decision | Overrides |
|---|---|---|---|
| Q2 | Coexistence with Orry (`NeticYTOF/orry`) and `apps/bot` in `jeremy341/loadout` | **Hannes is the primary bot for LOADOUT help.** He owns the help surface, including the Phase 3 ambient chat layer. He does not defer to Orry. | §10 Q2 recommendation (own channel + defer) |
| Q3 | Database | **Use the shared LOADOUT database** *if* Orry and the landing app already share one — otherwise give Hannes his own. Conditional: verify in Step 0, then record the finding here and in `docs/BUILD-NOTES.md`. Every Hannes table keeps the `hannes_` prefix, and Hannes never reads or writes `Ticket`, `TicketMessage`, `BotQaCache`, `BotJob`, `BotOutbox`. | §10 Q3 recommendation (separate DB) |
| Q11 | Reply language | **English only, no exceptions.** Retain Pixl's absolute persona rule and the polite nudge. Do not implement "match the user's language". | §10 Q11 recommendation |
| Q1 | Fetching doc pages despite `robots.txt: Disallow: /` | **Yes, fetch politely** — and the file was changed instead of the posture. [jeremy341/loadout#188](https://github.com/jeremy341/loadout/pull/188) merged 2026-12-04: `Allow: /docs/` plus `Allow: /docs/search-index.json`, `Disallow: /` for everything else (SPEC §0.6). `HANNES_DOCS_FETCH_PAGES=true` by default, descriptive `User-Agent`, only the pages an answer needs, low rate, long cache (SPEC §5.3). Snippet-only fallback stays behind the flag. | — (superseded by the upstream change) |
| Q3 | Database — Step 0 verification, recorded as that decision required | **One shared Postgres exists; the existing bot does not touch it directly.** `apps/landing/prisma/schema.prisma` declares `provider = "postgresql"` and owns `Person`, `Ticket`, `TicketMessage`, `BotQaCache`, `BotJob`, `BotOutbox`, `BotHelper`. `apps/bot` has no `pg` or `prisma` dependency at all: it reads and writes those rows through the landing app's HTTP API with `x-loadout-service-key` (`site.qaGet`/`qaPut`, `JobRow`). So the condition in the decision ("if Orry and the landing app already share one") is true for the landing app and **not** the pattern the upstream bot follows. Hannes ships direct `postgres` access with `hannes_`-prefixed tables and never touches the seven tables above; pointing it at the shared database is possible but puts a second migration history on a Prisma-owned database. **Owner decision outstanding**: separate database, shared database with Hannes migrations applied to its own schema, or the upstream service-key HTTP pattern. | Qualifies the Q3 decision; none of the three changes the `hannes_` prefix rule |


Settled earlier in the same conversation and unchanged:

- Slash-command namespace: **`/hannes-*`**.
- Four LOADOUT capabilities: **docs RAG with citations**, **Ore / Track XP / prize
  calculators**, **project-fit & track advisor**, **ship submission & review flow**.
- Pixl-only features with no LOADOUT equivalent: **replace with LOADOUT versions**, drop
  what has no analogue.
- Shape: **standalone bot repo at the workspace root**, no monorepo.

Remaining §10 questions run on their SPEC.md defaults: Q5 (models env-overridable),
Q6 (Toolbelt supplement, labelled provisional), Q7 (MIT + Pixl attribution),
Q8 (channels configurable), Q9 (ship flow labelled "rehearsal"), Q10 (App Home deferred),
Q12 (`Europe/Berlin` compact timezone).

## One safety valve kept under Q2

Because Hannes is primary rather than deferring, he must still avoid double-answering:
when another bot has already replied to the same parent message, Hannes does not stack a
second answer on it. `HANNES_DEFER_CHANNELS` stays as an env knob so the team can quiet
him per-channel without a code change. The Orry overlap is a deployment consideration to
note in the README, not a reason to reduce scope.
