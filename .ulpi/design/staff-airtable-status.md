# Staff project page: Airtable status

Status: built. Surface: `/reviewer/projects/[id]`, right column. Owner asked for Pixl's "sent / submitted to Unified" status and
its "Send to Airtable" / "Re-send to Airtable" button.

## Components

- One card, "Airtable", above Flagship. One line per person: name, a state badge (Not sent, Sent, Submitted to Unified, Row not
  found in Airtable, Sent, status not read), then hours and send date.
- One small outline button for owners: "Send to Airtable", or "Re-send to Airtable" once a row exists.
- Shown to reviewers on an approved real ship while `LOADOUT_AIRTABLE_SYNC` is on. Otherwise the card is not drawn.
- No field of a submission record is shown: names the page already shows, states, hours and dates only.

## Interaction

The status streams in behind a text loading line. The button shows "Sending..." and the page answers with its usual notice.

## Accessibility

A list, a native form and button, state in words as well as colour. No new motion.
