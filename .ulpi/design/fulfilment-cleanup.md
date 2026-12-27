# Fulfilment desk cleanup: design brief

Scope: the fulfilment list, the order pages, the grants page and the builder's Custom Order pages. It refines [fulfilment-desk.md](fulfilment-desk.md); the look, tokens and components do not change.

## Mode and task

Product UI for fulfillers, fulfilment leads and owners. The one task per order view: do the next step.

## Changes

- **Next step card**: the current step's form stays open. Every other action (flag, approve, take over, release, replace, undo, correct, cancel) sits behind one closed "Other actions" disclosure, each still its own disclosure inside it. Who holds the order is stated here.
- **No repeated stage**: the order page shows the stage in the steps strip only, so the header badge goes. History is a closed disclosure. The Custom Order page has no steps strip and keeps its badge.
- **Less text**: the list's description is one staging sentence.
- **Less typing**: the quote form starts from the current quote, or the requested name. "Bought from" starts from the price source or supplier link. Carrier offers suggestions. Every value stays editable. Dollar boxes accept "$12,50".
- **Money**: approving over budget asks for the most that may be spent. Cancelling something already bought says so in the text and in the confirm.

## States

- A refused form keeps what was typed.
- A saved step says so at the top of the Next step card, also when its form leaves the page.
- Loading, empty and no-database states are unchanged.

## Accessibility

Native `details`/`summary` for every disclosure (keyboard and state for free); summaries at least 40 px (44 px for "Other actions"). Success is a `role="status"` region and refusal a `role="alert"` region, both in words. Carrier suggestions are a `datalist` on a labelled input. No new colour or motion.
