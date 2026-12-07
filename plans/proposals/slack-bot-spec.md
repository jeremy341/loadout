# Slack bot: behaviour spec

**Status:** Proposal and implementation record, written 7 Dec 2026 from the `apps/bot` code on the port branch. Internal. It describes what the code does. It does not record owner approval of the open items in section 17.

Everything here is [staging work](../../docs/development/staging-posture.md). Nothing in it claims a live service. The bot owns no program policy: eligibility, Ore, levels, prices and prizes belong to the plans in [the plan index](../00-index.md) and the published Docs.

Running the bot (environment, Slack app, safeguarding setup, deployment order) is in [Slack bot operations](../../docs/development/slack-bot-operations.md). Section numbers 2 to 12 are cited by comments in `apps/bot`, so keep them stable.

## 0. Build rules

- Behaviour only: no code or copy from reference projects. [Source decisions](../../docs/source-audit/DECISIONS.md) and [attribution](../../docs/source-audit/ATTRIBUTION.md) own what was ported, rebuilt or left out.
- No Slack ids in the repository. Every id comes from the environment.
- The bot has no database and never reads the site database. It uses the service routes in section 9 and keeps only transient state in memory.
- Users are 13 to 18. Optional features require explicit configuration. Docs answers, the calculators, the track advisor, style training, community facts and viewing historical memory default off. Stored community facts, tone notes and personal memory no longer influence generated replies.

## 1. Modules

| Module | Job |
| --- | --- |
| `desk` | Help desk. On only when a help channel is configured. |
| `commands`, `tools` | Slash commands; reminders, countdowns, polls. |
| `notices` | Delivers the site's outbox (channel posts, ticket resolve notices, channel invites) and takes the `orders` DM words. |
| `safety` | Safeguarding screen and output filter. |
| `docs` | Docs retrieval and answers (section 10), used by `/loadout-ask` and the desk. Off unless `DOCS_ANSWERS_ENABLED`. |
| `program` | `/loadout-calc` (section 10). Off unless `CALCULATORS_ENABLED`. |
| `advisor` | `/loadout-advise` (section 10). Off unless `TRACK_ADVISOR_ENABLED`. |
| `recap` | Channel recap (section 10). On only when `RECAP_CHANNEL_IDS` lists a channel. |
| `summary` | Daily channel summary (section 10, W2.6). On only when `SUMMARY_CHANNEL_IDS` lists a channel. Owns the `compact` and `yesterday` words and the admin delete. |
| `style` | Style training (section 10). On only when `STYLE_TRAINING_CHANNEL_ID` is set. Also owns the `style off` and `style on` direct-message words. |
| `memory` | Private viewing of historical facts, opt-out, deletion and staff purge. Viewing defaults off. |
| `orphan` | The "thx" reply. |

A module that fails to register is logged and the others still load.

## 2. Configuration

The variable table is in [the bot README](../../apps/bot/README.md). Startup reports each invalid setting. Recap, summary and training need a model key and at least one safeguarding lead. Their configured channels exclude the help channel. Silenced and review channels cannot overlap the help, training or avatar channel.

## 3. Help desk

- **Trigger:** a top-level message from a person in the help channel, at least 8 characters and not only emoji.
- **New question:** the safeguarding screen runs first (section 15). Then: a reaction, a placeholder reply in the thread, a ticket on the site (text up to 4,000 characters), a helper handoff (section 4) or, with Docs answers on, an answer from the Docs, a link to a similar closed ticket when the site returns one, and the placeholder is edited into the reply with a resolve button. The author is offered a title for 3 minutes.
- **Not English:** the placeholder asks for English until the reply replaces it; the ticket is still created.
- **Thread replies:** stored on the ticket. Replies from non-helpers are screened first, and a hit is not stored.
- **Resolve and reopen:** buttons (author or helper). Helper macros `?resolve`, `?close`, `?reopen`, `?faq` as the first word.
- **Auto-close:** at startup and every 24 hours, tickets with no activity for 5 days are closed unless marked keep open.
- **Helpers:** the site's list, cached for 60 seconds. Admins count as helpers.
- **Replies from the staff side** arrive through the outbox (section 5). The bot has no inbound delivery route.

## 4. Help desk handoff

By default, and whenever Docs answers have nothing to say, the desk confirms that a helper will answer. With `DOCS_ANSWERS_ENABLED` and an answer, the reply is that answer with up to three Docs links. Either way it has a Resolve button and a link to a similar closed ticket if the site found one. Helpers can use `?faq` to link the published FAQ. The Docs remain available on the site.

## 5. Notices

The site decides what to send; the bot polls the outbox about every 30 seconds, delivers (DM, ticket thread or named channel) and reports sent or failed. The site owns retries. At claim time the site cancels an order alert if the recipient is banned, has lost fulfiller status, has opted out or no longer holds the queued Slack id. A failed order-alert send is final. `orders on`, `orders off` and `orders status` in a DM read and change the fulfiller's order-alert setting on the platform (`/api/internal/bot/fulfiller-alerts`), so a restart keeps it. A person who is not a fulfiller is refused, and a change is reported only when the site has confirmed it (W3.6).

**Channel posts.** The site can also queue a top-level post into a named channel (`channel-post:<topic>`). The bot escapes the text and makes web addresses non-clickable, and a target that is not a channel id fails for good. Topics are off by default and include a project's final approval (title and public page link only; no reviewer, feedback, hours or Ore, and nothing for a first pass, a rejection or a banned builder), and a push to `main` or a pull request merged into `main`, received by the signed route `POST /api/code-host`, as well as shop catalog changes from the seed, including changes to limited availability. Concurrent seeds report the same change once.

**Ticket resolve and channel invites (W3.6, W3.7).** `ticket-resolved:<ticketId>` is the Slack side of a resolve the site has already recorded: the ticket's reaction moves to resolved and the resolved message with a Reopen button is posted. The bot does not close or audit the ticket. The site cancels a resolve notice at claim time if the ticket is missing or open, or if the notice belongs to an earlier closure. `channel-invite:main` and `channel-invite:review` invite the named person to the configured channel with `conversations.invite`. Already in the channel counts as success, no configured channel fails for good, and a fixed set of six permanent Slack refusals fails for good. Every other error is retried. The item's text is never posted. The site cancels an invite if the person is missing, banned or no longer holds the queued Slack id. An explicit backfill can requeue an eligible cancelled or permanently failed invite. The invite scopes are unverified (see the bot README).

**Direct message limits.** With `LOADOUT_BOT_DM_LIMITS=on` the site hands the bot at most 5 direct messages a minute for one person, 60 a minute overall and 1000 a day. A message over a limit waits; none is dropped. These figures are proposed.

## 6. Quiet channels

`SILENCED_CHANNEL_IDS` suppresses recap, summary, orphan thanks and public pixel-avatar posts. Name-triggered recap and summary requests are also quiet in `REVIEW_CHANNEL_ID`. An explicit Slack mention addresses the safeguarding listener in the review channel. Outbox delivery, the safeguarding screen and private command replies remain available.

## 7. Slash commands

The bot registers 18 slash commands. Three of them belong to features that are off by default and say so until turned on.

Replies are private unless stated, and a refused private reply is never posted publicly instead.

| Command | Behaviour |
| --- | --- |
| `/loadout-help`, `/loadout-ping`, `/loadout-stats` | Command list, round trip, counts since restart. |
| `/loadout-lastship` | The person's latest approved ship. |
| `/loadout-ask [public] <question>` | An answer from the published Docs (section 10). Private, or with `public` posted in the channel with the question. Off unless `DOCS_ANSWERS_ENABLED`. |
| `/loadout-calc <ore\|xp\|level\|price\|prize> ...` | Program values from the published Docs. Off unless `CALCULATORS_ENABLED`. |
| `/loadout-advise <idea>` | Track guidance for a project idea. Off unless `TRACK_ADVISOR_ENABLED`. |
| `/loadout-ship <text>` | Posts an announcement of the person's approved ship in the channel. |
| `/loadout-remind`, `/loadout-countdown`, `/loadout-poll` | Stored through the site, so they survive a restart. |
| `/loadout-helpers` (helpers), `/loadout-addhelper`, `/loadout-removehelper` (admins) | Helper list. |
| `/loadout-coinflip` | A heads or tails, visible only to the person who asked. Anyone may use it. |
| `/loadout-pixelavatar [size]` | Wave 3 (W3.8). A pixel-art copy of the requester's own profile picture, posted in a channel listed in `AVATAR_CHANNEL_IDS`. Off unless listed. It cannot be used on anyone else, and the size is from 2 to 64 (default 8). Only members of the requester's team; bots, deactivated accounts and guests are refused. The requester gets a private note with a delete button, which only the requester or a helper can press; after a restart only helpers can. See the [bot README](../../apps/bot/README.md#pixel-avatar). |
| `/loadout-helpstats` (helpers) | The help desk's total, open and resolved ticket counts, read live, with the read time. Unavailable means no numbers at all. |
| `/loadout-fact add <text>`, `/loadout-fact remove <id>` (admins), `/loadout-fact list` (helpers) | The community facts (wave 2, W2.1). Each fact is screened before it is sent; a refused fact is never stored. Private replies only. Disabled unless `COMMUNITY_FACTS_ENABLED` is set. A reply says a change was made only when the platform confirmed it. |

Staff features (wave 1): delete-by-reaction (helpers only, bot messages outside the help channel, nothing stored), the welcome direct message (in memory only), the ship log (one line per ship announcement in a staff channel) and the audit record of refused and failed helper changes and reaction deletions. Delete-by-reaction, the welcome and the ship log are off unless their setting is given; the coin flip, the helper counts and the audit record have no switch. See the [bot README](../../apps/bot/README.md#staff-features).


Per-person limits: `/loadout-help`, `ping`, `ship`, `lastship`, `stats`, `coinflip`, `helpstats`, `helpers`, `addhelper`, `removehelper`, `fact`, `pixelavatar` and `ask` share 10 a minute. `/loadout-calc` allows 20 a minute, and `/loadout-advise` is limited by the model gate (section 14). Reminders and countdowns are limited only by how many are pending, and `/loadout-poll` has no limit. `/loadout-pixelavatar` also allows one picture per person per minute, a proposal the spec does not fix.

The catalog caps registration at 25 commands. The three `/loadout-fact` subcommands count as one command.

Pixel avatar (wave 3, W3.8): the picture is downloaded only from Slack's avatar hosts over https, with a 10-second timeout and a 5 MB cap, and its size is read from the header and refused above 4096 pixels a side before it is decoded. Nothing is stored; the maker of each picture is kept in memory only, capped, so a restart leaves only helpers able to delete. A helper deleting someone else's picture is audited as `bot_message_deleted`. The bot needs `files:write`.

## 8. The "thx" rule

A message from the configured other bot gets a short threaded reply, at most once per channel per 10 minutes, never in the help channel. Empty id turns it off.

## 9. Site routes

All under `/api/internal/bot/`, with the `slack-bot` service key: `tickets` (with `open`, `similar`, `:id`, `:id/messages`), `helpers`, `person`, `ships/last`, `ships/approved`, `outbox` (with `ack`, `fail`), `jobs`, `tickets/stats` (read only, the three counts and the read time) and `audit` (write only, one entry per staff action), `fulfiller-alerts` (`GET` with `slackId`; `PUT` with `slackId` and `on`) and `qa` (the answer cache: `POST` looks a question up, `PUT` stores an answer; used only with Docs answers on). A change by someone who is not a fulfiller gets `403 not_fulfiller`.

Wave 2 routes (the client has a method for each; the fake site and the module test kit answer them too): `facts` (`GET` list; `POST` add with `adminSlackId` and `text`; `DELETE` remove with `adminSlackId` and `id`), `memory` (`GET` with `slackId`, `viewerSlackId` and an optional `reason`, which is required when the viewer is not the person; `DELETE` forget), `memory/consent` (`POST` opts out and deletes all personal facts in one transaction), `style` (`GET`, `PUT` notes, `DELETE` clear), `style/optouts` (`GET`, `POST`), and `summaries` (`GET` by `channelId` and `day`, `PUT`, `DELETE` by `adminSlackId`). The platform admin-only routes (fact add and remove, style clear, summary delete) check the platform's own admin list, which can differ from the bot's: an id not on it gets `403 forbidden`, and an empty list gets `503 admin_list_not_configured`. The `/loadout-fact` command calls the fact routes, the `memory` module calls the memory routes, and the `style` module calls the style routes. The `summary` module calls the summary routes: `GET` and `PUT` for a stored day, and the admin `DELETE`.

## 10. Optional features

- **Docs answers.** `DOCS_ANSWERS_ENABLED` defaults to `false`. The question is screened first (section 15), then matched to sections of the
  published `/docs` pages read from the site. A few questions are answered by quoting one section. Otherwise one model call writes an answer
  from those sections; without a model key or a safeguarding lead the answer is quoted instead. The answer must be supported by the sections
  and pass the output filter (section 16). An answer may be cached for questions made only of numbers, everyday words and words of the Docs,
  and a cached answer is reused for up to 30 days. With the setting off, `/loadout-ask` still screens its text and then says answers are off.
- **Calculators.** `CALCULATORS_ENABLED` defaults to `false`. `/loadout-calc` computes Ore, XP, level, price and prize values from figures
  read from the published Docs. No model is called. The input is not screened.
- **Track advisor.** `TRACK_ADVISOR_ENABLED` defaults to `false`. `/loadout-advise` screens the idea, matches its technical words to the
  published track examples, and may add one model-written reason from the matched words and track text. It is guidance, not a review. With
  the setting off the idea is still screened.
- **Community facts.** `COMMUNITY_FACTS_ENABLED` defaults to `false`. Helpers can list facts and admins can add or remove them when enabled.
- **Historical memory.** `MEMORY_VIEW_ENABLED` defaults to `false`. It enables `memory`, `memory show` and admin `memory lookup <@person> <reason>`. `memory delete <id>`, `memory delete all`, `memory off` and audited admin `memory purge <@person> <reason>` are always available in DMs. The bot no longer learns personal facts from conversations.
- **Channel recap (W2.5).** It needs a model key and a safeguarding lead. A person's message in a channel listed in `RECAP_CHANNEL_IDS` (never the help channel) that starts with the
  `<botname>:recap` (matched without regard to case) asks for a summary. The timeframe is optional: `30m`, `2h`, `1d` or `today`
  (midnight Europe/Berlin). Without one the window is six hours, and the timeframe runs from five minutes to seven days. In a thread the
  recap covers that thread. Chat does not answer these requests. The reply is always private: an ephemeral message, or a direct message
  if Slack refuses the ephemeral one. Steps, in order:
  1. One recap per person every 10 minutes. The model gate's switch and daily budget apply.
  2. Read up to 100 of the window's most recent people's messages. Bots, joins, edits, empty messages and other recap requests are left
     out. The summary says when there were more.
  3. Screen every message read (section 15). A hit makes no model call. The flagged message's author gets the safeguard route, and the
     person who asked gets a plain refusal.
  4. Neutral labels: people become "Person 1", "Person 2" in order of first message. Mentions and known names are replaced, channel
     references, links and broadcasts are removed, and contact details are scrubbed.
  5. One model call in the `recap` lane, asked for three to six short bullets with no names, quotes, opinions, money, dates or links.
  6. The output is checked for any known name and then through the output filter (section 16) before it is sent. The reply says how many
     messages it covers.

  Nothing is stored. The messages live in memory for that one request.
- **Daily summary (W2.6):** off until `SUMMARY_CHANNEL_IDS` lists a channel, and never the help channel. A person's
  `<botname>:compact` in a listed channel gives a summary of today so far, from midnight Europe/Berlin to now. `<botname>:yesterday` gives
  yesterday's stored summary, or makes and stores it when there is none. Both are posted in the thread of the request. Refusals, errors and the
  cooldown notice are private. Today so far is never stored. A bot admin's `<botname>:compact delete <YYYY-MM-DD>` or `<botname>:compact delete all`
  removes stored summaries through the platform. A person who is not an admin is told that a channel summary is not theirs to delete and to ask a
  lead. Steps, in order:
  1. One request per channel every 10 minutes. A request already being made for the same day is refused privately. The model gate's switch and budget apply.
  2. Read every page of the day's top-level messages, newest first, up to 5000. A day over the cap keeps its latest 5000 and says so. Bots, joins, edits, empty messages and summary requests are left out.
     If the cap is reached the summary says so. If any page fails, nothing is posted or stored.
  3. Screen every message read (section 15). A flagged message goes to its author's safeguard route once and is left out of the model input, and it is
     not counted in "covers N".
  4. Neutral labels from every author in the window, so a name typed in another message is covered too. A name Slack will not give fails the run.
  5. The day is cut into at most four parts of about 6000 characters of whole lines. A day with more is summarised from four parts spread evenly
     across it, and the summary says it covers part of the day. One model call per part, and one merge call when there is more than one part, in the
     `summary` lane. Five to ten bullets, at most 500 output tokens each call.
  6. Every bullet is cut to 300 characters and then checked for any known name, any "Person N" label, and the output filter. A bullet that fails any
     check fails the run. A partial or capped summary spends its last bullet on a note written by code.
  7. The bullets are posted in the thread, or stored, and nothing else is kept.
  The daily run stores each listed channel's previous Berlin day at 00:05, one channel at a time, and posts nothing. A day already stored is skipped.
  A stored-summary check that cannot be read skips the day. A failed Slack read, model call or store is a failure, and is tried once more after 30 minutes. A budget refusal skips the day, as does a day with no messages, which stores nothing.
  Only the previous day is caught up on startup.
- **Style training (W2.4):** off until `STYLE_TRAINING_CHANNEL_ID` is set, and never the help channel. An admin's `<botname>:train start`
  in that channel starts collection; `status`, `stop` and `stop clear` are the other admin words. Admin only, in that channel only, and every reply is
  private. Collection takes only new messages from people (no bots, edits or joins, and no backfill), screens each one as it arrives (a hit goes to
  the safeguard route and is not kept), and drops anyone who has opted out. Every six hours, with at least 20 messages, one model call in the
  `style` lane writes short style notes (at most 600 output tokens; the stored notes are cut to 1500 characters). The names are replaced with
  labels first, and the output is checked for a known name, a label, any digit, and then through the output filter. A run that fails keeps the
  previous notes; `stop clear` deletes them through the platform. A person writes `style off` or `style on` in a direct message to opt out or back
  in, and an opt-out drops their buffered messages at once. The notes are replaced at the next run, not at once. A restart turns training off.
## 11. Data kept for the bot

The site holds tickets, ticket messages, helpers, jobs and the outbox. Answer-cache rows (written only with Docs answers on) hold the normalised question, the answer and its links, and expire 90 days after creation or last confirmation, whichever comes first.

Retention runs in the site's `session-cleanup` job. Sent outbox rows are deleted seven days after they were sent, except channel invites, which are kept because their dedupe key is the once-per-person guard. Code host delivery deduplication lasts only while its sent row is retained. Failed outbox rows are kept for queue health, which excludes cancelled rows. Retention of tickets and the other stores is not set by this work.

The staff features add two stores. The audit record is held by the site and holds no message text. The welcome record and the ship log's 15-minute pause are held in memory only, so a restart forgets them and nothing is kept for them.

Model requests carry words only: Slack ids and mentions are replaced before sending. Names a person types are not detected.

A recap stores nothing. Its messages are held in memory for that one request and dropped once the summary is sent or refused.

A daily summary stores one row per listed channel per day: up to ten bullets, each at most 300 characters, with no names and no quotes. The row is kept 60 days from its day and removed by the platform's `session-cleanup` job. A `<botname>:compact` summary stores nothing. A delete by an admin removes the rows at once.

Historical personal memory has one row per fact on the site: the fact text (at most 300 characters, scrubbed), the source message timestamp, and the created and updated times. Facts are removed 180 days after their last update by the platform's cleanup job (`session-cleanup`); the 180 days hold only while that job runs. Opting out and `memory delete all` remove them at once, and a staff purge removes one person's facts with an audit row.

Style training stores one row of notes on the site (at most 1,500 characters), replaced at each run and cleared by `stop clear`. Collected messages are held in memory only, at most 300, and are dropped when a run uses them, after 24 hours, or when training stops. Nothing is written to disk.

## 12. Failure behaviour

- A handler error is caught and logged as one JSON line without message text or tokens.
- Site unreachable on a new help question: the placeholder says so and ticket creation is retried for 15 minutes.
- Repeated Slack deliveries are ignored using recent event ids.
- Limits, budgets and cooldowns are in memory and reset at restart.

## 13. Tests

Unit tests sit beside the code (`bun test src` in `apps/bot`); `bun run smoke` drives the desk and model gate against fakes. Required checks are listed in [the required-check contract](../../docs/development/required-checks.md).

## 14. Model gate and lanes

Every model call goes through one gate and one provider caller. The lanes are `desk`, `ask`, `docs`, `advise`, `recap`, `style` and `summary`. The `desk`, `ask`, `docs` and `advise` lanes count against each person's hourly limit; `desk` also allows 120 calls per channel per hour, and `docs` 300 across the lane (proposals, section 17). The `recap` lane allows 12 calls per channel per hour and 60 across the lane, and counts against each person's hourly limit. The `style` lane is a scheduled run, not a person's request, so it has no per-person limit and allows 2 calls per hour across the lane. These limits are proposals (section 17). The `summary` lane has no per-person limit and allows 60 calls an hour across the lane, enough for one summary of up to five calls per channel in a midnight run over several channels, and a backstop against a loop (a proposal).

- Closed to all calls without a model key or without a safeguarding lead.
- Also refuses oversized requests, calls over the daily token budget, and calls over per-person, per-channel or per-lane hourly limits. Values are in [`gate.ts`](../../apps/bot/src/ai/gate.ts) and [`limits.ts`](../../apps/bot/src/limits.ts).

## 15. Safeguarding

A model-free screen for self-harm, abuse, grooming and unsafe-contact phrasings. It is best effort and will miss some wording.

**Where it runs.** The listener screens DMs, mentions, bot-name triggers outside the review channel, recent messages in addressed channel threads, and ordinary messages in `SAFEGUARD_CHANNEL_IDS`. The desk screens help questions and non-helper replies in help threads. `/loadout-ask` and `/loadout-advise` text is screened with those features on or off. Eligible community-fact additions are screened even with fact commands disabled. Recaps and summaries screen the messages they read, and style training screens messages it would collect. The site outbox uses Slack escaping for its DM text.

**On a hit:**

- Flagged input is excluded from the applicable model or ticket path.
- The person gets a private reply (`SAFEGUARD_REPLY`, written at the owner's request on 7 December 2026). It names a trusted adult, the local emergency number and a helpline directory, says the safety leads may be told, and never says anyone was reached.
- Every configured lead is sent the kind, time, person, channel and a message link when one exists, never the message. Repeats for the same person and kind within 10 minutes are counted and reported with the next alert instead of sent again; the private reply is not held back.
- With no lead configured, or none reachable, only a warning is logged. Nobody else is told.

## 16. Output filter and egress

**Output filter** ([`filter.ts`](../../apps/bot/src/modules/safety/filter.ts)), applied to recap and summary output and style notes, and to Docs answers, advisor replies and calculator replies when those are on. It blocks the whole reply for: blocked words, links outside the site or to unknown Docs pages, money amounts, dates, claims that something is or will be accepted, numbers that are not published, and mass mentions. Other user and channel mentions are replaced.

**Egress layer** ([`egress.ts`](../../apps/bot/src/slack/egress.ts)): text posted to Slack must be built as escaped `SafeText`, so words from people, models or the site cannot ping, hide a link or show a non-`https` link. An architecture test keeps other code from calling Slack's send methods directly.

## 17. Status, deferred and open

**Built, staging only:** sections 3 to 16. Live Slack behaviour, real model calls and the bot id returned by `auth.test` have not been verified.

**Wave 2 decisions still open (style training, W2.4):** no training channel is set. The 20-message minimum, the 300-message buffer, the 24-hour age limit and the six-hour interval are proposals for the owner to confirm. The notes carry no digits, names or quotes by rule, and the consent wording for training is not written.

**Wave 1 decisions:** The owner's wording for the welcome message is still open. Bot audit rows follow the site's 365-day audit retention.

**Scope decisions.** The platform owns ship submissions and review. GitHub deliveries use the signed code-host route in section 5, and the shop seed queues catalog changes directly. For web search, inferred personality traits, omitted commands and other outbox exclusions, see the [7 December source decisions](../../docs/source-audit/DECISIONS.md#owner-decisions--2026-12-07).


**Daily summary (W2.6), open for the owner:** the summary lane's 60-an-hour ceiling, the four-part and 5000-message limits, the 10-minute request cooldown, the 30-minute retry, and the two notes ("covers part of the day" and the cap sentence) before the feature is switched on. Also open: whether a summary requested by `yesterday` should be posted in the thread or privately. The cooldown, the in-flight set and the seen set are held in memory, so a restart clears them: a flagged message may then be reported again by a later run, and a request may be made again straight after a restart. Model summaries may miss things, and the posted text says so.

**Pixel avatar (W3.8), open for the owner:** whether helpers should get a delete route of their own: the button is only in the requester's private note, so a helper cannot press it, and a helper's only route today is the reaction rule, which deletes the message (not verified for file posts) and may leave the file in the workspace; the one-minute cooldown and the two-at-once limit (proposals); the host list (`avatars.slack-edge.com` and `ca.slack-edge.com`, to be checked live), and whether Slack's default avatar for a member with no photo is served from another host (the lookup refuses any picture unless `profile.is_custom_image` is exactly true, so a default is refused as "no profile picture"; that flag's presence in `users.info` is not confirmed in Slack's reference, so a member with a real photo could be refused if it is missing, and this must be checked live); and whether the channel list may include a private channel (it may, as the other channel lists do).

**Silence, invites and order alerts (W3.3, W3.6, W3.7), open for the owner:** whether recap and summary requests by name should stay inert in silenced and review channels (built that way; a decision to confirm); whether a channel may be both silenced and the review channel (allowed now, with no refusal, and the silence then applies to replies); the invite scopes `channels:write.invites` and `groups:write.invites`, which are unverified against Slack's scope list; and the permanent invite refusals, which are the six fixed codes in `notices/outbox.ts`, while others such as `cant_invite` and `no_permission` are retried.

**Open for the owner:** approved safeguarding reply wording; who the leads are; whether the private reply lists help resources; the model provider's data-handling position for 13 to 18 users; the differing Era-length wording in the public Docs; whether the 90-day retention periods stay; whether recaps should run in private channels (this needs `groups:history` and `message.groups`); the recap lane limits in section 14 (proposals, not owner-approved); the desk and docs lane limits there (also proposals); whether `/loadout-ask` and automatic help desk answers need separate switches.
