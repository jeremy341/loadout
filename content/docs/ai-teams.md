---
title: "AI & team contributions"
description: "AI, libraries and teammates are allowed. Tell us who did what."
group: "BUILD & REVIEW"
order: 90
status: draft
---

Most projects involve somebody else's work: a library, a tutorial, a teammate or an AI assistant. Tell us how that help fits into your build so the reviewer can see what you contributed and check the parts you're claiming.

## AI help

AI help is allowed, but you need to provide context and explanation. Explain what it helped with and what you did with the output. “Used AI” doesn't tell us whether it suggested a variable name or wrote the first version of a parser.

Let's use the parser as an example. A useful disclosure might be: “An assistant drafted the command parser. I changed the error handling, added input-length checks and tested malformed commands against the device.” That gives the reviewer specific work to inspect, and they can check whether the use of AI in this case is appropriate. Whenever you use AI, you should also be able to explain the result you're shipping. This should be obvious, as you don't learn without understanding.

We don't have an AI percentage limit at the moment. Using AI doesn't automatically disqualify a project. Often a great project uses AI effectively, and using AI shouldn't disqualify it.

## Borrowed work and dependencies

As for using any dependencies, try to credit the original authors of code, designs, libraries and tutorials, and follow their licenses. It isn't required, but it's appreciated if you link to the original work in your README or journal, so the reviewer can see what you used and how it fits into your project.

## Can I build with a teammate? {#can-i-build-with-a-teammate}

Yes, you can build together on one project. Each person's approved hours count for that person. Right now only the project's owner writes journal entries and submits the ship. Whether teammates can write their own entries is still being decided.

Suppose one person designs the board and another writes the firmware. The ship has one track, and all its Track XP goes to that track. Put each person's part in the journal and README. The board designer shows the circuit decisions and measurements; the firmware developer explains the code and its tests. Neither person gets paid for the other's hours.

When you work on the same task together, explain the collaboration. Describe who investigated, implemented or tested each part instead of claiming the whole implementation independently.

## What to say in a ship

Put these notes alongside the relevant work in your submission and README. A reviewer should be able to follow a claim to its source and understand whose work they're opening.

Use [Tracking & evidence](/docs/tracking) for the records, [Teams & credit](/docs/teams) for how Ore is shared and [Project review](/docs/review) for how they are assessed.
