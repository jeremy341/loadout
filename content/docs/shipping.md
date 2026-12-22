---
title: "Build & ship"
description: "Get a version ready for review, with a checklist and examples you can use."
group: "BUILD & REVIEW"
order: 60
status: draft
---

You've got a version working. Before you send it in, look at it the way a stranger would. They don't know which command starts it or why the demo asks for a password, so tell them.

## The shipping checklist {#checklist}

1. **Try a fresh copy.** Follow your own README from a clean checkout. For hardware, check the design files match the device you're showing.
2. **Show it working.** Add a demo, recording, release or photos of the real behavior. A screenshot of the interface alone doesn't prove the system underneath works.
3. **Match the hours to this version.** Check the project name, journal and time records, and leave out hours already paid for an earlier ship.
4. **Explain your decisions.** Keep the failed attempts and tests. They often show the hard part better than a feature list.
5. **Credit the help.** Say what you built, what came from teammates, libraries or AI, and what you haven't tested.

[Project types](/docs/project-types) lists the evidence for each kind of build, and [Submitting](/docs/submitting#outline) gives you an outline for putting it together.

## What the Ship button checks {#ship-check}

LOADOUT checks these before you can submit, and tells you what to fix:

| Check | What it needs |
| --- | --- |
| Description | At least 40 characters explaining the project. |
| Track | One track chosen. |
| Source | A public `https` link to your source code. A demo link is optional. If you add one, it must also be a public `https` link. |
| Journal | Optional. You can ship with no entries. An entry that is too short to save never reaches this check. [Your project journal](/docs/journal) has the entry rules. |
| Photos | Waiting for uploads. Once uploads are on, each entry needs one photo for every 4 hours it logs, and at least one. |
| README | A README of at least 100 words. Badges, links and code don't count. |
| Eligibility | Your account is eligible to take part. |
| Your statement | You confirm the work isn't school work and isn't paid Hack Club work. |
| Update note | For an update, or a resubmit after changes, a note of at least 100 characters about what changed. |
| Hardware | At least one Lapse recording linked to a journal entry. |

Hackatime hours show as waiting for now. They don't block you yet. Hardware ships are also checked for a `.csv` bill of materials, a `.step` or `.stp` export, a CAD source file or an Onshape link, a README image and at least one Lapse recording. A check that can't read its source doesn't block you.

## Examples {#examples}

### A real project: Poorup {#poorup}

Jerry made [Poorup](https://poorup.tech), a multiplayer property-trading game in the browser. The server owns the game state, and players can reconnect after dropping out. The [public code](https://github.com/jeremy341/Poorup) includes automated tests you can read.

**The team hasn't accepted this project for a payout**, so the numbers below only show the maths:

| Part | Illustration |
| --- | --- |
| Time | About 100 hours. |
| Payout | 100 hours × 10 Ore = 1,000 Ore. |
| Catalog comparison | An enclosed printer at 710 Ore and an A1 Mini at 505 Ore, using working prices. |

This isn't a promise about your own payout. Every ship goes through the team's check, and catalog availability still needs confirming.

### An invented example: a sensor board {#example}

**Tunnel monitor: a USB temperature and humidity logger.** A two-layer board with firmware that takes one reading per second, stores it in flash and lets you download the log over USB. That's Hardware work, with Systems work in the logging and storage.

An intro might read:

> I wanted to compare the temperature at my desk during the day, so I built a logger I could leave running without a computer. It reads the sensor over I2C and stores readings in a flash ring buffer, and I download the log over USB. Getting the download to work without interrupting sampling took longer than the sensor code, so the journal follows that bug.

And the evidence could include:

| Evidence | What it lets a reviewer check |
| --- | --- |
| `board/` with schematic, layout and Gerbers | How the board is wired and what the builder designed. |
| `firmware/` and build/flashing instructions | The sampling, storage and USB implementation. |
| A parts list with quantities and suppliers | Which parts are custom and which are bought assemblies. |
| A short video warming the sensor in a hand while the log changes | That the assembled device produces readings. |
| An hour-long comparison with a reference thermometer | The temperature error under those test conditions. |

The thermometer comparison backs up the temperature claim, not humidity accuracy, so the builder should say humidity was only checked at room conditions. They should also credit the unchanged vendor sensor driver and explain the AI help on the serial parser, including what they rewrote and tested.

### A sample journal entry {#sample-journal}

A fictional session from the same project. The timings, commit ID and paths are made up, and you don't need to write this much.

> **Day 6 · 2 hours 40 minutes · Downloading a log without losing readings**
>
> I downloaded the log while the board was still running and found gaps around the download times. The whole point is one reading a second, so I needed to know whether the sensor was missing readings or the download was losing them.
>
> I added a small GPIO pulse around each sensor read and compared it with the stored timestamps. The pulse stopped while USB was sending, so the gaps came before the data reached the log. My dump command waited for the host to accept every byte, which kept the main loop busy for about 1.6 seconds on my laptop.
>
> I first tried a faster I2C clock. It cut the sensor transaction from roughly 1.8 ms to 0.5 ms, but the gap stayed. I should have compared that with the USB wait before spending time on it.
>
> Then I replaced the blocking dump with a transmit queue. Each pass through the loop checks whether a sample is due before offering the next chunk to USB. If USB can't take data, sampling carries on.
>
> To check, I ran the board for 30 minutes and downloaded the log 50 times. All 1,800 readings were there, with the longest interval at 1.012 seconds. The graph is in `notes/day6-gaps.png` and the change is commit `a3f9c1`. I haven't tried a very slow host yet, or a wrapped flash buffer. That's next.

The entry follows one problem from the gaps to the checked fix, shows the attempt that didn't help, and says what the final test covered. [Tracking & evidence](/docs/tracking) has more on what to record.

## Shipping again {#versions}

You can ship another version once you have something new to show and **at least five new approved hours**. That five-hour minimum applies only to an update of an approved project. A first ship has no minimum, and neither does a resubmit after changes. Say what's changed and include the journal entries since the last ship, so we don't have to guess what's new.

Each accepted ship earns 10 Ore per approved hour. Twenty hours earn 200 Ore. If a later version adds twelve approved hours, that version earns another 120 Ore, and the first payout stays as it was.

If we return a submission for fixes, correct the unpaid work and resubmit. Your hours stay recorded, but we still need enough evidence to approve them.
