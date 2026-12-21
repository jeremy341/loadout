---
title: "Tracking & evidence"
description: "Track the time, write down what happened, and keep the files that show it."
group: "BUILD & REVIEW"
order: 70
status: draft
---

Your timer says three hours. What happened in them? Your journal answers that: what you tried and changed, plus the files, photos or measurements that show the result. A reviewer uses those records to follow the work behind your time.

Keep them as you build. Leave it until shipping day and you'll be trying to remember why Wednesday's photo shows an extra wire.

## Tracked, journaled and approved work

| Record | What it tells us |
| --- | --- |
| Tracked work | How much time you recorded for this project. |
| Journal | What you tried, changed and decided during that time. |
| Approved work | The eligible contribution the evidence supports. |

These numbers can differ. If a session is unclear, we may ask about it or approve only the part we can verify.

Software projects need Hackatime, and Hardware projects need a Lapse recording. Neither connection is live yet. For now the ship check shows Hackatime as waiting, and it blocks a Hardware ship without a Lapse recording, which you paste into a [journal entry](/docs/journal#lapse). Hardware ships also need a bill of materials, though the check doesn't block on it yet.

The journal is optional, and there is no rule about how many entries you need. [Your project journal](/docs/journal) has the entry rules. Project pages are public, drafts included, and only a banned project is hidden. Reviewers see your Lapse links, but other builders don't.

## Setting up your trackers {#setup}

This describes the tools you'll need, not a working account setup. The eligible-work start date is still to be confirmed, and a tracker record is evidence, not a guaranteed payout.

### Hackatime for code {#hackatime}

Hackatime records time from your editor. Once the LOADOUT connection is available, check that a session shows up under the right project before you rely on the total. Keep the same project name as you build, because moving a folder or changing editor settings can split your time across names. If that happens, make a note so you can explain it when you submit.

### Lapse for hardware {#lapse}

Record soldering, assembly, printing and testing with Lapse. Start and stop the recording around the work you're claiming, and keep the project name the same as your journal. The footage and the journal entry should describe the same session: photos of a soldered board can back up the entry about soldering it, but not unrelated coding hours.

### Either way {#either}

Check your tracker after each session. Does the project name look right, and does the record match what you did? If something's missing, note the gap. We can look at it with you, but we need an honest record to do that.

When the Hackatime connection opens, you'll choose which Hackatime projects belong to each LOADOUT project, and you can unlink at any time to remove the copy LOADOUT holds. Synced time is checked before it counts. A day counts at most 16 hours, and if two Hackatime projects map to one LOADOUT project on the same day, only the larger one counts for that day. Reviewers see days that look unusual. Final setup instructions will follow once the integrations and eligible-time rules are ready.

## What a useful journal says

Start with what changed since your last entry, then say how you got there. If you tried two approaches, why did you drop the first? If neither worked yet, say what you've ruled out and what you'll try next.

“Worked on memory usage” leaves the story out. “Compared two buffer layouts, found one used less memory, checked the output was identical” gives a reader a decision to follow. Include the measurements so they can check your conclusion.

For an example, read the [sensor-board journal](/docs/shipping#sample-journal). A small change needs a short entry, and an investigation with several failed attempts needs more room.

### Useful evidence

Take screenshots, photos or short clips while you work, when there's something worth showing. A half-built device and a note about the connector that didn't fit can say more than a photo of the finished enclosure.

Match the evidence to the claim. For a benchmark, include inputs and conditions. For a mechanism, show it moving under the load you tested. Put commits and measurements next to the part of the entry they support, and check logs and images for passwords, tokens or private information before sharing.

## No double counting

Count each stretch of work once. If a session covered two tasks, split the time between them. A team's hours follow the journal entries each person has approved; see [Teams & credit](/docs/teams). When you ship an update, include only the new hours, because work already approved and paid doesn't earn again.

## What if I'm missing a record? {#when-evidence-has-gaps}

Tell us what happened and send what you still have. Losing a recording is different from being unsure who wrote a piece of code, and we need to know which it is. If we send the ship back, the [review feedback](/docs/review#feedback) says what we'd need next.
