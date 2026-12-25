# Ship tab: taking a submission back after the deadline

Scope: the "Review status" panel of a submitted project. No layout, colour or type change.

## Why

A first submission taken back after the submission deadline cannot be submitted again. The builder must read that before doing it.

## States

- Ordinary (before the deadline, an extension running, or a resubmission): unchanged. One "Take it back" button.
- For good: a warning `Callout` "Submissions have closed. If you take this back, you can't submit it again.", a required `Checkbox` "I understand I can't submit it again", then the same button. The status line no longer says it can be taken back to edit.
- Deadline passed after the page loaded: the server refuses the click and the same warning and checkbox appear, announced politely.
- Held: unchanged, no button.

## Access and responsive behaviour

Existing components only. The checkbox is a labelled 44px row, required, reachable by keyboard before the button. The warning is words, not colour alone. The form stacks as it does today.

## Accept when

One click can never take a ship back for good, and no other builder sees the warning.
