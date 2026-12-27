# Program stats: Reviews and Hours tabs

Extends `staff-program-stats.md`: same page, range switch, owner gate and shared graphs (`program-stats/charts/`).

**Reviews.** Four tiles (final verdicts, approval rate, median to first and to final verdict) with the change against the window
before. Verdicts over time by outcome, approval rate (by week beyond 7 days), waits, backlog by age, resubmissions, activity per
reviewer, reasons changes were asked.

**Hours.** Four tiles (approved hours, median per ship, cut from claims, AI-assisted). Approved hours over time and by track, hours
per ship, claimed against approved, kinds of cut, Hackatime against journal, AI share builders declared.

**States.** A block with nothing to show says so in one line. Nothing is estimated.

**Privacy.** Reviewer display names only. Figures from the hours of fewer than three builders are hidden; a small track is merged.

**Accept when.** Every graph has a tooltip on hover, focus and tap, and both tabs fit a 390px screen without sideways scroll.
