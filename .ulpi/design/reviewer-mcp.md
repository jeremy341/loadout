# Reviewer site MCP access

**Status:** Scoped implementation brief, 21 Dec 2026.
**Owner decision:** port Pixl's staff MCP server to the reviewer site (Pixl `apps/internal-dashboard/app/mcp/` and `lib/mcp/`, MIT). No new look.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [staff-monochrome.md](staff-monochrome.md) and [reviewer-pixl-port.md](reviewer-pixl-port.md). The server rules are in `apps/landing/reviewer-dash/lib/mcp/README.md`.
**Surfaces:** a new `/mcp` page on the review host, one rail entry for owners, and one line on Settings.

## What changes on screen

| Surface | Change |
| --- | --- |
| `/mcp` (every staff role) | Pixl's page as it is: a "Create a token" card (name, days, the token shown once with the Claude Code command), "Your tokens" with Revoke, "Everyone else's active tokens" for owners (by display name), and "Tools your role unlocks". A write tool carries a "changes data" badge. Without a database the create card is replaced by the existing Not available yet card. The page header carries the Saved data notice (`dataScope.ts`). |
| Owner rail | An Account group with "MCP access", as in Pixl's nav. Groups are owner-only on this site. |
| Settings | One muted line linking to MCP access, so roles without the rail can reach it. |

No new components, tokens, fonts, assets or motion: the page uses `PageHeader`, `Card`, `CardHeader`, `Field`, `Input`, `Button`, `Badge`, `Muted` and `TextLink` from `reviewer-dash/app/_ui/ui.tsx`, in black and white.

## Accessibility

Inputs keep their labels through `Field`; the error is `role="alert"` and the new token `role="status"`, as in Pixl. No axe run was possible for this change in the environment it was built in (no browser); the page should be added to the reviewer axe sweep in `e2e/reviewer.spec.ts`.
