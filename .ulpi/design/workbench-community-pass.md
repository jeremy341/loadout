# Community workbench redesign

Status: implementation brief, 29 Nov 2026. Binds to DESIGN.md and the current design system.

Design read: a community field ledger, with the current Era as its anchor and clear, measured rows for activity. Use existing tokens, square edges and shared controls; headings alone may use the pixel face. No new palette, fonts, decorative art, nested cards, gradients or invented figures.

Flow: builders move between Overview, Show & Tell, Ideas, News, Leaderboard, Goals and Events using the shared tab row, including on detail pages. Overview retains the Era and links; ideas retain address-backed filters, sorting and disabled voting; sessions retain their disabled sign-up; leaderboard retains snapshot and privacy wording; events retain RSVP and UTC dates.

States: preserve existing honest empty, disabled, error and loading behavior. Sample Era, ideas and sessions remain explicitly labelled. Show only counts derived from the data already loaded, with no new claims. Status text remains readable independently of colour.

Layout: establish a clear header and navigation, a restrained Era strip, generous divided rows and aligned data. At 320/390px stack columns and allow tabs to scroll within their own strip; at 700px use columns where useful; 900/1440px retain a readable measure and aligned event details. Avoid page-level overflow.

Accessibility: semantic headings, links, lists, tables and progressbars; 44px controls; visible focus; keyboard navigation; text labels for status; both themes, forced colours and reduced motion. Preserve screen-reader context and avoid hiding data.

Acceptance: all routes and actions remain functional, no invented data, responsive and axe checks in both themes, and no increase in design debt. Verify typecheck, lint, design debt and Community Playwright suite. Implementation handoff: use the existing components/ui primitives and token-only feature styling; do not redesign the system.
