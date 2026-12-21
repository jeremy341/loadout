# LOADOUT Slack bot (core)

The staging Slack bot handles the help desk, staff and builder commands, reminders, polls, and platform delivery. It can also answer from the published Docs, run the program calculators and advise on a project idea; those three are off by default. See [the command catalogue](src/modules/commands/catalog.ts) for what it does, and [the operations notes](../../docs/development/slack-bot-operations.md) for how it runs.

Stack: Bun, `@slack/bolt` v4 over the HTTP receiver (no Socket Mode), TypeScript strict.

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

Set `BOT_FAKE_SITE=1` to run against the in-memory site instead of the real one (local testing only; `SITE_BASE_URL` must then point at this machine).

Routes: `POST /slack/events` (Slack events, interactivity and commands) and `GET /health` (returns `{"ok":true}`).
Point Slack's request URLs at `https://<host>/slack/events`.

## Environment

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SLACK_BOT_TOKEN` | yes | | Bot token (`xoxb-`). |
| `SLACK_SIGNING_SECRET` | yes | | Verifies requests from Slack. |
| `SITE_BASE_URL` | yes | | http or https, no query string. Trailing slash is dropped. |
| `SERVICE_KEY_SLACK_BOT` | yes | | At least 32 characters. Sent as `x-loadout-service-key`. |
| `BOT_NAME` | no | `Hannes` | Name used in recap, summary and training commands. |
| `HELP_CHANNEL_ID` | no | empty (desk off) | Slack channel id of the help channel. |
| `ADMIN_SLACK_IDS` | no | empty | Comma list. Admins may add and remove helpers. |
| `ORPHAN_BOT_ID` | no | empty (off) | The other bot the "thx" rule watches. |
| `ORPHAN_REPLY` | no | `thx orphan` | Text of the "thx" reply. |
| `DESK_EMOJI_OPEN` | no | `eyes` | Reaction while a question is open (Slack emoji name, no colons). |
| `DESK_EMOJI_RESOLVED` | no | `white_check_mark` | Reaction once resolved. |
| `ANTHROPIC_API_KEY` | no | empty | Required for recaps, summaries and style training. Docs answers and the track advisor use it when they are on; without it they answer without the model. |
| `COMMUNITY_FACTS_ENABLED` | no | `false` | Enables the private community facts command for helpers and admins. |
| `MEMORY_VIEW_ENABLED` | no | `false` | Enables viewing historical facts and audited admin lookup. Deletion, opt-out and admin purge work with either setting. |
| `DOCS_ANSWERS_ENABLED` | no | `false` | Answers from the published Docs in `/loadout-ask` and on new help desk questions (see Docs answers). |
| `CALCULATORS_ENABLED` | no | `false` | Turns on `/loadout-calc` (see Calculators). |
| `TRACK_ADVISOR_ENABLED` | no | `false` | Turns on `/loadout-advise` (see Track advisor). |
| `AI_DAILY_TOKEN_BUDGET` | no | `200000` | Model tokens per UTC day across all lanes (1000 to 10000000). |
| `AI_USER_REQUESTS_PER_HOUR` | no | `20` | Model requests per person per hour across lanes (1 to 500). |
| `RECAP_CHANNEL_IDS` | no | empty (off) | Comma list of channel ids (`C...` or `G...`) where `<NAME>:recap` gets a private summary. Needs `ANTHROPIC_API_KEY`. Never the help channel. |
| `SUMMARY_CHANNEL_IDS` | no | empty (off) | Comma list of channel ids (`C...` or `G...`) where `<NAME>:compact` posts today so far in a thread and `<NAME>:yesterday` posts yesterday's summary, and where each previous day is stored at 00:05 Berlin time (see Daily channel summary). Needs `ANTHROPIC_API_KEY`. Never the help channel. |
| `AVATAR_CHANNEL_IDS` | no | empty (off) | Comma list of channel ids (`C...` or `G...`) where `/loadout-pixelavatar` may post a pixel-art copy of the requester's own avatar (see Pixel avatar). Needs the `files:write` scope and no API key. Never the help channel. |
| `SILENCED_CHANNEL_IDS` | no | empty (off) | Comma list of channel ids (`C...` or `G...`) where the bot starts no reply of its own (see Silenced and review channels). Never the help, training or avatar channel: startup refuses an overlap. |
| `REVIEW_CHANNEL_ID` | no | empty (off) | Review invite destination. Recaps and summaries are quiet here. Never the help, training or avatar channel: startup refuses an overlap. |
| `INVITE_MAIN_CHANNEL_ID` | no | empty (off) | One channel id that `channel-invite:main` items invite a person to (see Platform outbox). Needs the invite scopes below. |
| `STYLE_TRAINING_CHANNEL_ID` | no | empty (off) | One channel id (`C...` or `G...`) where admins train the community's style notes (see Style training). Needs `ANTHROPIC_API_KEY`. Never the help channel. |
| `DELETE_REACTION_EMOJI` | no | empty (off) | Slack emoji name. A helper who adds it to a bot message outside the help channel deletes that message. |
| `WELCOME_ENABLED` | no | `false` | Sends each new member of `WELCOME_CHANNEL_ID` one direct message. Needs the channel. The wording is a placeholder until the owner approves it. |
| `WELCOME_CHANNEL_ID` | no | empty | Channel id (`C...` or `G...`) whose joins are welcomed. |
| `LOG_CHANNEL_ID` | no | empty (off) | Staff channel that gets one line per ship announcement. The bot tries to join it at startup; a private channel needs the bot invited. |
| `PORT` | no | `3000` | HTTP port. The landing app's dev server also uses 3000, so set `PORT` when you run both. |
| `LOG_LEVEL` | no | `info` | `debug`, `info`, `warn` or `error`. |
| `BOT_FAKE_SITE` | no | `0` | `1` uses the in-memory site. Local testing only: startup refuses it unless `SITE_BASE_URL` is `localhost`, `127.0.0.1` or `[::1]`. |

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

**Event subscriptions** (request URL `https://<host>/slack/events`)

- `message.channels` and `message.groups` for channels where the bot is a member. These events support the help desk, the orphan reply, recaps, summaries and training. Invite the bot to the channels you configure.
- `message.im` for fulfiller order alerts, style opt-outs and historical memory management.
- `reaction_added`: read only by the delete-by-reaction feature (`DELETE_REACTION_EMOJI`). The desk writes reactions and does not read them.
- `member_joined_channel`: read only by the welcome message (`WELCOME_ENABLED`), for `WELCOME_CHANNEL_ID`.

**Interactivity**: turn on, with the same request URL. Used by the Resolve, Reopen and title buttons, the title modal and the pixel avatar's delete button.

**Slash commands**: add the `/loadout-*` commands with the same request URL, including `/loadout-pixelavatar`. Register all 18 commands. `/loadout-ask`, `/loadout-calc` and `/loadout-advise` are registered with their features off too, and then say that they are turned off.

Bots cannot delete messages posted by other people. The `?resolve`-style macro message is deleted when Slack allows
it; if it refuses, the bot logs `macro_not_deleted` with the Slack error code and carries on.

## Command limits

Each limit counts uses per person in a sliding window. A refused use gets a private reply and nothing runs. The numbers are in code, not in the environment.

| Command or feature | Limit | Code |
| --- | --- | --- |
| `/loadout-help`, `/loadout-ping`, `/loadout-ship`, `/loadout-lastship`, `/loadout-ask`, `/loadout-stats`, `/loadout-helpers`, `/loadout-addhelper`, `/loadout-removehelper`, `/loadout-coinflip`, `/loadout-helpstats`, `/loadout-fact`, `/loadout-pixelavatar` | 10 uses a minute, one limit shared by all of them | `COMMANDS_PER_MINUTE`, `src/modules/commands/` |
| `/loadout-remind`, `/loadout-countdown`, `/loadout-poll` | 10 uses a minute, one limit shared by the three (separate from the one above) | `src/modules/tools/index.ts` |
| `/loadout-remind` | 20 reminders waiting per person | `MAX_PENDING_REMINDERS` |
| `/loadout-countdown` | 5 countdowns waiting per person | `MAX_PENDING_COUNTDOWNS` |
| `/loadout-poll` | 5 timed polls waiting to close per person (the site's limit), checked before the poll is posted; untimed polls have no cap | `MAX_PENDING_POLLS`, `src/modules/tools/index.ts` |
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
- `/loadout-helpstats` shows the desk's total, open and resolved ticket counts and the time they were read. Helpers only (admins count).
  If the site cannot give all three, it says the counts are unavailable and shows none.
- Delete by reaction (`DELETE_REACTION_EMOJI`): a helper's reaction with the set emoji deletes a bot message outside the help channel.
  Anyone else's reaction does nothing and gets no reply. Nothing is stored. Whether `item_user` on a reaction event is the bot's id for its own posts is not verified live.
- Welcome (`WELCOME_ENABLED`): after a 10 second settle, a DM once per person per process, at most 20 a minute, skipping bots and apps. Nothing is
  stored, so a restart forgets who was welcomed. The wording in `src/modules/welcome/rules.ts` is a placeholder marked `TODO(owner)`.
- Ship log (`LOG_CHANNEL_ID`): each ship announcement adds one line, at most 200 characters, with the display name and the time. No message text.
  A failed post waits 15 minutes before the next try. A failed join is only logged, because a private channel cannot be joined by the bot.
  Neither ever changes the ship reply.
- Community facts (`/loadout-fact`, default off). `add <text>` and `remove <id>` are for admins, `list` is for helpers and admins. Every reply
  is private. A fact is at most 300 characters, and the site keeps at most 50. The reply says a change was made only when the site confirmed
  it. A timeout or a bad answer means the outcome is unknown, so the reply says so and points to `list`.
  Before the site gets a fact, the bot applies the contact rules in `src/modules/commands/facts-rules.ts`: an email, a phone-like run of digits (so an ISO date counts),
  a Slack id or mention, a plain `@name`, a `<!channel>`-style token, a street address of the common forms, and any link that is not a plain
  page on the site (a `/docs/` page is refused too). These content checks are pattern based and cannot catch a claim about who a real person is, or a
  person named without an `@`. The site stores the text verbatim. The platform keeps its own admin list: an admin it does not list gets a reply
  that says so. The bot registers `/loadout-fact`. Add it to the Slack app's command settings too.
- Audit record: refused and failed helper changes, and delete-by-reaction, are written to the site's audit record after the action (the site records successful helper changes itself),
  with a code for the result and never message text. A failed write is one structured log line. Community-fact changes use the actions
  `fact_added` and `fact_removed`, and style training uses `training_started` and `training_stopped` (its starts, stops and refused attempts).
  The platform's audit route must be deployed first: a bot ahead of it gets `audit_write_failed` for these actions and carries on.

A refused or failed daily-summary delete (`<NAME>:compact delete`) is written as `summaries_deleted`, with the actor and a reason code and never summary text, a channel name or a target. A successful delete is recorded by the platform. A non-admin's attempt is audited too.

## Pixel avatar

`/loadout-pixelavatar [size]` (wave 3, W3.8) posts a pixel-art copy of the requester's own profile picture in the channel. It is off unless `AVATAR_CHANNEL_IDS` lists the channel: with the list empty the reply is a private "off", and in an unlisted channel a private "not on in this channel". It cannot be used on anyone else: naming a person gets the usage line, and nothing is looked up. The size is from 2 to 64 (default 8). Each block of the picture is one solid square, so the result is the same at every size, about 512 pixels across.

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
- `src/ai/gate.ts` serves the desk, ask, docs, advise, recap, summary and style lanes. It checks credentials, input size, spend and request limits.
- `src/contracts/` holds the model, output filter and identity contracts and their test fakes.
- `src/modules/memory/` handles private access to historical facts, opt-out, deletion and staff purge.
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
- `src/site/` is the site client (`client.ts`) and the in-memory fake (`fake.ts`). The client has a method for every route of the wave 2
  contract (facts, memory, tone notes, summaries). The summary module calls the summary methods, and the memory and style modules call theirs; the fake enforces the platform's admin gate.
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

Optional modules (`commands`, `program`, `advisor`, `tools`, `notices`, `orphan`, `recap`, `style`, `memory`, `reactdelete`, `welcome`, `summary`) are loaded at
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

With the three features on, this is what leaves the bot. Docs answers send the question (at most 1,000 characters) with the Docs sections found
for it. The track advisor sends the matched technical words and the published track text, not the idea. The calculators send nothing.
Names a person types are not detected.

The bot's own ids: `ctx.botUserId` is for `event.user` and `ctx.botId` is for `event.bot_id`. `botId` is empty when Slack did not
return one (this has not been checked against a live workspace).

## Stored data

The desk keeps ticket and thread text on the platform. With Docs answers on, an answer may be cached on the platform under the normalised question, only when every word of the question is a number, an everyday word or a word of the Docs. Answer-cache rows expire after 90 days. The site's stored-text rules continue to use its scrubber.

The channel recap stores nothing. Its messages are read, labelled and sent to the model for that one request, and the
summary is sent privately. No table, cache or log keeps the message text.

The daily channel summary stores one row per listed channel per Berlin day: at most ten bullets, each at most 300 characters, with no names and no quotes. The row is kept 60 days and removed by the platform's `session-cleanup` job. A `<NAME>:compact` summary stores nothing, and an admin's delete removes the rows at once.

Style training stores one row on the platform: the style notes, at most 1,500 characters, replaced at each run and removed by
`stop clear`. The messages it collects are held in the bot's memory only, at most 300, dropped once a run has used them, after 24 hours,
or when training stops. A restart empties them and turns training off.

Historical memory facts stay on the platform until deletion or 180 days after the last update. Account privacy export and erasure remain available. The bot no longer learns personal facts from conversations.


## Optional features

Docs answers (off until `DOCS_ANSWERS_ENABLED=true`): `/loadout-ask <question>` answers privately from the published Docs, and
`/loadout-ask public <question>` posts the question and the answer in the channel. A new help desk question gets an answer with up to
three Docs links in place of the "a helper will answer" line; the ticket is created either way. Answers are checked against the
retrieved sections and the output filter. Without a model key the answer is quoted from the Docs.

Calculators (off until `CALCULATORS_ENABLED=true`): `/loadout-calc <ore|xp|level|price|prize> ...` replies privately with values from
the published Docs, at most 20 times a minute for one person. No model is called.

Track advisor (off until `TRACK_ADVISOR_ENABLED=true`): `/loadout-advise <idea>` replies privately with the published track the idea
most resembles and what to show. It is guidance, not a review decision.

All three read the Docs from the site at `SITE_BASE_URL`, so deploy a site that serves `/docs/sitemap.xml` before turning one on. Docs
answers also use `/api/internal/bot/qa` for the answer cache.

Channel recap: `<NAME>:recap`, optionally with `30m`, `2h`, `1d` or `today`, in a channel listed in `RECAP_CHANNEL_IDS` gets a
private summary. With no timeframe it covers the last six hours. It uses the `recap` lane and needs `ANTHROPIC_API_KEY`.

Daily channel summary (W2.6, off until `SUMMARY_CHANNEL_IDS` lists a channel; never the help channel): `<NAME>:compact` posts today so far, from midnight Berlin time to now, in the thread of the request and stores nothing. `<NAME>:yesterday` posts the stored summary of yesterday, or makes and stores it when there is none. Admins may write `<NAME>:compact delete <YYYY-MM-DD>` or `<NAME>:compact delete all`; anyone else is told to ask a lead. Refusals, errors and the cooldown notice are private. One request per channel every 10 minutes. A request reads up to 5000 top-level messages, newest first and a page at a time, and a day over the cap keeps its latest 5000 and says so; any failed page means nothing is posted or stored. The model sees neutral labels and no names: the day is split into at most four parts of about 6000 characters (sampled evenly when the day is larger), one call per part and one merge call, in the `summary` lane. Each bullet is checked for names, labels and the output filter, and a bullet that fails any check fails the run. The daily run stores each listed channel's previous Berlin day at 00:05 and posts nothing. A failed Slack read, model call or store is tried once more after 30 minutes. A budget refusal or an empty day skips the day, and a stored-summary check that cannot be read skips it too. A failed run stores nothing. A day too busy to read in full is stored with the note in its last bullet.

Style training (W2.4, off until `STYLE_TRAINING_CHANNEL_ID` is set): an admin writes `<NAME>:train start` in that channel, and the bot
collects the new messages of people there (no bots, edits or joins, and never the history from before the start). Every six hours
it writes short style notes (tone, sentence length, questions, humour) from them, with the `style` lane, at most 600 output tokens. The
notes hold no names, quotes, digits or links; the names are replaced with labels before the model sees anything, and the output checks
are the name check, the label and digit check and the output filter. A run with fewer than 20 messages is skipped quietly and keeps them.
A failed run keeps the previous notes. Admins also have `<NAME>:train status` (on or off, the last run, whether it failed; a restart
turns training off) and `<NAME>:train stop clear`, which stops training and deletes the notes through the platform. Every admin reply is
private, and only admins can do this, only in the training channel. Anyone can write `style off` in a direct message to stop their
messages being collected: this drops what the bot has from them at once, and the notes are replaced at the next run, not straight away.
`style on` undoes it.

Community facts default off. Set `COMMUNITY_FACTS_ENABLED=true` to let helpers list facts and admins add or remove them.

Memory viewing defaults off. Set `MEMORY_VIEW_ENABLED=true` to enable `memory`, `memory show` and `memory lookup <@person> <reason>` in DMs. `memory delete <id>`, `memory delete all`, `memory off` and `memory purge <@person> <reason>` work with either setting. Lookup and purge require bot-admin rights and an audited reason.

Stored community facts, tone notes and personal memory no longer influence generated replies.

## Sending text to Slack

Text the bot posts is built with the helpers in `src/slack/egress.ts` (`userText`, `escapeText`, `mrkdwn`, `safeLink`, `mention`,
`joinSafe`). They return a `SafeText`, and `SlackWeb` and `ctx.say`/`ctx.dm` accept nothing else, so a model's words, a person's words
or text from the site cannot ping a channel, hide a link or show an unsafe link. `src/slack/egress.arch.test.ts` keeps other code from
calling Slack's send methods directly.

## Module loading

A module that fails to register is logged and skipped; the other modules still load.
