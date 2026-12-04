# Review Queue pipeline panel, after Pixl's queue page

Date: 29 Nov 2026. Binds to `docs/design/system/design-system.md`. Source: `references/pixl/apps/pixl-dashboard/app/queue/page.tsx` at the pin `1d486e73` (MIT; layout only, see `docs/source-audit/ATTRIBUTION.md`).

**What changes.** The pipeline summary under the search becomes one framed panel: the heading with "Updated HH:MM UTC", a large mono count of projects in review, a 44px segmented stage bar (software first review, hardware first review, final checks) with the counts inside the segments, a legend with swatches and counts, and the verdicts of the last 24 hours as a large figure with the approved and returned split. Search stays first, then the panel, as the visitor-frame spec requires. The two lists (Waiting for review, Passed first review) and the Software and Hardware toggle are removed: Pixl publishes aggregate counts only, "never project positions or identities", so the page no longer lists other people's projects. The search looks in both queues and answers with the one project's own place ("#N of M in the software queue"), so it needs no queue picker.

**Not copied.** Pixl's colours, fonts, drop shadow, "LIVE" chip and 14-day verdict chart. The chart needs daily history that the public queue route does not publish, and the route stays as small as before (counts, titles, handles, hour-rounded times).

**States.** Loading shows dashes and no bar; offline keeps the last loaded numbers behind a Callout; zero projects hides the bar; segments under 6% of the bar carry no number (the legend still does).

**Accessibility.** The bar is `role="img"` with the three counts in its label; the legend repeats them as text; segment colours are link, warning and ok tokens with a 2px gap between segments, and forced colours collapse them to Highlight with the legend as the readable source. Axe runs on the page in dark and light at 1440 and 390.

**Acceptance.** The visitor-frame specs pass unchanged; the new axe specs pass; no new design debt.
