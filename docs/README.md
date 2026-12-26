# LOADOUT documentation index

This repository has separate public, contributor, and planning material. Use the canonical owner listed here; do not treat every Markdown file as participant guidance.

| Source | Audience | Authority | Status |
|---|---|---|---|
| [`content/docs/`](../content/docs/) | Builders and visitors | Public explanation of the current program draft, including the rules pages for the journal, teams, Toolbelt, shop orders, bans, privacy and the API | Draft; no live submission or reward services |
| [`development/WORKFLOW.md`](development/WORKFLOW.md) | Contributors and AI agents | Contribution, branch, commit, review, and verification rules | Current operating policy |
| [`development/OPERATIONS.md`](development/OPERATIONS.md) | Maintainers | How a merged change reaches Vercel and the Nest host, verification, release, rollback, and the Hack Club Auth sign-in smoke checklist | Current runbook; the Hack Club Auth smoke is owner-run and not verified in this repository |
| [`development/ORCHARD.md`](development/ORCHARD.md) | Maintainers | Orchard resources, variables, domains, jobs, first deploy and rollback for the container images | Runbook for a deployment that has not happened; Orchard behaviour unverified |
| [`development/SETUP.md`](development/SETUP.md) | Developers | Local setup, environment names and the optional platform password gate | Current implementation reference |
| [`development/staging-posture.md`](development/staging-posture.md) | Contributors and organisers | Why the app is being built and what staging may claim | Owner record, 22 Nov 2026; not public copy |
| [`development/ui-skills.md`](development/ui-skills.md) | UI contributors and AI agents | Required UI skills, scoped design brief and accessibility evidence for any UI change | Current operating rule |
| [`development/ARCHITECTURE.md`](development/ARCHITECTURE.md) | Developers | Application boundaries and runtime architecture | Current implementation reference |
| [`development/slack-bot-operations.md`](development/slack-bot-operations.md) | Maintainers of the Slack bot | Bot setup, deployment order and retention job; behaviour is in the [bot README](../apps/bot/README.md) | Staging guide; live behaviour unverified |
| [`development/required-checks.md`](development/required-checks.md) | Maintainers and contributors | Required check names, the single `main` lane, and the last dated live-settings record | Current contract; live settings unverified since 2026-10-11 |
| [`development/erasure-inventory.md`](development/erasure-inventory.md) | Maintainers and owner | Account erasure inventory by table and store | Internal inventory; retention and disposition decisions open |
| [`superpowers/specs/2026-12-09-team-credit-design.md`](superpowers/specs/2026-12-09-team-credit-design.md) | Maintainers and owner | Team credit owner decisions and open questions | Decision record; open questions remain |
| [`design/system/design-system.md`](design/system/design-system.md) | Designers and UI contributors | Shared visual tokens, layout, motion, and asset rules | Current design authority; per-change design briefs under `.ulpi/design/` record what was specified and shipped, and the design system wins where they differ |
| [`design/system/ui-theme.md`](design/system/ui-theme.md) | Designers and UI contributors | The participant platform theme: colour, type, paper sheets, page recipes, ornaments and class reference | Current for the signed-in participant platform; wins over the design system there |
| [`design/asset-catalog.md`](design/asset-catalog.md) | Designers and UI contributors | Where artwork belongs | Current asset home list |
| [`development/content-authoring.md`](development/content-authoring.md) | Docs maintainers | Public Markdown source and publication gate | Current publishing guide |
| [`development/quality-integrations.md`](development/quality-integrations.md) | Maintainers | GitHub Actions, Vercel and other integration evidence | Operational record; dated status evidence, not live verification |
| [`keepsakes/`](keepsakes/) | Owner | Kept reference image; `.github/scripts/check-kept-files.sh` fails if it is removed | Do not delete |
| [`source-audit/`](source-audit/) | Engineers and reviewers | Reference pins, licenses, attribution, and comparative audits | Preserve source boundaries; upstream repos stay pinned |
| [`../plans/ROADMAP.md`](../plans/ROADMAP.md) | Anyone | What LOADOUT is, what is built, planned or open, checked against the code | The working plans are internal and not in this repository. Product rules are not automatically public copy |
| [`.ulpi/design/DESIGN.md`](../.ulpi/design/DESIGN.md), [briefs index](../.ulpi/design/README.md), [`design/references/README.md`](design/references/README.md) | UI contributors | Tool entrypoint, brief status, and visual references | Design references are not product facts |

## Publication boundary

Only reviewed files in `content/docs/` enter the website's public Docs renderer and search index. Internal workflows, plans, source audits, design history, workspace reports, and private notes remain outside that pipeline.

## Keeping documentation current

Update the owning file and its inbound index when a policy or implementation fact changes. Historical plans should link to current owners and state whether they are open, completed, or superseded. Do not duplicate full workflow policy in `AGENTS.md` or quickstarts.
