# Reviewer desk: erasure notice

Scope: one warning on the review desk. No layout, colour or type change.

## Why

Account erasure goes ahead after its grace period (owner decision). Staff need to see that it is about to reach a ship they still have to settle.

## When it shows

A ship whose owner or accepted teammate has an open erasure request, and that is on hold or has an undecided ban proposal. Never on the viewer's own ship or team.

## What shows

- Ship review page: a danger `Callout` above the panel tabs, beside the hold notice. Title "Account erasure completes on 8 Jan 2027", then one sentence saying why it matters and that erasure is not delayed.
- Queue rows (Needs review, Spot check, waiting for a fraud score, Proposed bans): a danger `Badge` "Erasure 8 Jan 2027" in the Status cell, next to "On hold".

## Access and responsive behaviour

Existing `Callout` and `Badge` components only, so it wraps with the status cell and reflows on narrow screens as the other badges do. The meaning is in the words, not the colour.

## Accept when

Both places name the date; other ships show nothing; nothing is written or audited.
