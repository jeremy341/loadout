# Staff tickets, forms and bans: less clutter

Design read: a staff desk for daily queue work. Same kit (`reviewer-dash/app/_ui/ui.tsx`), tokens and copy; no new motion or art.

## Flow and states
- Tickets: the list comes first. One folded Details below it holds the 30-day chart and Top resolvers. Its summary line carries the total, open and resolved counts, so they show while folded. The open count stays in the page title. Empty, loading and error states are unchanged.
- Forms: each pending (and kept-for-later) submission is one folded row: avatar, name, form, interesting mark, date. Opening it shows the staff note, answers, decision note, Accept, Reject and keep-for-later. Server actions, field names and confirms are unchanged.
- Bans: an active ban shows one "Lift ban" button. It reveals the optional reason, "Confirm lift" and "Cancel". Confirm lift keeps the same dialog and action. The builder page shares this form.

## Responsive and accessibility
- Rows wrap on narrow screens; the date stays at the end.
- Folding uses native `details`, so it works from the keyboard. Focus moves to the reason field when it appears and back to "Lift ban" on Cancel.

## Accept when
- No reason input is shown before "Lift ban" is pressed.
- No submission shows its answers until its row is opened.
- The ticket list is above the chart and leaderboard.
