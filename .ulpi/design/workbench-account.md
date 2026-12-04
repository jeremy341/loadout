# Workbench stage: the account area (Profile, Ledger, Settings, Notifications, Referrals)

Date: 27 Nov 2026. Binds to `.ulpi/design/DESIGN.md`, `docs/design/system/design-system.md` (Participant primitives, Participant platform) and the Workbench plan sections 6.1, 6.6, 6.8 and 7. Owner decisions applied: D1, D3, D6, D7, D8, D9. Skills loaded for this stage: see the report (only the ones the Skill tool actually loaded are claimed there).

Design read: the account area is the quiet part of the product. Nobody comes here to be impressed; they come to read a number, change a setting or check who they are. So every page gets one header, text-style tabs where there is more than one view, dividers instead of frames, mono for figures and ids, and no decoration that is not a status.

## Scope

- Profile (`/dashboard/profile`, `/dashboard/builders/[handle]`): ProfileView, ProfileIdentity, ProfileProjects, ProfileBadges (Track levels), ActivityHeatmap, the new Toolbelt panel, ProfileShare, ProfileEditDialog, BuilderRelation, `profile.css` (the profile rules only; the project page, Explore and account menu rules in the same file stay put).
- Ledger (`/dashboard/ledger`): `ledger.css`, LedgerKindSelect.
- Settings (`/dashboard/settings`): tabs Account, Display, Privacy and data, API; ApiKeysSection, PrivacySection, `settings-api.css`.
- Notifications (`/dashboard/notifications`): NotificationsList, NotificationPrefs, `notifications.css` (the follow, block, collaborators and bell rules that other areas use stay).
- Referrals (`/dashboard/referrals`).
- Not touched: the account menu behaviour (it keeps all six links), the project page and Explore, the shell, the product rules, the data layer, the API key and privacy server actions.

## Flows and states

Profile. The page opens with the identity block (plate or picture, handle as the h1, bio, counts, Ore, Edit profile and Copy profile link, Follow and Block for a visitor), then four text tabs as links: Overview, Projects, Activity, Toolbelt. The address carries `?tab=` (Overview has none), so a tab is shareable and works without script. Overview: Track levels (own view only while levels are not public, as today) and the first three projects with "All projects" as a link. Projects: every project in a grid, the whole card one link. Activity: the heatmap with streak and hours. Toolbelt: confirmed tools this builder equips, with the maker handle, the project and the use note; an honest empty line otherwise. The old `?tab=journal` still goes to the bare profile; `?tab=toolbelt` is a real tab again. A builder with no handle sees "Your profile" and one callout asking for a handle. States: no projects, no hours logged, no tools, banned (404, unchanged).

Ledger. Header, then the balance as one large mono figure with the Ore icon, a "Waiting" line (pending Ore and what it means, plain text with a left rule, no hatching), Earned and Spent as two Metrics, then Entries grouped by day as DataRow-style lists with a kind filter and a pager. Status is the word "Pending" or "Confirmed"; the amount is signed mono. Empty states are the existing two.

Settings. Tabs as links (`?tab=account|display|privacy|api`, default Account); only the open tab is rendered and fetched. Account: DataList of name, email, handle, eligibility, the Hack Club Auth sign-in line. Display: one lead line and one button that opens the existing accessibility dialog (focus returns to the button). Privacy and data: the stats visibility Switch, "Download my data", "Delete my account" (still behind the typed-handle confirm, still a 7 day wait, still cancellable). API: the key list, the create form (name Field, permission Checkboxes, expiry radio, one primary "Create key"), the reveal block. Feedback: errors at the field or in a Callout, the create-key error is announced, the quota line is a hint beside the disabled button, the save of the visibility switch is announced.

Notifications. Header with the unread count as text and "Mark all read" as a ghost button; a ruled list (unread marked with a word for screen readers and a dot, rows link to where it happened); preferences as Switches in a ruled list under "Tell me when"; "Saved." and errors as status text.

Referrals. Header, a Callout (info) that says referrals open with the platform release, the steps, the disabled invite link as a Field, the list or its empty state.

## Responsive and accessibility

Checked at 320, 390, 700, 900 and 1440. Tabs wrap or scroll inside their own strip, never the page. Targets 44px. One h1 per page, tabs are a `nav` with `aria-current="page"` (Tabs link mode), arrow keys move between them. Every input has a visible label and `aria-describedby`/`aria-invalid` through Field. The ASCII showcase is not added to the profile (the plan allows one static illustration; this stage has no approved art, so none is drawn). Forced colors, reduced motion and the reading-size setting are not touched.

## Acceptance criteria

1. Each page uses PageHeader (the profile uses the identity block as its header and the tabs under it), `components/ui` buttons, fields, tabs, status text and callouts; no ad-hoc `.pf-btn`/`.pf-field` in these files.
2. `profile.css` (profile rules), `ledger.css`, `notifications.css`, `settings-api.css` use tokens only; the folded hunks are gone from `minimal.css`, `platform.css` and `page-polish.css`; design-debt counts fall and none rises.
3. No hatching, hard-shadow cards, ruler heads or hover lift in the area; clickable project cards respond with border, background and focus ring and show an arrow.
4. Settings has the four tabs, the Display tab opens the accessibility dialog, and `settings-api.spec.ts` keeps every assertion about keys, reveal-once, revoke, quota and erasure (only the navigation to the tab changes).
5. All six account-menu links still work; `/dashboard/profile?tab=journal` still lands on the bare profile.
6. No horizontal scroll at the five widths; axe clean in both themes on every page of the area.
7. Words under 13px stay under 15% of each page (measured with a Playwright script if a database is reachable).
