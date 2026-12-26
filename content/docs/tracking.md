---
title: "Tracking & evidence"
description: "Track the time, write down what happened, and keep the files that show it."
group: "BUILD & REVIEW"
order: 70
status: draft
---

The timer says you've worked for three hours. What happened in them? That's what your journal helps us understand. Tell us what you tried and changed, then link the files, photos or measurements that show the result. Together, those records let a reviewer follow the work behind the time you're claiming.

Keep those records as you build. If you leave them until shipping day, you'll have to remember which experiment failed on Tuesday and why the board in Wednesday's photo has an extra wire.

## Tracked, journaled and approved work

| Record | What it tells us |
| --- | --- |
| Tracked work | How much time you recorded for this project. |
| Journal | What you tried, changed and decided, plus time Hackatime couldn't see, such as art or design. |
| Approved work | The eligible contribution the evidence supports. |

Time tracked in your linked Hackatime projects counts toward your hours by itself. Journal time is added on top, so only write down hours Hackatime didn't record. On a Hardware project, only Hackatime time beyond your journal hours is added. These figures can differ. If a session is unclear, we may ask about it or approve only the part we can verify. Software projects need at least 1 hour in Hackatime to ship, and the ship check shows it as waiting when it has no Hackatime time to check. Hardware projects need a Lapse recording, and the ship check blocks a Hardware ship without one. The Hackatime connection to LOADOUT is not live yet, and neither is a Lapse account link. For Hardware you already paste a Lapse recording link into a [journal entry](/docs/journal#lapse). The setup section below explains the planned steps.

The journal is optional, and there is no rule about how many entries you need. [Your project journal](/docs/journal) has the entry rules. Hardware ships also need a bill of materials, though the ship check doesn't block on it yet. Project pages are public, drafts included. Only a banned project is hidden. Lapse links are shown to reviewers, not on public pages.

## Setting up your trackers {#setup}

LOADOUT requires Hackatime for software projects and Lapse for Hardware projects. The LOADOUT connections aren't live yet, and the eligible-work start date is still to be confirmed. This section describes the required tools, not a working account setup. A tracker record is evidence; it does not guarantee payout approval.

### Hackatime for code {#hackatime}

For code, Hackatime records time from your editor. Once the LOADOUT connection is available, check that a session appears under the right project before relying on the total. Finding out straight away that the tracker used the wrong name is much easier to fix than discovering it after weeks of work.

Keep using that project name as you build. Moving a folder or changing editor settings can leave your time split across different names, so make a note if that happens. Then, when you submit, you can explain which records belong to the same project.

### Lapse for hardware {#lapse}

For Hardware work such as soldering, assembly, printing and testing, record sessions with Lapse. Begin and end the recording with the work you're claiming, keep the project name consistent with your journal, and remember that reviewers see your Lapse recordings, and other builders don't.

The footage and entry should explain the same session. For example, photos of an assembled board can accompany the entry about soldering and testing it; they won't explain unrelated coding hours.

### Either way {#either}

Whichever tracker you use, check it after a session. Does the project name look right, and does the record match what you were doing? If something is missing, make a note of the gap. We can look at what happened with you, but we need an honest record to do that.

When the Hackatime connection opens, you'll choose which Hackatime projects belong to each LOADOUT project. The connection can't be removed once it's made; deleting your LOADOUT account removes the copy LOADOUT holds. Synced time is checked before it counts. A day counts at most 16 hours. If two Hackatime projects map to one LOADOUT project on the same day, only the larger of the two counts for that day. Reviewers see days that look unusual. Final setup instructions will follow once the integrations and eligible-time rules are ready.

## What a useful journal says

Start with what's changed since your last entry, then tell us how you got there. Maybe you tried two approaches before one worked. Why did you drop the first? Or perhaps neither worked yet. In that case, explain what you've ruled out and what you want to try next. That still gives the reader something useful to follow.

“Worked on memory usage” leaves the whole story out. Explaining that you compared two buffer layouts, found one used less memory and checked that it produced the same output gives the reader a decision to follow. Include the measurements so they can check your conclusion too.

If you'd like to see what that looks like, read the [sensor-board journal](/docs/shipping#sample-journal). It follows a longer session, so there's quite a bit to explain. You don't have to match its length or copy its structure every day. A small change might need a short entry; an investigation with several failed attempts will usually take more space.

### Useful evidence

Take screenshots, photos or short clips while you work, when there's something worth showing. A half-assembled device and a note about the connector that didn't fit can explain more than a photo of the finished enclosure.

Match the evidence to the claim. For a benchmark, include inputs and conditions; for a mechanism, show it moving under the load you tested. Link commits and measurements near the part of the entry they support, and check logs and images for passwords, tokens or private information before sharing them.

## No double counting

Count each stretch of work once. If a session covered two tasks, split its time between them instead of assigning the full session to both.

A team's hours follow each person's own tracked time and approved journal entries. See [Teams & credit](/docs/teams). When you ship an update, include the new hours since the earlier ship. Work already approved and paid doesn't earn again.

## What if I'm missing a record? {#when-evidence-has-gaps}

Tell us what happened and send what you still have. Losing a recording is a different problem from being unsure who wrote a piece of code, so we need that context to work out what we can check. If we send the ship back, the [review feedback](/docs/review#feedback) should explain what we'd need from you next.
