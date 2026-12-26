# LOADOUT Slack bot (core)

The staging Slack bot handles the help desk, staff and builder commands, reminders, polls, and platform delivery. It answers from the published Docs, runs the program calculators and advises on a project idea. It talks with people: it replies when it is named, @-mentioned or written to directly, joins a conversation uninvited now and then, and remembers harmless things people tell it (see Conversation). Its backend works the way Pixl's bot does, apart from the model it uses: it connects out to Slack over Socket Mode, keeps its own tables in the shared Postgres database, and has every feature on by default. See [the command catalogue](src/modules/commands/catalog.ts) for what it does, and [the operations notes](../../docs/development/slack-bot-operations.md) for how it runs.

Stack: Bun, `@slack/bolt` v4 over Socket Mode, Bun's built-in Postgres client, TypeScript strict.

## Run it

```sh
cd apps/bot
bun install
cp .env.example .env        # then fill in the values; never commit .env
bun test src                # unit tests (package script: test)
bun run typecheck           # tsc --noEmit (package script: typecheck)
bun run smoke               # exercises the desk and model gate against fakes; SMOKE_VERBOSE=1 prints each step
bun run start               # starts the bot on PORT (default 3000)
bun run dev                 # the same, restarting when a file changes
```

Startup fails fast and prints one line per problem if the environment is wrong.

Set `BOT_FAKE_SITE=1` to run against the in-memory site instead of the database and the site (local testing only; `SITE_BASE_URL` must then point at this machine, and `DATABASE_URL` may be left empty).

Slack traffic (events, interactivity and slash commands) arrives over Socket Mode: the bot opens an outbound WebSocket to Slack with the app-level token, so it needs no public address and the Slack app has no request URLs. The only HTTP routes are `GET /health` and `GET /ready` on `PORT`, for the host's probes. Both answer `{"ok":…,"slack":…}`. Use `/health` for liveness: it stays 200 through a reconnect and turns 503 once Slack has been gone for five minutes. Use `/ready` for readiness: it is 200 only while Slack is connected.

The tables are created and changed only by the site's Prisma migrations (`apps/landing/prisma`). Apply them before starting a bot that is newer than the database.

## Environment

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SLACK_BOT_TOKEN` | yes | | Bot token (`xoxb-`). |
| `SLACK_APP_TOKEN` | yes | | App-level token (`xapp-`) with the `connections:write` scope, for Socket Mode. |
| `DATABASE_URL` | yes | | Postgres connection string (`postgres://` or `postgresql://`), the same database the site uses. The bot reads and writes its own tables there. Not needed with `BOT_FAKE_SITE=1`. |
| `SITE_BASE_URL` | yes | | http or https, no query string. Trailing slash is dropped. |
| `SERVICE_KEY_SLACK_BOT` | yes | | At least 32 characters. Sent as `x-loadout-service-key` for the platform's views only: a person's levels, hours and Ore, their ships, the outbox and the fulfiller alert setting. |
| `BOT_NAME` | no | `Hannes` | Name used in recap, summary and training commands. |
| `HELP_CHANNEL_ID` | no | empty (desk off) | Slack channel id of the help channel. |
| `ADMIN_SLACK_IDS` | no | empty | Comma list. Admins add and remove helpers and community facts, clear the tone notes, delete summaries and look up or purge memory. With the list empty those writes are refused. |
| `ORPHAN_BOT_ID` | no | empty (off) | The other bot the "thx" rule watches. |
| `ORPHAN_REPLY` | no | `thx orphan` | Text of the "thx" reply. |
| `DESK_EMOJI_OPEN` | no | `eyes` | Reaction while a question is open (Slack emoji name, no colons). |
| `DESK_EMOJI_RESOLVED` | no | `white_check_mark` | Reaction once resolved. |
| `ANTHROPIC_API_KEY` | no | empty | Required for recaps, summaries and style training. Docs answers and the track advisor use it when they are on; without it they answer without the model. |
| `CHAT_ENABLED` | no | `true` | Conversation: replies when named, @-mentioned or written to directly, and joining in uninvited (see Conversation). Needs `ANTHROPIC_API_KEY`. |
| `CHAT_JOIN_IN_PERCENT` | no | `45` | How often the bot acts on an opening the model judged good, 0 to 100. `0` turns joining in off and keeps the replies. |
| `CHAT_JOIN_IN_COOLDOWN_MINUTES` | no | `10` | After joining in, the bot waits this long before it joins in again in that channel (1 to 1440). |
| `BRAVE_SEARCH_KEY` | no | empty (off) | Brave Search API key. With it set, a direct-message reply may search the web first (see Conversation). |
| `MEMORY_LEARNING_ENABLED` | no | `true` | The bot notes harmless facts about the people it talks with and uses them in its replies to them (see Conversation). People can turn it off for themselves with `memory off`. |
| `COMMUNITY_FACTS_ENABLED` | no | `true` | The community facts command for helpers and admins, and the facts in conversation replies. |
| `MEMORY_VIEW_ENABLED` | no | `true` | Viewing stored facts and audited admin lookup. Deletion, `memory off`, `memory on` and admin purge work with either setting. |
| `DOCS_ANSWERS_ENABLED` | no | `true` | Answers from the published Docs in `/loadout-ask` and on new help desk questions (see Docs answers). |
| `CALCULATORS_ENABLED` | no | `true` | Turns on `/loadout-calc` (see Calculators). |
| `TRACK_ADVISOR_ENABLED` | no | `true` | Turns on `/loadout-advise` (see Track advisor). |
| `AI_DAILY_TOKEN_BUDGET` | no | `200000` | Model tokens per UTC day across all lanes (1000 to 10000000). |
| `AI_USER_REQUESTS_PER_HOUR` | no | `20` | Model requests per person per hour across lanes (1 to 500). |
| `RECAP_CHANNEL_IDS` | no | empty (every channel) | Comma list of channel ids (`C...` or `G...`) where `<NAME>:recap` gets a private summary. Empty means every channel the bot is in, except the help, silenced and review channels. Needs `ANTHROPIC_API_KEY`. Never the help channel. |
| `SUMMARY_CHANNEL_IDS` | no | empty (every channel, no daily run) | Comma list of channel ids (`C...` or `G...`) where `<NAME>:compact` posts today so far in a thread and `<NAME>:yesterday` posts yesterday's summary, and where each previous day is stored at 00:05 Berlin time (see Daily channel summary). Empty means the two words work in every channel the bot is in (except the help, silenced and review channels) and nothing is stored on a schedule. Needs `ANTHROPIC_API_KEY`. Never the help channel. |
| `AVATAR_CHANNEL_IDS` | no | empty (off) | Comma list of channel ids (`C...` or `G...`) where `/loadout-pixelavatar` may post a pixel-art copy of the requester's own avatar (see Pixel avatar). Needs the `files:write` scope and no API key. Never the help channel. |
| `SILENCED_CHANNEL_IDS` | no | empty (off) | Comma list of channel ids (`C...` or `G...`) where the bot starts no reply of its own (see Silenced and review channels). Never the help, training or avatar channel: startup refuses an overlap. |
| `REVIEW_CHANNEL_ID` | no | empty (off) | Review invite destination. Recaps and summaries are quiet here. Never the help, training or avatar channel: startup refuses an overlap. |
| `INVITE_MAIN_CHANNEL_ID` | no | empty (off) | One channel id that `channel-invite:main` items invite a person to (see Platform outbox). Needs the invite scopes below. |
| `STYLE_TRAINING_CHANNEL_ID` | no | empty (off) | One channel id (`C...` or `G...`) where admins train the community's style notes (see Style training). Needs `ANTHROPIC_API_KEY`. Never the help channel. |
| `DELETE_REACTION_EMOJI` | no | empty (off) | Slack emoji name. A helper who adds it to a bot message outside the help channel deletes that message. |
| `WELCOME_ENABLED` | no | `true` | Greets each new member of `WELCOME_CHANNEL_ID` by mention in that channel, once the channel is set. `true` written out without the channel is refused. The wording is a placeholder until the owner approves it. |
| `WELCOME_PING_SLACK_ID` | no | empty (off) | A Slack user id pinged in the thread of each welcome. |
| `WELCOME_CHANNEL_ID` | no | empty | Channel id (`C...` or `G...`) whose joins are welcomed. |
| `LOG_CHANNEL_ID` | no | empty (off) | Staff channel that gets one line per ship announcement. The bot tries to join it at startup; a private channel needs the bot invited. |
| `PORT` | no | `3000` | Port of the health routes. The landing app's dev server also uses 3000, so set `PORT` when you run both. |
| `LOG_LEVEL` | no | `info` | `debug`, `info`, `warn` or `error`. |
| `BOT_FAKE_SITE` | no | `0` | `1` uses the in-memory site in place of the database and the site. Local testing only: startup refuses it unless `SITE_BASE_URL` is `localhost`, `127.0.0.1` or `[::1]`. |

Logs are one JSON object per line. They never contain tokens, keys, passwords or message text, and ids are shortened.

## Slack app setup

**Bot token scopes**

- `chat:write` (posts, edits, deletes its own messages, ephemeral messages)
- `channels:history` (messages in public channels the bot is in, for `message.channels`)
- `im:history` and `im:write` (DMs, for `message.im` and `conversations.open`)
- `reactions:write` (the open and resolved reactions and the number reactions on polls)
- `reactions:read` (timed polls count votes with `reactions.get` when they close)
- `commands` (slash commands)
- `users:read` (the welcome message skips bot and app accounts, the ship log names the person, and the pixel avatar reads the requester's team, bot, guest and deactivated flags and profile picture)
- `files:write` (the pixel avatar uploads its picture to its channel and deletes it when the requester or a helper presses the button; see Pixel avatar)
- `channels:read` (the `member_joined_channel` event for the welcome channel)
- `channels:join` (the bot joins the ship log channel at startup)
- `channels:write.invites` and `groups:write.invites` (the channel invites in the platform outbox, `conversations.invite` into `INVITE_MAIN_CHANNEL_ID` and `REVIEW_CHANNEL_ID`). **Unverified:** these are the scope names as Slack's `conversations.invite` page gives them, and that page does not say which one covers public and which private channels. Neither has been checked against a live workspace. Confirm both in the app's scope list before the platform switch `LOADOUT_CHANNEL_INVITES` is turned on.
- `groups:history` (the recap reads a private channel listed in `RECAP_CHANNEL_IDS`, style training reads a private `STYLE_TRAINING_CHANNEL_ID`, and the daily summary reads a private channel listed in `SUMMARY_CHANNEL_IDS`; not needed for public channels, which `channels:history` covers)

**Socket Mode**: turn it on in the app's settings and make an app-level token with the `connections:write` scope; that token is `SLACK_APP_TOKEN`. Events, interactivity and slash commands then arrive over the connection, so none of them has a request URL.

**Event subscriptions** (no request URL)

- `message.channels` and `message.groups` for channels where the bot is a member. These events support the help desk, the orphan reply, recaps, summaries and training. Invite the bot to the channels you configure.
- `message.im` for conversation in direct messages, fulfiller order alerts, style opt-outs and memory management.
- `reaction_added`: read only by the delete-by-reaction feature (`DELETE_REACTION_EMOJI`). The desk writes reactions and does not read them.
- `member_joined_channel`: read only by the public welcome (`WELCOME_ENABLED`), for `WELCOME_CHANNEL_ID`.

**Interactivity**: turn on (no request URL). Used by the Resolve, Reopen and title buttons, the title modal and the pixel avatar's delete button.

**Slash commands**: add the `/loadout-*` commands (no request URL), including `/loadout-pixelavatar`. Register all 22 commands. `/loadout-ask`, `/loadout-calc` and `/loadout-advise` stay registered when their features are switched off, and then say that they are turned off.

Bots cannot delete messages posted by other people. The `?resolve`-style macro message is deleted when Slack allows
it; if it refuses, the bot logs `macro_not_deleted` with the Slack error code and carries on.

## Command limits

Each limit counts uses per person in a sliding window. A refused use gets a private reply and nothing runs. The numbers are in code, not in the environment.

| Command or feature | Limit | Code |
| --- | --- | --- |
| `/loadout-help`, `/loadout-ping`, `/loadout-ship`, `/loadout-lastship`, `/loadout-ask`, `/loadout-stats`, `/loadout-helpers`, `/loadout-addhelper`, `/loadout-removehelper`, `/loadout-coinflip`, `/loadout-funfact`, `/loadout-helpstats`, `/loadout-fact`, `/loadout-pixelavatar` | 10 uses a minute, one limit shared by all of them | `COMMANDS_PER_MINUTE`, `src/modules/commands/` |
| `/loadout-joke`, `/loadout-roast`, `/loadout-urban` | 10 uses a minute, one limit shared by the three; one roast a person a minute | `src/modules/fun/` |
| `/loadout-remind`, `/loadout-countdown`, `/loadout-poll` | 10 uses a minute, one limit shared by the three (separate from the one above) | `src/modules/tools/index.ts` |
| `/loadout-remind` | 20 reminders waiting per person | `MAX_PENDING_REMINDERS` |
| `/loadout-countdown` | 5 countdowns waiting per person | `MAX_PENDING_COUNTDOWNS` |
| `/loadout-poll` | 5 timed polls waiting to close per person (the store's limit), checked before the poll is posted; untimed polls have no cap | `MAX_PENDING_POLLS`, `src/modules/tools/index.ts` |
| `/loadout-advise` | 10 uses a minute per person, checked before any model call (and only when `TRACK_ADVISOR_ENABLED=true`) | `src/modules/advisor/index.ts` |
| `/loadout-calc` | 20 uses a minute per person (only when `CALCULATORS_ENABLED=true`) | `CALC_REQUESTS_PER_WINDOW`, `src/modules/program/index.ts` |
| Channel recap (`<NAME>:recap`) | one per person every 10 minutes | `RECAP_COOLDOWN_MS` |
| Daily summary (`<NAME>:compact`, `<NAME>:yesterday`) | one per channel every 10 minutes | `SUMMARY_COOLDOWN_MS` |
| Pixel avatar | one per person a minute, at most two being made at once | `src/modules/avatar/command.ts` |
| Welcome messages | 20 a minute, across everyone | `WELCOMES_PER_MINUTE` |
| Model calls | `AI_USER_REQUESTS_PER_HOUR` per person per hour for the lanes that count against a person, and `AI_DAILY_TOKEN_BUDGET` tokens a UTC day | `src/ai/gate.ts` |

The Docs answer lane does not count against a person; it has a ceiling of 300 calls an hour across everyone.

## Staff features

- Channel posts: the site may queue a post into a named channel (final approvals, code-host notices and shop catalog changes). They are switched on in the site's settings, see [operations](../../docs/development/slack-bot-operations.md#environment). The bot must be in the channel. Channel invites and order alerts are described under Platform outbox.
- `/loadout-coinflip` replies heads or tails to the person who asked, from a crypto random bit. Everyone can use it.
- `/loadout-lastship [@member]` shows your latest approved ship, or a mentioned member's.
- `/loadout-helpstats` shows the desk's total, open and resolved ticket counts and the time they were read. Helpers only (admins count).
  If the database cannot give all three, it says the counts are unavailable and shows none.
- Delete by reaction (`DELETE_REACTION_EMOJI`): a helper's reaction with the set emoji deletes a bot message outside the help channel.
  Anyone else's reaction does nothing and gets no reply. Nothing is stored. Whether `item_user` on a reaction event is the bot's id for its own posts is not verified live.
- Welcome (`WELCOME_ENABLED`): after a 10 second settle, one of a few greetings that mentions the new member is posted in `WELCOME_CHANNEL_ID`, once per person per process, at most 20 a minute, skipping bots and apps. With `WELCOME_PING_SLACK_ID` set, that person is pinged in the greeting's thread. Nothing is
  stored, so a restart forgets who was welcomed. The wording in `src/modules/welcome/rules.ts` is a placeholder marked `TODO(owner)`.
- Ship log (`LOG_CHANNEL_ID`): each ship announcement adds one line, at most 200 characters, with the display name and the time. No message text.
  A failed post waits 15 minutes before the next try. A failed join is only logged, because a private channel cannot be joined by the bot.
  Neither ever changes the ship reply.
- Community facts (`/loadout-fact`, default on). `add <text>` and `remove <id>` are for admins, `list` is for helpers and admins. Every reply
  is private. A fact is at most 300 characters, and at most 50 are kept. The reply says a change was made only when the database confirmed
  it. A timeout or a bad answer means the outcome is unknown, so the reply says so and points to `list`.
  Before a fact is stored, the bot applies the contact rules in `src/modules/commands/facts-rules.ts`: an email, a phone-like run of digits (so an ISO date counts),
  a Slack id or mention, a plain `@name`, a `<!channel>`-style token, a street address of the common forms, and any link that is not a plain
  page on the site (a `/docs/` page is refused too). These content checks are pattern based and cannot catch a claim about who a real person is, or a
  person named without an `@`. The text is stored verbatim. The store checks the admin against `ADMIN_SLACK_IDS` again, so a write never passes on a
  stale check. The bot registers `/loadout-fact`. Add it to the Slack app's command settings too.
- Audit record: refused and failed helper changes, and delete-by-reaction, are written to the audit record (`AuditEvent`) after the action (a successful helper change is written in the same transaction as the change),
  with a code for the result and never message text. A failed write is one structured log line. Community-fact changes use the actions
  `fact_added` and `fact_removed`, and style training uses `training_started` and `training_stopped` (its starts, stops and refused attempts).
  A failed write is logged as `audit_write_failed` and the bot carries on.

A refused or failed daily-summary delete (`<NAME>:compact delete`) is written as `summaries_deleted`, with the actor and a reason code and never summary text, a channel name or a target. A successful delete is recorded by the platform. A non-admin's attempt is audited too.

## Pixel avatar

`/loadout-pixelavatar [@member] [size]` (wave 3, W3.8) posts a pixel-art copy of the requester's own profile picture, or of a member they mention, in the channel. It is off unless `AVATAR_CHANNEL_IDS` lists the channel: with the list empty the reply is a private "off", and in an unlisted channel a private "not on in this channel". A typed `@name` that Slack did not turn into a mention gets the usage line. The person who made it, the member it shows, or a helper can delete it. The size is from 2 to 64 (default 8). Each block of the picture is one solid square, so the result is the same at every size, about 512 pixels across.

- Only members of the requester's team are used. Bots, deactivated accounts, guests, Slack Connect strangers and other teams are refused, and so is Slackbot.
- Pictures come only from `avatars.slack-edge.com` and `ca.slack-edge.com`, over https. Each redirect is checked against that list, at most three are followed, and no token or cookie is sent. The download times out after 10 seconds, the body included. A body over 5 MB is refused while it streams, and a picture whose header is over 4096 pixels a side is refused before any pixel is decoded. Only PNG and JPEG are read, by pure JavaScript decoders (`pngjs`, `jpeg-js`).
- One use per person per minute (a proposal; the spec gives no figure), at most two pictures at once, and the commands module's 10-a-minute limit applies too.
- The public post has a fixed comment, "Pixel avatar". It never carries the member's name or a mention.
- The requester gets a private note with a Delete picture button. Only the person who made the picture, or a helper, can delete it. The maker is kept in memory only (capped at 500 pictures), so after a restart only helpers can delete. A helper deleting someone else's picture is audited as `bot_message_deleted`.
- The bot needs `files:write`. A missing scope is named in the private reply, and so is a channel the bot is not in.
- Nothing is stored by the bot. The picture lives in the workspace under its normal rules.

## Silenced and review channels

`SILENCED_CHANNEL_IDS` suppresses recap and summary replies, orphan thanks and public pixel-avatar posts. `REVIEW_CHANNEL_ID` also suppresses name-triggered recaps and summaries. Both settings leave private command replies and outbox delivery available. Startup refuses overlaps with the help, training or avatar channels.

## Platform outbox and order alerts

About every 30 seconds (the interval is jittered by up to 5 seconds) the bot takes the site's outbox items and reports each one back as
delivered or failed. The kinds it handles:

- Channel posts cover the events described under Staff features.
- Ticket replies from the reviewer dashboard are posted into the corresponding Slack thread.
- Historical queued community posts fail permanently with `unsupported_kind`.
- `ticket-resolved:<ticketId>`: the bot does the Slack side only. It moves the ticket's reaction to the resolved one and posts the resolved
  message with a Reopen button. It does not close or audit the ticket; the site does that. A ticket that has been reopened is acknowledged
  with nothing posted, and a ticket the site cannot find is a final `not_found`.
- `channel-invite:main` and `channel-invite:review`: the bot invites the named person to `INVITE_MAIN_CHANNEL_ID` or `REVIEW_CHANNEL_ID`
  with `conversations.invite`. A person already in the channel counts as success. A channel that is not configured is a final
  `no_channel`. Slack's permanent refusals are final; every other error is retried. The item's text is never posted.

Order alerts: a fulfiller sends `orders on`, `orders off` or `orders status` in a direct message. The bot reads and changes that setting on
the platform (`/api/internal/bot/fulfiller-alerts`), so a restart does not clear it. A person who is not a fulfiller is told that order
alerts are for fulfillers and cannot change the setting. If the site does not confirm a change, the reply says so and points to
`orders status`; the bot never reports a change the site did not confirm. The outbox escapes site DM text before delivery. The optional site DM limits apply at claim time.

Deploy the bot before turning on any platform switch that uses it (`LOADOUT_TICKET_THREAD_SYNC`, `LOADOUT_SHOP_POSTS`,
`LOADOUT_ORDER_ALERTS`, `LOADOUT_CHANNEL_INVITES`). Each switch is off unless its value is exactly `on`. The full order is in
[operations](../../docs/development/slack-bot-operations.md#deployment-order).

## Layout

- `src/config.ts` reads and validates the environment.
- `src/silence.ts` holds the silenced and review channel rules.
- `src/limits.ts` is the one sliding-window limiter and the daily token budget.
- `src/ai/anthropic.ts` is the only code that calls the model provider (timeout, usage, no Slack ids or names sent).
- `src/ai/gate.ts` serves the desk, ask, docs, advise, recap, summary, style, chat, chime, memory and funfact lanes. It checks credentials, input size, spend and request limits.
- `src/contracts/` holds the model, output filter and identity contracts and their test fakes.
- `src/modules/memory/` handles private access to stored facts, `memory off` and `memory on`, deletion and staff purge.
- `src/modules/chat/` is conversation: when to reply or join in (`rules.ts`), the batching, the prompt, the output check and the learning (`index.ts`).
- `src/db/` is the bot's own data: the Postgres connection (`db.ts`) and one file per group of tables (tickets, staff, jobs, the answer cache, memory, notes and summaries, audit), composed in `store.ts` with the platform views from the site.
- `src/health.ts` is the health routes and follows the Slack socket.
- `src/modules/commands/` holds the `/loadout-*` commands, the command catalog (`catalog.ts`) and the shared per-person limit.
- `src/modules/tools/` holds reminders, countdowns and polls; `src/modules/avatar/` the pixel avatar; `src/modules/style/` style training.
- `src/modules/welcome/`, `src/modules/reactdelete/`, `src/modules/orphan/` and `src/modules/notices/` hold the welcome message, delete-by-reaction, the "thx" reply and the platform outbox.
- `src/shutdown.ts` holds the shutdown hooks; the outbox registers one so an item in flight finishes before the process exits.
- `src/modules/safety/` holds the output filter, text normalising and Slack personal-data scrubbing helpers that other modules call. It is not a loadable module.
- `src/modules/docs/` reads the published Docs from the site, finds the sections that fit a question and checks the answer against them.
- `src/modules/program/` is the calculators and the published figures they use.
- `src/modules/advisor/` is the track advisor.
- `src/modules/avatar/` is the pixel avatar: it fetches the requester's own Slack picture from the allowed hosts and posts a pixel-art copy (see Pixel avatar).
- `src/wiring.ts` builds the services the modules share, including the Docs answerer.
- `src/log.ts` is the one-line JSON logger.
- `src/site/` is the client for the platform's views (`client.ts`: person, ships, outbox and fulfiller alerts over HTTP with the service key) and the in-memory fake of the whole data contract (`fake.ts`).
- `src/slack/` holds the Bolt app, the shared Slack helper (`app.ts`), pure rate-limit and error rules (`pure.ts`) and the escaping helpers every outgoing message uses (`egress.ts`).
- `src/access.ts` is the helper cache (60 seconds) and the admin check.
- `src/audit.ts` writes the audit record of staff actions; it never rejects.
- `src/modules/desk/` is the help desk: rules, the flow and the Bolt wiring. `resolve-slack.ts` is the resolved message and reaction swap, shared with the outbox.
- `src/modules/notices/` delivers the platform outbox (channel posts, ticket resolve notices, channel invites) and takes the `orders` words in direct messages.
- `src/modules/recap/` is the channel recap: the trigger and window, the history read, neutral labels, the prompt and the one model call.
- `src/modules/summary/` is the daily channel summary (W2.6): the triggers and Berlin day windows (`command.ts`), its own paged read (`reader.ts`), the parts and merge (`chunks.ts`, `prompt.ts`, `run.ts`), the daily run (`daily.ts`), the replies and the Bolt wiring (`index.ts`).
- `src/index.ts` builds everything and registers the modules in order; `src/startup.ts` holds the registration, warning and shutdown steps.
  On SIGINT or SIGTERM the outbox lets the item in flight finish its post and ack (at most 4 seconds, `OUTBOX_DRAIN_MS`) before the app
  stops, so a restart does not post it twice. A process manager's kill timeout must be longer than that.
- `scripts/smoke.ts` drives the desk and model gate against fakes.

Optional modules (`commands`, `program`, `advisor`, `tools`, `notices`, `orphan`, `recap`, `style`, `memory`, `reactdelete`, `welcome`, `summary`, `chat`) are loaded at
startup. Each exports `register(app, ctx)`; one that fails to load is logged as `module_load_failed` and skipped.

Slash commands are listed in one catalog, `src/modules/commands/catalog.ts`. A module adds its commands with
`commandCatalog.add(...)` while it registers, and `/loadout-help` reads the catalog when it runs. Slack's import screen has refused
apps with more than 25 commands, so the catalog refuses a 26th.

## Model calls

A module never calls the provider. It calls `ctx.ai.call({ lane, userId, channelId, system, prompt, maxTokens })`, which returns
`{ ok: true, text, tokens }` or `{ ok: false, reason }` and never throws. The user and channel ids are rate-limit keys only and are not
sent; Slack mentions and ids inside the text are replaced before the request leaves the process. `ctx.ai` always exists: with no
API key, it is a gate that refuses every call. In tests use `createFakeModelGate()` from
`src/contracts/fakes.ts`, or `createForbiddenModelGate()` to prove a path never reaches the model.

This is what leaves the bot. Docs answers send the question (at most 1,000 characters) with the Docs sections found
for it. The track advisor sends the matched technical words and the published track text, not the idea. The calculators send nothing.
A conversation reply sends the last twelve messages of the thread or channel (each person's message at most 1,500 characters) with people
replaced by "Person 1", "Person 2" and the authors' profile names replaced too, the tone notes, the community facts and the stored facts
about the person being answered. Joining in first sends the same messages with a yes-or-no question. Learning sends the answered
person's own messages from that exchange. A fun fact sends only a fixed request with a topic word. Names a person types that are not
an author's profile name are not detected.

The bot's own ids: `ctx.botUserId` is for `event.user` and `ctx.botId` is for `event.bot_id`. `botId` is empty when Slack did not
return one (this has not been checked against a live workspace).

## Stored data

Every table below is in the shared database, and the bot writes it directly. The desk keeps ticket and thread text in `Ticket` and `TicketMessage`, which the reviewer dashboard also reads. With Docs answers on, an answer may be cached under the normalised question, only when every word of the question is a number, an everyday word or a word of the Docs. Answer-cache rows expire after 90 days. The bot runs the same explicit privacy scrub the site does (`src/modules/docs/scrub.ts`, kept identical to the site's) before it stores a question, a fact, a bullet or the notes.

The channel recap stores nothing. Its messages are read, labelled and sent to the model for that one request, and the
summary is sent privately. No table, cache or log keeps the message text.

The daily channel summary stores one row per listed channel per Berlin day: at most ten bullets, each at most 300 characters, with no names and no quotes. The row is kept 60 days and removed by the platform's `session-cleanup` job. A `<NAME>:compact` summary stores nothing, and an admin's delete removes the rows at once.

Style training stores one row: the style notes, at most 1,500 characters, replaced at each run and removed by
`stop clear`. The messages it collects are held in the bot's memory only, at most 300, dropped once a run has used them, after 24 hours,
or when training stops. A restart empties them and turns training off.

Memory (see Conversation) stores short facts about a person's interests in `BotMemoryFact`: at most 100 a person, each at most 300 characters, with the Slack id and the time of the message it came from. A fact goes 180 days after it was last updated (the site's `session-cleanup` job), when the person deletes it (`memory delete <id>`, `memory delete all`), when they turn memory off (`memory off` deletes all of them at once), when an admin purges it, and when a LOADOUT account linked to that Slack id is erased. `memory off` is kept in `BotMemoryConsent`; no row there means learning is on.


## Optional features

Docs answers (on unless `DOCS_ANSWERS_ENABLED=false`): `/loadout-ask <question>` answers privately from the published Docs, and
`/loadout-ask public <question>` posts the question and the answer in the channel. A new help desk question gets an answer with up to
three Docs links in place of the "a helper will answer" line; the ticket is created either way. Answers are checked against the
retrieved sections and the output filter. Without a model key the answer is quoted from the Docs. When the Docs do not cover a desk
question, the reply also links the Slack thread of a similar solved question (the closest of the last 60 closed tickets, at least half
the shared words), but only one in the help channel itself. The old question's words are not copied, and a failed lookup adds nothing.
The link comes from `chat.getPermalink`, which Slack documents as needing no extra scope (not checked against a live workspace).

Fun facts: `/loadout-funfact` replies privately with one short fact on a light topic, written by the model in the `funfact` lane and
passed through the output filter. Without a model key it says so.

Calculators (on unless `CALCULATORS_ENABLED=false`): `/loadout-calc <ore|xp|level|price|prize> ...` replies privately with values from
the published Docs, at most 20 times a minute for one person. No model is called.

Track advisor (on unless `TRACK_ADVISOR_ENABLED=false`): `/loadout-advise <idea>` replies privately with the published track the idea
most resembles and what to show. It is guidance, not a review decision.

All three read the Docs from the site at `SITE_BASE_URL`, so the site must serve `/docs/sitemap.xml`. Docs answers keep their answer cache
in `BotQaCache`.

Channel recap: `<NAME>:recap`, optionally with `30m`, `2h`, `1d` or `today`, in a channel listed in `RECAP_CHANNEL_IDS` (or any channel the bot is in when the list is empty) gets a
private summary. With no timeframe it covers the last six hours. It uses the `recap` lane and needs `ANTHROPIC_API_KEY`.

Daily channel summary (W2.6; with `SUMMARY_CHANNEL_IDS` empty the two words work in every channel the bot is in and no day is stored on a schedule; never the help channel): `<NAME>:compact` posts today so far, from midnight Berlin time to now, in the thread of the request and stores nothing. `<NAME>:yesterday` posts the stored summary of yesterday, or makes and stores it when there is none. Admins may write `<NAME>:compact delete <YYYY-MM-DD>` or `<NAME>:compact delete all`; anyone else is told to ask a lead. Refusals, errors and the cooldown notice are private. One request per channel every 10 minutes. A request reads up to 5000 top-level messages, newest first and a page at a time, and a day over the cap keeps its latest 5000 and says so; any failed page means nothing is posted or stored. The model sees neutral labels and no names: the day is split into at most four parts of about 6000 characters (sampled evenly when the day is larger), one call per part and one merge call, in the `summary` lane. Each bullet is checked for names, labels and the output filter, and a bullet that fails any check fails the run. The daily run stores each listed channel's previous Berlin day at 00:05 and posts nothing. A failed Slack read, model call or store is tried once more after 30 minutes. A budget refusal or an empty day skips the day, and a stored-summary check that cannot be read skips it too. A failed run stores nothing. A day too busy to read in full is stored with the note in its last bullet.

Style training (W2.4, off until `STYLE_TRAINING_CHANNEL_ID` is set): an admin writes `<NAME>:train start` in that channel, and the bot
collects the new messages of people there (no bots, edits or joins, and never the history from before the start). Every six hours
it writes short style notes (tone, sentence length, questions, humour) from them, with the `style` lane, at most 600 output tokens. The
notes hold no names, quotes, digits or links; the names are replaced with labels before the model sees anything, and the output checks
are the name check, the label and digit check and the output filter. A run with fewer than 20 messages is skipped quietly and keeps them.
A failed run keeps the previous notes. Admins also have `<NAME>:train status` (on or off, the last run, whether it failed; a restart
turns training off) and `<NAME>:train stop clear`, which stops training and deletes the notes. Every admin reply is
private, and only admins can do this, only in the training channel. Anyone can write `style off` in a direct message to stop their
messages being collected: this drops what the bot has from them at once, and the notes are replaced at the next run, not straight away.
`style on` undoes it.

Community facts default on: helpers list them and admins add or remove them. `COMMUNITY_FACTS_ENABLED=false` turns the command off and keeps the facts out of conversation replies.

Memory viewing defaults on: `memory`, `memory show` and `memory lookup <@person> <reason>` in DMs. `memory delete <id>`, `memory delete all`, `memory off`, `memory on` and `memory purge <@person> <reason>` work with either setting. Lookup and purge require bot-admin rights and an audited reason.

## Conversation

On by default (`CHAT_ENABLED`), with the model key set. The bot replies when a person names it as a whole word ("hannes") or @-mentions it in a channel it is in, and to every direct message. It replies in a thread under the message, after a pause of 1.5 seconds so a fast exchange gets one reply. In any other message in those channels it may join in uninvited: after 8 quiet seconds it asks the model whether there is a genuinely good opening (the `chime` lane), acts on a yes `CHAT_JOIN_IN_PERCENT` percent of the time, and then waits `CHAT_JOIN_IN_COOLDOWN_MINUTES` before joining in again in that channel.

It stays out of the help channel (the desk answers there), the style training channel and the silenced and review channels, and it leaves the other modules' words alone (`<NAME>:recap` and the like, and the `memory`, `style` and `orders` words in a DM). `<NAME>STOP` anywhere in a thread mutes it there unless it is @-mentioned; `<NAME>START` undoes that. The mute is kept in memory, so a restart clears it.

Each reply sees the last twelve messages with neutral labels, the tone notes, the community facts and the stored facts about the person it is answering (theirs only). It goes through the output filter: an asked reply that fails gets one neutral line, and a join-in that fails posts nothing. A reply that names a labelled person is refused the same way. There is no web search. A reply may also react to the message with one
standard Slack emoji from a fixed list (`REACTION_EMOJI` in `src/modules/chat/rules.ts`), or react without writing anything; an emoji that
is not on the list is never sent. It uses no custom workspace emoji.

Web search (`BRAVE_SEARCH_KEY`): only in a direct message, the model first decides whether the latest message needs current information and words a short query (the `search` lane). The query is scrubbed of contact details and is the only thing sent to Brave Search, with safe search on strict. Up to three results go into the reply prompt, marked as outside material that may be wrong.

Learning (`MEMORY_LEARNING_ENABLED`): after each reply, the person's own messages from that exchange go to the model in the `memory` lane, which lists at most three harmless facts about their interests. A fact that mentions an age, a date, a school, a place, pronouns, contact details, family or relationships, health, religion, sexuality, politics or money, or that holds a digit, a link or a name, is dropped before it is stored, and the store runs the privacy scrub as well. About one time in five, the same messages also go to the model for how the person writes, as one to three words from a fixed list (`TRAIT_WORDS` in `src/modules/chat/rules.ts`, such as chatty, blunt or curious). They are kept with the person's facts as "Communication style: …" lines, replacing the last ones, so `memory`, `memory off`, `memory delete`, the admin purge, the 180-day expiry and account erasure all cover them. Nothing is learned about a person who sent `memory off`; `memory on` turns it back on.

## Jokes, roasts and slang

- `/loadout-joke` posts one joke from JokeAPI (`v2.jokeapi.dev`), asked for its safe jokes with the nsfw, religious, political, racist, sexist and explicit categories left out, through the output filter. It is posted in the channel, and privately in the help, silenced and review channels. Nothing about the person is sent.
- `/loadout-roast [@member]` posts a friendly roast of the asker or a mentioned member, written by the model (the `roast` lane) and checked by the output filter. The model gets no name, id or stored fact, only whether it is the asker. It is posted with a Remove button that the asker, the person roasted or a helper can use. Not in the help, silenced or review channels, not of bots, and once a minute per person.
- `/loadout-urban <word>` looks a word or short phrase up in Urban Dictionary (`api.urbandictionary.com`), and the model (the `slang` lane) picks one harmless meaning and explains it in clean words, or answers that it found none. A word the output filter refuses is not looked up. The reply is private.

## Sending text to Slack

Text the bot posts is built with the helpers in `src/slack/egress.ts` (`userText`, `escapeText`, `mrkdwn`, `safeLink`, `mention`,
`joinSafe`). They return a `SafeText`, and `SlackWeb` and `ctx.say`/`ctx.dm` accept nothing else, so a model's words, a person's words
or text from the site cannot ping a channel, hide a link or show an unsafe link. `src/slack/egress.arch.test.ts` keeps other code from
calling Slack's send methods directly.

## Module loading

A module that fails to register is logged and skipped; the other modules still load.
