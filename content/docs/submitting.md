---
title: "Submitting your ship"
description: "What to send with a ship, and what we'll check when we open it."
group: "BUILD & REVIEW"
order: 65
status: draft
---

Bring the source, demo and journal together and explain the version you're shipping. Imagine a reviewer opening it without you there. They should know what to try, where the files are and what you want them to look at. If they'd need you on Slack to explain, put that explanation in the submission.

## Where should I start? {#send}

First ship? Introduce what you've built so far. Sending an update? Start with what's new and include the records for the new hours, so the reviewer doesn't have to work out what was already paid for.

Open your links in a signed-out browser, or ask a friend to. A demo that relies on your own account can look fine to you and be locked for everyone else.

## A submission outline {#outline}

Not sure how to put the description together? These headings give you somewhere to start. Adapt them to your project; a circuit and a command-line tool won't need exactly the same explanation:

1. **Project and version.** What somebody can do with it, and what this ship adds.
2. **Tracks.** Where the substantial work belongs and why.
3. **How it works.** The important design decisions, difficult parts and tradeoffs. A diagram can save a lot of explanation here.
4. **Evidence.** Source or design files, demo, journal and the tests or measurements behind your claims.
5. **Your part.** What you made yourself, what teammates did and what you reused.
6. **AI and sources.** Where you got help, what you changed and how you checked it.
7. **Known limits.** What remains missing, unreliable or untested.

In the [sensor board](/docs/shipping#example), “evidence” is the board files and firmware, a working demo and measurements that back up the claims, not just a photo.

## What we check first {#reviewers}

We open the files and demo, check that the project fits LOADOUT, and look for evidence that the claimed work and hours are yours. If something is missing, the feedback should tell you what to fix or provide.

Once those checks pass, the team looks at Originality, Technical Depth, Execution and Documentation when it accepts or sends back the ship. An accepted ship earns 10 Ore per approved hour. [Project review](/docs/review) explains the decision.

## Credit and AI disclosure {#disclosure}

Say where you had help as you explain the project. If you used a vendor driver unchanged but wrote the storage layer yourself, say so next to the storage explanation. It tells the reviewer more than “used some libraries” at the bottom.

Name the designs, tutorials and AI tools you used, follow the relevant licenses and explain what you added. For a team build, each person describes their own contribution. [Teams & credit](/docs/teams) explains how Ore is split and who can write journal entries today. [AI & team contributions](/docs/ai-teams) includes examples.
