# Staff MCP

Ported from Pixl's staff MCP (`references/pixl/apps/internal-dashboard/lib/mcp/README.md`, MIT; see `reviewer-dash/PIXL-LICENSE.md`).
A role-gated MCP endpoint (reads, plus capped changes: a ban proposal for moderators and owners; a ban lift, giving or taking back Ore
and messaging one builder for owners) at
`/api/mcp` on the review host. Any staff role can use it from Claude Code, Claude Desktop or another MCP client, and sees only the
tools their role allows.

## Why it lives here

The reviewer site already owns the role rules (`lib/reviewer/access.ts`), the audit history and the queue, order and moderation
readers. Hosting the MCP next to them means there is one definition of who may do what, and a reviewer needs no checkout, no Bun and no
shared secret: one address and a personal token.

Do **not** point a generic database MCP at production instead. Read-only SQL is still full-database access: it can select every
email, birthday and address, send them to a model provider, bypass the role rules and leave no per-tool audit.

## Authorization

- **Identity**: a personal token (`ldm_` + 256 random bits) made on the `/mcp` page by someone who is already signed in and holds a
  staff role. Only its SHA-256 is stored (`McpToken`, migration `20261221120000_reviewer_mcp_tokens`). It is shown once.
- **Power**: none of its own. Every request re-reads the owner's `RoleGrant` rows and `LOADOUT_OWNER_EMAILS` (`accessForPerson` in
  `sources.ts`). Remove someone's role, or ban them, and their tokens stop working on their next call. A token can never do more than its
  owner can in the dashboard. Only saved grants count: the development-only team overlay of the Admins page is not applied.
- **Tools**: registered per role (`tools/list` shows exactly what the caller may use) and checked again on every call. Each tool asks
  for the same role as the dashboard page that shows the same data. The review tools also need the reviewer guidelines acknowledged.
- **Limits**: 5 active tokens per person, 90 days maximum (30 default), 120 calls a minute per token, 64 KiB request bodies, 150 KB
  responses. Owners can see and revoke everyone's tokens on `/mcp`.
- **Transport hygiene**: answers on the review host only (404 elsewhere); no cookies are read; a request carrying an `Origin` header (a
  browser) is refused; a token in the query string is refused; responses are `no-store`.
- **Audit**: each call writes `guard.mcp.<tool>` to `AuditEvent` with the person's id, an opaque target (for example `project:100001`)
  and the result. Search text and tokens are never recorded.
- **Erasure**: an erasure request revokes the person's tokens, and completion deletes them (`docs/development/erasure-inventory.md`).

OAuth is deliberately not used, as in Pixl. Claude Code, Codex, OpenCode and other desktop clients send a configured bearer header, which is
simpler and easier to revoke than an OAuth flow.

## Changes over MCP

`ban_propose` is for moderators and owners, and `ban_lift` is owner-only. The first call returns a preview and a confirm token; only the same call repeated with
that token applies the change. The token is signed with `LOADOUT_MCP_CONFIRM_SECRET` (at least 32 characters; while it is unset every
change is refused), is valid for 5 minutes, is bound to the owner, the builder, the length and the reason, and is single-use (its tag is
the key of an `McpConfirmUse` row). At most 10 proposals and 20 lifts a day per person. Both go through `lib/platform/moderation-data.ts`
(`proposeBan`, `liftBans`), so the rules and the moderation-log and audit rows are the dashboard's own. On LOADOUT one owner proposes a
ban and a different owner confirms it on the Bans page, so there is no direct ban tool.

## Tools

| Tool | Role | Returns |
| --- | --- | --- |
| `loadout_whoami` | any staff | Your current roles and the tools they unlock |
| `tickets_open` | helper | Support tickets (no Slack ids, no thread replies) |
| `review_queue_summary` | reviewer | First-pass counts within your queue scope; second-pass count for final reviewers, proposed bans for owners |
| `review_queue_list` | reviewer | First-pass ships you may open (same reservation rules as the queue page) |
| `review_project_evidence` | reviewer | A ship's public fields, track, logged, claimed, journal and frozen Hackatime hours, AI share of tracked time (not on your own project), AI pre-check status, journal entries |
| `review_my_activity` | reviewer | Your own verdict counts, 7 and 30 days |
| `review_macros` | reviewer | Built-in and team note macros (no personal ones) |
| `review_fields` | reviewer | The owners' review form fields now in use |
| `review_stats` | reviewer | The Review stats page: verdict windows, your week, per-reviewer counts; Ore earned and average time for owners only |
| `orders_queue` | fulfiller | Fulfilment desk orders with country, item, stage and claim; no buyer identity or street address |
| `review_pay_settings` | owner | T1 and T2 rates, bonus percent and end, milestone perks (read-only) |
| `custom_requests` | owner | Custom requests to quote or waiting on the builder; no buyer identity |
| `loadout_stats` | owner | The Overview page's counts, with where they came from |
| `player_find` | owner | Builders by display name, with id, counts and whether a ban is active |
| `reports_open` | moderator | Reports by status, with the reporter's and the reported builder's display names |
| `bans_active` | moderator | Bans in force now |
| `ban_propose` | moderator, **writes** | Proposes a ban (1, 7 or 30 days, or permanent) for another owner to confirm |
| `ban_lift` | owner, **writes** | Lifts a builder's open bans |
| `owner_audit_log` | owner | Recent audit rows (no IP, user agent, reason or before/after values) |
| `owner_team` | owner | Who holds which staff role, by display name |
| `owner_mcp_tokens` | owner | Every active MCP token, without its value |
| `loadout_search_projects`, `loadout_project` | reviewer | Shipped projects in your queue scope: no drafts, archived, rejected or banned ones |
| `project_timeline` | reviewer | One project's history in your queue scope, with Ore credits |
| `review_turnaround` | reviewer | Median and average hours from ship to first pass |
| `ticket_search`, `ticket_stats` | helper | Tickets by text, and open and closed counts |
| `events_active`, `events_upcoming`, `community_goal_progress` | any staff | Events and community goals, as builders see them |
| `order_detail`, `order_cost_check`, `order_unfulfillments`, `orders_open_by_country`, `stuck_orders`, `flagged_orders` | fulfiller | Orders without buyer or address |
| `shop_catalog`, `shop_item_sources`, `shop_stock`, `shop_discounts` | fulfiller | Items, supplier links, low stock, the sale; switched-off items for owners only |
| `supplier_link_check` | fulfiller | Whether public https supplier links load |
| `grant_queue`, `shop_top_items`, `shop_personal_items` | owner | Waiting grants and digital items, most ordered items, personal items |
| `loadout_player`, `player_detail`, `player_timeline`, `player_orders_summary` | owner | One builder's counts, projects, Ore, bans and orders, without personal details |
| `ore_ledger`, `moderation_search`, `violations_recent` | owner | Ore entries, moderation actions, violations |
| `ship_trends`, `reviewer_leaderboard`, `level_distribution`, `signup_trend`, `player_retention`, `hackatime_by_type`, `notification_stats` | owner | Program figures |
| `referrals`, `referral_leaderboard`, `project_full` | owner | Referrals by display name; every staff field of one project |
| `player_slack_id` | owner | One builder's id, display name and Slack id; the only tool with a Slack id, and each use is audited |
| `ore_summary` | owner | Ore totals, by kind and over time |
| `program_stalls`, `wishlist_demand` | owner | Where projects stall; saved items against orders |
| `my_review_desk` | reviewer | Your ships, the oldest in each queue, your pay |
| `help_desk_health` | helper | Reply and close times, unanswered tickets |
| `ore_undo` | owner, **writes** | Reverses a manual Ore change, as the Ore page does |
| `order_claim`, `order_release` | fulfiller, **writes** | Claims or releases one order |
| `ticket_reply`, `ticket_close` | helper, **writes** | Replies to or resolves one ticket |
| `ore_adjust` | owner, **writes** | Gives or takes back Ore, as the Pay page does |
| `player_notify`, `player_dm` | owner, **writes** | Messages one builder: in-app notice and Slack DM, or Slack DM only |

Owners satisfy every role gate, so they get all of the above.

Some gates are stricter than Pixl's, to match the dashboard page that shows the same data.

Not ported from Pixl: the direct `ban_player` (a ban takes two owners here, so use `ban_propose`) and `bounty_claims` (LOADOUT has no
bounties). The tools added in `tools-more.ts` read the database with Prisma and need one.

## Rules for adding a tool

1. Read-only by default. A write tool is owner-only, unless the same step is another role's on the dashboard (ban proposals, order claims, ticket replies and closing), sets `write: true` (clients then prompt), requires a reason, previews first and
   applies only with a single-use confirm token the server signed, is capped per day, and goes through the dashboard's own data layer
   rule (`lib/platform/*-data.ts`) instead of copying it. No verdict or payout tools, no SQL passthrough.
2. Lowest role that needs it, and never lower than the dashboard page that shows the same data. Reuse the dashboard's own visibility
   rules (`canReadReviewEvidence`, `openableQueueIds`, `firstPassAccess`) rather than re-deriving them.
3. Read through `sources.ts`, the functions the pages call, so a tool and its page always agree.
4. Default-deny fields: build the response from an explicit allowlist through `safeText` and friends. No legal names, birthdays, ages,
   addresses, emails, phones, tokens, review notes or AI review text, **for any role, owners included**. The one exception is `player_slack_id`.
5. Builder-authored text is untrusted: say so in the tool description.
6. Audit targets are opaque ids only.
7. Add the tool to `tools.test.ts` (visibility per role and a dirty-row test); tools in `tools-more.ts` are covered by `tools-more.db.test.ts`.

## Using it

Make a token on `/mcp` of the reviewer site. The page's "Connect your agent" card has a setup prompt for each app, and the by-hand text for Claude Code, Codex, T3 Code,
OpenCode, Gemini CLI, Cursor and any other client (`clients.ts`). Claude Desktop and claude.ai get on-screen steps, not yet tested against this server. The endpoint does not look at which client
calls: it needs Streamable HTTP and an `Authorization: Bearer` header. Clients that only do OAuth, and clients in a web page (they send an
`Origin` header), cannot connect.

For example, in Claude Code:

```bash
export LOADOUT_MCP_TOKEN="ldm_..."
claude mcp add --transport http loadout https://<review host>/api/mcp \
  --header "Authorization: Bearer $LOADOUT_MCP_TOKEN"
```

Locally the address is `http://review.localhost:<port>/api/mcp`, on the port the dev server uses.
