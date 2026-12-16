# Public Docs authoring

Public Docs answer a builder's questions about LOADOUT. Internal engineering instructions belong in docs/development, not the website.

## Single publishing source

Only flat `content/docs/*.md` files feed the website and public search. The filename is the canonical URL slug. Each file starts with:

```yaml
---
title: "Topic title"
description: "One clear sentence about the page"
group: "START HERE"
order: 10
status: draft
---
```

Groups are START HERE, BUILD & REVIEW, PROGRESS & PRIZES, COMMUNITY. Order is a unique positive integer; status remains draft while the program is unlaunched.

Use H2/H3 headings, Markdown links/lists, GFM tables and blockquote notes. No raw HTML, executable MDX or embedded internal plans. A heading can retain an old anchor with `## New title {#old-id}`. Duplicate explicit anchors, unsupported metadata, or broken Docs links fail validation.

## Public review gate

Check every factual claim against the code and [the public roadmap](../../plans/ROADMAP.md). The working plans are internal and not in this repository. The in-person build event is parked, with no date or place. A plan's draft value is not permission to publish it. If an owner explicitly approves showing a draft or working value, label it clearly as provisional wherever it appears; never present an unresolved final value as settled. Claims that a live service, registration, ordering, fulfillment or event is running require confirmation.

The [public roadmap](../../plans/ROADMAP.md) gives the status of each rule (Live, staged and planned). Internal age policy is 13 to 18, and the public Docs already state 13 to 18. Do not copy economy numbers into this guide or into Docs from memory. Before you write any Ore, XP, level, discount, Requisition, cap, minimum or bonus figure, check three things: the approved value in the roadmap, the code constant it implements (`LEVEL_CAP` in `apps/landing/lib/platform/progress.ts`, `REQUISITION_MIN_ORE` in `shop.ts`, `ORE_PER_APPROVED_HOUR` in `ledger.ts`, and the rules in `requisitions.ts`), and whether the owner has approved it for publication. A value in code that the owner has not approved stays out of Docs.

Unselected XP equations, Research bonus amounts, appeal limits, Custom Order tiers and cancellation terms remain internal candidates. A worksheet or old public sentence cannot approve them. A new decision must be recorded with its owner before publication.

Keep the general launch explanation in Start and Eligibility. Other pages describe settled mechanics directly, with a small link to program status rather than a repeated draft warning. An unresolved parameter may be named where it affects the answer, but do not state it as final. Public pages do not describe parked ideas. Preserve `status: draft` metadata and do not imply that accounts, submissions, ordering, fulfillment or registration are running without confirmation. Working catalogs and examples are not stock or fulfillment commitments. Homepage edits are a separate scope.

## Writing and compatibility

Open with the takeaway. Use examples and tables when they reduce ambiguity. Separate fit, valid evidence and quality; distinguish personal progress from community progress. No coding tutorials or internal workflow explanations.

Retain the existing route slugs and useful anchors. New tracks/research/tracking/ai-teams/pricing/requisitions/custom-orders pages replace old redirects; other aliases continue to redirect. Check incoming anchors before renaming a heading.

The homepage copy stays independent during this Docs refresh; do not mutate it as a side effect of migrating the Docs FAQ.

## Verification and release feed

Run the standard checks in WORKFLOW.md. Docs tests validate metadata, navigation, links, aliases, headings and public-only search. Inspect wide desktop, narrow layouts and keyboard states.

After the main deployment is verified, generate a summary with:

```powershell
bun run docs:release-summary -- <previous-main-sha> <new-main-sha>
```

Maintainers manually post that summary to #loadout-docs. Link the deployed topics and mark the program as a draft. Questions go to #loadout-help. The feed is not a separately edited full-document mirror.

Changes to the bot's sources are a separate handoff, owned outside this repository. Check with the owner before you change what the bot reads from the Docs.
