# Reviewer desk: the Pixl features still missing

Scope: the owner asked for every desk feature Pixl has that LOADOUT lacks, except those the owner removed earlier (AI draft,
AI-usage lines, Fraudy, HURT, Telescreen, Robert, Airtable, tiers, pixel payout, Trials, Blackout, funding card).

Design read: an internal review tool for a handful of reviewers who work through ships quickly. It binds to `DESIGN.md` and the
existing reviewer primitives (`reviewer-dash/app/_ui`). No new colours, fonts, motion, icons or sprite assets.

## Where each thing goes

| Feature | Place |
| --- | --- |
| Hackatime detail | Review page, Hackatime tab: hours as `3h 20m`, per-project rows with first and last day, then the optional live breakdowns |
| Time by file | A button in the Hackatime tab; loads only when asked |
| Trust factor | One card at the top of the Hackatime tab |
| Tracked time and "possible code dump" | Commits tab rows (the badge already exists) |
| Second-pass checklist | Overview tab, under the pipeline |
| Flagship mark | Review tab, under the verdict (the card already exists) |
| Edit submission | The verdict form's existing disclosure; no image field for a real ship |
| Final resubmit | A badge in the ship header and one warning callout above the panel tabs |
| Extension, pay removal | Actions tab, as closed disclosures like Hold and Unship |
| Self-review exceptions | Admins page, owner only |
| Earnings per reviewer | A column in the Stats table |
| Ending score | A review tab of its own |
| Integrity on real ships | Queue and second-pass filters, and the Integrity reviews tab |

## States

- Not connected: "Hackatime isn't connected on this site." No empty charts, no zeros standing in for unknown values.
- Detail switched off: the stored hours and project rows show; one line says live detail is off and why.
- Unavailable (Hackatime error or timeout): say so and keep the stored rows.
- Deadline unset: no badge, no extension form, no change to submitting. Scoring window unset: the Ending score tab says no window is set.
- Pending submit: existing `ActionButton` pending labels. Errors come back in the page `Flash`.

## Layout, keyboard and phones

The desk keeps fitting the window: new content goes inside the two scrolling columns, never beside or below them. Tables use the
existing `Table` (scrolls sideways on phones). Every control is a native button, checkbox or form field with a visible label.
Disclosures use `Details`. Nothing new animates.

## Acceptance

Each item works on a real ship (seq 100000 and up), is refused server-side for the builder and collaborators (except the granted
first-pass exception), and writes an audit row when it changes data.
