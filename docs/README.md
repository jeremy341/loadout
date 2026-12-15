# LOADOUT documentation index

This repository has separate public, contributor, and planning material. Use the canonical owner listed here; do not treat every Markdown file as participant guidance.

| Source | Audience | Authority | Status |
|---|---|---|---|
| [`content/docs/`](../content/docs/) | Builders and visitors | Public explanation of the current program draft, including the rules pages for the journal, teams, Toolbelt, shop orders, bans, privacy and the API | Draft; no live submission or reward services |
| [`development/WORKFLOW.md`](development/WORKFLOW.md) | Contributors and AI agents | Contribution, branch, review, verification, and release process | Current operating policy |
| [`development/agent-commits.md`](development/agent-commits.md) | Contributors and AI agents | Commit messages, co-author lines and grouping commits | Current operating rule |
| [`development/SETUP.md`](development/SETUP.md) | Developers | Local setup, environment names and the optional platform password gate | Current implementation reference |
| [`development/hca-live-smoke.md`](development/hca-live-smoke.md) | Maintainers | Owner-run Hack Club Auth registration, configuration, and live sign-in checklist | Pending HCA registration and owner approval; not verified by mocked tests |
| [development/participant-privacy-notice-draft.md](development/participant-privacy-notice-draft.md) | Owner and privacy/legal reviewers | Pilot data inventory, visibility and retention questions | Internal draft; consent and retention unresolved |
| [`development/staging-posture.md`](development/staging-posture.md) | Contributors and organisers | Why the app is being built and what staging may claim | Owner record, 22 Nov 2026; not public copy |
| [`development/ui-skills.md`](development/ui-skills.md) | UI contributors and AI agents | Required UI skills, scoped design brief and accessibility evidence for any UI change | Current operating rule |
| [`development/ARCHITECTURE.md`](development/ARCHITECTURE.md) | Developers | Application boundaries and runtime architecture | Current implementation reference |
| [`development/slack-bot-operations.md`](development/slack-bot-operations.md) | Maintainers of the Slack bot | Bot setup, deployment order and retention job; behaviour is owned by the [bot spec](../plans/proposals/slack-bot-spec.md) | Staging guide; live behaviour unverified |
| [`development/workspace.md`](development/workspace.md) | Contributors | Recommended local layout, worktrees and companion checkouts | Current layout guide |
| [`development/required-checks.md`](development/required-checks.md) | Maintainers and contributors | Required check names, the single `main` lane, and the last dated live-settings record | Current contract; live settings unverified since 2026-10-11 |
| [`development/erasure-inventory.md`](development/erasure-inventory.md) | Maintainers and owner | Account erasure inventory by table and store | Internal inventory; retention and disposition decisions open |
| [`superpowers/specs/2026-12-09-team-credit-design.md`](superpowers/specs/2026-12-09-team-credit-design.md) | Maintainers and owner | Team credit owner decisions and open questions | Decision record; open questions remain |
| [`related-projects/`](related-projects/README.md) | Maintainers | Outside projects that connect to LOADOUT, their owners and contracts | Current registry; confirm unverified owners |
| [`design/system/design-system.md`](design/system/design-system.md) | Designers and UI contributors | Shared visual tokens, layout, motion, and asset rules | Current design authority; per-change design briefs under `.ulpi/design/` record what was specified and shipped, and the design system wins where they differ |
| [`design/system/ui-theme.md`](design/system/ui-theme.md) | Designers and UI contributors | The participant platform theme: colour, type, paper sheets, page recipes, ornaments and class reference | Current for the signed-in participant platform; wins over the design system there |
| [`design/asset-catalog.md`](design/asset-catalog.md) | Designers and UI contributors | Where artwork belongs | Current asset home list |
| [`development/content-authoring.md`](development/content-authoring.md) | Docs maintainers | Public Markdown source and publication gate | Current publishing guide |
| [`development/deployment-and-rollback.md`](development/deployment-and-rollback.md), [`development/nest-host-setup.md`](development/nest-host-setup.md), [`development/backup-and-rollback.md`](development/backup-and-rollback.md), [`development/quality-integrations.md`](development/quality-integrations.md) | Maintainers | Hosting, release packaging, recovery, CI, integrations, and evidence | Operational records; fill host-specific recovery details before use |
| [`development/rivet-handoff.md`](development/rivet-handoff.md) | Rivet maintainers | Handoff between the website and Rivet's public Docs source | Website-side handoff only; bot changes are separate |
| [`source-audit/`](source-audit/) | Engineers and reviewers | Reference pins, licenses, attribution, and comparative audits | Preserve source boundaries; upstream repos stay pinned |
| [`../plans/00-index.md`](../plans/00-index.md) | Organizers and maintainers | Product decisions, proposals, and plan status | Product rules are not automatically public copy |
| [`.ulpi/design/DESIGN.md`](../.ulpi/design/DESIGN.md), [briefs index](../.ulpi/design/README.md), [`design/references/README.md`](design/references/README.md) | UI contributors | Tool entrypoint, brief status, and visual references | Design references are not product facts |
| [`archive/`](archive/) (only the 10 Oct 2026 restructure manifest; other records were removed, see git history) | Maintainers | Completed records and one-time audits, with their current owners | Read-only by convention; not current policy |

## Publication boundary

Only reviewed files in `content/docs/` enter the website's public Docs renderer and search index. Internal workflows, plans, source audits, design history, workspace reports, and private notes remain outside that pipeline.

## Keeping documentation current

Update the owning file and its inbound index when a policy or implementation fact changes. Historical plans should link to current owners and state whether they are open, completed, or superseded. Do not duplicate full workflow policy in `AGENTS.md` or quickstarts.
