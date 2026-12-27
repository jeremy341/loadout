# Reviewer site MCP access

**Status:** Scoped implementation brief, 21 Dec 2026.
**Owner decision:** port Pixl's staff MCP server to the reviewer site (Pixl `apps/internal-dashboard/app/mcp/` and `lib/mcp/`, MIT). No new look.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [staff-monochrome.md](staff-monochrome.md) and [reviewer-pixl-port.md](reviewer-pixl-port.md). The server rules are in `apps/landing/reviewer-dash/lib/mcp/README.md`.
**Surfaces:** a new `/mcp` page on the review host, one rail entry for owners, and one line on Settings.

## What changes on screen

| Surface | Change |
| --- | --- |
| `/mcp` (every staff role) | Pixl's page as it is: a "Create a token" card (name, days, the token shown once), a "Connect an app" card, "Your tokens" with Revoke, "Everyone else's active tokens" for owners (by display name), and "Tools your role unlocks". A write tool carries a "changes data" badge. Without a database the create card is replaced by the existing Not available yet card. The page header carries the Saved data notice (`dataScope.ts`). |
| Owner rail | An Account group with "MCP access", as in Pixl's nav. Groups are owner-only on this site. |
| Settings | One muted line linking to MCP access, so roles without the rail can reach it. |

No new components, tokens, fonts, assets or motion: the page uses `PageHeader`, `Card`, `CardHeader`, `Field`, `Input`, `Button`, `Badge`, `Muted` and `TextLink` from `reviewer-dash/app/_ui/ui.tsx`, in black and white.

## Connect an app (22 Dec 2026)

**Owner decision:** staff can use more than Claude Code: Codex, T3 Code and other clients too.

- One card between "Create a token" and "Your tokens", always shown, with the kit's `Tabs`: Claude Code, Codex, T3 Code, OpenCode, Gemini CLI, Cursor, Other apps.
- Each tab has one sentence on where the text goes, the text in `hc-mono`, and at most one note. Long lines wrap, so the page does not scroll sideways on a phone.
- States: with no fresh token the text holds `ldm_your_token`; right after a token is made it holds that token, until "I have copied it".
- Keyboard: one tab stop, arrow keys, Home and End, from `Tabs`.

## Accessibility

Inputs keep their labels through `Field`; the error is `role="alert"` and the new token `role="status"`, as in Pixl. No axe run was possible for this change in the environment it was built in (no browser); the page should be added to the reviewer axe sweep in `e2e/reviewer.spec.ts`.

## Setup prompt and a calmer page (26 Dec 2026)

**Owner request:** the page looks clean and uncluttered, and gives a copy-paste prompt that an AI agent can follow to connect itself. This replaces the card layout and the tabs described above.

**Flow**

1. "1. Create a token": name and a narrow days box on one row. What a token can do sits in a closed disclosure.
2. "2. Connect your agent": one "Your app" picker (Claude Code, Claude Desktop or claude.ai, T3 Code, Cursor, Codex, OpenCode, Gemini CLI, any other agent). Then, in order: save the token as `LOADOUT_MCP_TOKEN` (skipped for T3 Code, which asks with its own private card), copy the setup prompt, and a closed "Set it up by hand" disclosure with the text from `clients.ts`.
3. "Your tokens" stays open. "Everyone else's active tokens" and "Tools your role unlocks" are closed disclosures with a count.

**Secrets.** The prompt never holds the token, whatever the state: it names the environment variable or tells the agent to ask privately, and says so in its own words. Only the save command and the by-hand text hold a fresh token, and each says so beside it. The token stays in component state and is never put in an address or stored.

**Claude Desktop and claude.ai** have no prompt: a connector is added by hand. The steps say it needs a public HTTPS address, that a Team or Enterprise connector shares one credential with the organization, and that it is not tested against this server. T3 Chat is not offered: no MCP support was confirmed.

**States.** No fresh token: placeholder `ldm_your_token`. Fresh token: filled in, until "I have copied it". Copy succeeded or failed is announced in a `role="status"` line; the text stays selectable.

**Responsive and access.** Fields wrap on a phone; text blocks wrap and scroll vertically, are focusable and named. Native `select` and `details` only, no new motion. CSS is in `reviewer/mcp/mcp.css`, on the reviewer tokens.

## Owner changes (27 Dec 2026)

One setup prompt for every agent behind one copy button that carries the Claude, GPT, Antigravity and T3 marks; no app picker.
Long text stays folded. Steps on the left, tokens and tools on the right.
