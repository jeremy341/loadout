# Reviewer desk: project pages for real ships

Scope: `app/(reviewer)/reviewer/projects/**`. Binds to `DESIGN.md`. A data fix: the same cards and components, no new layout,
colours, motion, routes or features.

## Behaviour

1. **Review justifications and Review history read the recorded verdicts**, the same rows the review view shows. A decided
   ship never says "Not reviewed yet".
2. **History says who decided what and when.** The words written with a verdict stay in the justifications card, which a
   builder or collaborator of the project does not see.
3. **The list counts a real ship's accepted teammates**, as the ship's own page names them.

## States

A ship with no verdict keeps the existing empty states in both cards. No new controls, so keyboard behaviour is unchanged.
